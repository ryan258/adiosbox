# Adiosbox project review — 2026-12-15

> **Point-in-time snapshot** at `c8c2597` on `main`. The fixes recorded below were committed in `bb08fa0`..`448250e`; see [the evening review and roadmap](project-review-2026-12-15-pro-roadmap.md) for current open items.

Reviewed at `c8c2597` on `main` (clean tree at start). This review follows [the 2026-12-13 review](project-review-2026-12-13.md), whose Burst 1 (corrections) and Burst 2 (durable saves, cost display, repeat matrix, canary history) are done. It covers the work since then, mainly predict-run-reveal and disk mirroring, and lists what is left.

**Gate:** `npm run check` passed 51/51 at the start and 57/57 after tonight's work. All changes are uncommitted in the working tree; nothing was staged, committed, pushed, or deployed.

Legend: **P0** fix now · **P1** fix soon · **P2** enhancement · **P3** when touching the area. **Done** = fixed in tonight's working tree. Size: S < 1 h, M = half day, L = 1–3 days.

---

## 1. Zero to hero, in one page

Adiosbox is a single Hugo page holding **103 prompt and agent experiments on 15 shelves**. Each experiment ("workbench") explains itself with a written sample and three companion cases (Beer example, Canary, Brewery mishap), so you can learn from it without a key. You run it locally through a Python launcher that holds the key, or on a hosted copy with your own key kept in page memory.

| Layer | Files | Job |
| --- | --- | --- |
| Catalog data | `data/experiments/*.yaml`, `data/shelves.yaml`, `data/*_examples.yaml`, `data/plays.json` | Experiments, shelves, companion cases, prediction cards |
| Build-time contract | `layouts/_partials/validate-catalog.html`, `graph-contract.html`, `play-contract.html`, `assets/limits.json` | Fails the build on a missing field, wrong budget, bad blurb count, or unknown shelf |
| Page | `layouts/home.html` + 20 partials, `static/styles.css` | One static page, ≈2.0 MB HTML (≈290 KB gzipped) |
| Browser runtime | `assets/js/app.js` + 16 modules → one fingerprinted bundle (≈125 KB, 44 KB gz) | Workbench setup, completions, pick-up, exports, cases, predictions |
| Graph runtime | `assets/graph-runtime.js` + LangGraph → lazy bundle (≈356 KB gz) | Ten graph modes with fixed call budgets |
| Local launcher | `scripts/playground.py` (stdlib only) | Builds into a temp folder, serves loopback, relays to OpenRouter, mirrors cases, logs runs |
| Gate | `scripts/check.sh`, `tests/*.test.mjs`, `scripts/canary-keys.py`, `.github/workflows/verify.yml` | Strict staging and local builds, canary keys from code, 53 Node tests |

**Workbench mix:** 58 graph (revise 15, fork 11, route 10, checkpoint 8, tree 6, orchestrated 4, ledger 2, adaptive 1, subgraphs 1), 16 labs (10 prompt-technique labs, plus blind, cold, cost, evidence, repair, stop), 19 single prompts, 8 chains, 1 comparison, 1 fact test.

**Shelf sizes:** nwa 16 · future, plan, trial 10 · handoff 9 · business, retail, painpoints, tide 6 · reality, canaries 5 · check, puzzles 4 · explain, team 3.

**What is already excellent (keep it):** text-node-only rendering with a strict CSP, key redaction everywhere, honest call budgets checked at build time, pick-up that replays finished calls, canary keys computed by code, and a build that refuses an inconsistent catalog. Measured tonight: content arithmetic held in 26 sample traces, 18 companion examples, and every keyed prediction with numbers. No duplicate IDs, unnamed controls, or broken label references in the built page. No horizontal overflow at 375 px. Desktop DOM ready in ≈80 ms with no long tasks.

---

## 2. Fixed tonight (in the working tree)

### Bugs

| # | Severity | Where | Problem | Fix |
| --- | --- | --- | --- | --- |
| F1 | **P0** | `assets/js/predict.js` `refresh`/`render` | One keystroke after a run hid the live result (`awaiting-prediction`) and wiped the paid response from state and the draft. With custom input, only another paid run could bring it back. Reproduced in the browser. | An edit keeps the response as reference ("Response for an earlier setup"), and a panel that has run never hides its output again. Verified in the browser. |
| F2 | **P0** | `layouts/home.html` | `styles.css` was not fingerprinted. After any deploy, a cached stylesheet paired with new markup; the Predict block rendered unstyled in testing. | Hugo mounts `static/styles.css` as an asset and links a minified, fingerprinted copy (`hugo.toml`). Dev-server edits still hot-rebuild. |
| F3 | **P0** | `assets/js/cases.js`, `scripts/playground.py` | Two browsers on one launcher (Chrome plus a private window) overwrote each other's `cases.json`; the last save won and the other browser's cases were lost. | `GET` returns a content revision; a `PUT` from an older read gets 409; the browser merges the disk copy (newer `savedAt` wins) and retries once. Tested. |
| F4 | P1 | `scripts/playground.py` `complete` | The launcher's 50 s socket timeout applied per read, not per call, and was shorter than reasoning replies. A slow trickle could outlast the browser; long replies were cut while OpenRouter still billed them. | One shared `callSeconds` (120) in `limits.json`. The browser uses it; the launcher enforces a whole-call deadline 5 s sooner. Tested against whole, chunked, error, and trickling fakes. A first version broke every reply; the new test catches that. |
| F5 | P1 | `scripts/playground.py` | Any site could frame the local launcher and trick a click into a paid run (the meta CSP cannot block framing). | Every response sends `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`. |
| F6 | P1 | `scripts/playground.py` | A torn run-log line (Ctrl+C mid-append) glued the next run onto it, hiding both from **Run history**. | Appends end an unterminated line first. Tested. |
| F7 | P1 | `scripts/playground.py`, `assets/js/store.js` | A damaged `cases.json` reported "invalid or holds a key"; backups could be half-written and grew forever; the data folder could be created `0755`; temp files used a fixed name. | Clear "unreadable, restore from backups/…" error shown in the browser; atomic backups, newest 30 kept; folder forced to `0700`; `mkstemp` temp files. |
| F8 | P1 | `assets/js/cases.js` | A disk draft that failed validation switched off disk saves for every case. Cases the browser could not read were silently dropped from the disk mirror. | The draft restore has its own error note; the mirror refuses to save while any stored case is unreadable, and says so. |
| F9 | P1 | `assets/js/predict.js`, `run-state.js` | A run that ended before any call (canceled while the graph module loaded, request refused locally) left the prediction "pending" forever and later reported an "interrupted run". | `setRunActivity` also sends `run-idle` on every settle; the prediction clears pending on it. |
| F10 | P1 | `assets/js/predict.js` | "Challenge this answer" showed while a graph was paused at approval, then refused the click. | Hidden while the workbench is busy, refreshed when the approval is used. |
| F11 | P1 | `assets/js/predict.js` | A big repeat matrix pushed prediction progress past `cleanProgress`'s size limit, which blocked saving the case's inputs too. | Responses over 300k characters are trimmed for saving, with a note; the run log keeps the full text. |
| F12 | P2 | `assets/js/predict.js` | Loading a twist or returning to the previous case changed the input without a screen-reader announcement. | Announced in the prediction's status line. |
| F13 | P1 | `assets/js/app.js` | One workbench that threw during setup stopped every later workbench from starting. | Each setup is isolated; a failed one says so and disables its run buttons. |

### Content

| # | Where | Wrong → right |
| --- | --- | --- |
| C1 | `the-curb-pileup.yaml:48` | An unquoted ` #102` started a YAML comment and cut the first trace step off mid-sentence. → Block scalar; renders in full. |
| C2 | `will-the-slow-months-sink-us.yaml:53,55` | "Setting aside $7,300 of that $9,700 by the end of October carries the truck to April." October actually ends at $4,700 (the first $5,000 repays the spring hole), so next winter bottoms at −$2,600. The reviewer accepted it. → Corrected draft and review. |
| C3 | `data/plays.json` (worth-the-drive) | The reason said only incremental travel counts, but its keyed answer charges the whole trip. → Reason now matches the key. |
| C4 | `docs/eli5-handbook.md:7,37` | "press **Run**" (no such button) → the real button names. |
| C5 | `docs/the-missing-manual.md:229` | "**E · Custom**" → "**E** (Custom)", as rendered. |
| C6 | `the-pricing-desk.yaml:41` | "Selling 20 more pairs fills the oven" is 80 loaves in a 60-loaf oven, and the reviewer never caught it. → 10 pairs. |
| C7 | `beer_examples.yaml` your-agent-meets-their-agent | The seller accepted $495 with a $60 tank, below its own $510 floor. → Tank is $40 (floor $490). |
| C8 | `beer_examples.yaml` which-saturday-plan-wins | Said the band leaves "no staff" for the release; 3 − 1 = 2 staff fit. → Budget is the blocker, staff fits. |
| C9 | `beer_examples.yaml` choose-what-to-protect | "Priority to first-timers" seated 12 of 14 in 16 seats. → Seat all 14, last two to returning guests. |
| C10 | `beer_examples.yaml`, `haywire_examples.yaml` speak-an-app-into-existence | Two tests (and four edge cases) where the prompt requires three. → Three each. |
| C11 | `haywire_examples.yaml` the-house-that-listens | Set "the lights" though no listed device controls lights, against the prompt's own rule. → Moved to Won't do. |
| C12 | `canary_examples.yaml` the-museum-of-the-missing-hour | "Fifty-five minutes before the change" (01:55→02:00 is five). |
| C13 | `canary_examples.yaml`, `plays.json` the-pre-visit-brief | Title and focus said "Tuesday"; the input says "in two weeks". |
| C14 | `plays.json` rule-under-pressure | Beer and canary focus labels described different cases than the ones shipped. |
| C15 | `plays.json` bury-the-deciding-fact | Offered "Beginning", a placement the lab never runs. → Middle / End / Both alike. |

Found by a second full arithmetic audit of all 103 experiments, their companion cases, and prediction cards; each finding was rechecked before fixing. Every worked answer and answer key otherwise recomputed clean, and `canary-keys.py check` matches.

### Enhancements

| # | What | Why it matters to a professional |
| --- | --- | --- |
| N1 | Keyboard shortcuts: `/` search, `[` `]` step through experiments in shelf order, ⌘/Ctrl+Enter runs the form you are in. A visible hint under search. | Fewer pointer trips; matches the operating intent (short commands, low typing). |
| N2 | Numbered shelf jump chips under the search. | 15 shelves is a long scroll, especially on a phone. |
| N3 | 95% Wilson ranges in the **Pass rates** table (`5/5 (57–100%)`), with a one-line explanation. | Five passes in five runs does not mean "reliable"; the range says what the runs can actually rule out. |
| N4 | Run and paired exports open with a **Setup** section: input, prompts, answer-key fields, and cost. | An exported file now reproduces on its own, for notes, reviews, or a client. |
| N5 | `npm run open` (launcher plus browser), Hugo check, port claimed before the build, clear startup errors, clean exit on terminal close. README troubleshooting table. | Recover from a failed start in seconds instead of reading a traceback. |
| N6 | Open Graph tags. | Share links preview with a title and description. |

### Landed after the first write-up

| # | Was | What landed |
| --- | --- | --- |
| O1 | Resume under changed models | A paused approval stores each role's requested model (`checkpoint.roles`, validated in `cleanProgress`, tested). Resuming after a model change is refused with the models it needs. Older saves without `roles` resume as before. |
| O4 | Approval lost on a failed start | A run that ends with no reply gives the saved approval back. The blind pair is still cleared at start, on purpose: restoring it would desync the blind lab's own screen. |
| O6 | `assert` under `python -O` | `canary-keys.py` refuses to run under `-O` (one guard instead of rewriting 20 checks). |
| E2 + E4 (part) | Run log panel, CSV | **Run log** under Saved cases (launcher only): every run across experiments, newest first, filter by experiment, model, or outcome; totals for calls and reported cost (unreported cost stays "—", never $0); **Download shown runs as CSV** with formula-injection escaping, and **Download pass rates as CSV** (one row per run, model, and check, with the 95% range). The launcher's `/api/store/runs` now lists all experiments when none is named. Tested and checked in a browser against a seeded log. |
| E9 | Repeated control names | Each step's **More** menu and each **Raw text** toggle carries its step or result title as hidden text ("More for “Buyer agent’s offer”"). Zero duplicate visible names across all 103 workbenches, measured with results exposed. |
| E13 | Schema reference | [experiment-schema.md](experiment-schema.md), linked from the README. |
| O3 | Moving action tags | Every action is pinned to the commit its tag pointed to tonight (same code, verified through the GitHub API), with the version in a comment. Dependabot was not added: once pushed it opens pull requests on its own, which is your call. |
| R1–R9 | Independent review of tonight's code | A fresh reviewer read the diff and found eight defects, all fixed and rechecked: (1) **Rerun** could replace unsaved input without asking; it now refuses until you save. (2) Its confirmation ignored a prompt lab's repeat and extra-model settings; the count and the time limit now include them (verified: 2 base × 4 repeats = 8). (3) The run log capped all experiments at 500 runs; now 5,000, and the panel says "most recent" when it is cut. (4) Delete could fail on a full browser; it erases first. (5) A browser that lost its markers (full storage, an old tab) could wipe them from disk; the launcher now validates each marker and merges with the file's own. (6) A resumed approval whose next call failed was deleted anyway; it stays unless a reply arrived. (7) `--watch` stopped Hugo after its folder was removed; it stops first, and is killed if it hangs. (8) The CSV guard now covers a leading tab or carriage return. Plus (9), found while verifying: the launcher let the browser cache `index.html`, so a rebuilt or restarted site could show a stale page; it now sends `Cache-Control: no-cache`. |
| R10–R14 | Second review | A second fresh review of the fixes found: (10) **Rerun** counted 1 call for chains and fact tests, which make 2; (11) on an A/B comparison it ran only arm A, so it now runs both and reports both (verified); (12) a case's saved role-model overrides could make the report name the wrong model, so they are cleared and the confirmation says so; (13) a delete that failed halfway left the picker stale; (14) the run log said "most recent" at exactly 5,000 runs. All fixed. |
| E2+ | Read a past run | **View** on a Run log row shows that run's saved outputs (a new read-only `GET /api/store/runs?run=<id>`, which takes the newest line for a picked-up run and refuses a malformed id; tested). The one-call filter landed too: **One call or less** in **Type** lists the 20 experiments that cost 0 or 1 calls. |
| C16–C40 | Worked answers that broke their own prompt | A format audit compared every worked answer with its prompt's hard rules (counts, required parts, one-sentence reasons, quotes, labels). Fixed in 26 experiment files and both companion files. Highlights: the negotiation draft sent to the seller's agent named the buyer's $2,000 limit, which the prompt forbids; five route reasons ran to 2–4 sentences, which the trace records verbatim; the agent-cost sample now gives one break-even value (6.9 minutes of review, checked); drafts that must quote a rule now quote it word for word; checks carry their Pass verdicts; tripwires name an owner. Word limits were already respected everywhere. The bold-label style question is open as E19. |
| P1 | Raw Markdown in the prediction panel | **Written solution**, the saved response, and the review under **Reveal & investigate** showed raw `**labels**` and pipes in a `<pre>`. They now render like any result, in the experiment's own layout, with a named **Raw text** toggle for the exact words. A sweep of all 103 panels finds no leftover Markdown markers and no duplicate control names. |
| T1 | A gate run that hung | One `npm run check` hung in `node --test` for 5 minutes and never recurred in 10 reruns. The gate now fails a stuck test after 2 minutes (`--test-timeout`), and every Python helper the tests spawn is capped at 60 s, so a hang names its test instead of stalling. |
| E5 | Rerun saved cases | **Rerun this experiment’s cases** in Saved cases runs every saved case of one experiment on the Setup model, after a confirmation that states the case count and base-call ceiling, then downloads a Markdown report (expected beside outputs, outcome, cost). Stop after any case; refusals are reported with their reason; approval graphs, blind, and cold labs are excluded. Verified in the browser with stubbed completions (prompt and graph workbenches, refusal path); no paid calls. |
| O5 | Deleted cases came back | Deleting a case records `{id, deletedAt}` in the browser and in `cases.json` (kept 30 days). A restore drops any case saved before its deletion, in either browser; a later save wins; an import re-stamps a deleted case so it stays. Marker writes tolerate a full browser. Tested. |
| E8 | Port override | `ADIOSBOX_PORT` (1024–65535, rejected clearly otherwise). |
| E7 | Launcher watch | `npm run dev` (`--open --watch`) keeps a `hugo --watch` build running into the launcher's folder and stops it on exit. Checked: an edit rebuilt in about 70 ms. |
| E6 (part) | Catalog filters | A **Type** select beside search (single prompt, chain, A vs. B, change one fact, graph, lab, scored against a key) that combines with the search text, plus **One call or less** (20 experiments) for a cheap first run. Every card already shows its call budget, so a finer budget filter was left out. |
| E16 (part) | a-tuesday-in-2036 uncheckable | Each "agents handle" bullet names the kind of tool that does an early version today, and the prompt asks for the same. |

---

## 3. Still open: corrections

| # | Pri | Where | Problem | Proposed fix | Size |
| --- | --- | --- | --- | --- | --- |
| O1 | Done | `assets/js/app.js` `resume-approval`, `play-state.js` `cleanProgress` | Resuming a saved approval after changing the main or role model replays the preparation under the old model and runs the rest on the new one. The record mixes models silently. | Store the requested role models in the checkpoint and refuse the resume with a clear message when they differ. Needs a `cleanProgress` schema field, which impact analysis rates **CRITICAL**, so do it with its own test. | S |
| O2 | P1 | `scripts/build-pages.sh` | Cloudflare builds without running the gate, so it can publish a commit CI rejected. | Run `npm run check` in the build, or gate Pages on the Verify workflow (branch protection). | S |
| O3 | Done | `.github/workflows/*.yml` | Actions are pinned to moving tags, including in the job that can write Pages. | Pin to commit SHAs (Dependabot can keep them current). | S |
| O4 | Done | `play-start` in `predict.js` | Starting a run deletes a saved blind state and approval checkpoint before the run proves it will reach a reply; a run that fails to start loses them. | Delete them on the first `play-reply` instead. | S |
| O5 | Done | Deleted cases | With two browsers, a case deleted in one comes back from the other. | Deletion markers (`{id, deletedAt}`) kept 30 days. Documented for now. | M |
| O6 | Done | `scripts/canary-keys.py` | `check` relies on `assert`, which `python -O` disables. | Raise explicitly. | S |
| O7 | P3 | `docs/copy-paste-examples.md:1382` | "Dates are mostly from 2026" goes stale on January 1; its month table needs 2027 dates. | Refresh in January, or replace dates with "check the current calendar". | S |

---

## 4. Enhancements: toward an exceptional professional tool

The theme stays **evidence you can trust, keep, and reproduce**, local-first and single-user. Ordered by leverage.

### Tier 1 — evaluation quality

| # | Enhancement | Proposal | Size |
| --- | --- | --- | --- |
| E1 | **Streaming replies** | Long reasoning replies now get 120 s, but the screen stays blank until they land. Stream single-prompt and lab calls (SSE through the launcher, text nodes appended inside `aria-busy`); keep graph steps non-streaming because they parse JSON. | M |
| E2 | **Cross-run comparison view** (done: Run log) | The run log (`runs/index.jsonl`) holds every run's summary. A local **Run log** panel (filter by experiment, model, date; cost and pass totals; open the full record) turns the log into a working notebook. Read-only, stdlib endpoint already exists for one experiment. | M |
| E3 | **Model matrix beyond the prompt labs** | Repeat-and-compare is limited to the ten prompt-technique labs. Graph and single-prompt workbenches would benefit from "run this 3× on these 2 models" with a side-by-side record, sharing the same budget caps. | L |
| E4 | **Eval export (CSV/JSONL)** (done) | The run log exports runs and per-check pass rates as CSV; the full records are already JSONL in `runs/`. A CSV/JSONL download (model, case, check, pass, run, cost) feeds a spreadsheet or notebook directly. | S |
| E5 | **Pinned evaluation sets** (done: Rerun) | Let a saved case be marked "regression": a one-click "rerun all regression cases on model X" produces a dated report. This is what professionals do when a model version changes. | M |

### Tier 2 — speed and ergonomics

| # | Enhancement | Proposal | Size |
| --- | --- | --- | --- |
| E6 | Filters (type done) | Chips for workbench type, call budget ("1 call", "≤ 4", "graph"), and "has answer key", next to the search. | S |
| E7 | Launcher `--watch` (done: `npm run dev`) | Rebuild into the temp folder on file changes so authors don't restart. | S |
| E8 | Port override (done) | `ADIOSBOX_PORT` (note: a new origin means a new browser storage; cases return from disk). | S |
| E9 | Voice Control names (done) | Several actions repeat the same visible name per panel ("Copy", "More"). Give each a unique accessible name. | S |

### Tier 3 — architecture and performance (when touching the area)

| # | Enhancement | Proposal | Size |
| --- | --- | --- | --- |
| E10 | Lazy panels | 21k elements and 2.0 MB HTML at boot. Measured fine on desktop (≈80 ms), so only do this if phones feel slow: render each workbench from a `<template>` on first open. | M |
| E11 | Split `app.js` | 1,160 lines, five jobs. Split into `openrouter.js`, `prompt-workbench.js`, `graph-workbench.js`, `catalog.js` the next time it changes. | M |
| E12 | One pick-up mechanism | Converge prompt pick-up onto `replayCalls`; leave graph checkpoints LangGraph-native. | M |
| E13 | Experiment schema reference (done) | `docs/experiment-schema.md`: one table per workbench type (field, required, validator rule, example). The validator is the only source today. | M |

### Tier 4 — content

| # | Enhancement | Proposal |
| --- | --- | --- |
| E14 | Rebalance shelves | nwa has 16; explain and team have 3 each, and explain is a Start Here shelf. Grow the technique shelves first: they are what professionals come for. |
| E15 | Merge near-duplicates | the-text-that-says-you-owe ≈ the-rental-thats-too-good (same route shape); the-doors-open-crunch ≈ minutes-have-to-add-up (same ledger); langgraph-shapeshifting-chain ≈ shapeshifting-orchestrator (8 calls vs 5 for the same workflow). Cross-link as a technique family or cut one of each. |
| E16 | Weak samples | a-tuesday-in-2036 has nothing checkable; ~~worth-the-drive shows only the clear-win route~~: wrong, its beer case shows “Only if one thing holds” and its mishap case “Stay home”; all four sets of arithmetic recheck. |
| E17 | Recheck dated facts | `agent-companies-reality.md` promised a quarterly recheck (next ≈ Feb 2027): METR doubling time, McKinsey exhibit, TheAgentCompany best model (likely superseded), CRMArena-Pro, Vending-Bench 2, Project Vend. Census figures mix estimate vintages. Model IDs in `limits.json` and `can-the-graph-read-the-reply.yaml` can disappear (all four were live in OpenRouter's public model list on 2026-12-14; the picker loads the rest live). Node 22 reaches end of life in April 2027. |
| E18 | "Canary" means two things | The canaries shelf and the per-experiment companion case. Rename the companion "Trap case" in the UI. |
| E19 | Sample label style | Nine prompts ask the model for **bold section labels** and `-` bullets, but their worked answers use the compact `Label · text` lines (disagreement-compiler, examples-to-acceptance-tests, langgraph-shapeshifting-chain, practice-the-interruption, pre-mortem-tripwires, shapeshifting-agent, the-regression-you-would-miss, transfer-without-the-jargon, undo-plan). Both render well (`keyedLine` in `layouts.js`), but a live reply looks different from its sample. Either convert the samples or let the prompts accept either style. Your call. | S |

### Decisions only Ryan can make

- **License (G1 from the last review):** the repository is public, with no license. "All rights reserved" is the default if nothing is added.
- **Call deadline:** tonight raised it from 60 s to 120 s. A longer deadline lets reasoning models finish but keeps a canceled-looking page waiting longer until streaming (E1) lands.

---

## 4b. Design: streaming replies (E1)

**Built 2026-12-18**; see the evening roadmap's §5 for what shipped and how it was verified.

Not built tonight: it changes the request path in both the browser and the launcher, and only live OpenRouter calls can confirm the stream format. This is the plan, sized for one sitting with a few cents of test calls.

**Scope.** Single-prompt, chain, comparison, and fact-test calls, plus prompt-lab calls. Graph nodes stay whole-reply: they parse JSON routes, and a partial route is useless.

**Browser (`app.js` `complete`).**
1. Add `stream: true` and `usage: { include: true }` to the body when the caller passes `onText`.
2. Read `response.body` with a `TextDecoder`, split on blank lines, keep `data:` lines, ignore `:` comment lines (OpenRouter sends `: OPENROUTER PROCESSING` keep-alives), stop at `data: [DONE]`.
3. Append each `choices[0].delta.content` to a buffer and call `onText(buffer)`, which renders it as plain text in the result with `aria-busy="true"`. No Markdown until the end, so a half-open table never flashes.
4. At the end, build `{ model, provider, choices: [{ message: { content }, finish_reason }], usage }` from the stream and hand it to the existing `readCompletion`. Every check (truncation, reported model, usage, errors) then runs unchanged, and the trace and receipt record the assembled reply.
5. An `error` object mid-stream becomes the same `CompletionError` a whole reply would raise. Retries apply only before the first delta: a retried stream would bill twice for text the reader already saw.

**Launcher (`playground.py`).**
1. When the request asks for `stream`, relay with `Transfer-Encoding: chunked` and `Content-Type: text/event-stream`, writing each upstream chunk as it arrives. The same overall deadline applies, checked between reads.
2. Keep the byte cap and the key redaction: buffer the full stream as it passes and refuse to forward past `MAX_RESPONSE`.
3. The trace receipt can't be a JSON wrapper around a stream. Send it as a final SSE event (`event: adiosbox-receipt`) carrying the redacted request; the browser takes it from there instead of the `X-Adiosbox-Trace` header path.

**Checks.** A fake upstream in the relay test that streams three deltas, a keep-alive comment, a usage chunk and `[DONE]`; one that errors mid-stream; one that trickles past the deadline. In the browser: one live call per workbench kind on a cheap model, comparing the assembled reply and usage with a non-streamed call.

**Ceiling.** The `callSeconds` deadline still bounds a whole call; after streaming lands it could drop back toward 60 s for non-reasoning models, because the reader sees progress.

## 5. Suggested sequence

1. **Commit tonight's work** after reading the diff. Suggested split: (a) launcher and disk store (revisions, deletion markers, deadline, headers, `--watch`, port); (b) prediction and resume fixes; (c) stylesheet fingerprint; (d) catalog keys, shelf chips, type filter, unique control names; (e) run log, CSV exports, rerun; (f) content fixes C1–C40; (g) CI pins and gate timeout; (h) docs.
2. **Burst 3: trust the record.** O2, then a first real paid rerun of a few saved cases to confirm the report against live models.
3. **Burst 4 (≈2 days): speed.** E1 streaming, E6 filters, E7 watch.
4. **Ongoing:** content (E14–E18) as each shelf is touched.

Deliberately not proposed: accounts, a hosted backend, a database, a framework migration, or a test framework beyond `node --test`.
