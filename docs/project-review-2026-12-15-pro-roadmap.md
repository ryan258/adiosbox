# Adiosbox review: where it stands and the road to a professional tool (2026-12-15, evening)

This review was done at `448250e` on `main`. The only change in the working tree is in `README.md`, covered in §2. Nothing was edited, staged, committed, pushed, or deployed during the review; this file is its only output.

It follows [the morning review](project-review-2026-12-15.md) and does not repeat what that review fixed. Items still open from it keep their IDs (O2, E1, …). New items use these prefixes:

- **B**: a bug
- **D**: a docs fix
- **K**: a content fix
- **X**: an enhancement

**Gate:** `npm run check` passed 57/57. Hugo locally is 0.171.2, while CI pins 0.168.0 (a warning only). `canary-keys.py check` matches.

**Method:**

- I read the launcher, the main browser paths, the templates, the gate, CI, and the README myself.
- Two parallel read-only audits covered the browser runtime and the docs and content. I re-traced their top findings in the code before listing them.
- I checked the visitor build in a browser at desktop and 375 px.

**Priority:** **P1** means fix soon; **P2** means minor; **P3** means fix when you next touch the area.

**Size:** S is under 1 hour, M is half a day, L is 1–3 days.

---

## 1. Zero to hero

**What it is:**

- Adiosbox is one static Hugo page: 103 prompt and agent experiments on 15 shelves.
- Each "workbench" explains itself with a worked sample and three companion cases: Beer example, Canary, and Brewery mishap. A prediction card lets you guess before you run.
- There are two ways to run it:
  - **Local launcher** (`npm start`, `scripts/playground.py`, Python stdlib only). It builds into a temporary folder, serves on `127.0.0.1`, holds the key, and relays calls to OpenRouter. It mirrors saved cases to `~/Documents/Adiosbox` and appends every run to a JSONL log.
  - **Hosted build** (GitHub Pages staging, with Cloudflare Pages planned). The visitor's key stays in page memory only.

| Layer | Size | Notes |
| --- | --- | --- |
| Catalog data | 103 YAML files, 3 companion files (~2,800 lines), `plays.json` (2,900 lines) | Validated at build time by `validate-catalog.html`, `graph-contract.html`, and `play-contract.html` |
| Page | 2.6 MB HTML, 22,900 elements, 3,212 buttons, 793 textareas | Every workbench is rendered up front |
| Browser runtime | 16 modules, ~5,000 lines (`app.js` is 1,189) | Bundled into a 140 KB fingerprinted file |
| Graph runtime | `graph-runtime.js` plus LangGraph 1.7.5 | Lazy bundle covering 10 modes, each with a fixed call budget from `limits.json` |
| Launcher | 576 lines of Python | Checks Host and Origin, filters completion fields by allow-list, caps the whole call at 115 s, saves files atomically and privately, rejects saves from a stale read with 409, keeps deletion markers |
| Gate | `check.sh`, 57 Node tests, CI with SHA-pinned actions | Strict staging and local builds, plus tests of the rendered HTML |
| Docs | 11 files, about 48,000 words | README, Manual, ELI5, schema, copy-paste examples, 101 ways, canaries, coverage, agent companies, two reviews |

**Workbench mix:**

- 58 graph workbenches: revise 15, fork 11, route 10, checkpoint 8, tree 6, orchestrated 4, ledger 2, adaptive 1, subgraphs 1
- 16 labs
- 19 single prompts
- 8 chains
- 1 A/B comparison
- 1 fact test

**Strengths worth keeping:**

- **Security.** Results are rendered as text nodes only, under a strict CSP. I confirmed in the browser that the CSP blocked my own probe. The key is redacted from traces, receipts, and disk, including its JSON-escaped form. The launcher checks the Host header (which blocks DNS rebinding), and its store calls need a custom header (which forces a CORS preflight it never approves).
- **Honest numbers.** Call budgets are enforced at build time. Pass rates show Wilson ranges. Cost that OpenRouter did not report shows as "—", never as $0.
- **Recovery.** Pick-up replays finished calls instead of paying for them again.
- **Reliable content.** The build refuses an inconsistent catalog. Two independent arithmetic audits plus tonight's spot checks came back clean: 15 samples, 18 keyed answers, and the canary keys.

### The finding that matters most

**Your data folder shows no use yet.**

- `~/Documents/Adiosbox/cases.json` holds zero cases.
- There is no `runs/` folder and no `backups/` folder.
- A launcher has been running on port 1313 for about 18 hours, serving whatever it built at startup.

This holds unless you set `ADIOSBOX_DATA` to another folder.

The run log, rerun reports, the 409 merge, deletion markers, and Wilson ranges have all been built and tested, but none has recorded a real run yet. This is your instincts note's **Trap 2 (the toolchain as a buffer)** and **Trap 4 (documentation that costs more than it saves)**: 76 commits in 25 days, and about 48,000 words of docs for a single-user tool. **Part 1, rule 1 (the container gets a number)** applies too: the catalog has grown from 22 to 103 experiments with no cap.

**Recommendation:** make the next burst a **use burst**.

- Run 10 real cases from your own work on 2–3 models.
- Let the friction you actually hit decide which items in §4 get built.
- Freeze the catalog at 103 (or cut it; see X20) until then.

---

## 2. The uncommitted change (`README.md`): discarded

**Done:** Ryan approved it, and `git restore README.md` ran on 2026-12-15. The finding is kept below for the record.

`git diff` adds two lines and removes none. Both lines are the wording from before `448250e`, inserted again directly above the text that replaced them. The file was last modified at 11:45 today, which looks like a bad paste or a partial revert.

- **Line 50** has no blank line before line 51, so Markdown joins them into one paragraph that says the same thing twice. It also contradicts the current text: "The graph checkpoint and approved brief live in the tab" against "a saved proposal can reopen at its approval step". And it drops "prediction progress" and the export's **Setup** section.
- **Line 57** makes a second "1." step. That copy leaves out "Add its matching entry in the prediction catalog (`data/plays.json`)", a step the build requires.

**Fix:** `git restore README.md`. This discards the working-tree edit, so run it only if you didn't intend that edit.

---

## 3. Corrections

### Bugs in the browser runtime

I re-traced B1 and B2 myself. B3 is traced in the code and still needs one check in a browser.

| # | Pri | Where | Problem → failure | Fix | Size |
| --- | --- | --- | --- | --- | --- |
| B1 | P1 | `run-export.js:24-31` `runOutputs` / `readOutput` | For graph and lab runs, only the record container is linked to the run, and `readOutput` takes its **first** `[data-handoff-text]`. The run log, **View**, and the rerun report therefore keep only the first step. A route graph logs its classifier reply and drops the final answer. Exports are unaffected. | When the output is a record, emit one entry per child `[data-handoff-output]`. | S |
| B2 | P1 | `run-state.js:139`, callers `app.js:523,637`, `comparison-lab.js:301` | `run-settled` reports `state: 'finished'` for every settle except "ready to pick up". A 402, a timeout, or a cancel is logged as finished. Filtering the run log by outcome cannot find failures, and a rerun counts a failed case as "ran". | Work out the state from the attempts: no completed or truncated attempt means `failed`, an abort means `canceled`. Put the status text in `note`. | S |
| B3 | P1 | `app.js:1075-1090` (full screen), `handoff.js:107` | Full screen sets `inert` on every sibling of the record's ancestors, including `<dialog id="handoff">` under `main`, and `showModal()` does not lift `inert`. **Use in another experiment** then opens a modal that cannot be used. | Call `set(false)` before opening the handoff, or skip `dialog` elements when building the `behind` list. | S |
| B4 | P2 | `comparison-lab.js:149-152` | The lab's `clearPickup` never calls `setRunActivity`, so after an edit the header keeps listing the lab as "(ready to pick up)". | Call `setRunActivity(experiment)` when nothing is running, as `app.js:230` does. | S |
| B5 | P2 | `app.js:241-243,422` | The A/B snapshot records only the input, not the prompt. Edit prompt A, run B, and the page reports "Both runs used the same input" and highlights differences against an outdated A. | A prompt edit clears that variant's snapshot and marks its result `previous`. | S |
| B6 | P2 | `prompt-experiments.js:276` | A ballot where every call failed records `Majority correct: false`, so transport failures count as wrong answers in pass rates. | Record `null` (unscored) when fewer than 2 votes are valid. | S |
| B7 | P2 | `comparison-lab.js:626`, `replayCalls` | Clicking **Rerun merge** again with the same finding replays the cached reply and records it as a fresh "Revised" step, with no call sent. | Clear the cache when a repair is submitted; use it only for pick-up. | S |
| B8 | P2 | `app.js:570` | After a resumed approval whose next call fails, **Resume at approval** does nothing and shows no message, because `active.failed` returns early. | Call `finishRun()` or set a status when `active?.failed`. | S |
| B9 | P2 | `predict.js:254` | **Challenge this answer** is billed but runs outside `beginRun`, so it is missing from run and session cost and from the run log. | Wrap it in `beginRun` and `setRunActivity`. | S |
| B10 | P2 | `cases.js:771-776` | A draft on disk turns draft recovery back on in a browser where you switched it off. | Store an explicit `'no'` and respect it. | S |
| B11 | P2 | `cases.js:441,503` | After a rerun, **Save** defaults to **Update case** for the last case, which now has role overrides cleared and a changed model. | Forget the opened case after a rerun. | S |
| B12 | P2 | `cases.js:326,470` | Changing the case picker mid-rerun can disable **Stop after this case**. | Leave `disabled` alone while a rerun is active. | S |
| B13 | P3 | `app.js:1093` | One Esc in a **More** menu also exits full screen. | Ignore Esc inside `details.more[open]`. | S |
| B14 | P3 | `model-picker.js:160` | The picker cancels every Enter, so ⌘/Ctrl+Enter cannot run from a model field. | Let modified Enter through. | S |
| B15 | P3 | `predict.js:220` → `app.js:274` | **Try twist** or **Back** replaces `savedCase`, so the fact test loses its Improved/Regressed comparison. | Ignore `detail.draft` for `savedCase`. | S |
| B16 | P3 | `run-log.js:95-156` | Two overlapping loads can draw older data. **View** buttons have no `aria-expanded` until first clicked. | Add a sequence guard, and set `aria-expanded="false"` at creation. | S |

### Launcher, build, and operations

| # | Pri | Where | Problem | Fix | Size |
| --- | --- | --- | --- | --- | --- |
| O2 | P1 | `scripts/build-pages.sh` | Still open: Cloudflare can publish a commit that CI rejected. | Run `npm run check` in the build, or protect `main` with the Verify workflow. | S |
| X1 | P1 | `completion-options.js:69`, `playground.py:103` | **No temperature is set or recorded.** Pass rates and repeat matrices use each provider's default, which differs between providers and changes without notice. That weakens every Wilson range shown. | Add a temperature setting (default 0 for scored and repeat runs). Allow it in the launcher's allow-list, record it in receipts and the run summary, and show it in the **Pass rates** header. | S–M |
| X2 | P2 | `playground.py` | Budgets are enforced only in the browser. Any same-origin page, or a bug, can spend without limit through the launcher. | Add a launcher-side spend guard: `ADIOSBOX_DAILY_CALLS` (default about 500), counted in memory, returning 429 with a clear message. Also recommend a credit-limited OpenRouter key in the README. | S |
| B17 | P3 | `playground.py:331` | `run_outputs` crashes with a 500 if a log line's `summary` is not an object. | Check with `isinstance(..., dict)`. | S |
| B18 | P3 | `static/nwa-data/` | Same problem as F2: `viz.css` and `viz.js` are not fingerprinted. The page has no CSP `<meta>` (GitHub Pages staging drops `_headers`). Nothing on the site links to it. | Decide whether to link it from the tide shelf or stop shipping it. If you keep it, add the CSP meta. | S |
| X3 | P3 | `.node-version`, `package.json` | Node 22 reaches end of life on 2027-04-30. | Move to Node 24 in Q1. | S |

### Docs

| # | Pri | Where | Wrong → right |
| --- | --- | --- | --- |
| D1 | P1 | `the-missing-manual.md:246` | "Graph checkpoints, approved assignments, and checklist ticks live in the tab" contradicts lines 233 and 254 and the code (`play-state.js` saves `checkpoint`). → "Live graph execution stays in the tab; a saved case can resume at its approval step." |
| D2 | P2 | `README.md:33`, Manual `:39,:309` | These say to restart after editing the site, but `npm run dev` rebuilds on save. The Manual never mentions `npm run dev`, `npm run open`, or `ADIOSBOX_PORT`. → Add them. |
| D3 | P2 | `101-ways…md:139` (#99) | It says to reopen saved cases one by one. → Point to **Rerun this experiment's cases**. |
| D4 | P2 | `eli5-handbook.md:31,41` | It gives the companion canary the shelf's meaning, and says "Lab experiments check with code", but the blind, cold, evidence, and cost labs don't. → Correct both sentences. |
| D5 | P3 | Manual `:313` | It names both Nemotron model IDs, which will drift. → "the models in `reasoningCappedModels`". |
| D6 | P3 | `project-review-2026-12-15.md:5,23` | "All changes are uncommitted" (they are committed now); "53 Node tests" (it is 57). → Add a "point-in-time snapshot at `c8c2597`" banner. |
| D7 | P3 | `experiment-schema.md` | `startHere` is enforced by the validator but not documented. → Add one row. |
| O7 | P2 | `copy-paste-examples.md:1382`, `nwa-data/viz.js` (54 dated lines) | "Mostly from 2026" goes stale in 17 days. → Refresh in January. |

### Content

| # | Pri | Where | Problem | Fix |
| --- | --- | --- | --- | --- |
| K1 | P2 | `copy-paste-examples.md:466` (Museum of the Missing Hour) | The case says "exactly one hour **behind**" on "the first Sunday in November". A clock nobody resets when clocks fall back reads an hour **ahead**, so this fair-play clue points the wrong way. (I checked; the experiment's own YAML is not affected.) | Change it to "ahead", or use the second Sunday in March. |
| K2 | P2 | `haywire_examples.yaml` (41 of 103), `beer_examples.yaml` (12) | These have no Northwest Arkansas setting, against the README rule. | Relax the rule for mishaps ("may have no setting"), or add one place line to each. Decide which. |
| E18 | P2 | UI and docs | "Canary" still means two things, and ELI5, the README, and the canaries guide each work around it. | Rename the companion case "Trap case". |
| E19 | P3 | 9 prompts | The sample label style differs from what the prompt asks for. | Still open from the morning review; your call. |

---

## 4. Enhancements toward an exceptional professional tool

The theme stays the same: **evidence you can trust, keep, and reproduce**, local-first and single-user. What separates a playground from a tool professionals respect is four things:

1. It runs **their** cases, not only the demos.
2. Its numbers are **reproducible**.
3. It **compares** across models and time.
4. It is **fast** to use.

The tiers below are ordered by leverage. Build them after the use burst confirms the need.

### Tier 1: trust the numbers

| # | Enhancement | Proposal | Size |
| --- | --- | --- | --- |
| X1 | Reproducible sampling | See §3. Without it, a 5/5 pass on one provider says little about another. | S–M |
| X4 | Cost estimate before a run | The picker already has model pricing. Show an estimate on the Run button's budget line: base calls × (prompt tokens + `max_tokens` × a typical fill). Ask for confirmation above a threshold you set (default $0.25). | S |
| E1 | Streaming replies | Still open; the morning review §4b has a complete design. It matters more now that the call deadline is 120 s. | M |
| X5 | Judge rubric for unkeyed workbenches | 84 workbenches are checked by a person. Add an optional **Grade with a rubric** step: one extra call to a judge model you pick. Label it "judge, not code" everywhere, and keep it out of the code-graded pass rates. Store the rubric per experiment. | M |

### Tier 2: your own cases at scale

| # | Enhancement | Proposal | Size |
| --- | --- | --- | --- |
| X6 | Import a case set | **Import cases from CSV/JSONL** in Saved cases. Columns map to the workbench's fields (the schema already names them), with an optional `expected` column for keyed labs. This turns **Rerun** into a real regression suite over your data. It reuses `cleanCase` and the existing import, so there is no new store. | M |
| E3 | Model matrix beyond the labs | Still open: "run this 3× on these 2 models" for single-prompt and graph workbenches, with the same budget caps and a side-by-side record. | L |
| X7 | Compare two runs | In the Run log, tick two rows and choose **Compare**: outputs side by side using the existing `markDifferences`, with model, temperature, cost, and time. | S–M |
| X8 | Prompt versions | Saved cases already keep prompt edits. Show **Prompt changed since case saved** with a diff, and add a per-case "prompt v2" label that appears in the run log, so a rerun report can say which prompt won. | S |

### Tier 3: speed and ergonomics (your operating intent)

| # | Enhancement | Proposal | Size |
| --- | --- | --- | --- |
| X9 | One-word start | Add a shell alias or script, `ab`, that runs `npm run dev` from anywhere. Make it a documented first step. Your default operating intent lists aliases as core. | S |
| X10 | Dark theme | Colors are already CSS variables (`--paper`, `--ink`, …). One `prefers-color-scheme: dark` block covers it, which helps long sessions. | S |
| X11 | Hide the shortcut hint on touch | Wrap the "Keys:" line in `@media (hover: hover)`. | S |
| X12 | OpenRouter attribution | Have the launcher send `X-Title: Adiosbox`, so OpenRouter's activity page splits Adiosbox spend from other tools. | S |
| X13 | Docs in the app | "Read the guide" leaves for GitHub. Once the docs are consolidated (X17), render the Manual as a second Hugo page. Visitors and offline use both get it. | S–M |

### Tier 4: architecture and performance (when you touch the area)

| # | Enhancement | Proposal | Size |
| --- | --- | --- | --- |
| E10 | Lazy panels | The page is 2.6 MB with 22,900 elements and 3,212 buttons. Desktop handles it; a phone or Voice Control (which labels every button) feels it. Render each workbench from a `<template>` when it is first opened. | M |
| E11 | Split `app.js` | `setupExperiment` (360 lines) and `setupGraph` (430 lines) live in one 1,189-line file. Split them into `openrouter.js`, `prompt-workbench.js`, `graph-workbench.js`, and `catalog.js`. | M |
| X14 | Small cleanups | Replace four copies of the blob-download helper (`cases.js:580,709`, `run-log.js:162`, `run-export.js:173`) with one. Rename `store.js` `runOutputs` → `loadRunOutputs`, since it clashes with `run-export.js`. Make `isRunBusy` use `busy.includes`. Un-export nine helpers used in only one file. | S |
| X15 | Test for doc drift | A Node test that checks every **bold** UI label in the docs exists in `layouts/` or `assets/js`, and that the Manual's budget column matches `limits.json`. It would have caught D1–D5. | S |
| X16 | One browser smoke test | Only if UI regressions keep slipping through. Script the in-app browser checks (load, sample, twist, save, export) rather than adding Playwright as a dependency. | M |

### Tier 5: content and docs (less, but sharper)

| # | Enhancement | Proposal |
| --- | --- | --- |
| X17 | Consolidate the docs | Make the Manual the single full guide, and keep the README to start, troubleshoot, and deploy. Make `experiment-schema.md` the authoring guide; "Add an experiment" now lives in 4 places. Move canary mechanics into the canaries doc. Split the 630-line NWA toolkit out of copy-paste examples. Generate or drop the 103-row index in `prediction-coverage.md`. Move the reviews to `docs/reviews/`, where this file supersedes both earlier ones as the list of open items. Target about half the current 48,000 words. |
| X18 | Technique families | Group near-duplicates instead of adding more. Morning review E15 pairs: text-that-says-you-owe ≈ rental-thats-too-good; doors-open-crunch ≈ minutes-have-to-add-up; the shapeshifting pair. New pairs: staff-the-wave ≈ will-the-market-booth-pay; leave-for-kickoff ≈ back-before-dark; which-offer-is-bigger ≈ greenway-or-the-car ≈ when-does-the-boat-pay-off; which-saturday-plan-wins ≈ pick-the-week. Also, 13 of the 15 `revise` graphs follow "compute, then a model rechecks". Tag each family with a `family:` field and cross-link it. |
| X19 | Rebalance shelves | nwa has 16 experiments; explain and team have 3 each. Pull NWA near-duplicates (X18) and grow the technique shelves, which are what professionals come for. |
| X20 | Cap the catalog | Give the catalog a number. For example, 100, or "one per technique per family". A new experiment then replaces a weaker one. This is the **Part 1, rule 1** fix. |
| E17 | Dated facts | Still open: recheck `agent-companies-reality.md` around February 2027. Model IDs in `limits.json` and `can-the-graph-read-the-reply.yaml` can disappear. |

---

## 5. Suggested sequence

1. **Now (minutes):** discard the README change (§2).
2. **Burst A, correctness (about 1 day):** B1–B3, O2, D1–D4, K1. Then B4–B16 as a batch, each with a test where the logic branches.
   - **Done 2026-12-15:** B1–B16, O2, D1–D7, and K1 are fixed and verified (`npm run check` passes 59/59).
     - B1 and B2 have new tests (`runOutputs` keeps every step of a graph/lab record; `settledState` records `finished`, `failed`, or `canceled` in the run log and rerun report).
     - B3 was reproduced in the browser and fixed: the handoff dialog is no longer inert in full screen, and focus lands on **Next experiment**.
     - B5, B13, and B14 were verified in the browser with a stubbed OpenRouter.
     - B6's test expects an unscored majority when fewer than two votes are valid, plus a split-vote case.
     - B9 adds `beginSideRun` to `run-state.js` so **Challenge this answer** counts toward session cost and the run log without overwriting the workbench's latest run.
     - O2: `build-pages.sh` runs `sh scripts/check.sh` before building (not yet run on Cloudflare).
     - Not yet verified live in a launcher: B9, B10, B11, B12, and B16.
   - **Verified live 2026-12-15 (night)** against a launcher with OpenRouter stubbed out: B9 (**Challenge this answer** logs a "second opinion" run), B10 (a draft on disk stays out of a browser that switched recovery off), B11 (after a rerun, **Save** offers a new case), B12 (**Stop after this case** survives a case-picker change and stops), and B16 (**View** starts with `aria-expanded="false"`).
   - **Night polish, 2026-12-15** (`npm run check` passes 62/62):
     - X1: a **Temperature** field under **Your setup**. Empty keeps each provider's default; 0–2 is sent with every call, allowed by the launcher (booleans and strings refused), and recorded per call. The run log (column and CSV), each rerun-report case, and the pass-rate table print the values the calls actually sent, so editing the field mid-run or afterward cannot mislabel a run. Text a number field cannot parse (`abc`, `0,5`) is refused instead of silently meaning "default". On a provider-pinned workbench, a "no matching endpoint" error says to clear Temperature if that provider takes none. Verified in a browser: temperature 0 reached the request and all four logged runs.
     - X2: the launcher refuses calls past `ADIOSBOX_DAILY_CALLS` a day (default 500, 0 turns it off) with a 429 and its own message, and nothing reaches OpenRouter. The browser shows that message and does not retry. Verified: the fourth call under a guard of 3 was refused. A refused call is not counted in the run's calls.
     - X12: launcher calls send `X-Title: Adiosbox`.
     - B17: `run_outputs` skips log lines whose entry or summary is not an object (tested).
     - X10: a dark theme from `prefers-color-scheme`. Every hardcoded color is now a variable; the dark palette's lowest text-contrast pair is 4.77:1 (checked by script against the same pairs as the light theme). Screen-checked: setup, run log, verdict badges.
     - X11: the **Keys:** hint hides on touch screens.
     - X14 (part): one `downloadText` helper replaces four copies. Download names use the local date (the rerun report said tomorrow's date on a US evening). Case exports are now named `adiosbox-cases-YYYY-MM-DD.json`. A stopped rerun's status starts with "Stopped."
     - X15: a test fails when a bold label in the Manual no longer appears on the local page or in the browser code (sentence emphasis, `A → B` paths, and key names are skipped).
     - X9 & docs: Temperature, the daily guard (with a troubleshooting row), the dark theme, and the `ab` shell alias in the Manual and README (plus ELI5 and the canaries guide).
     - An independent review of this batch found four issues (unparseable temperature, reports reading the field instead of the run, refused calls counted, pinned-provider failures); all four are fixed above.
     - E17 check: all three model IDs pinned in `limits.json` and `can-the-graph-read-the-reply.yaml` are still listed by OpenRouter on 2026-12-15.
     - **Not done:** X4 (cost estimate). With the 48,000-token reply allowance, an honest ceiling is 30–50× a typical run, and a "typical fill" figure would be invented. The daily guard and the after-run cost cover the risk until Burst B shows paid-model use. The `store.js` `runOutputs` rename (X14) waits for GitNexus `rename`.
   - **Built 2026-12-18** (`npm run check` passes 64/64; your data folder still had no runs, and you chose to keep building):
     - X7: **Compare** checkboxes in the Run log. **Compare picked runs** shows two runs' saved outputs side by side under their model, temperature, calls, cost, time, and outcome, and highlights lines found in only one (the A/B workbench's `markDifferences`, unchanged). Verified with two logged runs: 2 lines highlighted.
     - X6: **Import cases** also takes a CSV (header row, RFC 4180 quoting) or JSON Lines case set for the experiment on screen, up to 500 cases. Columns: `name`, `expected`, `model`, and the workbench's field names (`fact:expected` for a keyed lab's answer key, since `expected` is the case's own). A missing column keeps the current value; an unknown one stops the import and lists the valid names. Verified: a bad column was refused, a 2-row CSV was added, and a rerun ran it.
     - An independent review of X6 and X7 found nine edge cases, all fixed and tested or browser-checked: Windows line breaks inside quoted cells (they made an imported case look edited), a byte-order mark on JSON Lines, inherited names such as `constructor` slipping past the unknown-column check, validation errors that named no case, a trailing comma on the header, short rows blanking fields, a comparison against a run with no saved outputs reporting "match", picks that outlived a refresh, and a stale or unannounced comparison (the panel is now `aria-live`).
     - X14 (rest): eight helpers used only in their own file are no longer exported; `isRunBusy` reuses `busy`. The `runOutputs` rename still waits for a GitNexus `rename` tool (the CLI has none).
   - **E1 streaming, built and verified live 2026-12-18** (`npm run check` passes 66/66; you approved a few cents of test calls, and all of it cost $0.0012):
     - Single-prompt, chain, A/B, and fact-test calls stream. Graph, lab, and prediction-review calls stay whole-reply, because their steps read or grade the reply as a unit.
     - Launcher: `stream_complete` relays OpenRouter's events whole (never half an event), with the same whole-call deadline, size cap, and key redaction. A stream cut off by the deadline, the cap, or a dropped connection ends with an error event in OpenRouter's shape. An error before the stream starts goes down the old whole-reply path. The receipt arrives as a final `adiosbox-receipt` event, so the call trace keeps the launcher's redacted request.
     - Browser: `readStream` rebuilds the whole-reply JSON, so `readCompletion` (truncation, refusal, model, usage, errors) runs unchanged. Text shows as plain text under `aria-busy`, then Markdown once whole. "The model is thinking…" shows while a reasoning model streams reasoning. A failure restores the previous result. Nothing retries once text has shown.
     - Tests: a fake upstream split mid-event (whole events only, key redacted), an error reply before the stream, a trickle cut at the deadline; the reader with events and a two-byte character split across reads, CRLF events, a mid-stream error, unreadable data, and the thinking signal.
     - Live: the free router (first text after reasoning, 28 s; then 1.5 s on another routed model), `openai/gpt-oss-20b` ($0.0003, usage and cost reported through the stream), a 4,293-character reply that streamed for about 40 s, an A/B pair, and a two-step chain. The trace showed `stream: true`, the reported model and provider, finish reason, and usage.
     - Also fixed: the **Raw text** toggle was labeled with the old title ("Worked example") on a fresh result.
     - Review fixes: Copy and Hand off are locked while text streams (they read the half reply before); the launcher's error-reply path now reads under the same deadline as the stream (`read_body`, shared with `complete`); any socket error on a closing browser ends the relay quietly; an unreadable stream no longer points at a trace that holds nothing.
     - Known, left alone: a cancel during a silent reasoning phase is noticed by the launcher at the next keep-alive, so that call runs (and bills) a little longer.
3. **Burst B, use it (1 week, no new features):** 10 real cases, 2–3 models, rerun once. Keep a friction list.
4. **Burst C, trust the numbers:** X4 (cost estimate) if Burst B shows you want a pre-run estimate. (X1 temperature, X2 daily spend guard, and E1 streaming are done.)
5. **Burst D, your data:** E3 (model matrix) and X8 (prompt versions), only if Burst B showed you want them. (X6 import a case set and X7 compare runs are done.)
6. **Ongoing, while touching each area:** X17 doc consolidation (cut first), X18–X20 content, E10/E11 architecture.

## 6. Decisions only Ryan can make

- **License:** still open since the first review. The repository is public with no license, so it is "all rights reserved" by default.
- **NWA rule for mishaps (K2):** relax the rule or enforce it.
- **The nwa-data page (B18):** link it or drop it.
- **Catalog cap (X20):** what number.
- **Release:** Cloudflare Pages and the domain cutover remain unauthorized; nothing here assumes them.

Deliberately not proposed: accounts, a hosted backend, a database, a framework migration, or a test framework beyond `node --test`.
