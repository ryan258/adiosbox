# Adiosbox

Ryan's AI playground is a shelf catalog of small experiments. Try a single prompt, compare two prompts or facts, run a two-step chain, or follow a branching LangGraph run. Every experiment has a share link, a written sample, and a beer-themed example you can read without a key. Open **Beer example** inside any workbench to see the input and written result, then load it when you want to try it. Open **Canary** for a harder case built to break that technique today, with a pass check you can read in the result. Open **Brewery mishap** for a funny case of the brewery going haywire, shaped like the beer example. The Run and Pick-up actions show their own model picks and base call budgets. Single-prompt, chain, A/B, and fact-test replies stream as they arrive (graph, lab, and prediction-review calls wait for the whole reply). Free models can send up to two additional automatic retries per run, never after a streamed reply has started showing text.

New to it? Read in this order: [the ELI5 handbook](docs/eli5-handbook.md), [The Missing Manual](docs/the-missing-manual.md) for a walkthrough, [Copy-and-paste examples](docs/copy-paste-examples.md) for ready-to-paste inputs, and [101 ways to use Adiosbox for fun, growth, and profit](docs/101-ways-to-use-this-project-for-fun-growth-and-profit.md) for ideas. See [Agent companies: where they stand](docs/agent-companies-reality.md) for the evidence behind the reality-check shelf and [Canaries in the coal mine](docs/canaries-in-the-coal-mine.md) for how to run and log the scored canaries.

## Predict, run, reveal

Every experiment opens with a prediction. Choose with one click or focus a choice and press its letter; **E** (Custom) focuses a field for typing or dictation, or skip at any time. **Reveal & investigate** works without a key: check the reasoning, try a twist (never calls a model), then return to the first case. The model never receives your prediction, and editing the input keeps any earlier response as reference rather than hiding it. **Challenge this answer** sends the case and current response to the main model for one extra call (may use credits); it counts toward session cost and the local run log while staying separate from benchmark scores. See [prediction coverage](docs/prediction-coverage.md) for the catalog map, benchmark generations, and recovery checks.

## Run locally

Use Python 3, Node.js 22, and Hugo. CI pins Hugo 0.168.0, and newer versions work locally. `npm run check` warns when your local Hugo version differs. Install the pinned browser dependency once from this folder:

```sh
npm ci --ignore-scripts
```

Create a private `.env` if you don't have one:

```sh
(umask 077 && touch .env)
```

Put your key on the `OPENROUTER_API_KEY=` line in `.env`, then start the playground. An `OPENROUTER_API_KEY` environment variable, when set, overrides the `.env` value.

```sh
npm start
```

For a one-word start from any folder, add this line to `~/.zshrc` and open a new terminal; then `ab` starts the launcher with rebuild-on-save and opens the browser:

```sh
alias ab='npm --prefix ~/Documents/ChatGPT/adiosbox.com run dev'
```

`npm start` runs `python3 scripts/playground.py`. `npm run open` does the same and opens the browser once the site is ready. `npm run dev` also rebuilds the site whenever you save an experiment, layout, or script (reload the page to see it); build errors print in the terminal and the last good site stays up.

Open [the local playground](http://127.0.0.1:1313/#experiments), pick a model, and run an example. The launcher redirects `localhost:1313` to `127.0.0.1:1313`. It reads the key once, so restart it after editing `.env`. Without `npm run dev` it builds only on startup, so restart it after editing the site too. Press Ctrl+C to stop. The launcher listens only on loopback and sends the key to OpenRouter from the local Python process. It stops at 500 calls a day as a guard against runaway loops (`ADIOSBOX_DAILY_CALLS` changes it; `0` turns it off), and a credit limit on the key at OpenRouter is the real spending cap. Keep `.env` private. Git ignores it and Hugo publishes only generated site files.

For the public visitor preview, use `hugo server --disableLiveReload` and open [the visitor preview](http://localhost:1313/#experiments). Hugo rebuilds after edits. Refresh the page to see them. Stop the local launcher first so the port is free. Hugo validates the catalog from [data/experiments](data/experiments) at build time. Each experiment's unique `slug` is its share-link anchor. Run `npm run check` for strict local and staging builds in temporary folders, rendered fixture and canary-key checks, and tests. Manual staging runs the same gate against the artifact it uploads. The test suite uses Python 3 for the launcher request contract and rendered HTML checks.

### If it won't start

| Message | Fix |
| --- | --- |
| `Install LangGraph once with: npm ci --ignore-scripts` | Run that command in this folder. |
| `Hugo is not installed` | `brew install hugo` (macOS), then start again. |
| `Port 1313 is busy` | Another launcher or `hugo server` is running. Find it with `lsof -iTCP:1313 -sTCP:LISTEN`, stop it, and start again. Or run a second launcher on another port: `ADIOSBOX_PORT=1320 npm start` (a new port starts with empty browser storage; saved cases come back from the disk copy). |
| `Set OPENROUTER_API_KEY in the project's .env file` | Put the key on the `OPENROUTER_API_KEY=` line in `.env`, then restart. |
| `the Hugo build failed` | Hugo's own error is printed just above. It usually names the experiment file and field that failed validation. |
| `cases.json is unreadable` (in **Saved cases**) | Copy the newest good file from `backups/` over `cases.json`, then restart. |

## Keep a case

In the local launcher, **Save case** keeps inputs, model picks, prompt edits, and prediction progress in your browser. Open **Saved cases** to restore or back up a setup. When you edit an open case, you can update it or save a copy. Enable draft recovery there to keep one edited workbench setup between sessions. **Restore latest draft** is available above the catalog once a draft exists. Save that setup as a case and export cases to back it up. Live graph execution stays in the tab; a saved proposal can reopen at its approval step (checking that role models still match). A result download carries its own request receipt, and run exports open with a **Setup** section (inputs, prompts, answer-key fields, and cost) alongside the run ID, revisions, and recorded attempts, including retries and pick-up.

The launcher mirrors saved cases and the latest draft to `~/Documents/Adiosbox/cases.json` (set `ADIOSBOX_DATA` to use another folder), with a daily copy in `backups/` (the newest 30 are kept), and restores anything the browser lost on the next launch (keeping draft recovery off if you disabled it in that browser). It also appends every settled run (finished, failed, or canceled) to `runs/`: the run record, all outputs, and a cost summary. Every workbench shows calls, tokens, reported cost, call time, and a session total after a run, canary workbenches read the log in **Run history**, the **Run log** under Saved cases lists every run across experiments with cost totals, CSV downloads, each run's saved outputs, and a side-by-side comparison of any two runs, **Import cases** takes your own case set as a CSV or JSON Lines file, and **Rerun this experiment’s cases** reruns every saved case of one experiment on a new model and downloads a side-by-side report. The folder and files are private to your user account and never contain the key. Two browsers on one launcher (say, Chrome and a private window) can't overwrite each other's saves: a save made from an older read is refused, merged with the disk copy (the newer save of a case wins), and retried. A deletion travels the same way: the disk copy remembers it for 30 days, so another browser drops its copy instead of bringing it back, unless that browser saved the case again after the deletion. Importing an export brings a deleted case back on purpose.

## Add or edit an experiment

1. Copy a definition with the same workbench type from [data/experiments](data/experiments). Add its matching entry in [the prediction catalog](data/plays.json). Keep existing slugs stable because links and saved cases use them. Give a new entry a unique order and a shelf from [data/shelves.yaml](data/shelves.yaml).
2. Write the input, instructions, and worked result together. Add an entry under the same slug in [beer examples](data/beer_examples.yaml), [canary examples](data/canary_examples.yaml), and [brewery mishaps](data/haywire_examples.yaml). Use the same fields as the workbench. Set beer examples, brewery mishaps, and copy-paste examples in Northwest Arkansas, with fictional people and businesses. Give scored shelf cases stable IDs and compute their keys using the [canary guide](docs/canaries-in-the-coal-mine.md).
3. [The experiment schema](docs/experiment-schema.md) lists every field each workbench type needs. Use the [catalog validator](layouts/_partials/validate-catalog.html) and [graph contract](layouts/_partials/graph-contract.html) for required fields and budgets. The browser entry point is [app.js](assets/js/app.js), which Hugo bundles into one fingerprinted file. Graph execution is in [graph-runtime.js](assets/graph-runtime.js), and the [comparison lab](assets/js/comparison-lab.js) handles graded comparisons. The [Python launcher](scripts/playground.py) validates local completion requests. Character, token, and graph call limits live in [limits.json](assets/limits.json), which the templates, browser code, and launcher all read.
4. Run `npm run check`. For browser acceptance, load the worked case and both alternatives. Check that labels, fields, call budgets, and output provenance stay with the case through navigation, a stopped run, and export.

## Comparison lab

The comparison lab covers fork repair, evidence tracing, blind model ratings, paired stop tests, reviewer comparisons, and a cold restart drill. If a call fails partway through, **Pick up unfinished calls** replays finished replies and resends only the unfinished calls (blind model comparison starts over instead so ratings stay blind). Usage totals describe the replies that reported usage. Attempts and retries appear in the downloaded run record. Exact-text and shape checks measure matching text and format. A person still evaluates meaning and evidence. The request details in a result export show which model and endpoint the app requested and what OpenRouter reported.

## Prompting techniques

Five lab workbenches test one prompting technique each: boundary examples, fact placement, dependency-first scheduling, a three-vote ballot, and schema-enforced JSON. Each has several sample cases and shows its full prompt under **Peek at the prompt**. Code grades every reply against an answer key you can edit. A blank model field uses the main model. For a controlled comparison, choose one specific model and set **Temperature** under **Your setup** (0–2) so every call uses the same model and sampling setting. Open **Repeat and compare models** to repeat a case up to 10 times across added model IDs (capped at 90 base calls) and see a **Pass rates** table with a 95% range per cell (5 of 5 passes still only rules out rates below 57%).

## Call trace

**Call trace** in the page header shows up to 20 recent requests and responses as JSON, including prompts, replies, retries, and completion outcomes. Blind comparison calls appear after reveal. The key is redacted. The trace lives in page memory and clears with **Clear**, **Clear trace**, or when you leave the page.

## OpenRouter in hosted builds

GitHub Pages and Cloudflare Pages show a visitor key field. A run sends the visitor’s key and the prompt and input for each call straight to OpenRouter. Later calls can include generated handoffs, review replies, and approved assignment details. The visitor can reuse the key until the page is reloaded or the key is cleared. The site uses no persistent browser storage for keys, notes, or results.

The model picker uses the public OpenRouter catalog and accepts a full model ID by paste. It defaults to the [OpenRouter free model router](https://openrouter.ai/openrouter/free), subject to availability and rate limits. A share link includes only the page address and experiment anchor.

## GitHub Pages staging

Keep the source in `ryan258/adiosbox`. In the repository, set **Settings → Pages → Source** to **GitHub Actions**. After the workflow is on `main`, use **Actions → Publish GitHub Pages staging → Run workflow** to publish. To stage a separate branch, allow that branch in the repository’s `github-pages` environment and select it when running the workflow.

The staging build uses the Pages URL reported by GitHub, including the repository path, and marks the page `noindex`. Treat the staging URL and repository as public. **Verify Adiosbox** builds and runs checks for pull requests and pushes to `main`. Staging publication uses the separate manual workflow. [GitHub Pages setup](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

Record the tested commit SHA and URL. Check a deep link, its written sample, its beer example, its canary, and its brewery mishap without a key. In the browser, check the catalog, sample loading, model picker, approval, pick-up, and handoff with keyboard and Voice Control at a narrow viewport and increased zoom. Measure first page and graph load on the device you plan to use. On loopback, save, update, export, and import a case. Turn draft recovery on, edit an input, reload, and restore it. Check the hosted CSP and robots directives over HTTPS. If live calls are authorized, try one specific-model single run and one provider-pinned schema comparison. Check the displayed call counts, requested model, reported result, and available usage.

## Cloudflare Pages

Use the existing `adiosbox.com` Cloudflare zone. When release is authorized, connect the source repository in Workers & Pages, then configure these settings.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Build command | `sh scripts/build-pages.sh` |
| Build output directory | `public` |
| Build environment variables | `HUGO_VERSION=0.168.0` and `SKIP_DEPENDENCY_INSTALL=1` in Production and Preview |

The build installs locked npm dependencies, uses Node from `.node-version`, and runs the same `npm run check` gate as CI before building, so a commit the checks reject fails instead of publishing. The gate's launcher tests use the build image's Python 3. The build uses `https://adiosbox.com/` for production and the current deployment URL for branch previews. [Pages headers](https://developers.cloudflare.com/pages/configuration/headers/) apply a content security policy and ask search engines to skip Pages-hosted aliases.

After the first Pages build, verify the sample and one consented live run over HTTPS. Add `adiosbox.com` under the Pages project's **Custom domains** after checking its current web DNS records. Keep a record of existing DNS and any previous site before cutover. Verify the domain, HTTPS, share link, and live-run behavior after it connects. [Pages Hugo guide](https://developers.cloudflare.com/pages/framework-guides/deploy-a-hugo-site/) · [Pages custom domain setup](https://developers.cloudflare.com/pages/configuration/custom-domains/)
