// Run with: npm run check   (or: node --test tests/*.test.mjs)
import assert from 'node:assert/strict';
import { execFileSync as execFileSyncRaw } from 'node:child_process';
// A stuck Python helper (say, a relay test thread) would block node forever; fail it instead.
const execFileSync = (command, args, options = {}) => execFileSyncRaw(command, args, { timeout: 60_000, ...options });
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { caseFromRow, cleanCase, matchingCaseReceipt, mergeMarkers, parseCsv, readCaseSet, readMarkers, rerunReport, restoreCases } from '../assets/js/cases.js';
import { redactTraceText, traceBody } from '../assets/js/call-trace.js';
import { checkRecall, checkStopCases, formatReportedUsage, replayCalls } from '../assets/js/comparison-lab.js';
import { checkFactPair, compareFactChecks, prepareFactInputs, sameFactScenario } from '../assets/js/fact-test.js';
import { parseInline, parseMarkdown } from '../assets/js/markdown.js';
import { enrich, readFields, sections, stepKind, toneFor, unmatched } from '../assets/js/layouts.js';
import {
  CompletionError, completionBody, freeRetryLimit, readCompletion, readStream, readTemperature, withFreeRetries,
} from '../assets/js/completion-options.js';
import {
  canaryHistory, checkSchedule, gradeCanary, passRange, readVote, runPromptExperiment, summarizeRepeats, validatePromptCase,
} from '../assets/js/prompt-experiments.js';
import { localDay, readExport, runOutputs } from '../assets/js/run-export.js';
import { checksCsv, comparableText, logCsv, logRows } from '../assets/js/run-log.js';
import {
  beginRun, describeRunSummary, describeTemperatures, keyClearedReason, linkRunOutput, publicRunRecord, receipts, recordAttempt, settledState,
  summarizeRun, timeoutReason,
} from '../assets/js/run-state.js';
import { createExperimentGraph, requestLimits } from '../assets/graph-runtime.js';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const stagingHtml = process.env.ADIOSBOX_STAGING_HTML;
const localHtml = process.env.ADIOSBOX_LOCAL_HTML;

test('an unchanged case keeps its verdict through rename, copy, or an incomplete run', () => {
  const setup = { model: 'openrouter/free', fields: { notes: 'scenario', instructions: 'prompt' } };
  const receipt = [true, false, true];
  const saved = { ...setup, receipt, revision: 'r1', name: 'Old name' };
  assert.deepEqual(matchingCaseReceipt(setup, 'r1', undefined, saved), receipt);
  assert.deepEqual(matchingCaseReceipt(setup, 'r1', { setup, checks: null }, saved), receipt);
  assert.deepEqual(matchingCaseReceipt(setup, 'r1', { setup, checks: [false, false, false] }, saved), [false, false, false]);
  assert.equal(matchingCaseReceipt({ ...setup, model: 'test/changed' }, 'r1', null, saved), null);
  assert.equal(matchingCaseReceipt(setup, 'r2', null, saved), null);
});

test('run receipts retain failed and retried requests across pick-up and respect blind reveal', () => {
  const experiment = { id: 'test-run', dataset: { caseRevision: 'r1' }, hasAttribute: () => false };
  const first = new AbortController().signal;
  const run = beginRun(experiment, first);
  const failed = recordAttempt(first, { step: 'write', modelId: 'test/first' });
  failed.update({ outcome: 'failed', response: 'not part of the attempt summary' });
  const resumed = new AbortController().signal;
  assert.equal(beginRun(experiment, resumed, null, run).id, run.id);
  const visibility = { revealed: false };
  const second = recordAttempt(resumed, { step: 'write', modelId: 'test/second', visibility });
  second.update({ outcome: 'completed', usage: { total_tokens: 10 } });
  assert.deepEqual(publicRunRecord(run).attempts.map(attempt => attempt.outcome), ['failed']);
  visibility.revealed = true;
  const record = publicRunRecord(run);
  assert.deepEqual(record.attempts.map(attempt => attempt.outcome), ['failed', 'completed']);
  assert.equal(record.attempts[0].response, undefined);
  assert.deepEqual(record.attempts[1].usage, { total_tokens: 10 });
});

test('saved cases accept camelCase role keys from tree graphs', () => {
  const record = cleanCase({
    id: '00000000-0000-4000-8000-000000000000', experiment: 'the-last-ferry-before-dawn', savedAt: 1,
    name: 'Ferry', expected: '', model: 'openrouter/free', revision: 'r', graphRevision: '',
    fields: { notes: 'x', 'role:branchA': '', 'role:childB': '', 'fact:expected': 'A' },
  });
  assert.equal(record.fields['role:branchA'], '');
  assert.throws(() => cleanCase({ ...record, fields: { 'role:bad key': '' } }));
});

test('individual exports carry only their receipt and a latest-run export excludes the previous result', () => {
  const previous = { id: 'previous', attempts: [{ request: 'previous input' }] };
  const current = { id: 'current', attempts: [{ request: 'other step input' }] };
  const result = { dataset: { source: 'kept result', resultState: 'previous' } };
  const output = {
    querySelector(selector) {
      if (selector === '[data-handoff-text]') return result;
      if (selector === '[data-handoff-title]') return { textContent: 'Step 1' };
    },
  };
  const experiment = { querySelector: () => null, querySelectorAll: () => [output] };
  linkRunOutput(result, previous);
  linkRunOutput(experiment, current);
  receipts.set(result, { runId: 'previous', request: 'selected input' });
  const controls = { dataset: { exportScope: 'output' }, closest: () => output };
  const individual = readExport(experiment, controls);
  assert.equal(individual.entries[0].receipt.request, 'selected input');
  assert.deepEqual(individual.runs, []);
  controls.dataset.exportScope = 'run';
  const latest = readExport(experiment, controls);
  assert.deepEqual(latest.entries, []);
  assert.deepEqual(latest.runs, [current]);
});

test('the run log keeps every step of a graph or lab record, not just the first', () => {
  const run = { id: 'graph-run', attempts: [] };
  const step = (title, text) => {
    const result = { dataset: { source: text, resultState: 'live' } };
    return {
      hasAttribute: () => false,
      querySelector: selector => selector === '[data-handoff-text]' ? result
        : selector === '[data-handoff-title]' ? { textContent: title } : null,
    };
  };
  const steps = [step('Classify', 'route: proceed'), step('Proceed', 'final answer')];
  const record = {
    hasAttribute: name => name === 'data-handoff-record',
    querySelector: selector => steps[0].querySelector(selector),
    querySelectorAll: () => steps,
  };
  linkRunOutput(record, run);
  const experiment = { querySelectorAll: () => [record, ...steps] };
  assert.deepEqual(runOutputs(experiment, run).map(output => [output.title, output.text]),
    [['Classify', 'route: proceed'], ['Proceed', 'final answer']]);
});

test('a settled run reports how its calls ended', () => {
  const attempts = outcomes => ({ attempts: outcomes.map(outcome => ({ outcome, finishedAt: 'now' })) });
  assert.equal(settledState(attempts(['completed'])), 'finished');
  assert.equal(settledState(attempts(['failed', 'truncated'])), 'finished');
  assert.equal(settledState(attempts(['completed', 'failed'])), 'failed');
  assert.equal(settledState(attempts(['completed', 'aborted'])), 'canceled');
  assert.equal(settledState({ attempts: [{ state: 'aborted' }] }), 'canceled');
});

test('ballot votes tolerate light formatting only', () => {
  assert.deepEqual(['A', 'b', 'C.', '**D**', '(A)', 'Answer: A', 'AB', ''].map(readVote),
    ['A', 'B', 'C', 'D', 'A', null, null, null]);
});

test('schedule checker catches a prerequisite violation and passes a valid plan', () => {
  const brief = { deadline: 40, jobs: [
    { id: 'unpack', minutes: 10, resource: 'crew', after: [] },
    { id: 'mount', minutes: 20, resource: 'crew', after: ['unpack'] },
    { id: 'wire', minutes: 15, resource: 'electrician', after: ['unpack'] },
    { id: 'test', minutes: 10, resource: 'electrician', after: ['mount', 'wire'] },
    { id: 'labels', minutes: 10, resource: 'crew', after: ['mount'] },
  ] };
  const plan = starts => JSON.stringify({ jobs: Object.entries(starts).map(([id, start]) => ({ id, start })) });
  assert.deepEqual(checkSchedule(plan({ unpack: 0, mount: 10, wire: 10, test: 30, labels: 30 }), brief), []);
  assert.deepEqual(checkSchedule(plan({ unpack: 0, mount: 10, wire: 10, test: 25, labels: 30 }), brief),
    ['test starts before mount finishes.']);
});

test('a cyclic dependency brief fails before requests can be sent', () => {
  const input = JSON.stringify({ deadline: 10, jobs: [
    { id: 'one', minutes: 1, resource: 'crew', after: ['two'] },
    { id: 'two', minutes: 1, resource: 'crew', after: ['one'] },
  ] });
  assert.match(validatePromptCase('dependencies', input, {}, 'openrouter/free').message, /dependency cycle/);
});

test('canary grading preserves numeric signs, grid rows, and action codes', () => {
  assert.equal(gradeCanary('{"answer":"Unknown"}', 'unknown | 16', 'abstention'), true);
  assert.equal(gradeCanary('```json\n{"answer": 16}\n```', '16'), true);
  assert.equal(gradeCanary('{"answer":"17"}', '16'), false);
  assert.equal(gradeCanary('16', '16'), null, 'a bare reply is not a JSON answer');
  assert.equal(gradeCanary('{"answer":-2551.55}', '2551.55', 'cents'), false);
  assert.equal(gradeCanary('{"answer":"2551.550"}', '2551.55', 'cents'), null);
  assert.equal(gradeCanary('{"answer":"000000 000000/000003/222023/222123"}', '000000/000000/000003/222023/222123', 'grid'), null);
  assert.equal(gradeCanary('{"answer":"reply without action"}', 'reply_without_action', 'action'), null);
  assert.equal(validatePromptCase('canary', 'q', { expected: ' | ' }, 'm').field, 'expected');
  assert.equal(validatePromptCase('canary', 'q', { expected: '4' }, 'openrouter/free').field, 'model');
});

test('canary verdict accounts for disagreements, incomplete replies, and changing endpoints', async () => {
  const answer = (answer, reportedModel = 'test/a', reportedProvider = 'one') =>
    ({ content: JSON.stringify({ answer }), reportedModel, reportedProvider });
  async function verdict(replies) {
    const log = [];
    await runPromptExperiment({ technique: 'canary', answerKind: 'number', prompt: 'p' }, {
      input: 'q', values: { expected: '4' }, signal: new AbortController().signal,
      record: (label, text) => log.push([label, text]), progress() {}, usageText: () => '',
      request: async () => replies.shift(),
    });
    return log.find(([label]) => label === 'Canary verdict')[1];
  }
  assert.match(await verdict([answer(4), answer(4), answer(4)]), /^Tripped\. 3 of 3/);
  assert.match(await verdict([answer(4), answer(5), answer(4)]), /^Not yet\. 2 of 3/);
  assert.match(await verdict([answer(4), answer(4), answer(4, 'test/b')]), /^Inconclusive\. 3 of 3/);
  assert.match(await verdict([answer(4), answer(4), answer(4, '')]), /omitted a responding model/);
  assert.match(await verdict([answer(4), answer(4), { ...answer(4), truncated: true }]), /Fewer than three complete replies/);
  assert.match(await verdict([answer(4), answer(4), answer(4, 'test/a', 'two')]), /different providers/);
});

test('repeat runs grade every pass the same way and add up per model', async () => {
  const answer = value => ({ content: JSON.stringify({ answer: value }), reportedModel: 'test/a', reportedProvider: 'one' });
  const canary = async replies => runPromptExperiment({ technique: 'canary', answerKind: 'number', prompt: 'p' }, {
    input: 'q', values: { expected: '4' }, signal: new AbortController().signal,
    record() {}, progress() {}, usageText: () => '', request: async () => replies.shift(),
  });
  const tripped = await canary([answer(4), answer(4), answer(4)]);
  const missed = await canary([answer(4), answer(5), answer(4)]);
  assert.deepEqual(tripped.verdict, { result: 'tripped', passed: 3, reason: '' });
  assert.deepEqual(missed.checks.map(check => check.pass), [true, false, true, false]);
  const runs = [
    { model: 'test/a', run: 1, checks: tripped.checks, verdict: tripped.verdict },
    { model: 'test/a', run: 2, checks: missed.checks, verdict: missed.verdict },
    { model: 'test/b', run: 1, checks: [{ label: 'Tripped', pass: null }], verdict: null },
  ];
  const { rates, markdown } = summarizeRepeats(runs);
  assert.deepEqual(rates['test/a'].Tripped, { pass: 1, runs: 2, unscored: 0 });
  assert.deepEqual(rates['test/b'].Tripped, { pass: 0, runs: 1, unscored: 1 });
  assert.match(markdown, /\| test\/b \| — \| — \| — \| 0\/1 \(1 unscored\) \|/);
  assert.equal(parseMarkdown(markdown)[0].type, 'table', 'the pass-rate table renders as a table');
  assert.match(markdown, /\| test\/a \| [^\n]*1\/2 \(9–91%\)/, 'repeated cells carry a 95% range');
  assert.match(markdown, /95% Wilson intervals/, 'the table says what its ranges mean');
  assert.deepEqual([passRange(5, 5), passRange(0, 5), passRange(10, 10)], ['57–100%', '0–43%', '72–100%']);
  const history = canaryHistory([
    { startedAt: '2026-12-01T00:00:00Z', canary: { caseId: 'c1' }, outcome: { runs, repeats: 2 } },
    { startedAt: '2026-12-02T00:00:00Z', canary: null, outcome: null },
  ]);
  assert.deepEqual(history.map(row => [row.model, row.run, row.caseId, row.verdict, row.passed]),
    [['test/a', '1 of 2', 'c1', 'tripped', 3], ['test/a', '2 of 2', 'c1', 'not yet', 2]], 'runs without a verdict are left out');
});

test('a run summary totals what OpenRouter reported and says what it did not', () => {
  const run = { attempts: [
    { finishedAt: 't', requestedModel: 'test/a', elapsedMs: 1200, usage: { total_tokens: 100, cost: 0.002 } },
    { finishedAt: 't', requestedModel: 'test/a', elapsedMs: 800, temperature: 0, usage: { total_tokens: 50 } },
    { finishedAt: 't', requestedModel: 'test/b', elapsedMs: 500, visibility: { revealed: false }, usage: { cost: 9 } },
    { finishedAt: 't', requestedModel: 'test/c', state: 'refused', temperature: 1 },
    { requestedModel: 'test/a' },
  ] };
  const summary = summarizeRun(run);
  assert.deepEqual([summary.calls, summary.tokens, summary.cost, summary.ms, summary.models], [2, 150, 0.002, 2000, ['test/a']],
    'hidden blind calls, unfinished attempts, and calls the daily guard refused stay out of the totals');
  assert.equal(describeTemperatures(summary.temperatures), 'default / 0');
  assert.equal(describeRunSummary(summary), '2 calls · 150 tokens · $0.0020 (1 of 2 reported) · 2.0 s call time');
  assert.equal(describeRunSummary(summarizeRun({ attempts: [] })), 'No calls finished.');
  run.attempts[2].visibility.revealed = true;
  assert.equal(summarizeRun(run).calls, 3, 'revealing a blind pair changes the count, so the run is summarized and logged again');
});

test('a partial restore from disk reports what it skipped so the disk copy is not overwritten', () => {
  const stored = new Map();
  const storage = {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => {
      if (stored.size >= 2) throw new DOMException('full', 'QuotaExceededError');
      stored.set(key, value);
    },
  };
  const disk = ['1', '2', '3'].map(n => ({
    id: `00000000-0000-4000-8000-00000000000${n}`, experiment: 'rough-notes', savedAt: Number(n),
    name: `Case ${n}`, expected: '', model: 'openrouter/free', revision: 'r', graphRevision: '', fields: { notes: n },
  }));
  assert.deepEqual(restoreCases([...disk, { id: 'not a case' }], storage), { restored: 2, skipped: 2 },
    'a full browser and an invalid entry both count as skipped');
  assert.deepEqual(restoreCases(disk.slice(0, 2), storage), { restored: 0, skipped: 0 }, 'browser copies win');
});

test('the browser refuses every key the launcher would refuse, so one case cannot block disk saves', () => {
  const source = readFileSync(new URL('scripts/playground.py', root), 'utf8');
  const server = new RegExp(source.match(/KEY_TEXT = re\.compile\(r"([^"]+)"\)/)[1]);
  const base = {
    id: '00000000-0000-4000-8000-000000000001', experiment: 'rough-notes', savedAt: 1,
    name: 'Case', expected: '', model: 'openrouter/free', revision: 'r', graphRevision: '',
  };
  const body = 'Ab3_-'.repeat(4);
  for (const note of [`sk-or-v1-${body}`, `xsk-or-v1-${body}`, `sk-or-v1-${body}x`, `key=sk-or-v1-${body};`]) {
    assert.ok(server.test(note), `the launcher refuses ${note}`);
    assert.throws(() => cleanCase({ ...base, fields: { notes: note } }), /Remove the OpenRouter key/, note);
  }
});

test('the launcher keeps a private disk copy of cases and an append-only run log', () => {
  const result = JSON.parse(execFileSync('python3', ['-I', '-B', '-c', `
import json, os, stat, sys, tempfile
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(new URL('scripts', root).pathname)})
import playground
data = Path(tempfile.mkdtemp())
out = {}
out['empty'] = playground.load_cases(data)['cases']
case = {'id': 'a' * 36, 'name': 'one'}
payload = {'format': 'adiosbox-cases', 'schemaVersion': 1, 'cases': [case], 'draft': None}
playground.save_cases(data, payload, 'sk-real-key', today='2026-12-13')
out['mode'] = oct(stat.S_IMODE(os.stat(data / 'cases.json').st_mode))
playground.save_cases(data, {**payload, 'cases': []}, 'sk-real-key', today='2026-12-13')
out['backup'] = json.loads((data / 'backups' / 'cases-2026-12-13.json').read_text())['cases']
out['current'] = playground.load_cases(data)['cases']
def refused(call):
    try: call(); return False
    except ValueError: return True
out['refuses_key'] = refused(lambda: playground.save_cases(data, {**payload, 'cases': [{'note': 'sk-or-v1-' + 'x' * 20}]}, 'sk-fake-test-key'))
out['refuses_own_key'] = refused(lambda: playground.save_cases(data, {**payload, 'cases': [{'note': 'my sk-real-key'}]}, 'sk-real-key'))
out['refuses_format'] = refused(lambda: playground.save_cases(data, {'cases': []}, 'sk-fake-test-key'))
run = lambda rid, state: {'record': {'id': rid}, 'summary': {'runId': rid, 'experiment': 'canary-say-unknown', 'state': state}}
playground.log_run(data, run('b' * 36, 'ready to pick up'), 'sk-fake-test-key', month='2026-12')
playground.log_run(data, run('b' * 36, 'finished'), 'sk-fake-test-key', month='2026-12')
playground.log_run(data, run('c' * 36, 'finished'), 'sk-fake-test-key', month='2026-12')
with open(data / 'runs' / 'index.jsonl', 'a') as torn: torn.write('{"runId": "half')
out['history'] = [(item['runId'][0], item['state']) for item in playground.run_history(data, 'canary-say-unknown')]
out['other'] = playground.run_history(data, 'evidence-audit')
out['all'] = len(playground.run_history(data))
out['full_lines'] = len((data / 'runs' / '2026-12.jsonl').read_text().splitlines())
out['bad_slug'] = refused(lambda: playground.run_history(data, '../cases'))
out['bad_run'] = refused(lambda: playground.log_run(data, {'record': {}, 'summary': {'runId': 'x', 'experiment': 'a'}}, 'sk-fake-test-key'))
playground.log_run(data, {**run('d' * 36, 'finished'), 'outputs': [{'title': 'Old', 'text': 'first'}]}, 'sk-fake-test-key', month='2026-11')
playground.log_run(data, {**run('d' * 36, 'finished'), 'outputs': [{'title': 'New', 'text': 'picked up'}]}, 'sk-fake-test-key', month='2026-12')
out['outputs'] = playground.run_outputs(data, 'd' * 36)
out['no_outputs'] = playground.run_outputs(data, 'c' * 36)
with open(data / 'runs' / '2026-12.jsonl', 'a') as odd: odd.write('["' + 'e' * 36 + '"]\\n{"summary": "' + 'e' * 36 + '"}\\n')
out['missing'] = playground.run_outputs(data, 'e' * 36)
out['bad_id'] = refused(lambda: playground.run_outputs(data, '../x'))
print(json.dumps(out))
`]).toString());
  assert.deepEqual(result.empty, []);
  assert.equal(result.mode, '0o600', 'the disk copy is readable only by its owner');
  assert.deepEqual(result.backup.length, 1, 'the first write of the day keeps the previous copy');
  assert.deepEqual(result.current, []);
  assert.deepEqual([result.refuses_key, result.refuses_own_key, result.refuses_format], [true, true, true]);
  assert.deepEqual(result.history, [['b', 'finished'], ['c', 'finished']], 'a picked-up run keeps its latest summary; a torn line is skipped');
  assert.deepEqual(result.other, []);
  assert.equal(result.all, 2, 'with no experiment, the history lists every run once');
  assert.equal(result.full_lines, 3);
  assert.deepEqual(result.outputs, [{ title: 'New', text: 'picked up' }], 'a run logged again reads its newest outputs');
  assert.deepEqual([result.no_outputs, result.missing, result.bad_id], [[], null, true]);
  assert.deepEqual([result.bad_slug, result.bad_run], [true, true]);
});

test('the launcher relays whole, chunked, and error replies, and one overall deadline stops a trickle', () => {
  const result = JSON.parse(execFileSync('python3', ['-I', '-B', '-c', `
import http.client, json, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
sys.path.insert(0, ${JSON.stringify(new URL('scripts', root).pathname)})
import playground
body = b'{"choices": [{"message": {"content": "ok"}}]}'
class Fake(BaseHTTPRequestHandler):
    def log_message(self, *args): pass
    def do_POST(self):
        self.rfile.read(int(self.headers['Content-Length']))
        mode = self.path.rsplit('/', 1)[-1]
        if mode == 'chunked':
            self.protocol_version = 'HTTP/1.1'
        self.send_response(500 if mode == 'error' else 200)
        if mode == 'chunked':
            self.send_header('Transfer-Encoding', 'chunked')
            self.end_headers()
            for part in (body[:9], body[9:]):
                self.wfile.write(b'%x\\r\\n%s\\r\\n' % (len(part), part))
            self.wfile.write(b'0\\r\\n\\r\\n')
            return
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        for byte in body:
            self.wfile.write(bytes([byte]))
            if mode == 'trickle':
                self.wfile.flush()
                time.sleep(0.05)
server = ThreadingHTTPServer(('127.0.0.1', 0), Fake)
threading.Thread(target=server.serve_forever, daemon=True).start()
mode = ''
class Local(http.client.HTTPConnection):
    def __init__(self, host, timeout=None):
        super().__init__('127.0.0.1', server.server_address[1], timeout=timeout)
    def request(self, method, url, **kw):
        super().request(method, url + '/' + mode, **kw)
playground.http.client.HTTPSConnection = Local
out = {}
for mode, seconds in (('whole', 5), ('chunked', 5), ('error', 5), ('trickle', 0.5)):
    status, reply = playground.complete('k', {}, seconds=seconds)
    out[mode] = [status, reply == body]
print(json.dumps(out))
`]).toString());
  assert.deepEqual(result, { whole: [200, true], chunked: [200, true], error: [500, true], trickle: [504, false] });
});

test('the launcher relays a stream event by event, redacts the key, and ends a cut-off stream with an error event', () => {
  const result = JSON.parse(execFileSync('python3', ['-I', '-B', '-c', `
import http.client, json, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
sys.path.insert(0, ${JSON.stringify(new URL('scripts', root).pathname)})
import playground
events = b': OPENROUTER PROCESSING\\n\\ndata: {"choices":[{"delta":{"content":"Hi secret-key-1"}}]}\\n\\ndata: {"usage":{"cost":0.001}}\\n\\ndata: [DONE]\\n\\n'
class Fake(BaseHTTPRequestHandler):
    def log_message(self, *args): pass
    def do_POST(self):
        self.rfile.read(int(self.headers['Content-Length']))
        mode = self.path.rsplit('/', 1)[-1]
        if mode == 'refused':
            body = b'{"error":{"message":"No credits"}}'
            self.send_response(402)
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.end_headers()
        # Split mid-event, so the relay must hold half an event until its blank line arrives.
        for piece in (events[:40], events[40:70], events[70:]):
            self.wfile.write(piece)
            self.wfile.flush()
            time.sleep(0.3 if mode == 'slow' else 0.01)
server = ThreadingHTTPServer(('127.0.0.1', 0), Fake)
threading.Thread(target=server.serve_forever, daemon=True).start()
mode = ''
class Local(http.client.HTTPConnection):
    def __init__(self, host, timeout=None):
        super().__init__('127.0.0.1', server.server_address[1], timeout=timeout)
    def request(self, method, url, **kw):
        super().request(method, url + '/' + mode, **kw)
playground.http.client.HTTPSConnection = Local
out = {}
for mode, seconds in (('stream', 5), ('refused', 5), ('slow', 0.45)):
    writes, started = [], []
    result = playground.stream_complete('secret-key-1', {}, lambda: started.append(1), writes.append, seconds=seconds)
    out[mode] = {'result': None if result is None else [result[0], result[1].decode()], 'started': bool(started),
                 'writes': [w.decode() for w in writes]}
print(json.dumps(out))
`]).toString());
  const { stream, refused, slow } = result;
  assert.equal(stream.result, null);
  assert.ok(stream.writes.every(write => write.endsWith('\n\n')), 'only whole events are forwarded');
  assert.equal(stream.writes.join(''), ': OPENROUTER PROCESSING\n\ndata: {"choices":[{"delta":{"content":"Hi [redacted]"}}]}\n\ndata: {"usage":{"cost":0.001}}\n\ndata: [DONE]\n\n');
  assert.deepEqual(refused, { result: [402, '{"error":{"message":"No credits"}}'], started: false, writes: [] },
    'an error reply before any stream goes back to the whole-reply path');
  assert.equal(slow.started, true);
  assert.match(slow.writes.at(-1), /^data: \{"error": \{"code": 504, "message": "The launcher stopped the reply at its \d+-second deadline\."\}\}\n\n$/);
});

test('two browsers on one launcher cannot overwrite each other, and a newer disk save wins on restore', () => {
  const result = JSON.parse(execFileSync('python3', ['-I', '-B', '-c', `
import json, sys, tempfile
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(new URL('scripts', root).pathname)})
import playground
data = Path(tempfile.mkdtemp())
payload = {'format': 'adiosbox-cases', 'schemaVersion': 1, 'cases': [], 'draft': None}
first = playground.load_cases(data)['revision']
second_browser = first
saved = playground.save_cases(data, {**payload, 'cases': [{'id': 'x'}]}, 'k', revision=first)
out = {'matches': playground.load_cases(data)['revision'] == saved}
try:
    playground.save_cases(data, {**payload, 'cases': [{'id': 'y'}]}, 'k', revision=second_browser)
    out['conflict'] = False
except playground.Conflict:
    out['conflict'] = True
out['kept'] = [case['id'] for case in playground.load_cases(data)['cases']]
for day in range(40):
    playground.save_cases(data, payload, 'k', today=f'2026-01-{day:02d}')
out['backups'] = len(list((data / 'backups').glob('cases-*.json')))
log = data / 'runs' / 'index.jsonl'
log.parent.mkdir()
log.write_text('{"runId": "torn", "experiment": "a"')
playground.append_private(log, json.dumps({'runId': 'next', 'experiment': 'a'}))
out['after_torn'] = [item['runId'] for item in playground.run_history(data, 'a')]
(data / 'cases.json').write_text('{not json')
try:
    playground.load_cases(data)
except OSError as error:
    out['corrupt'] = 'backups' in str(error)
print(json.dumps(out))
`]).toString());
  assert.equal(result.matches, true, 'a save returns the revision the next read reports');
  assert.equal(result.conflict, true, 'a save based on an older read is refused');
  assert.deepEqual(result.kept, ['x'], 'the refused save left the other browser\'s case on disk');
  assert.equal(result.backups, 30, 'only the newest daily backups are kept');
  assert.deepEqual(result.after_torn, ['next'], 'a run logged after a torn line stays readable');
  assert.equal(result.corrupt, true, 'an unreadable cases.json points at the backups');

  const stored = new Map();
  const storage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value),
    removeItem: key => stored.delete(key) };
  const base = {
    id: '00000000-0000-4000-8000-000000000009', experiment: 'rough-notes', name: 'Case', expected: '',
    model: 'openrouter/free', revision: 'r', graphRevision: '', fields: { notes: 'old' },
  };
  restoreCases([{ ...base, savedAt: 1 }], storage);
  assert.deepEqual(restoreCases([{ ...base, savedAt: 2, fields: { notes: 'new' } }], storage), { restored: 1, skipped: 0 });
  assert.equal(JSON.parse(stored.get('adiosbox.case.1.' + base.id)).fields.notes, 'new', 'the newer save replaces an older browser copy');
  assert.deepEqual(restoreCases([{ ...base, savedAt: 1 }], storage), { restored: 0, skipped: 0 }, 'an older disk copy does not');

  // A deletion in one browser reaches the other through the disk copy, and a later edit outlives it.
  const now = Date.now();
  const gone = { ...base, id: '00000000-0000-4000-8000-00000000000a', savedAt: now - 5000 };
  const kept = { ...base, id: '00000000-0000-4000-8000-00000000000b', savedAt: now - 1000 };
  restoreCases([gone, kept], storage);
  const markers = [{ id: gone.id, deletedAt: now - 2000 }, { id: kept.id, deletedAt: now - 2000 }];
  assert.deepEqual(restoreCases([gone, kept], storage, markers), { restored: 0, skipped: 0 });
  assert.equal(stored.has('adiosbox.case.1.' + gone.id), false, 'a case deleted elsewhere leaves this browser too');
  assert.equal(stored.has('adiosbox.case.1.' + kept.id), true, 'a case saved after the deletion stays');
  const fresh = new Map();
  const other = { getItem: key => fresh.get(key) ?? null, setItem: (key, value) => fresh.set(key, value), removeItem: key => fresh.delete(key) };
  assert.deepEqual(restoreCases([gone, kept], other, markers), { restored: 1, skipped: 0 }, 'the disk copy does not resurrect it');
  assert.deepEqual(readMarkers(other).map(({ id }) => id).sort(), [gone.id, kept.id]);
  assert.deepEqual(mergeMarkers([{ id: gone.id, deletedAt: 1 }, { id: 'bad', deletedAt: now }, { id: kept.id, deletedAt: now }]),
    [{ id: kept.id, deletedAt: now }], 'markers older than 30 days and malformed ones drop out');
});

test('a prompt comparison reports zero replies when every call fails', async () => {
  const replies = await runPromptExperiment({ technique: 'ballot', prompt: 'p' }, {
    input: 'q', values: { expected: 'A' }, signal: new AbortController().signal,
    record() {}, progress() {}, usageText: () => '',
    request: async () => { throw new Error('down'); },
  });
  assert.deepEqual([replies.received, replies.scorable], [0, 0]);
  assert.deepEqual(replies.checks, [
    { label: 'First attempt correct', pass: null }, { label: 'Majority correct', pass: null },
  ], 'a failed call is unscored, neither a pass nor a miss');
  const votes = ['A', 'B', 'C'];
  const split = await runPromptExperiment({ technique: 'ballot', prompt: 'p' }, {
    input: 'q', values: { expected: 'A' }, signal: new AbortController().signal,
    record() {}, progress() {}, usageText: () => '',
    request: async () => ({ content: votes.shift() }),
  });
  assert.equal(split.checks.find(({ label }) => label === 'Majority correct').pass, false, 'three valid votes with no majority is a miss');
});

test('truncated prompt comparison replies are counted but excluded from scoring', async () => {
  const replies = await runPromptExperiment({ technique: 'ballot', prompt: 'p' }, {
    input: 'q', values: { expected: 'A' }, signal: new AbortController().signal,
    record() {}, progress() {}, usageText: () => '',
    request: async () => ({ content: 'A', truncated: true }),
  });
  assert.deepEqual([replies.received, replies.scorable], [3, 0]);
});

test('tree graph uses its full budget on success and stops after a bad prune', async () => {
  const nodes = Object.fromEntries(['branchA', 'branchB', 'branchC', 'prune', 'childA', 'childB', 'finish']
    .map(key => [key, { title: key, prompt: key }]));
  for (const [verdict, calls, ended] of [['{"route":"branchB","reason":"best"}', 7, 'final'], ['not json', 4, 'stopped']]) {
    let made = 0;
    const graph = createExperimentGraph({ mode: 'tree', nodes }, {
      signal: new AbortController().signal, record() {},
      complete: async ({ prompt }) => {
        made += 1;
        return { content: prompt === 'prune' ? verdict : `${prompt} out`, reportedModel: 'm', truncated: false };
      },
    });
    const { result } = await graph.start('task');
    assert.equal(made, calls);
    assert.ok(result[ended]);
  }
});

test('each graph YAML displays the request limit the runtime enforces', () => {
  for (const file of readdirSync(new URL('data/experiments/', root)).filter(name => name.endsWith('.yaml'))) {
    const yaml = read(`data/experiments/${file}`);
    const mode = yaml.match(/^graph:\n(?:[ ]{2,}.*\n|\n)*?[ ]{2}mode: (\S+)/m)?.[1];
    if (!mode) continue;
    assert.equal(Number(yaml.match(/^maxRequests: (\d+)/m)?.[1]), requestLimits[mode], file);
  }
});

test('the built catalog has valid prompt samples and model budgets', {
  skip: !stagingHtml,
}, () => {
  const parsed = execFileSync('python3', ['-I', '-B', '-c', `
from html.parser import HTMLParser
import json, sys
class Catalog(HTMLParser):
    def __init__(self):
        super().__init__()
        self.specs = []
        self.experiments = {}
        self.examples = {"beer": {}, "canary": {}, "haywire": {}}
        self.kind = None
        self.current = None
        self.spec = None
        self.beer_setup = None
        self.beer_input = None
        self.beer_result = None
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "data-experiment" in attrs:
            self.current = attrs
            self.experiments[attrs["id"]] = attrs
        if tag == "textarea" and attrs.get("data-part") == "spec":
            self.spec = []
        if "data-example" in attrs:
            self.kind = attrs["data-example"]
        if tag == "textarea" and "data-example-setup" in attrs:
            self.beer_setup = []
        if tag == "pre" and "data-example-input" in attrs:
            self.beer_input = []
        if tag == "p" and "data-example-result" in attrs:
            self.beer_result = []
    def handle_data(self, data):
        if self.spec is not None:
            self.spec.append(data)
        if self.beer_setup is not None:
            self.beer_setup.append(data)
        if self.beer_input is not None:
            self.beer_input.append(data)
        if self.beer_result is not None:
            self.beer_result.append(data)
    def handle_endtag(self, tag):
        if tag == "textarea" and self.spec is not None:
            self.specs.append([self.current, json.loads("".join(self.spec))])
            self.spec = None
        if tag == "pre" and self.beer_input is not None:
            self.examples[self.kind].setdefault(self.current["id"], {})["input"] = "".join(self.beer_input)
            self.beer_input = None
        if tag == "p" and self.beer_result is not None:
            self.examples[self.kind].setdefault(self.current["id"], {})["result"] = "".join(self.beer_result)
            self.beer_result = None
        if tag == "textarea" and self.beer_setup is not None:
            self.examples[self.kind].setdefault(self.current["id"], {}).update(json.loads("".join(self.beer_setup)))
            self.beer_setup = None
catalog = Catalog()
catalog.feed(sys.stdin.read())
print(json.dumps([catalog.specs, catalog.experiments, catalog.examples["beer"], catalog.examples["canary"], catalog.examples["haywire"]]))
`], { input: readFileSync(stagingHtml, 'utf8') });
  const [specs, experiments, beer, canary, haywire] = JSON.parse(parsed);
  const labs = specs.filter(([attrs]) => attrs['data-lab'] === 'prompt');
  assert.ok(labs.length, 'the rendered catalog contains prompt experiments');
  execFileSync('python3', ['-I', 'scripts/canary-keys.py', 'check', '--rendered'], { input: parsed });
  for (const set of [beer, canary, haywire]) {
    assert.deepEqual(Object.keys(set).sort(), Object.keys(experiments).sort());
    for (const example of Object.values(set)) assert.ok(example.input.trim());
    const fact = set['change-one-fact'];
    assert.equal(prepareFactInputs(fact.input, fact.fields.baseline, fact.fields.changed).length, 2);
    assert.ok(set['minutes-have-to-add-up'].minutes > 0);
  }
  for (const [attrs, spec] of specs.filter(([attrs]) => Object.hasOwn(attrs, 'data-graph'))) {
    assert.equal(Number(attrs['data-base-calls']), requestLimits[spec.mode], attrs.id);
  }
  for (const [attrs, spec] of labs) {
    const expectedCalls = ['dependencies', 'ballot', 'canary'].includes(spec.technique) ? 3 : 2;
    assert.equal(Number(attrs['data-base-calls']), expectedCalls, attrs.id);
    const defaults = Object.fromEntries((spec.fields ?? []).map(field => [field.key, field.sample ?? '']));
    const model = spec.roles[0].defaultModel || 'test/canary-model';
    const examples = [...spec.cases, ...[['beer example', beer], ['canary', canary], ['brewery mishap', haywire]]
      .filter(([, set]) => set[attrs.id]).map(([title, set]) => ({ title, ...set[attrs.id] }))];
    for (const sample of examples) {
      const issue = validatePromptCase(spec.technique, sample.input, { ...defaults, ...sample.fields }, model, spec.answerKind);
      assert.equal(issue, null, `${attrs.id} / ${sample.title}`);
    }
  }
});

test('every bold UI label in the Manual still exists on the local page or in the browser code', {
  skip: !localHtml,
}, () => {
  const plain = text => text.replace(/<[^>]+>/g, ' ').replace(/&rsquo;|&#39;|’/g, "'").replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  const js = readdirSync(new URL('assets/js/', root)).map(file => read(`assets/js/${file}`)).join('\n');
  const page = plain(readFileSync(localHtml, 'utf8')) + plain(js);
  // A bold phrase ending in "." is emphasis, not a control; "A → B" names two places; keys are not on the page.
  const labels = [...read('docs/the-missing-manual.md').matchAll(/\*\*([^*\n]{2,60})\*\*/g)]
    .map(([, label]) => label.trim()).filter(label => !label.endsWith('.') && !/^(Ctrl|⌘)/.test(label))
    .flatMap(label => label.split(' → ')).map(label => label.replace(/:$/, ''));
  const missing = [...new Set(labels)].filter(label => !page.includes(plain(label)));
  assert.deepEqual(missing, [], 'rename the label in the Manual, or restore it in the page');
});

test('clean builds expose the right setup and distinct call-budget controls', {
  skip: !localHtml,
}, () => {
  const staging = readFileSync(stagingHtml, 'utf8');
  const local = readFileSync(localHtml, 'utf8');
  assert.match(staging, /name="robots" content="noindex"/);
  const basePath = new URL(process.env.ADIOSBOX_STAGING_URL || 'https://example.invalid/adiosbox/').pathname;
  // One fingerprinted bundle, so a deploy can't mix module versions.
  assert.match(staging, new RegExp(`<script type="module" src="${basePath}app\\.[0-9a-f]{64}\\.js"></script>`));
  assert.equal(staging.match(/<script /g).length, 1);
  assert.match(staging, /id="api-key"/);
  assert.doesNotMatch(staging, /id="saved-cases"/);
  assert.match(local, /data-local-openrouter/);
  assert.match(local, /id="draft-quick-open"/);
  assert.doesNotMatch(local, /id="api-key"/);
  assert.match(local, /aria-describedby="constraint-switch-run-budget">Run both steps/);
  assert.match(local, /aria-describedby="constraint-switch-pickup-budget" hidden>Pick up at step 2/);
});

test('the local launcher accepts the browser body and rejects a widened provider', () => {
  const body = completionBody({
    modelId: 'nvidia/nemotron-3.5-super-vl:free', prompt: 's', input: 'u', includeUsage: true,
    provider: 'openai', enforceTeachbackSchema: true,
  });
  const relay = payload => JSON.parse(execFileSync('python3', ['-I', '-B', '-c', `
import json, sys
sys.path.insert(0, ${JSON.stringify(new URL('scripts', root).pathname)})
import playground
try: print(json.dumps(playground.completion_request(json.load(sys.stdin))))
except ValueError: print('null')
`], { input: JSON.stringify(payload) }));
  const limits = JSON.parse(read('assets/limits.json'));
  assert.deepEqual(relay(body), body);
  assert.equal(relay(body).max_tokens, limits.reasoningCompletionTokens, 'a capped reasoning model gets the larger ceiling');
  const router = completionBody({ modelId: 'openrouter/free', prompt: 's', input: 'u' });
  assert.deepEqual([router.max_tokens, router.reasoning], [limits.reasoningCompletionTokens, { max_tokens: limits.reasoningTokens }], 'the free router caps reasoning');
  assert.deepEqual(relay(router), router);
  const pinned = completionBody({ modelId: 'x/y:free', prompt: 's', input: 'u', provider: 'openai' });
  assert.deepEqual([pinned.max_tokens, pinned.reasoning], [limits.completionTokens, undefined], 'a provider-pinned free model skips the cap');
  assert.equal(relay({ ...pinned, reasoning: { max_tokens: limits.reasoningTokens } }), null);
  const paid = completionBody({ modelId: 'openai/gpt-oss-20b', prompt: 's', input: 'u' });
  assert.deepEqual([paid.max_tokens, paid.reasoning], [limits.completionTokens, undefined]);
  assert.deepEqual(relay(paid), paid);
  assert.equal(relay({ ...paid, reasoning: { max_tokens: limits.reasoningTokens } }), null, 'a paid model may not send a reasoning cap');
  assert.equal(relay({ ...body, provider: { ...body.provider, allow_fallbacks: true } }), null);
  assert.equal(relay({ ...body, reasoning: { max_tokens: 99999 } }), null);
  const { provider, ...unpinned } = body;
  assert.equal(relay(unpinned), null, 'a response format needs a pinned provider');
  const streamed = completionBody({ modelId: 'openai/gpt-oss-20b', prompt: 's', input: 'u', stream: true });
  assert.deepEqual(relay(streamed), streamed, 'a streamed request passes as is');
  assert.equal(relay({ ...paid, stream: 'yes' }).stream, false, 'only a real true asks for a stream');
  const cool = completionBody({ modelId: 'openai/gpt-oss-20b', prompt: 's', input: 'u', temperature: 0 });
  assert.equal(cool.temperature, 0, 'temperature 0 is sent, not dropped as falsy');
  assert.equal('temperature' in paid, false, 'an empty Temperature leaves the provider default');
  assert.deepEqual(relay(cool), cool);
  assert.equal(relay({ ...cool, temperature: 2.5 }), null);
  assert.equal(relay({ ...cool, temperature: true }), null, 'a boolean is not a temperature');
  assert.equal(relay({ ...cool, temperature: '0.5' }), null);
  assert.equal(readTemperature({ value: ' ' }), undefined);
  assert.equal(readTemperature({ value: '0.7' }), 0.7);
  for (const value of ['-1', '2.1', 'warm']) assert.throws(() => readTemperature({ value }), CompletionError);
  assert.throws(() => readTemperature({ value: '', validity: { badInput: true } }), CompletionError,
    'text a number field cannot parse is refused, not sent as the provider default');
});

test('a streamed reply shows text as it arrives and rebuilds the whole reply for the usual checks', async () => {
  const streamOf = (text, cuts) => new ReadableStream({
    start(controller) {
      let from = 0;
      for (const to of [...cuts, text.length]) {
        controller.enqueue(new TextEncoder().encode(text.slice(from, to)));
        from = to;
      }
      controller.close();
    },
  });
  const sse = [
    ': OPENROUTER PROCESSING',
    'data: {"model":"test/a","provider":"Stub","choices":[{"delta":{"content":"Hello"}}]}',
    'data: {"choices":[{"delta":{"content":", wörld"},"finish_reason":"stop"}]}',
    'data: {"choices":[{"delta":{}}],"usage":{"total_tokens":12,"cost":0.0004}}',
    'data: [DONE]',
    'event: adiosbox-receipt\ndata: {"request":"{}","source":"OpenRouter"}',
  ].join('\n\n') + '\n\n';
  const bytes = new TextEncoder().encode(sse);
  // Cut inside an event and inside the two-byte ö, so both the event split and the decoder are exercised.
  const oe = sse.indexOf('ö');
  const stream = new ReadableStream({ start(c) { c.enqueue(bytes.slice(0, 60)); c.enqueue(bytes.slice(60, new TextEncoder().encode(sse.slice(0, oe)).length + 1)); c.enqueue(bytes.slice(new TextEncoder().encode(sse.slice(0, oe)).length + 1)); c.close(); } });
  const seen = [];
  const { text, receipt } = await readStream(stream, so => seen.push(so));
  assert.deepEqual(seen, ['Hello', 'Hello, wörld']);
  assert.deepEqual(receipt, { request: '{}', source: 'OpenRouter' });
  const result = readCompletion({ ok: true }, text, { modelId: 'test/a', includeUsage: true });
  assert.deepEqual([result.content, result.reportedModel, result.reportedProvider, result.usage.cost, result.truncated],
    ['Hello, wörld', 'test/a', 'Stub', 0.0004, false]);
  const crlf = await readStream(streamOf('data: {"choices":[{"delta":{"content":"a"},"finish_reason":"length"}]}\r\n\r\n', [10]), () => {});
  assert.equal(readCompletion({ ok: true }, crlf.text, { modelId: 'test/a' }).truncated, true, 'CRLF events and a cut-off reply');
  const failed = await readStream(streamOf('data: {"choices":[{"delta":{"content":"par"}}]}\n\ndata: {"error":{"code":502,"message":"Provider dropped"},"choices":[{"delta":{},"finish_reason":"error"}]}\n\n', []), () => {});
  assert.throws(() => readCompletion({ ok: true }, failed.text, { modelId: 'test/a' }), /completion error.*Provider dropped/s, 'a mid-stream error is the usual completion error');
  await assert.rejects(readStream(streamOf('data: {not json\n\n', []), () => {}), CompletionError);
  let thinking = 0;
  await readStream(streamOf('data: {"choices":[{"delta":{"reasoning":"hmm"}}]}\n\ndata: {"choices":[{"delta":{"content":"a"}}]}\n\ndata: {"choices":[{"delta":{"reasoning":"more"}}]}\n\n', []), () => {}, () => { thinking += 1; });
  assert.equal(thinking, 1, 'thinking is reported only before the answer text starts');
  const body = completionBody({ modelId: 'test/a', prompt: 'p', input: 'i', stream: true });
  assert.equal(body.stream, true);
  assert.equal(completionBody({ modelId: 'test/a', prompt: 'p', input: 'i' }).stream, false);
});

test('call traces redact the key, including its JSON-escaped form', () => {
  assert.deepEqual(traceBody('{"a":"sk-1","b":"k\\"q"}', 'sk-1'), { a: '[redacted]', b: 'k"q' });
  assert.deepEqual(traceBody('{"b":"k\\"q"}', 'k"q'), { b: '[redacted]' });
});

test('provider diagnostics use redacted text', () => {
  const key = 'fixture"key';
  const raw = JSON.stringify({ error: { message: `Rejected ${key}` } });
  assert.throws(() => readCompletion({ ok: false, status: 401 }, redactTraceText(raw, key), { modelId: 'test/model' }),
    error => !error.message.includes(key) && error.message.includes('[redacted]'));
});

test('free models retry transient failures; paid models and permanent errors do not', async () => {
  const run = () => new AbortController().signal;
  const flaky = failures => { let calls = 0; return { get calls() { return calls; }, attempt: async () => {
    calls += 1;
    if (calls <= failures) throw Object.assign(new Error('empty reply.'), { retryable: true });
    return 'ok';
  } }; };
  const free = flaky(2);
  assert.equal(await withFreeRetries('openrouter/free', run(), free.attempt, [0, 0]), 'ok');
  assert.equal(free.calls, 3);
  const exhausted = flaky(3);
  await assert.rejects(withFreeRetries('x/y:free', run(), exhausted.attempt, [0, 0]), /Tried 3 times/);
  const paid = flaky(1);
  await assert.rejects(withFreeRetries('openai/gpt-oss-20b', run(), paid.attempt, [0, 0]));
  assert.equal(paid.calls, 1);
  let permanent = 0;
  await assert.rejects(withFreeRetries('openrouter/free', run(), async () => {
    permanent += 1;
    throw Object.assign(new Error('bad key'), { retryable: false });
  }, [0, 0]));
  assert.equal(permanent, 1);
});

test('free retries need an explicit retryable mark and share one budget per run', async () => {
  let calls = 0;
  await assert.rejects(withFreeRetries('openrouter/free', new AbortController().signal, async () => {
    calls += 1;
    throw new SyntaxError('Unexpected token');
  }, [0, 0]));
  assert.equal(calls, 1, 'an unclassified error is terminal');

  const run = new AbortController().signal;
  calls = 0;
  const flaky = async () => {
    calls += 1;
    if (calls % 2) throw Object.assign(new Error('rate-limited.'), { retryable: true });
    return 'ok';
  };
  for (let step = 0; step < 2; step += 1) assert.equal(await withFreeRetries('openrouter/free', run, flaky, [0, 0]), 'ok');
  await assert.rejects(withFreeRetries('openrouter/free', run, flaky, [0, 0]), /already used its automatic retries/);
  assert.equal(calls, 5, 'three steps on one run send at most 3 + freeRetryLimit attempts');
  assert.equal(freeRetryLimit, 2);
});

test('a reply is classified by how the completion ended, not just its HTTP status', () => {
  const read = (body, response = { ok: true, status: 200 }) => {
    try {
      return readCompletion(response, typeof body === 'string' ? body : JSON.stringify(body), { modelId: 'm' });
    } catch (error) {
      assert.ok(error instanceof CompletionError, error.message);
      return error;
    }
  };
  const reply = (content, finish_reason, message = {}) => ({ choices: [{ message: { content, ...message }, finish_reason }] });
  const retryable = result => result instanceof CompletionError ? result.retryable : 'returned';
  assert.equal(read(reply(' answer ', 'stop')).content, 'answer');
  assert.equal(read(reply('cut', 'length')).truncated, true, 'partial text at the limit is returned and flagged');
  for (const [name, body, expected] of [
    ['filtered with text', reply('partial', 'content_filter'), false],
    ['refusal with text', reply('text', 'stop', { refusal: 'no' }), false],
    ['empty at the limit', reply('', 'length'), false],
    ['empty reply', reply('', 'stop'), true],
    ['embedded 401', { error: { code: 401, message: 'bad key' } }, false],
    ['embedded 502', { error: { code: 502 } }, true],
    ['embedded error without a code', reply('', 'error'), false],
    ['malformed JSON', '{oops', false],
  ]) assert.equal(retryable(read(body)), expected, name);
  assert.match(read(reply('partial', 'content_filter')).message, /filtered/);
  assert.equal(retryable(read('', { ok: false, status: 429 })), true);
  assert.equal(retryable(read('', { ok: false, status: 401 })), false);
  assert.match(read('', { ok: false, status: 401 }).message, /Check it or create/, 'the hosted key message');
});

test('replies render as structured markdown and stay text-only', () => {
  const blocks = parseMarkdown([
    '## Verdict', '', 'March: **120 ÷ 2,000 = 6%**.', 'April: *same* rate.', '',
    '- one', '  - nested', '- two `x_y`', '', '1. first', '2. second', '',
    '| Month | Rate |', '|---|---:|', '| March | 6% |', '',
    '> quoted', '', '```', '<script>alert(1)</script>', '```', '---', 'snake_case_name and 2 * 3 * 4',
  ].join('\n'));
  assert.deepEqual(blocks.map(block => block.type),
    ['heading', 'paragraph', 'list', 'list', 'table', 'quote', 'pre', 'hr', 'paragraph']);
  assert.deepEqual(blocks[1].children, ['March: ', { type: 'strong', children: ['120 ÷ 2,000 = 6%'] }, '.',
    { type: 'br' }, 'April: ', { type: 'em', children: ['same'] }, ' rate.']);
  assert.equal(blocks[2].items.length, 2);
  assert.equal(blocks[2].items[0].blocks[0].type, 'list', 'an indented bullet nests');
  assert.deepEqual(blocks[2].items[1].children, ['two ', { type: 'code', text: 'x_y' }]);
  assert.equal(blocks[3].ordered, true);
  assert.deepEqual(blocks[4].rows, [[['March'], ['6%']]]);
  assert.equal(blocks[6].text, '<script>alert(1)</script>', 'code stays literal text');
  assert.deepEqual(blocks[8].children, ['snake_case_name and 2 * 3 * 4'], 'no false emphasis');
  assert.deepEqual(parseInline('[docs](javascript:alert(1)) [ok](https://example.com)'),
    ['[docs](javascript:alert(1)) ', { type: 'link', href: 'https://example.com', children: ['ok'] }]);
  assert.deepEqual(parseMarkdown('Plain line one\nline two').map(block => block.type), ['paragraph']);
  const tabbed = parseMarkdown('- one\n\t- nested');
  assert.equal(tabbed[0].items[0].blocks[0].type, 'list', 'a tab-indented bullet nests without slicing the marker');
  assert.deepEqual(tabbed[0].items[0].blocks[0].items[0].children, ['nested']);
});

test('headings keep a closing-# rule and hostile long lines parse quickly', () => {
  const headings = parseMarkdown('## Verdict ##\n# C#\n### Title #not closing');
  assert.deepEqual(headings.map(block => [block.level, block.children]),
    [[2, ['Verdict']], [1, ['C#']], [3, ['Title #not closing']]]);
  const started = performance.now();
  parseMarkdown(`# a${' '.repeat(50000)}b`);
  parseMarkdown(' *x'.repeat(20000));
  parseMarkdown('**x '.repeat(15000));
  assert.ok(performance.now() - started < 1000, 'a model reply cannot freeze the page');
});

test('every experiment sits on a known shelf, and Start here picks real experiments', () => {
  const shelves = read('data/shelves.yaml');
  const keys = [...shelves.matchAll(/^  - key: (\S+)/gm)].map(match => match[1]);
  const slugs = [];
  for (const file of readdirSync(new URL('data/experiments/', root)).filter(name => name.endsWith('.yaml'))) {
    const yaml = read(`data/experiments/${file}`);
    slugs.push(yaml.match(/^slug: (\S+)/m)[1]);
    assert.ok(keys.includes(yaml.match(/^shelf: (\S+)/m)?.[1]), `${file} needs a shelf from data/shelves.yaml`);
  }
  for (const slug of shelves.match(/^startHere: \[(.*)\]/m)[1].split(', ')) assert.ok(slugs.includes(slug), slug);
});

test('layouts find sections and the line patterns each experiment uses', () => {
  const kinds = text => enrich(parseMarkdown(text), { columns: ['Action', 'Owner', 'Due'] }).map(block => block.type);
  const { pre, sections: found } = sections(parseMarkdown('Intro line.\n\n**Summary**\nOne line.\n\n**Actions**\n- a\n- b\n\n## Start here\nDo it.'));
  assert.equal(pre.length, 1);
  assert.deepEqual(found.map(section => section.label), ['Summary', 'Actions', 'Start here']);
  assert.deepEqual(found[0].blocks.map(block => block.type), ['paragraph'], 'text under a label stays in its section');
  assert.deepEqual(kinds('Supported — A says so.\nUnclear — B is silent.'), ['verdicts']);
  assert.deepEqual(kinds('**Supported —** A says so. **(C)**\n\n**Unclear —** B is silent.'), ['verdicts'], 'bold verdicts in separate paragraphs merge');
  assert.deepEqual(sections(parseMarkdown('**Supported —** A. **(C)**\n\n**Rewrite**\nB.')).sections.map(section => section.label), ['Rewrite'], 'a line with other bold text is not a label');
  assert.deepEqual(sections(parseMarkdown('Supported — A.\n\n**Defensible rewrite** — B holds.\n\n**Missing evidence:** C.')).sections.map(section => [section.label, section.blocks[0].lines[0]]),
    [['Defensible rewrite', 'B holds.'], ['Missing evidence', 'C.']], 'an inline bold label opens a section');
  const [rows] = enrich(parseMarkdown('Send it | Priya | Friday\nPost it | Lee | Monday'), { columns: ['Action', 'Owner', 'Due'] });
  assert.equal(rows.type, 'rows');
  assert.deepEqual(rows.head, ['Action', 'Owner', 'Due']);
  assert.deepEqual(kinds('Ana · Monday works.\nSam · Friday works.'), ['keyed']);
  assert.deepEqual(kinds('- Trial: two weeks.\n- Rollback: export first.'), ['keyed']);
  assert.deepEqual(kinds('Presenter: Hi.\nBoard: Why?\nPresenter: Because.'), ['dialogue']);
  assert.deepEqual(kinds('- Given a booking, when they cancel, then refund.\n- Given none, when asked, then decline.'), ['tests']);
  assert.deepEqual(kinds('Criterion: Short walk. A wins.'), ['paragraph'], 'one colon line is just prose');
  assert.deepEqual(kinds('Plain answer with no structure.'), ['paragraph'], 'unrecognized text falls back to Markdown');
  assert.equal(toneFor('First blockage'), 'warn');
  assert.equal(toneFor('First blockage', { tones: { 'First blockage': 'ask' } }), 'ask');
  assert.equal(toneFor('Start here'), 'act');
  assert.deepEqual(readFields('```json\n{"decision": "full credit"}\n```'), { decision: 'full credit' });
  assert.equal(readFields('{not json'), null);
  assert.equal(stepKind('Search decision'), 'decision');
  assert.equal(stepKind('Paused for your choice'), 'human');
  assert.equal(stepKind('Boundary examples · Check'), 'check');
  assert.equal(stepKind('Three boarding policies'), 'step');
});

test('every worked example with a section layout has the sections it names', () => {
  for (const file of readdirSync(new URL('data/experiments/', root)).filter(name => name.endsWith('.yaml'))) {
    const yaml = read(`data/experiments/${file}`);
    const layout = yaml.match(/^layout:\n((?:  .*\n)+)/m)?.[1] ?? '';
    const sample = yaml.match(/^sampleResult: \|-\n((?:  .*\n|\n)+)/m)?.[1].replace(/^  /gm, '') ?? '';
    const labels = sections(parseMarkdown(sample)).sections.map(section => section.label.toLowerCase());
    for (const [, role, label] of layout.matchAll(/^  (lead|pin|spread|checklist|takeaway|group): (.+)$/gm)) {
      assert.ok(labels.some(found => found.startsWith(label.toLowerCase())), `${file}: ${role} “${label}” is not in the sample`);
    }
    // Tone keys match inline labels anywhere in the worked text, so a renamed label silently loses its tone.
    const worked = yaml.replace(layout, '').toLowerCase();
    for (const [, label] of (layout.match(/^  tones:\n((?:    .*\n)+)/m)?.[1] ?? '').matchAll(/^    (.+?): \S+$/gm)) {
      assert.ok(worked.includes(label.toLowerCase()), `${file}: tone label “${label}” is not in the worked text`);
    }
  }
});

test('every experiment link on the NWA data page names a real experiment', () => {
  const slugs = new Set(readdirSync(new URL('data/experiments/', root)).map(name => name.replace(/\.yaml$/, '')));
  const links = [...read('static/nwa-data/viz.js').matchAll(/try: \['([^']+)'/g)].map(match => match[1]);
  assert.ok(links.length > 0, 'the page links some experiments');
  for (const slug of links) assert.ok(slugs.has(slug), `static/nwa-data/viz.js links unknown experiment ${slug}`);
});

test('a failed graph step can be picked up without rerunning finished steps', async () => {
  const nodes = Object.fromEntries(['branchA', 'branchB', 'branchC', 'prune', 'childA', 'childB', 'finish']
    .map(key => [key, { title: key, prompt: key }]));
  const seen = [];
  let failNext = 'branchB';
  const graph = createExperimentGraph({ mode: 'tree', nodes }, {
    signal: new AbortController().signal, record() {},
    complete: async ({ prompt, node }) => {
      seen.push(prompt);
      if (prompt === failNext) { failNext = failNext === 'branchB' ? 'childB' : null; throw new Error(`${node} failed`); }
      return { content: prompt === 'prune' ? '{"route":"branchB","reason":"best"}' : `${prompt} out`, reportedModel: 'm', truncated: false };
    },
  });
  await assert.rejects(graph.start('task'), /branchB failed/);
  assert.deepEqual(await graph.pickupPoint(), { title: 'branchB', role: 'branchB' });
  await assert.rejects(graph.pickUp(new AbortController().signal), /childB failed/, 'the pick-up runs the failed branch, then fails later');
  assert.equal((await graph.pickupPoint()).role, 'childB');
  const { result, paused } = await graph.pickUp(new AbortController().signal);
  assert.equal(paused, false);
  assert.ok(result.final);
  const runs = name => seen.filter(prompt => prompt === name).length;
  assert.deepEqual(['branchA', 'branchC', 'prune', 'childA', 'finish'].map(runs), [1, 1, 1, 1, 1], 'finished steps never rerun');
  assert.deepEqual([runs('branchB'), runs('childB')], [2, 2]);
  assert.equal(await graph.pickupPoint(), null, 'a finished run has nothing to pick up');
});

test('an approved checkpoint can retry the failed follow-up without repeating preparation', async () => {
  const nodes = Object.fromEntries(['prepare', 'finish'].map(key => [key, { title: key, prompt: key }]));
  const seen = [];
  const graph = createExperimentGraph({
    mode: 'checkpoint', nodes, options: [{ id: 'draft', label: 'Draft', instruction: 'Draft it' }],
  }, {
    signal: new AbortController().signal, record() {},
    complete: async ({ prompt, input }) => {
      seen.push(prompt);
      if (prompt === 'prepare') return { content: 'Assessment' };
      assert.equal(JSON.parse(input).choice, 'Draft it');
      if (seen.length === 2) throw new Error('follow-up failed');
      return { content: 'Finished' };
    },
  });
  assert.equal((await graph.start('task')).paused, true);
  assert.equal(graph.remainingCalls(), 1);
  assert.equal(await graph.pickupPoint(), null);
  await assert.rejects(graph.resume('draft'), /follow-up failed/);
  assert.equal(graph.remainingCalls(), 1);
  assert.equal((await graph.pickupPoint()).role, 'finish');
  assert.equal((await graph.pickUp(new AbortController().signal)).result.final, 'Finished');
  assert.deepEqual(seen, ['prepare', 'finish', 'finish']);
});

test('both approved chain sizes obey their displayed graph maximums', async () => {
  const specialistBrief = { role: 'Analyst', approach: 'Check facts', checks: ['Cite'] };
  for (const [mode, keys, callsPerSpecialist] of [
    ['orchestrated', ['plan', 'specialist', 'assemble'], 1],
    ['orchestrated-subgraphs', ['plan', 'shape', 'work', 'assemble'], 2],
  ]) {
    for (const size of [2, 3]) {
      const stages = ['Extract facts', 'Draft handoff', 'Check final constraints'].slice(0, size);
      const proposal = { role: 'Lead', deliverable: 'Brief', approach: 'Split work', checks: ['Grounded'], stages, question: '' };
      const nodes = Object.fromEntries(keys.map(key => [key, { title: key, prompt: key }]));
      let calls = 0;
      const graph = createExperimentGraph({ mode, nodes }, {
        signal: new AbortController().signal,
        record() {},
        async complete({ prompt }) {
          calls += 1;
          const replies = {
            plan: JSON.stringify(proposal),
            specialist: JSON.stringify({ ...specialistBrief, handoff: 'Ready' }),
            shape: JSON.stringify(specialistBrief),
            work: 'Ready',
            assemble: 'Finished',
          };
          return { content: replies[prompt] };
        },
      });
      assert.equal((await graph.start('task')).paused, true);
      assert.equal(calls, 1);
      assert.equal((await graph.resume({ ...proposal, clarification: '' })).final, 'Finished');
      assert.equal(calls, 2 + size * callsPerSpecialist);
      assert.ok(calls <= requestLimits[mode]);
      if (size === 3) assert.equal(calls, requestLimits[mode]);
    }
  }
});

test('nested specialists retain a validated role when the work call fails', async () => {
  const nodes = Object.fromEntries(['plan', 'shape', 'work', 'assemble'].map(key => [key, { title: key, prompt: key }]));
  const proposal = {
    role: 'Lead', deliverable: 'Brief', approach: 'Split work', checks: ['Grounded'],
    stages: ['Extract facts', 'Write summary'], question: '',
  };
  const brief = JSON.stringify({ role: 'Analyst', approach: 'Check facts', checks: ['Cite'] });
  const calls = [];
  let fail = true;
  const graph = createExperimentGraph({ mode: 'orchestrated-subgraphs', nodes }, {
    signal: new AbortController().signal, record() {},
    complete: async ({ prompt, node }) => {
      calls.push(`${node}:${prompt}`);
      if (prompt === 'work' && fail) {
        fail = false;
        throw new Error('work failed');
      }
      return { content: { plan: JSON.stringify(proposal), shape: brief, work: 'Handoff', assemble: 'Finished' }[prompt] };
    },
  });
  assert.equal((await graph.start('task')).paused, true);
  await assert.rejects(graph.resume(proposal), /work failed/);
  assert.equal((await graph.pickupPoint()).role, 'specialist-1');
  assert.equal((await graph.pickUp(new AbortController().signal)).result.final, 'Finished');
  assert.deepEqual(calls, [
    'plan:plan', 'specialist-1:shape', 'specialist-1:work', 'specialist-1:work',
    'specialist-2:shape', 'specialist-2:work', 'assemble:assemble',
  ]);
});

test('graph pickup lists every failed parallel role and keeps the successful branch', async () => {
  const keys = ['branchA', 'branchB', 'branchC', 'prune', 'childA', 'childB', 'finish'];
  const nodes = Object.fromEntries(keys.map(key => [key, { title: key, prompt: key }]));
  const calls = [];
  let recovering = false;
  const graph = createExperimentGraph({ mode: 'tree', nodes }, {
    signal: new AbortController().signal,
    record() {},
    async complete({ node }) {
      calls.push(node);
      if (!recovering && ['branchA', 'branchC'].includes(node)) throw new Error('Unavailable');
      return { content: node === 'prune' ? '{"route":"branchB","reason":"best"}' : node };
    },
  });
  await assert.rejects(graph.start('brief'));
  const point = await graph.pickupPoint();
  assert.deepEqual(point.steps.map(step => step.role).sort(), ['branchA', 'branchC']);
  recovering = true;
  assert.equal((await graph.pickUp(new AbortController().signal)).result.final, 'finish');
  assert.equal(calls.filter(node => node === 'branchB').length, 1);
  assert.equal(calls.filter(node => node === 'branchA').length, 2);
  assert.equal(calls.filter(node => node === 'branchC').length, 2);
});

test('claim validation retries the call that produced malformed data', async () => {
  const nodes = Object.fromEntries(['extract', 'rewrite'].map(key => [key, { title: key, prompt: key }]));
  const claims = JSON.stringify({ claims: [{ claim: 'Example', source: 'A', quote: 'Source text' }] });
  const seen = [];
  const graph = createExperimentGraph({ mode: 'evidence', nodes }, {
    signal: new AbortController().signal, record() {},
    complete: async ({ prompt }) => {
      seen.push(prompt);
      return { content: seen.length === 1 ? 'invalid' : claims };
    },
  });
  await assert.rejects(graph.start('[A] Source text'), /JSON claim list/);
  assert.equal((await graph.pickupPoint()).role, 'extract');
  const { result } = await graph.pickUp(new AbortController().signal);
  assert.equal(result.final[0].status, 'Exact quote carried through');
  assert.deepEqual(seen, ['extract', 'extract', 'rewrite']);
});

test('fork and review loops pick up at the failed step too', async () => {
  for (const [mode, names, failing, reply] of [
    ['fork', ['left', 'right', 'merge'], 'right', () => 'out'],
    ['revise', ['draft', 'review'], 'review', prompt => prompt === 'review' ? '{"route":"proceed","reason":"ok"}' : 'draft'],
  ]) {
    const nodes = Object.fromEntries(names.map(key => [key, { title: key, prompt: key }]));
    const seen = [];
    let fail = true;
    const graph = createExperimentGraph({ mode, nodes }, {
      signal: new AbortController().signal, record() {},
      complete: async ({ prompt }) => {
        seen.push(prompt);
        if (prompt === failing && fail) { fail = false; throw new Error('down'); }
        return { content: reply(prompt), reportedModel: 'm', truncated: false };
      },
    });
    await assert.rejects(graph.start('task'));
    assert.equal((await graph.pickupPoint()).role, failing, mode);
    const { result } = await graph.pickUp(new AbortController().signal);
    assert.ok(result.final, mode);
    assert.equal(seen.filter(prompt => prompt === names[0]).length, 1, `${mode}: the finished first step is kept`);
  }
});

test('orchestrated specialist validation failure reports the failed role for pick-up', async () => {
  const nodes = Object.fromEntries(['plan', 'specialist', 'assemble'].map(key => [key, { title: key, prompt: key }]));
  const proposal = {
    role: 'Lead', deliverable: 'Brief', approach: 'Split work', checks: ['Grounded'],
    stages: ['Extract facts', 'Write summary'], question: '',
  };
  const validSpecialist = JSON.stringify({ role: 'Analyst', approach: 'Check facts', checks: ['Cite'], handoff: 'Ready' });
  let badOnce = true;
  const graph = createExperimentGraph({ mode: 'orchestrated', nodes }, {
    signal: new AbortController().signal, record() {},
    complete: async ({ prompt }) => {
      if (prompt === 'plan') return { content: JSON.stringify(proposal), reportedModel: 'm', truncated: false };
      if (prompt === 'specialist' && badOnce) { badOnce = false; return { content: 'not json', reportedModel: 'm', truncated: false }; }
      return { content: prompt === 'specialist' ? validSpecialist : 'Final artifact', reportedModel: 'm', truncated: false };
    },
  });
  const { paused } = await graph.start('task');
  assert.equal(paused, true);
  await assert.rejects(graph.resume({ ...proposal, clarification: '' }), /usable handoff/);
  assert.deepEqual(await graph.pickupPoint(), { title: 'Specialist 1 · Model response', role: 'specialist-1' });
  const { result } = await graph.pickUp(new AbortController().signal);
  assert.equal(result.final, 'Final artifact');
});

test('fact-test helpers prepare pairs, grade JSON replies, and compare against saved checks', () => {
  assert.deepEqual(prepareFactInputs('Cutoff: {{fact}}.', '24 hours', '23 hours'),
    ['Cutoff: 24 hours.', 'Cutoff: 23 hours.']);
  assert.throws(() => prepareFactInputs('No marker', 'a', 'b'));
  assert.throws(() => prepareFactInputs('{{fact}}', 'same', 'same'));

  const expectations = { baseline: 'full credit', changed: 'no credit', invariant: 'Mina | R184' };
  const reply = (decision, invariant = 'Mina | R184') => ({
    content: JSON.stringify({ decision, invariant }), truncated: false,
  });
  const pass = checkFactPair(expectations, reply('Full Credit'), reply('no credit'));
  assert.deepEqual(pass.checks, [true, true, true]);
  assert.equal(pass.verdict, '3 of 3 checks passed');

  const partial = checkFactPair(expectations, reply('Full Credit'), reply('full credit', 'wrong'));
  assert.deepEqual(partial.checks, [true, false, false]);
  assert.equal(compareFactChecks(partial.checks, pass.checks), 'Improved · Changed decision, Invariant in both answers');
  assert.equal(compareFactChecks(pass.checks, partial.checks), 'Regressed · Changed decision, Invariant in both answers');
  assert.equal(compareFactChecks(pass.checks, pass.checks), 'All three check outcomes match the saved run.');

  // Spacing in the invariant is forgiven; its case is not.
  assert.deepEqual(checkFactPair(expectations, reply('full credit', ' Mina  |  R184'), reply('no credit')).checks, [true, true, true]);
  assert.deepEqual(checkFactPair(expectations, reply('full credit', 'mina | r184'), reply('no credit')).checks, [true, true, false]);

  const truncated = checkFactPair(expectations, { ...reply('full credit'), truncated: true }, reply('no credit'));
  assert.equal(truncated.verdict, 'Incomplete');
  const fields = { notes: 'a', 'fact:baseline': '1', 'fact:changed': '2', 'fact:baseline-decision': 'x', 'fact:changed-decision': 'y', 'fact:invariant': 'z' };
  assert.equal(sameFactScenario(fields, { ...fields }), true);
  assert.equal(sameFactScenario(fields, { ...fields, 'fact:changed': '3' }), false);
});

test('comparison-lab pure helpers grade stop cases, cold recall, and partial usage coverage', () => {
  const stopChecks = checkStopCases(
    { decision: { route: 'proceed' }, final: 'Draft ready.' },
    { decision: { route: 'alternate' }, final: 'What is the target deadline and owner?' },
    'deadline, owner',
  );
  assert.deepEqual(stopChecks.map(check => check.pass), [true, true, true]);

  const recall = checkRecall(
    { next: 'Send the draft to Priya', source: 'In the Q3 Notion doc', decision: 'Whether to keep the Friday slot' },
    { next: 'Priya', source: 'Notion', decision: 'Monday' },
  );
  assert.deepEqual(recall.map(item => item.pass), [true, true, false]);

  assert.equal(formatReportedUsage([]), 'No completed model responses.');
  assert.equal(
    formatReportedUsage([{ total_tokens: 100, cost: 0.00025 }, { total_tokens: 50 }]),
    '2 completed requests · tokens 150 · cost in USD $0.00025 (1 of 2 responses reported)',
  );
});

test('difference highlighting marks an insertion without shifting the lines after it', () => {
  const [left, right] = unmatched(['a', 'b', 'c', 'd'], ['a', 'new', 'b', 'c', 'd']);
  assert.deepEqual([...left], []);
  assert.deepEqual([...right], [1]);
  const [changedLeft, changedRight] = unmatched(['a', 'b', 'c'], ['a', 'x', 'c']);
  assert.deepEqual([[...changedLeft], [...changedRight]], [[1], [1]]);
  assert.deepEqual(unmatched([], ['a']).map(set => [...set]), [[], [0]]);
});

test('lab pick-up replays finished replies and resends only failed or rejected calls', async () => {
  const calls = replayCalls();
  let sent = 0;
  const ok = content => async () => { sent += 1; return { content, receipt: { id: content } }; };
  const options = step => ({ step, modelId: 'test/model', prompt: 'p', input: 'i' });
  await calls.call(options('one'), ok('first'));
  await assert.rejects(calls.call(options('two'), async () => { sent += 1; throw new Error('down'); }));
  assert.equal(calls.failed, 1);
  assert.equal(calls.kept, 1);

  calls.newAttempt();
  assert.equal((await calls.call(options('one'), ok('again'))).content, 'first', 'a finished reply is replayed');
  assert.equal((await calls.call(options('two'), ok('second'))).content, 'second');
  assert.equal(sent, 3);
  assert.equal(calls.failed, 0);

  await calls.call(options('cut'), async () => ({ content: 'partial', truncated: true }));
  assert.equal(calls.kept, 2, 'a partial reply is not kept');
  calls.forget({ id: 'second' });
  calls.forget({ id: 'second' });
  assert.equal(calls.kept, 2, 'forget matches the receipt object, not its contents');
  const { receipt } = await calls.call(options('two'), ok('unused'));
  calls.forget(receipt);
  assert.equal(calls.kept, 1, 'a reply that failed its check is sent again');
  assert.equal((await calls.call({ ...options('one'), modelId: 'test/other' }, ok('other model'))).content, 'other model');
  calls.clear();
  assert.equal(calls.kept, 0);
});

test('saved fact-test receipts are not tied to one experiment slug', () => {
  const record = {
    id: '11111111-1111-4111-8111-111111111111', experiment: 'another-fact-test', savedAt: 1, name: 'Case',
    expected: '', model: 'openrouter/free', revision: 'r', graphRevision: '', fields: { notes: 'x' }, receipt: [true, false, true],
  };
  assert.deepEqual(cleanCase(record).receipt, [true, false, true]);
  assert.throws(() => cleanCase({ ...record, receipt: [true, false] }), /fact-test checks/);
});

test('stop reasons compare by identity and read as their message', () => {
  assert.equal(String(timeoutReason), 'OpenRouter took too long.');
  assert.equal(`${keyClearedReason}`, 'Run canceled because the key was cleared.');
  const controller = new AbortController();
  controller.abort(timeoutReason);
  assert.equal(controller.signal.reason, timeoutReason);
  assert.notEqual(controller.signal.reason, 'OpenRouter took too long.');
});

test('the launcher, browser, and graph runtime read the same limits file', () => {
  const limits = JSON.parse(read('assets/limits.json'));
  assert.deepEqual(requestLimits, limits.graphCalls);
  assert.equal(completionBody({ modelId: 'test/paid', prompt: 'p', input: 'i' }).max_tokens, limits.completionTokens);
  const launcher = JSON.parse(execFileSync('python3', ['-I', '-B', '-c', `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location('playground', 'scripts/playground.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
print(json.dumps([module.MAX_REQUEST, module.COMPLETION_TOKEN_LIMIT, sorted(module.REASONING_CAPPED)]))
`], { cwd: new URL('.', root) }));
  assert.deepEqual(launcher, [limits.requestBytes, limits.completionTokens, [...limits.reasoningCappedModels].sort()]);
});

test('the run log lists runs newest first and exports a spreadsheet-safe CSV', () => {
  const rows = logRows([
    { runId: '1', experiment: 'a-tuesday-in-2036', startedAt: '2026-12-01T10:00:00Z', state: 'finished',
      calls: 1, tokens: 900, tokensReported: 1, cost: 0.0012, costReported: 1, ms: 4200, models: ['test/a'], temperatures: [0] },
    { runId: '2', experiment: 'canary-say-unknown', startedAt: '2026-12-02T10:00:00Z', state: 'finished',
      calls: 3, tokens: 0, tokensReported: 0, cost: 0, costReported: 0, ms: 9000, models: ['=HYPERLINK("x")', 'test/b'],
      outcome: { runs: [{ verdict: { result: 'pass' } }, { verdict: { result: 'pass' } }, { verdict: { result: 'fail' } }],
        rates: { 'test/b': { 'Right decision': { pass: 2, runs: 3, unscored: 0 }, 'Names the gap': { pass: 0, runs: 0, unscored: 0 } } } } },
  ], new Map([['a-tuesday-in-2036', 'A Tuesday in 2036']]));
  assert.deepEqual(rows.map(row => row.slug), ['canary-say-unknown', 'a-tuesday-in-2036']);
  assert.equal(rows[0].outcome, 'finished · pass · fail');
  assert.equal(rows[0].cost, null, 'an unreported cost stays unknown, not $0');
  assert.equal(rows[1].experiment, 'A Tuesday in 2036');
  assert.deepEqual(rows.map(row => row.temperature), ['', '0'], 'an older summary without temperatures stays unknown');
  const [header, first, second] = logCsv(rows).trimEnd().split('\r\n');
  assert.equal(header, 'started,experiment,slug,models,temperature,calls,tokens,cost_usd,call_seconds,outcome');
  assert.match(first, /,"'=HYPERLINK\(""x""\), test\/b",,3,,,9\.0,/, 'a formula is neutralized and quoted');
  assert.match(second, /,0,1,900,0\.001200,4\.2,finished$/);
  const checkLines = checksCsv(rows).trimEnd().split('\r\n');
  assert.equal(checkLines.length, 3, 'one row per model and check; runs without rates add none');
  assert.equal(checkLines[1], '2026-12-02T10:00:00Z,canary-say-unknown,canary-say-unknown,test/b,Right decision,2,3,0,21–94%');
  assert.match(checkLines[2], /,Names the gap,0,0,0,$/);
});

test('compared runs line up step by step under each step title', () => {
  assert.equal(comparableText([{ title: 'Route', text: 'refund' }, { text: 'Done' }]), '#### Route\n\nrefund\n\n#### Output\n\nDone');
  assert.equal(comparableText([]), '');
});

test('a CSV or JSON Lines case set becomes cases over the current setup, and bad files say why', () => {
  assert.deepEqual(parseCsv('\uFEFFname,notes\r\n"Late, again","said ""soon""\nthen left"\n\n,x'),
    [['name', 'notes'], ['Late, again', 'said "soon"\nthen left'], ['', 'x']]);
  assert.throws(() => parseCsv('name\n"open'), /never closes/);
  const rows = readCaseSet('name,notes,expected\nOne,first,Names a cause\nTwo,second,', 'set.csv');
  assert.deepEqual(rows[1], { name: 'Two', notes: 'second', expected: '' });
  assert.deepEqual(readCaseSet('{"notes":"a"}\n\n{"notes":"b"}\n', 'set.jsonl').map(row => row.notes), ['a', 'b']);
  assert.throws(() => readCaseSet('[1]', 'set.jsonl'), /Line 1 is not a JSON object/);
  assert.throws(() => readCaseSet('name\n', 'set.csv'), /no cases/);
  assert.throws(() => readCaseSet('a,a\n1,2', 'set.csv'), /same name/);
  const setup = { model: 'test/a', fields: { notes: 'current notes', instructions: 'prompt', 'fact:expected': 'yes' } };
  assert.deepEqual(caseFromRow({ notes: 'new notes', expected: 'Says no', 'fact:expected': 'no' }, setup, 0),
    { name: 'Imported case 1', expected: 'Says no', model: 'test/a', fields: { notes: 'new notes', instructions: 'prompt', 'fact:expected': 'no' } },
    'name, expected, and model are case details; a field may be named with its fact: prefix');
  assert.equal(caseFromRow({ instructions: 'v2' }, setup, 1).fields.notes, 'current notes', 'a missing column keeps the current value');
  assert.equal(caseFromRow({ notes: 'a\r\nb' }, setup, 3).fields.notes, 'a\nb', 'Windows line breaks match what a textarea holds');
  assert.throws(() => caseFromRow({ constructor: 'x' }, setup, 4), /does not use: "constructor"/, 'an inherited name is still unknown');
  assert.deepEqual(readCaseSet('\uFEFF{"notes":"a"}', 'set.jsonl'), [{ notes: 'a' }], 'a byte-order mark is skipped');
  assert.deepEqual(readCaseSet('name,notes,\nOne,first,\nTwo', 'set.csv'), [{ name: 'One', notes: 'first' }, { name: 'Two' }],
    'an empty trailing header column is dropped, and a short row leaves its missing columns out');
  assert.throws(() => caseFromRow({ input: 'x' }, setup, 2), /Case 3 has a column this workbench does not use: "input"\. Use name, expected, model, notes, instructions, fact:expected\./);
});

test('download file names use the local date, not the UTC one', () => {
  assert.equal(localDay(new Date(2026, 11, 15, 23, 59)), '2026-12-15');
  assert.equal(localDay(new Date(2027, 0, 5, 0, 1)), '2027-01-05');
});

test('the rerun report puts each expected behavior beside its output and fences replies safely', () => {
  const report = rerunReport({ title: 'Rough notes', slug: 'rough-notes', model: 'test/a', date: '2026-12-15T06:00:00Z', total: 3,
    results: [
      { name: 'Short notes', expected: 'Names the owner', state: 'finished', temperature: '0', cost: '1 call, $0.0010',
        outputs: [{ title: 'Result', text: 'Owner: Sam\n```\nnot a fence' }] },
      { name: 'No key', expected: '', state: 'not run', note: 'Enter your OpenRouter key.' },
    ] });
  assert.match(report, /^# Rerun: Rough notes$/m);
  assert.match(report, /- Cases: 2 of 3 run/);
  assert.match(report, /\*\*Expected:\*\* Names the owner\n\n\*\*Outcome:\*\* finished · temperature 0 · 1 call, \$0\.0010/);
  assert.match(report, /````text\nOwner: Sam\n```\nnot a fence\n````/, 'a reply with a fence gets a longer one');
  assert.match(report, /\*\*Expected:\*\* \(none written\)\n\n\*\*Outcome:\*\* not run · Enter your OpenRouter key\./);
});

test('the experiment schema doc lists every graph mode with the budget the runtime enforces', () => {
  const doc = readFileSync(new URL('docs/experiment-schema.md', root), 'utf8');
  const rows = new Map([...doc.matchAll(/^\| `([a-z-]+)` \| (\d+) \|/gm)].map(([, mode, calls]) => [mode, Number(calls)]));
  const { graphCalls } = JSON.parse(readFileSync(new URL('assets/limits.json', root), 'utf8'));
  assert.deepEqual(Object.fromEntries(rows), graphCalls);
});

test('the launcher daily call guard refuses past its limit, resets each day, and 0 turns it off', () => {
  const result = JSON.parse(execFileSync('python3', ['-I', '-B', '-c', `
import json, sys
from datetime import date
sys.path.insert(0, ${JSON.stringify(new URL('scripts', root).pathname)})
import playground
day, next_day = date(2026, 12, 15), date(2026, 12, 16)
out = [playground.take_call(2, day) for _ in range(3)] + [playground.take_call(2, next_day)]
out += [all(playground.take_call(0, next_day) for _ in range(5))]
print(json.dumps(out))
`]).toString());
  assert.deepEqual(result, [true, true, false, true, true]);
});

test('the launcher keeps deletion markers a browser forgot, refuses malformed ones, and drops old ones', () => {
  const result = JSON.parse(execFileSync('python3', ['-I', '-B', '-c', `
import json, sys, tempfile, time
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(new URL('scripts', root).pathname)})
import playground
data = Path(tempfile.mkdtemp())
now = int(time.time() * 1000)
base = {'format': 'adiosbox-cases', 'schemaVersion': 1, 'cases': [], 'draft': None}
a, b = 'a' * 36, 'b' * 36
playground.save_cases(data, {**base, 'deleted': [{'id': a, 'deletedAt': now}, {'id': b, 'deletedAt': 1}]}, 'sk-fake-test-key')
out = {'first': playground.load_cases(data)['deleted']}
playground.save_cases(data, base, 'sk-fake-test-key')
out['kept'] = [m['id'] for m in playground.load_cases(data)['deleted']]
try:
    playground.save_cases(data, {**base, 'deleted': [{'id': '../x', 'deletedAt': now}]}, 'sk-fake-test-key')
    out['malformed'] = 'accepted'
except ValueError:
    out['malformed'] = 'refused'
print(json.dumps(out))
`]).toString());
  assert.equal(result.first.length, 1, 'a marker older than 30 days is not stored');
  assert.deepEqual(result.kept, ['a'.repeat(36)], 'a save without markers keeps the ones already on disk');
  assert.equal(result.malformed, 'refused');
  assert.match(logCsv([{ when: '', experiment: '\tcmd', slug: 'x', models: '', calls: 0, tokens: null, cost: null, seconds: null, outcome: '' }]),
    /,'\tcmd,/, 'a leading tab is neutralized too');
});
