#!/usr/bin/env python3
"""Build and serve Adiosbox on loopback with a server-side OpenRouter key."""

from datetime import date
import hashlib
import http.client
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import parse_qs, quote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
# Shared with the browser modules and Hugo templates.
LIMITS = json.loads((ROOT / "assets/limits.json").read_text(encoding="utf-8"))
HOST = "127.0.0.1"
# Another port is another browser origin with its own storage; saved cases come back from the disk copy.
PORT = os.environ.get("ADIOSBOX_PORT") or "1313"
PORT = int(PORT) if PORT.isdigit() else 0
if not 1024 <= PORT <= 65535:
    raise SystemExit("ADIOSBOX_PORT must be a port number from 1024 to 65535.")
# The browser gives each call callSeconds; the launcher stops a little sooner so its own clear error arrives first.
CALL_SECONDS = LIMITS["callSeconds"] - 5
ADDRESS = f"{HOST}:{PORT}"
LOCALHOST_ALIAS = f"localhost:{PORT}"
ORIGIN = f"http://{ADDRESS}"
MODEL_ID = re.compile(r"[\w.-]+/[\w.:@+-]+", re.ASCII)
PROVIDER_SLUG = re.compile(r"[a-z0-9][a-z0-9-]*(?:/[a-z0-9][a-z0-9-]*){0,2}", re.ASCII)
MAX_REQUEST = LIMITS["requestBytes"]
MAX_RESPONSE = 2 * 1024 * 1024
COMPLETION_TOKEN_LIMIT = LIMITS["completionTokens"]
REASONING_TOKEN_LIMIT = LIMITS["reasoningTokens"]
REASONING_COMPLETION_TOKEN_LIMIT = LIMITS["reasoningCompletionTokens"]
# Mirrors capsReasoning in assets/js/completion-options.js.
REASONING_CAPPED = set(LIMITS["reasoningCappedModels"])
MAX_RESPONSE_FORMAT = 4000
# Saved cases and the run log live outside the repository, so a clean checkout or `git clean` keeps them.
DATA_DIR = Path(os.environ.get("ADIOSBOX_DATA") or Path.home() / "Documents" / "Adiosbox").expanduser()
MAX_CASES = 10 * 1024 * 1024
# ponytail: sized for the largest run the UI allows (90 calls plus retries, 64 KB requests) and long outputs;
# the body is read into memory, so stream it to disk if runs ever outgrow this.
MAX_RUN = 32 * 1024 * 1024
HISTORY_LIMIT = 500
# The run log panel lists every experiment; it says so when older runs are left out.
ALL_HISTORY_LIMIT = 5000
MARKER_DAYS = 30
BACKUPS_KEPT = 30
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*", re.ASCII)
RUN_ID = re.compile(r"[a-f0-9-]{36}", re.ASCII)
KEY_TEXT = re.compile(r"sk-or-v1-[A-Za-z0-9_-]{16,}")
STORE_LOCK = threading.Lock()
# A guard against a runaway loop or a bug, not a billing control: set a credit limit on the key for that.
# ponytail: counted in memory, so a restart resets it; persist the count if a real limit is ever needed.
DAILY_CALLS = os.environ.get("ADIOSBOX_DAILY_CALLS") or "500"
if not DAILY_CALLS.isdecimal():
    raise SystemExit("ADIOSBOX_DAILY_CALLS must be a whole number of calls (0 turns the guard off).")
DAILY_CALLS = int(DAILY_CALLS)
CALLS = {"day": None, "count": 0}
CALLS_LOCK = threading.Lock()


class ClientGone(Exception):
    """The browser closed the connection mid-stream (canceled, timed out, or left the page)."""


class Conflict(Exception):
    """cases.json changed since this browser last read it."""


def caps_reasoning(model, payload):
    free = model == "openrouter/free" or model.endswith(":free")
    return model in REASONING_CAPPED or (free and "provider" not in payload)


def take_call(limit=None, today=None):
    """Count one OpenRouter call against today's guard; False once the day's limit is spent."""
    limit = DAILY_CALLS if limit is None else limit
    today = today or date.today()
    with CALLS_LOCK:
        if CALLS["day"] != today:
            CALLS.update(day=today, count=0)
        if limit and CALLS["count"] >= limit:
            return False
        CALLS["count"] += 1
        return True


def load_key(path):
    value = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if not value and path.is_file():
        for line in path.read_text(encoding="utf-8").splitlines():
            name, separator, raw_value = line.partition("=")
            if separator and name.strip() == "OPENROUTER_API_KEY":
                value = raw_value.strip()
                if len(value) >= 2 and value[0] in "\"'" and value[-1] == value[0]:
                    value = value[1:-1]
    if not re.fullmatch(r"[!-~]{1,512}", value):
        raise ValueError("Set OPENROUTER_API_KEY in the project's .env file, then restart.")
    return value


def completion_request(payload):
    """Only relay the fields this text playground uses."""
    if not isinstance(payload, dict):
        raise ValueError
    model = payload.get("model")
    if not isinstance(model, str) or len(model) > 200 or not MODEL_ID.fullmatch(model):
        raise ValueError
    messages = payload.get("messages")
    if not isinstance(messages, list) or len(messages) != 2:
        raise ValueError
    clean_messages = []
    for message, role, limit in zip(messages, ("system", "user"), (LIMITS["promptChars"], LIMITS["inputChars"])):
        if not isinstance(message, dict) or message.get("role") != role:
            raise ValueError
        content = message.get("content")
        if not isinstance(content, str) or not content.strip() or len(content) > limit:
            raise ValueError
        clean_messages.append({"role": role, "content": content})
    cleaned = {
        "model": model, "messages": clean_messages, "max_tokens": COMPLETION_TOKEN_LIMIT,
        "stream": payload.get("stream") is True,
    }
    if "reasoning" in payload:
        if not caps_reasoning(model, payload):
            raise ValueError
        tokens = payload["reasoning"].get("max_tokens") if isinstance(payload["reasoning"], dict) else None
        if payload["reasoning"] != {"max_tokens": tokens} or type(tokens) is not int or not 1 <= tokens <= REASONING_TOKEN_LIMIT:
            raise ValueError
        cleaned["reasoning"] = {"max_tokens": tokens}
        cleaned["max_tokens"] = REASONING_COMPLETION_TOKEN_LIMIT
    if "temperature" in payload:
        # Mirrors readTemperature in assets/js/completion-options.js.
        temperature = payload["temperature"]
        if type(temperature) not in (int, float) or not 0 <= temperature <= 2:
            raise ValueError
        cleaned["temperature"] = temperature
    usage = payload.get("usage")
    if isinstance(usage, dict) and usage.get("include") is True:
        cleaned["usage"] = {"include": True}
    if "provider" in payload:
        only = payload["provider"].get("only") if isinstance(payload["provider"], dict) else None
        slug = only[0] if isinstance(only, list) and len(only) == 1 else None
        if (not isinstance(slug, str) or len(slug) > 100 or not PROVIDER_SLUG.fullmatch(slug) or
                payload["provider"] != {"only": [slug], "allow_fallbacks": False, "require_parameters": True}):
            raise ValueError
        cleaned["provider"] = {"only": [slug], "allow_fallbacks": False, "require_parameters": True}
    if "response_format" in payload:
        # The browser owns the schema; the launcher only pins it to one provider and bounds its size.
        response_format = payload["response_format"]
        if ("provider" not in cleaned or not isinstance(response_format, dict) or
                response_format.get("type") != "json_schema" or not isinstance(response_format.get("json_schema"), dict) or
                len(json.dumps(response_format)) > MAX_RESPONSE_FORMAT):
            raise ValueError
        cleaned["response_format"] = response_format
    return cleaned


def read_body(response, sock, deadline):
    """Read the whole body by the deadline (TimeoutError past it); a body over MAX_RESPONSE comes back over-long."""
    chunks, size = [], 0
    # The response closes itself once the whole body is read; stop there, before touching the socket again.
    while size <= MAX_RESPONSE and not response.isclosed():
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError
        sock.settimeout(remaining)
        chunk = response.read1(64 * 1024)
        if not chunk:
            break
        chunks.append(chunk)
        size += len(chunk)
    return b"".join(chunks)


def complete(api_key, payload, seconds=None):
    """Return the status and OpenRouter's body, or None when no body arrived.
    The deadline covers the whole call, not each socket wait, so a slow trickle cannot outlast the browser."""
    deadline = time.monotonic() + (seconds or CALL_SECONDS)
    connection = http.client.HTTPSConnection("openrouter.ai", timeout=seconds or CALL_SECONDS)
    try:
        connection.request(
            "POST", "/api/v1/chat/completions", body=json.dumps(payload).encode(),
            # X-Title files these calls under "Adiosbox" on OpenRouter's activity page.
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json", "X-Title": "Adiosbox"},
        )
        # getresponse() may hand the socket to the response and clear connection.sock, so keep it now.
        sock = connection.sock
        response = connection.getresponse()
        body = read_body(response, sock, deadline)
        if len(body) > MAX_RESPONSE:
            return 502, None
        status = response.status
        return status if status == 200 or 400 <= status < 600 else 502, body
    except TimeoutError:
        return 504, None
    except (OSError, http.client.HTTPException):
        return 502, None
    finally:
        connection.close()


def stream_event(data, event=None):
    """One server-sent event; data is JSON-encoded."""
    return (f"event: {event}\n" if event else "").encode() + b"data: " + json.dumps(data).encode() + b"\n\n"


def stream_complete(api_key, payload, start, write, seconds=None):
    """Relay a streamed reply event by event as it arrives, then return None.
    If OpenRouter answers with an error instead of a stream, return (status, body) for the whole-reply path.
    A stream cut short (deadline, size cap, dropped connection) ends with an error event in OpenRouter's own shape,
    so the browser reports it like any mid-stream error. The same whole-call deadline as complete() applies."""
    deadline = time.monotonic() + (seconds or CALL_SECONDS)
    connection = http.client.HTTPSConnection("openrouter.ai", timeout=seconds or CALL_SECONDS)
    started = False

    def fail(code, message):
        if not started:
            return code, None
        write(stream_event({"error": {"code": code, "message": message}}))
        return None

    try:
        connection.request(
            "POST", "/api/v1/chat/completions", body=json.dumps(payload).encode(),
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json", "X-Title": "Adiosbox"},
        )
        sock = connection.sock
        response = connection.getresponse()
        if response.status != 200 or not (response.getheader("Content-Type") or "").startswith("text/event-stream"):
            body = read_body(response, sock, deadline)
            if len(body) > MAX_RESPONSE:
                return 502, None
            return (response.status if 400 <= response.status < 600 else 502), body
        start()
        started = True
        # Forward whole events only, so a cut-off never leaves half an event in front of the error event.
        # ponytail: splits on blank lines written as \n\n, which OpenRouter sends; a \r\n stream would arrive in one piece at the end.
        pending, size = b"", 0
        while not response.isclosed():
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError
            sock.settimeout(remaining)
            chunk = response.read1(64 * 1024)
            if not chunk:
                break
            size += len(chunk)
            if size > MAX_RESPONSE:
                return fail(502, "The reply passed the launcher's size limit, so it was cut off.")
            events, separator, pending = (pending + chunk).rpartition(b"\n\n")
            if separator:
                write(redact_key(events + separator, api_key))
        if pending.strip():
            write(redact_key(pending + b"\n\n", api_key))
        return None
    except ClientGone:
        raise
    except TimeoutError:
        return fail(504, f"The launcher stopped the reply at its {CALL_SECONDS}-second deadline.")
    except (OSError, http.client.HTTPException):
        return fail(502, "The connection to OpenRouter dropped before the reply finished.")
    finally:
        connection.close()


def redact_key(data, api_key):
    """Remove the key, raw or JSON-escaped, from bytes headed for the browser or a trace."""
    escaped = json.dumps(api_key)[1:-1].encode()
    return data.replace(escaped, b"[redacted]").replace(api_key.encode(), b"[redacted]")


def refuse_secrets(text, api_key):
    """The disk copy must never hold a key, even one pasted into an input by mistake."""
    if KEY_TEXT.search(text) or (api_key and api_key in text):
        raise ValueError


def private_dir(path):
    """Create a folder readable only by this user. mkdir's mode is ignored for folders that exist."""
    path.mkdir(parents=True, exist_ok=True, mode=0o700)


def write_private(path, text):
    """Write a whole file atomically and readable only by this user."""
    private_dir(path.parent)
    descriptor, temporary = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as file:
            file.write(text)
            file.flush()
            os.fsync(file.fileno())
        os.replace(temporary, path)
    except BaseException:
        Path(temporary).unlink(missing_ok=True)
        raise


def append_private(path, line):
    private_dir(path.parent)
    descriptor = os.open(path, os.O_RDWR | os.O_CREAT | os.O_APPEND, 0o600)
    with os.fdopen(descriptor, "a+b") as file:
        # A launcher stopped mid-write leaves a line without its newline; end it so the next run stays readable.
        file.seek(0, os.SEEK_END)
        if file.tell():
            file.seek(-1, os.SEEK_END)
            if file.read(1) != b"\n":
                file.write(b"\n")
        file.write((line + "\n").encode("utf-8"))


def cases_revision(path):
    return hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else "none"


def load_cases(data_dir):
    path = data_dir / "cases.json"
    if not path.is_file():
        return {"format": "adiosbox-cases", "schemaVersion": 1, "cases": [], "draft": None, "revision": "none"}
    with STORE_LOCK:
        text = path.read_bytes()
    try:
        value = json.loads(text)
    except ValueError:
        raise OSError(f"{path} is unreadable. Restore a copy from {data_dir / 'backups'}.") from None
    if not isinstance(value, dict):
        raise OSError(f"{path} is unreadable. Restore a copy from {data_dir / 'backups'}.")
    value["revision"] = hashlib.sha256(text).hexdigest()
    return value


def save_cases(data_dir, payload, api_key, today=None, revision=None):
    """Replace the disk copy of the case library and return its new revision.
    With a revision, refuse to overwrite a file another browser changed since (Conflict).
    The first write each day keeps the old copy in backups/; the newest BACKUPS_KEPT are kept."""
    if (not isinstance(payload, dict) or payload.get("format") != "adiosbox-cases" or
            payload.get("schemaVersion") != 1 or not isinstance(payload.get("cases"), list) or
            not all(isinstance(case, dict) for case in payload["cases"]) or
            not (payload.get("draft") is None or isinstance(payload["draft"], dict)) or
            not valid_markers(payload.get("deleted", []))):
        raise ValueError
    current = data_dir / "cases.json"
    snapshot = data_dir / "backups" / f"cases-{today or date.today().isoformat()}.json"
    with STORE_LOCK:
        if revision is not None and revision != cases_revision(current):
            raise Conflict
        # deleted: {id, deletedAt} markers the browsers share. Merged with the file's, so a browser
        # that lost its own (full storage, an old tab) cannot bring a deleted case back.
        try:
            kept = json.loads(current.read_bytes()).get("deleted") if current.is_file() else []
        except (ValueError, AttributeError):
            kept = []
        markers = merge_markers(kept if valid_markers(kept) else [], payload.get("deleted", []))
        text = json.dumps({**{key: payload.get(key) for key in ("format", "schemaVersion", "cases", "draft")},
                           "deleted": markers}, ensure_ascii=False, indent=2)
        refuse_secrets(text, api_key)
        if current.is_file() and not snapshot.exists():
            write_private(snapshot, current.read_text(encoding="utf-8"))
            for old in sorted(snapshot.parent.glob("cases-*.json"))[:-BACKUPS_KEPT]:
                old.unlink(missing_ok=True)
        write_private(current, text)
        return cases_revision(current)


def valid_markers(markers):
    return (isinstance(markers, list) and len(markers) <= 5000 and all(
        isinstance(marker, dict) and isinstance(marker.get("id"), str) and RUN_ID.fullmatch(marker["id"]) and
        type(marker.get("deletedAt")) is int for marker in markers))


def merge_markers(*lists):
    """Newest marker per case id, younger than MARKER_DAYS (mirrors mergeMarkers in cases.js)."""
    cutoff = (time.time() - MARKER_DAYS * 86400) * 1000
    newest = {}
    for marker in (marker for markers in lists for marker in markers):
        if marker["deletedAt"] >= cutoff and marker["deletedAt"] > newest.get(marker["id"], -1):
            newest[marker["id"]] = marker["deletedAt"]
    return [{"id": key, "deletedAt": value} for key, value in newest.items()]


def log_run(data_dir, payload, api_key, month=None):
    """Append the full run to runs/YYYY-MM.jsonl and its summary to runs/index.jsonl.
    A picked-up run is logged again under the same runId; readers keep the latest line."""
    summary = payload.get("summary") if isinstance(payload, dict) else None
    if (not isinstance(summary, dict) or not isinstance(payload.get("record"), dict) or
            not isinstance(summary.get("runId"), str) or not RUN_ID.fullmatch(summary["runId"]) or
            not isinstance(summary.get("experiment"), str) or not SLUG.fullmatch(summary["experiment"])):
        raise ValueError
    line = json.dumps(payload, ensure_ascii=False)
    index_line = json.dumps(summary, ensure_ascii=False)
    refuse_secrets(line, api_key)
    runs = data_dir / "runs"
    with STORE_LOCK:
        append_private(runs / f"{month or date.today().strftime('%Y-%m')}.jsonl", line)
        append_private(runs / "index.jsonl", index_line)


def run_history(data_dir, experiment=""):
    """The latest summary of each logged run, oldest first: one experiment's, or every experiment's when empty."""
    path = data_dir / "runs" / "index.jsonl"
    if experiment and not SLUG.fullmatch(experiment):
        raise ValueError
    latest = {}
    if path.is_file():
        for line in path.read_text(encoding="utf-8").splitlines():
            try:
                summary = json.loads(line)
            except ValueError:
                continue  # A torn last line from a crash should not hide the rest.
            if isinstance(summary, dict) and (not experiment or summary.get("experiment") == experiment):
                latest.pop(summary.get("runId"), None)
                latest[summary.get("runId")] = summary
    # One extra beyond the panel's limit tells the caller whether older runs were left out.
    return list(latest.values())[-(HISTORY_LIMIT if experiment else ALL_HISTORY_LIMIT + 1):]


def run_outputs(data_dir, run_id):
    """The latest logged outputs of one run, newest month first; None when the log has no such run."""
    if not RUN_ID.fullmatch(run_id):
        raise ValueError
    # ponytail: linear scan of the monthly files; index byte offsets if the log reaches hundreds of MB.
    for path in sorted((data_dir / "runs").glob("[0-9][0-9][0-9][0-9]-[0-9][0-9].jsonl"), reverse=True):
        found = None
        for line in path.read_text(encoding="utf-8").splitlines():
            if run_id not in line:
                continue
            try:
                entry = json.loads(line)
            except ValueError:
                continue
            summary = entry.get("summary") if isinstance(entry, dict) else None
            if isinstance(summary, dict) and summary.get("runId") == run_id:
                found = entry.get("outputs") if isinstance(entry.get("outputs"), list) else []
        if found is not None:
            return found
    return None


class PlaygroundHandler(SimpleHTTPRequestHandler):
    timeout = 10

    def __init__(self, *args, directory, api_key, data_dir=DATA_DIR):
        self.api_key = api_key
        self.data_dir = data_dir
        super().__init__(*args, directory=directory)

    def log_message(self, format, *args):
        pass

    def end_headers(self):
        self.send_header("Content-Security-Policy", "frame-ancestors 'none'")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        # Revalidate every load (a 304 locally), so a rebuilt or restarted site never shows a stale page.
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def list_directory(self, path):
        self.send_error(404)
        return None

    def send_head(self):
        hosts = self.headers.get_all("Host")
        if hosts == [LOCALHOST_ALIAS]:
            path = quote(self.path.lstrip("/"), safe="/%?=&:+,;@")
            self.send_response(302)
            self.send_header("Location", f"{ORIGIN}/{path}")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None
        if hosts != [ADDRESS]:
            self.send_error(403)
            return None
        return super().send_head()

    def read_json(self, limit):
        """Return the parsed body of a same-origin JSON request, or None after sending an error."""
        if self.headers.get_all("Host") != [ADDRESS] or self.headers.get_all("Origin") != [ORIGIN]:
            self.send_error(403)
            return None
        if self.headers.get_content_type() != "application/json" or self.headers.get("Transfer-Encoding"):
            self.send_error(415)
            return None
        lengths = self.headers.get_all("Content-Length", [])
        try:
            if len(lengths) != 1 or not lengths[0].isascii() or not lengths[0].isdecimal():
                raise ValueError
            length = int(lengths[0])
            if length > limit:
                self.send_error(413)
                return None
            return json.loads(self.rfile.read(length))
        except (ValueError, RecursionError):
            self.send_error(400)
        except TimeoutError:
            self.send_error(408)
        return None

    def send_json(self, status, value):
        body = json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def store_request(self, method, limit=0):
        """Store calls come only from this page: same Host, plus a custom header that a cross-site
        page cannot send without a CORS preflight, which this server never approves."""
        if self.headers.get_all("Host") != [ADDRESS] or self.headers.get("X-Adiosbox-Store") != "1":
            self.send_error(403)
            return None
        if method == "GET":
            return {}
        return self.read_json(limit)

    def handle_store(self, method):
        url = urlsplit(self.path)
        route = (method, url.path)
        if route not in {("GET", "/api/store/cases"), ("PUT", "/api/store/cases"),
                         ("POST", "/api/store/runs"), ("GET", "/api/store/runs")}:
            self.send_error(404)
            return
        payload = self.store_request(method, MAX_CASES if url.path.endswith("cases") else MAX_RUN)
        if payload is None:
            return
        try:
            if route == ("GET", "/api/store/cases"):
                self.send_json(200, load_cases(self.data_dir))
            elif route == ("PUT", "/api/store/cases"):
                revision = payload.get("revision") if isinstance(payload, dict) else None
                if revision is not None and not isinstance(revision, str):
                    raise ValueError
                self.send_json(200, {"saved": True, "revision": save_cases(self.data_dir, payload, self.api_key, revision=revision)})
            elif route == ("POST", "/api/store/runs"):
                log_run(self.data_dir, payload, self.api_key)
                self.send_json(200, {"logged": True})
            elif "run" in parse_qs(url.query):
                outputs = run_outputs(self.data_dir, parse_qs(url.query)["run"][0])
                if outputs is None:
                    self.send_json(404, {"error": "That run is not in the run log."})
                else:
                    self.send_json(200, {"outputs": outputs})
            else:
                experiment = parse_qs(url.query).get("experiment", [""])[0]
                runs = run_history(self.data_dir, experiment)
                truncated = not experiment and len(runs) > ALL_HISTORY_LIMIT
                self.send_json(200, {"runs": runs[1:] if truncated else runs, "truncated": truncated})
        except Conflict:
            self.send_json(409, {"error": "Another browser changed the disk copy. Reloading it first."})
        except ValueError:
            self.send_error(400)
        except OSError as error:
            # The browser shows this text, so say which file and what to do.
            self.send_json(507, {"error": str(error) if "unreadable" in str(error) else
                                 f"The launcher could not read or write {self.data_dir}. Check that folder's permissions."})

    def do_GET(self):
        if self.path.startswith("/api/"):
            self.handle_store("GET")
        else:
            super().do_GET()

    def do_PUT(self):
        self.handle_store("PUT")

    def do_POST(self):
        if self.path.startswith("/api/store/"):
            self.handle_store("POST")
            return
        if self.path != "/api/complete":
            self.send_error(404)
            return
        payload = self.read_json(MAX_REQUEST)
        if payload is None:
            return
        try:
            payload = completion_request(payload)
        except (ValueError, RecursionError):
            self.send_error(400)
            return
        if not take_call():
            body = json.dumps({"error": f"The launcher stopped at its daily guard of {DAILY_CALLS} calls, so nothing was sent. "
                               "Raise ADIOSBOX_DAILY_CALLS (0 turns it off) and restart, or wait until tomorrow."}).encode()
            self.send_response(429)
            self.send_header("Content-Type", "application/json")
            self.send_header("X-Adiosbox-Limit", "daily")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
            return

        if payload["stream"]:
            def start():
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("X-Adiosbox-Stream", "1")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()

            def write(data):
                try:
                    self.wfile.write(data)
                except OSError as error:  # BrokenPipe, ConnectionReset, ConnectionAborted, macOS EPROTOTYPE
                    raise ClientGone from error

            try:
                result = stream_complete(self.api_key, payload, start, write)
                if result is None:
                    # HTTP/1.0: the connection closes after this, which ends the stream for the browser.
                    write(stream_event({"request": redact_key(json.dumps(payload).encode(), self.api_key).decode(),
                                        "source": "OpenRouter"}, "adiosbox-receipt"))
                    return
            except ClientGone:
                return
            status, body = result
        else:
            status, body = complete(self.api_key, payload)
        body = completion_trace(payload, body, self.api_key)
        try:
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("X-Adiosbox-Trace", "1")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass  # The browser canceled while OpenRouter was still working.


def completion_trace(payload, body, api_key):
    escaped_key = json.dumps(api_key)[1:-1]

    def redact(text):
        return text.replace(escaped_key, "[redacted]").replace(api_key, "[redacted]")

    return json.dumps({
        "request": redact(json.dumps(payload)),
        "response": redact(body.decode("utf-8", errors="replace")) if body is not None else None,
        "source": "OpenRouter" if body is not None else "local proxy",
    }).encode()


def main(argv=sys.argv[1:]):
    open_browser = "--open" in argv
    watch = "--watch" in argv
    watcher = None
    try:
        if unknown := [arg for arg in argv if arg not in ("--open", "--watch")]:
            raise ValueError(f"Unknown option {unknown[0]}. Use: npm start [-- --open] [-- --watch]")
        if not (ROOT / "node_modules/@langchain/langgraph/package.json").is_file():
            raise ValueError("Install LangGraph once with: npm ci --ignore-scripts")
        if not shutil.which("hugo"):
            raise ValueError("Hugo is not installed. Install it (macOS: brew install hugo), then run npm start again.")
        api_key = load_key(ROOT / ".env")
        private_dir(DATA_DIR)
        os.chmod(DATA_DIR, 0o700)
        build_env = {name: value for name, value in os.environ.items() if name != "OPENROUTER_API_KEY"}
        with tempfile.TemporaryDirectory(prefix="adiosbox-") as site:
            # Claim the port before the build, so a busy port fails in a second, not after it.
            handler = partial(PlaygroundHandler, directory=site, api_key=api_key)
            try:
                server = ThreadingHTTPServer((HOST, PORT), handler)
            except OSError as error:
                raise OSError(f"Port {PORT} is busy ({error.strerror}). Stop the other launcher or hugo server "
                              f"(find it with: lsof -iTCP:{PORT} -sTCP:LISTEN), then try again.") from None
            with server:
                print("Building the site…", flush=True)
                build = ["hugo", "--environment", "local", "--baseURL", f"{ORIGIN}/", "--destination", site]
                subprocess.run([*build, "--panicOnWarning"], cwd=ROOT, env=build_env, check=True, stdout=subprocess.DEVNULL)
                if watch:
                    # Hugo rebuilds into the same folder on every save; build errors print here and the last good site stays up.
                    watcher = subprocess.Popen([*build, "--watch", "--logLevel", "error"], cwd=ROOT, env=build_env,
                                               stdout=subprocess.DEVNULL)
                try:
                    print(f"Adiosbox is ready at {ORIGIN}/#experiments. Saved cases and runs go to {DATA_DIR}. "
                          f"{'Edits rebuild the site; reload the page to see them. ' if watch else ''}"
                          "Press Ctrl+C to stop.", flush=True)
                    if open_browser:
                        import webbrowser
                        webbrowser.open(f"{ORIGIN}/#experiments")
                    server.serve_forever()
                finally:
                    # Stop Hugo before the temporary site folder is removed under it.
                    if watcher:
                        watcher.terminate()
                        try:
                            watcher.wait(timeout=10)
                        except subprocess.TimeoutExpired:
                            watcher.kill()
                            watcher.wait()
    except KeyboardInterrupt:
        return 0
    except subprocess.CalledProcessError:
        print("Adiosbox could not start: the Hugo build failed (its errors are above).", file=sys.stderr)
        return 1
    except (ValueError, OSError) as error:
        print(f"Adiosbox could not start: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    import signal
    for name in ("SIGTERM", "SIGHUP"):
        if hasattr(signal, name):
            signal.signal(getattr(signal, name), signal.default_int_handler)
    raise SystemExit(main())
