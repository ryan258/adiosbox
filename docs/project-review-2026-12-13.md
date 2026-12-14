# Adiosbox project review — 2026-12-13

Reviewed at `d936032` on `main`, in sync with `origin/main`. Working tree clean, so there were no uncommitted changes to review. The last commit (`d936032`) is reviewed with the history.

**Status (same day):** Burst 1 is complete (C1–C16, D1–D8, V1–V4, and T1–T3), with `npm run check` passing 42/42. Three items took a different form than proposed:

- **C3:** The key field keeps `type="password"` and adds password-manager ignore attributes. A text field with `-webkit-text-security` would show the key in plain text in browsers that lack that property.
- **C11:** The **Next experiment** list is grouped by shelf in catalog order. Experiment `order` values were not renumbered, because only one panel shows at a time.
- **V1:** This check lives in the existing layout test, not in the template.

**Burst 2 status:** E1–E4 are complete, with `npm run check` passing 45/45 and an end-to-end run against the real launcher with a stubbed OpenRouter. E1: the launcher mirrors saved cases to `~/Documents/Adiosbox/cases.json` (`ADIOSBOX_DATA` overrides) with daily backups, and appends every settled run to `runs/`. E4: every workbench shows calls, tokens, reported cost, call time, and a session total. E2: prompt-technique labs repeat up to 10 runs across added models, with a pass-rate table, capped at 90 calls. E3 took a lighter form: instead of a separate scoreboard, canary workbenches show a **Run history** table read from the run log.

Legend: **P0** fix now (user-visible bug or risk) · **P1** fix soon (wrong content, misleading docs, a11y) · **P2** enhancement · **Size** S < 1 h, M = half day, L = 1–3 days.

---

## 1. Zero to hero: what this project is

**Adiosbox** is a personal AI prompt-experiment playground. It is one Hugo-built page holding a catalog of **103 experiments on 15 shelves**. Each experiment is a "workbench": a small, self-explaining test of a prompting or agent technique. Every workbench ships with a written sample plus three companion cases (Beer example, Canary, Brewery mishap), so it can be read without a key.

### Two run modes

| Mode | Start | Key path | Saves |
| --- | --- | --- | --- |
| Local launcher | `npm start` → `scripts/playground.py` | `.env` → Python relay on `127.0.0.1:1313` → OpenRouter. The browser never sees the key. | Saved cases and drafts in `localStorage` |
| Hosted (Cloudflare Pages, GitHub Pages staging) | static | The visitor pastes a key. The browser calls OpenRouter directly and holds the key in memory only. | None |

### Architecture

```text
data/experiments/*.yaml ─┐
data/shelves.yaml        ├─► layouts/home.html (+18 partials, validate-catalog.html) ─► index.html (1.85 MB)
data/*_examples.yaml     ┘
assets/limits.json ─────────► shared by templates, browser JS, and playground.py
assets/js/app.js (+12 modules) ─► js.Build ─► app.<sha>.js (98 KB, 35 KB gz)
assets/graph-runtime.js + @langchain/langgraph ─► graph-runtime.<sha>.js (1.4 MB, 357 KB gz, lazy import)
static/nwa-data/ ─► a standalone Bentonville visualization page (nothing links to it)
```

### Workbench types

| Type | Experiments |
| --- | --- |
| single prompt | 19 |
| revise | 15 |
| fork | 11 |
| route | 10 |
| checkpoint | 8 |
| chain | 8 |
| tree | 6 |
| canary lab | 5 |
| orchestrated | 4 |
| ledger | 2 |
| others (labs, factTest, comparison, adaptive, subgraphs) | 1 each |

### Quality gate

`npm run check` builds staging and local with `--panicOnWarning`, re-derives every canary answer key with `scripts/canary-keys.py --rendered`, and runs **40 Node tests**.

- Today it passed: 40/40 tests and both builds.
- Verify CI runs the gate on every push and PR.
- Staging publishes only by manual dispatch.

### What is already excellent (keep it)

- **Key hygiene.**
  - No `innerHTML` anywhere. Markdown is built from text nodes.
  - Strict CSP: `default-src 'none'`.
  - Fetches use `redirect:'error'` and `credentials:'omit'`.
  - Key redaction covers the JSON-escaped form.
  - `cleanCase` refuses `sk-or-v1-…` strings.
  - The launcher checks `Host` and `Origin` and whitelists request fields.
- **Honest budgets.** Every displayed call count matches the runtime. Free-model retries are capped and shown.
- **Recovery.** Pick-up replays finished calls and resends only failed ones, across prompt, graph, and lab workbenches.
- **Content accuracy.** About 60 worked numbers were recomputed and almost all hold. Canary keys come from code, not a model.
- **Docs to code.** All 103 doc slugs and the graph maximums match the data.

---

## 2. Corrections (bugs and wrong content)

### P0 — fix now

| # | Where | Problem | Proposed fix | Size |
| --- | --- | --- | --- | --- |
| C1 | `assets/js/markdown.js:6` | **Heading regex is cubic (ReDoS), verified.** `"# a" + 2000 spaces + "b"` takes 1.6 s, and 5k spaces takes tens of seconds. A malformed model reply freezes the tab. The emphasis regexes on lines 14–17 are O(n²) (plausible, lower priority). | `line.trimEnd()` then `/^(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?$/`. Add one timing regression test to `tests/adiosbox.test.mjs`. | S |
| C2 | `assets/js/comparison-lab.js:388-391` | **Blind comparison can lose its blinding.** When answer 2 fails, `visibility.revealed = true`. Pick-up then replays answer 1 from cache, so its model is visible in Call trace and in exports while you rate "blind". | In blind mode, drop the pick-up (no `retry`) or `calls.clear()` on failure, and restart the comparison fresh. | S |
| C3 | `layouts/home.html:86` | **The browser may offer to save the key.** `type="password"` + `autocomplete="off"` — Chrome ignores `off` on password fields, so the key could be stored by a password manager. That breaks the "never saved" promise. | `type="text"` with CSS `-webkit-text-security: disc`, plus `data-1p-ignore data-lpignore="true" autocomplete="off"`. | S |

### P1 — fix soon

| # | Where | Problem | Proposed fix | Size |
| --- | --- | --- | --- | --- |
| C4 | `comparison-lab.js:625` | Clear key doesn't clear lab pick-up state. The button stays visible, and its closure holds the old key string. Prompt and graph workbenches do clear it. | `return () => { cancelRun(keyClearedReason); clearPickup(); calls.clear(); }` | S |
| C5 | `layouts.js:326-327, 393` | The A/B diff compares a live result against the sibling's stale sample or previous run, and the summary reports false differences. | Diff only when both sides have `data-result-state` set to `live` or `partial`. | S |
| C6 | `data/beer_examples.yaml:798` | The math is right but the advice is wrong. The balance ends fall at $11,000, yet the advice says "carry $12,000 into December", so next winter would still end $1,000 short. | Say "Ending fall at $11,000 leaves next winter $1,000 short. Start with $1,000 more or trim winter costs." | S |
| C7 | `the-doors-open-crunch.yaml:12,35` | "Two associates share 60 minutes", but the ledger budgets 60 minutes total. The sibling `the-curb-pileup` treats the same phrasing as 120. | "60 labor-minutes between them." | S |
| C8 | `pre-mortem-tripwires.yaml:6` | The layout key "Earliest signal" never matches the result's "Earliest sign:", so the tone styling silently doesn't apply. | Rename the key, and add a validator rule (V1). | S |
| C9 | Smaller content slips | `one-truck-two-stores.yaml:50` (needs 8 more, not 12) · `which-offer-is-bigger.yaml:51` (break-even ≈ $530, not $550, because of the 4% match) · `agent-front-desk.yaml:64` (ships today, not Monday) · `the-demo-versus-a-normal-week.yaml:71` ("3 alone, 5 with help" reads as 8) · `substitute-the-out-of-stock.yaml:16,46` (the review ignores the $2.48 store-brand option) | Reword each one. | S |
| C10 | `data/shelves.yaml:21` | The team-shelf blurb promises "you review the plan", but `salvage-and-recombine` is a 2-step chain with no team. `solve-the-dependencies-first` is an A/B lab sitting in **plan**. `break-the-metric` doesn't fit **explain**. | Move those experiments, or reword the blurbs. | S |
| C11 | Ordering | **future** is the first shelf but has orders 500–509, so its detail panels render last. | Renumber orders by shelf, in steps of 10. Slugs stay stable. | S |
| C12 | `static/nwa-data/viz.js` | Data slips, in order of the line numbers below. | `:167` link the trail chart to a trail/tide experiment, or drop it · `:229` change "first" to "second Saturday" · `:163-166` add "components rounded" · add a nav link to the page from the catalog, or stop shipping it. | S |
| C13 | NWA page a11y | `viz.css:131` `outline:none` (WCAG 2.4.7) · focusable rects inside `role="img"` · `#tip` announces every hover · white 12 px bar labels fail contrast (2.5–4.1:1) · no `<noscript>` | Restore the focus ring · `role="group"` on the interactive SVG · drop `role=status` from the tip · darken the label colors · add a noscript line. | M |
| C14 | Full-screen run record (`app.js:962-976`) | No focus containment: Tab escapes behind the overlay, and the `aria-pressed` toggle also changes its own label. | Use `<dialog>.showModal()`, which brings its own inert and Escape handling, and keep the label constant. | S |
| C15 | Focus after a recoverable failure (`app.js:516`, `comparison-lab.js:247`) | Focus returns to Run, not to the newly shown **Pick up** button. Graph already handles this correctly at `app.js:690`. | Focus the pick-up button. | S |
| C16 | `model-picker.js:131` | The status region re-announces "8 model suggestions" on every keystroke. | Announce only when the count changes. | S |

### Docs corrections (P1)

| # | Where | Problem → fix |
| --- | --- | --- |
| D1 | `CLAUDE.md:3-46` | The GitNexus block is duplicated byte-for-byte from AGENTS.md, which `@AGENTS.md` already imports, so agents load it twice. `AGENTS.md:9` even says it "lives only here". Added in HEAD. → Reduce CLAUDE.md to `@AGENTS.md` and analyze with `--skip-agents-md --no-stats` so the counts stop drifting. |
| D2 | `docs/101-ways-…-fun-growth-and-profit.md` | This newer version (72 live links, Fun/Growth/Profit) is **linked from nowhere**. README and the ELI5 handbook point to the older `…fun-and-profit.md`. → Repoint both links, merge any unique items, and delete the old file. Add the 31 missing slugs from the NWA, tide, and retail shelves. |
| D3 | `the-missing-manual.md:291` | "reopen **OpenRouter connection**" names a label that doesn't exist. → **OpenRouter key** under **Your setup**. |
| D4 | `the-missing-manual.md:293`, `completion-options.js:8` | Says capped models get a "larger reply budget". Since `6262521`, both budgets are 48,000. → "24,000-token reasoning cap inside the same 48,000-token reply." |
| D5 | Manual `:15`, ELI5 `:24,59` | Clear-key and reload behavior is described as universal but is hosted-only. → Qualify it as "On the hosted site". |
| D6 | Manual `:236` | "Copy run record": the visible text is "Copy". → "**Copy** (run record)". |
| D7 | 380 links to `http://127.0.0.1:1313/#…` | Hosted visitors are sent to the GitHub manual, where these links fail. → Add one line at the top of each doc ("links open your local copy; on the web use adiosbox.com/#slug"), or link the hosted origin. |
| D8 | README | `OPENROUTER_API_KEY` env-var override (`playground.py:42`) is undocumented. "Hugo 0.168.0" is stated but unenforced: this machine runs 0.171.2. → Document the override, and add a version line to `check.sh` (see O14). |

---

## 3. Gaps a professional would notice

| # | Gap | Proposal | Size |
| --- | --- | --- | --- |
| G1 | No LICENSE, yet the repo is treated as public | Add one. "All rights reserved" is fine for a personal tool. | S |
| G2 | No experiment YAML schema reference: required fields exist only in prose and in `validate-catalog.html` | Write `docs/experiment-schema.md` as one table per workbench type: field, required, used by, example. | M |
| G3 | No architecture or privacy doc for maintainers. The best overview is buried in the ELI5 doc (`:77-86`). | Write `docs/architecture.md` from section 1 of this review: data flow, key path, storage, CSP, model-catalog fetch. One canonical privacy section, linked from the other four places that repeat it. | M |
| G4 | No setup troubleshooting | Add a table to the README: LangGraph missing, `hugo` missing, port 1313 busy, key missing. A Python launcher already holds port 1313 on this machine right now. | S |
| G5 | No changelog | Use `git log --oneline` grouped by month in a `CHANGELOG.md`, updated only when shelves or limits change. | S |
| G6 | Duplicated how-to content in README, Manual, ELI5, and copy-paste | README owns setup; the Manual owns authoring; the others link to them. Give one reading order: ELI5 → Manual → copy-paste. | M |
| G7 | "Canary" means two things: the canaries shelf, and the per-experiment companion case | Rename the companion in the UI to "Trap case". Keep `canary_examples.yaml` or rename it alongside `haywire_examples.yaml` → `mishap_examples.yaml`. | S |

---

## 4. Validator gaps (catch tomorrow's C8-style slips at build time)

`layouts/_partials/validate-catalog.html` should also check:

- **V1.** Every `layout.*` label actually appears in `sampleResult`. C8 would have failed the build.
- **V2.** Required fields for each workbench type:
  - `stageOne` for chains
  - `sampleMinutes` for ledgers
  - `method`, `inputLabel`, `placeholder`, `lab.help`, `lab.runLabel`
- **V3.** Catalog structure:
  - unique shelf keys
  - no empty shelves
  - no duplicate `startHere` entries
  - numeric `order`
  - example `fields` keys must exist on the workbench
- **V4.** Shelf blurb counts ("Ten", "Six") match the item count. Alternatively, drop the spelled-out counts, since the shelf header already shows the number. Dropping them is the cheaper fix.

The fix for V4 is a deletion; the rest are small additions to the template.

---

## 5. Enhancements: from playground to an exceptional professional tool

The theme is **evidence you can trust and keep**. The catalog and safety are already strong. What a professional evaluator would miss is repeatability, durable records, cost visibility, and speed of use. Everything below stays local-first, single-user, with no accounts or backend, in line with AGENTS.md.

### Tier 1 — highest leverage

| # | Enhancement | Why | Proposal | Size |
| --- | --- | --- | --- | --- |
| E1 | **Durable local saves** | Cases, drafts, and run records live in `localStorage` or downloads, and one browser "clear site data" erases them. The operating intent requires reliable saves and backup. | Add `GET/PUT /api/cases` and `POST /api/runs` to `playground.py`. Write `cases/*.json` and `runs/YYYY-MM.jsonl` in a git-ignored `~/…/adiosbox-data` folder. Keep `localStorage` as the hosted and offline fallback. Reuse the existing Host and Origin checks. Stdlib only. | M |
| E2 | **Repeat N + model matrix** | The docs themselves say "a single run is an anecdote". A professional wants 5 runs × 3 models with a pass rate and spread. | Add a "Repeat" count (1–10) and a multi-model select to labs and canaries, reusing `replayCalls` and the existing graders. Show a pass-rate table with a confidence note, and export it as CSV. Budgets multiply visibly before the run. | M–L |
| E3 | **Canary scoreboard** | Canaries exist to be "rerun when a new model ships", but logging is manual (`docs/canaries-in-the-coal-mine.md`). | With E1, append each canary verdict to `runs/`. Add a "History" table to the canaries shelf: model × canary × date × pass streak. | M |
| E4 | **Cost and latency on every result** | The stop and cost labs already record tokens, cost, and milliseconds (`formatReportedUsage` in `comparison-lab.js`). Single, chain, and graph workbenches request usage but don't show it. | Show "$0.0042 · 3.1 s · 1,204 tok" per call and per run, plus a session total in the header. Include it in exports. | S–M |
| E5 | **Streaming replies** | `stream:false` with a 60 s browser deadline and a 50 s launcher deadline (`playground.py:107`). Long reasoning replies time out, and the user stares at nothing. | Use SSE `stream:true` for single and lab calls: the launcher relays chunks, and the browser appends text nodes inside `aria-busy`. Keep non-stream for graph steps that parse JSON. Meanwhile, make the launcher timeout ≥ the browser deadline and configurable (`ADIOSBOX_TIMEOUT`). | M |

### Tier 2 — speed and ergonomics (operating-intent requirements: shortcuts, low typing, voice)

| # | Enhancement | Proposal | Size |
| --- | --- | --- | --- |
| E6 | Keyboard shortcuts | ⌘/Ctrl+Enter runs the open workbench · `/` focuses search · `[`/`]` move to the previous or next experiment · `?` lists the shortcuts. Today the only global key handler is Escape on menus (`app.js:1030`). | S |
| E7 | Catalog navigation | Shelf jump links (chips) under search, plus filters by workbench type, cost ("1 call" / "≤3" / "graph"), and "has canary". 15 shelves is a long scroll on mobile. | S–M |
| E8 | Launcher quality of life | `PORT` env override · `--open` to launch the browser · `hugo --watch` into the temp dir, so edits don't need a restart · print the Hugo version and warn on a mismatch with the pin. | S |
| E9 | Voice-friendly inputs | Big inputs already accept dictation. Add a visible "Dictate" hint (Fn-Fn on macOS) and make sure every action button has a unique spoken name for Voice Control: some are "Copy" or "More" repeated per panel. | S |
| E10 | Markdown report export | Next to the JSON run record, add a one-click "Copy as Markdown": input, prompt, model, reply, cost, and verdict, ready for notes or Obsidian. | S |

### Tier 3 — performance and architecture (do when touching the area)

| # | Enhancement | Proposal | Size |
| --- | --- | --- | --- |
| E11 | 1.85 MB page, about 32k elements, 103 setups at boot, 206 listeners on the model field | Wrap each workbench in `<template>` and instantiate it in `selectExperiment`, which is already lazy for pickers. The page drops to about 200 KB, and startup is O(1). | M |
| E12 | Graph runtime is 357 KB gz | Keep it lazy. Add `<link rel=modulepreload>` when a graph panel opens. Replacing LangGraph with a ~150-line step runner is possible, since it uses only StateGraph, Annotation, MemorySaver and interrupts, but "LangGraph" is part of the experiments' identity. Only do it if load time measurably hurts. | S / L |
| E13 | `app.js` holds five jobs in 1,035 lines | Split it only when next editing it: `openrouter.js` (client), `prompt-workbench.js`, `graph-workbench.js`, `catalog.js`. Then drop the 12-function `labUI` bag. | M |
| E14 | Three pick-up mechanisms | `replayCalls` (comparison-lab) is generic and keyed by request. Converge prompt pick-up onto it first, and leave graph checkpoints alone, since they're LangGraph-native. | M |
| E15 | One failing panel setup kills all later panels (`app.js:880`) | Wrap each `setup*` call in try/catch that marks only that panel as broken. | S |
| E16 | Dead exports and duplicated helpers | Drop the `export` on the 10 unused symbols the frontend audit found. Use one `stripCodeFence` instead of three regexes. Move `mayReplaceSetup` and `confirmSetupReplacement` from `cases.js` to `run-state.js`. | S |
| E17 | Hosted polish | `404.html` · `robots.txt` for production · Open Graph meta, so shared links preview well · show the link hostname after model-rendered link text (low-risk spoofing next to the key field). | S |

### Tier 4 — content strategy

| # | Enhancement | Proposal |
| --- | --- | --- |
| E18 | Rebalance | nwa + tide = 22 of 103 (21%), while explain, check, team and puzzles have 4 each. Either split nwa into "money comparisons" and "time and trip plans", or grow the thin shelves. Those are the technique shelves professionals come for. |
| E19 | Merge or differentiate near-duplicates | roof / daycare / season-tickets (scope-then-compare) · rental scam / owe-text scam · staff-the-wave / market-booth break-even · front-desk / return-desk / policy-binder · agent-employee cost / better-model cost. Cross-link them as a "technique family", or cut one from each set. |
| E20 | Generated copy-paste doc | Move `docs/copy-paste-examples.md` inputs (1,872 lines, hand-maintained) into `data/paste_examples.yaml` keyed by slug, and render them, so new experiments can't drift out of it. Split the NWA toolkit (line ~1239) into its own doc. |
| E21 | Date-sensitive facts | The NWA page and `agent-companies-reality.md` carry dated facts: event dates, comps, kWh rates, MIT NANDA uncited. Add a "recheck by" date per source, and a checklist item in the canaries routine. Items to verify: Little Sugar MTB on 2026-10-11 (a Sunday?), BFF June 15–21, the shareholders meeting format, Springdale demographic figures, the toll-text premise. |

### Tier 5 — testing

- **T1.** Add a regression test per P0: a ReDoS timing bound, blind pick-up stays blind, and Clear key clears lab pick-up.
- **T2.** Add a smoke test for `static/nwa-data` that parses `viz.js` data and checks that every `try` slug exists.
- **T3.** Add a Hugo version assertion in `check.sh`.
- **T4.** Optional: one Playwright pass for keyboard flow and axe-core on three workbenches. Only add it if a11y regressions recur, because the dependency has to earn its upkeep.

---

## 6. Suggested sequence

1. **Burst 1 (≈1 day): corrections.** C1–C16, D1–D8, V1–V4, T1–T3. Everything is small, and the checks are already in place to catch regressions.
2. **Burst 2 (≈3 days): evidence.** E1 durable saves → E4 cost/latency → E2 repeat/matrix → E3 canary scoreboard. This is what turns a playground into an evaluation tool.
3. **Burst 3 (≈2 days): speed.** E6 shortcuts, E7 catalog nav, E8 launcher, E5 streaming, E11 lazy panels.
4. **Ongoing:** content (E18–E21) and the docs gaps (G1–G7) as you touch each area.

Deliberately not proposed: accounts, a hosted backend, a database, a framework migration, or a test framework beyond `node --test`. None of them earns its upkeep for a single-user local tool.
