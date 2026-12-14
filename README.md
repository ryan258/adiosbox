# Adiosbox

Ryan's AI playground is a shelf catalog of small experiments. Try a single prompt, compare two prompts or facts, run a two-step chain, or follow a branching LangGraph run. Every experiment has a share link, a written sample, and a beer-themed example you can read without a key. Open **Beer example** inside any workbench to see the input and written result, then load it when you want to try it. Open **Canary** for a harder case built to break that technique today, with a pass check you can read in the result. Open **Brewery mishap** for a funny case of the brewery going haywire, shaped like the beer example. The Run and Pick-up actions show their own model picks and base call budgets. Free models can send up to two additional automatic retries per run.

New to it? Read in this order: [the ELI5 handbook](docs/eli5-handbook.md), [The Missing Manual](docs/the-missing-manual.md) for a walkthrough, [Copy-and-paste examples](docs/copy-paste-examples.md) for ready-to-paste inputs, and [101 ways to use Adiosbox for fun, growth, and profit](docs/101-ways-to-use-this-project-for-fun-growth-and-profit.md) for ideas. See [Agent companies: where they stand](docs/agent-companies-reality.md) for the evidence behind the reality-check shelf and [Canaries in the coal mine](docs/canaries-in-the-coal-mine.md) for how to run and log the scored canaries.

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

`npm start` runs `python3 scripts/playground.py`.

Open [the local playground](http://127.0.0.1:1313/#experiments), pick a model, and run an example. The launcher redirects `localhost:1313` to `127.0.0.1:1313`. It builds on startup and reads the key once, so restart it after editing either the site or `.env`. Press Ctrl+C to stop. The launcher listens only on loopback and sends the key to OpenRouter from the local Python process. Keep `.env` private. Git ignores it and Hugo publishes only generated site files.

For the public visitor preview, use `hugo server --disableLiveReload` and open [the visitor preview](http://localhost:1313/#experiments). Hugo rebuilds after edits. Refresh the page to see them. Stop the local launcher first so the port is free. Hugo validates the catalog from [data/experiments](data/experiments) at build time. Each experiment's unique `slug` is its share-link anchor. Run `npm run check` for strict local and staging builds in temporary folders, rendered fixture and canary-key checks, and tests. Manual staging runs the same gate against the artifact it uploads. The test suite uses Python 3 for the launcher request contract and rendered HTML checks.

## Keep a case

In the local launcher, **Save case** keeps inputs, model picks, and prompt edits in your browser. Open **Saved cases** to restore or back up a setup. When you edit an open case, you can update it or save a copy. Enable draft recovery there to keep one edited workbench setup between sessions. **Restore latest draft** is available above the catalog once a draft exists. Save that setup as a case and export cases to back it up. The graph checkpoint and approved brief live in the tab. A result download carries its own request receipt. A run-record download carries the run ID, revisions, and recorded attempts, including retries and pick-up.

The launcher mirrors saved cases and the latest draft to `~/Documents/Adiosbox/cases.json` (set `ADIOSBOX_DATA` to use another folder), with a daily copy in `backups/`, and restores anything the browser lost on the next launch. It also appends every finished run to `runs/`: the run record, outputs, and a cost summary. Every workbench shows calls, tokens, reported cost, call time, and a session total after a run, and canary workbenches read the log in **Run history**. The files are private to your user account and never contain the key.

## Add or edit an experiment

1. Copy a definition with the same workbench type from [data/experiments](data/experiments). Keep existing slugs stable because links and saved cases use them. Give a new entry a unique order and a shelf from [data/shelves.yaml](data/shelves.yaml).
2. Write the input, instructions, and worked result together. Add an entry under the same slug in [beer examples](data/beer_examples.yaml), [canary examples](data/canary_examples.yaml), and [brewery mishaps](data/haywire_examples.yaml). Use the same fields as the workbench. Set beer examples, brewery mishaps, and copy-paste examples in Northwest Arkansas, with fictional people and businesses. Give scored shelf cases stable IDs and compute their keys using the [canary guide](docs/canaries-in-the-coal-mine.md).
3. Use the [catalog validator](layouts/_partials/validate-catalog.html) and [graph contract](layouts/_partials/graph-contract.html) for required fields and budgets. The browser entry point is [app.js](assets/js/app.js), which Hugo bundles into one fingerprinted file. Graph execution is in [graph-runtime.js](assets/graph-runtime.js), and the [comparison lab](assets/js/comparison-lab.js) handles graded comparisons. The [Python launcher](scripts/playground.py) validates local completion requests. Character, token, and graph call limits live in [limits.json](assets/limits.json), which the templates, browser code, and launcher all read.
4. Run `npm run check`. For browser acceptance, load the worked case and both alternatives. Check that labels, fields, call budgets, and output provenance stay with the case through navigation, a stopped run, and export.

## Comparison lab

The comparison lab covers fork repair, evidence tracing, blind model ratings, paired stop tests, reviewer comparisons, and a cold restart drill. If a call fails partway through, **Pick up unfinished calls** replays finished replies and resends only the unfinished calls (blind model comparison starts over instead so ratings stay blind). Usage totals describe the replies that reported usage. Attempts and retries appear in the downloaded run record. Exact-text and shape checks measure matching text and format. A person still evaluates meaning and evidence. The request details in a result export show which model and endpoint the app requested and what OpenRouter reported.

## Prompting techniques

Five lab workbenches test one prompting technique each: boundary examples, fact placement, dependency-first scheduling, a three-vote ballot, and schema-enforced JSON. Each has several sample cases and shows its full prompt under **Peek at the prompt**. Code grades every reply against an answer key you can edit. A blank model field uses the main model. For a controlled comparison, choose one specific model so every call goes to the same model. Open **Repeat and compare models** to repeat a case up to 10 times across added model IDs (capped at 90 base calls) and see a **Pass rates** table.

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

The build installs locked npm dependencies and uses Node from `.node-version`. It uses `https://adiosbox.com/` for production and the current deployment URL for branch previews. [Pages headers](https://developers.cloudflare.com/pages/configuration/headers/) apply a content security policy and ask search engines to skip Pages-hosted aliases.

After the first Pages build, verify the sample and one consented live run over HTTPS. Add `adiosbox.com` under the Pages project's **Custom domains** after checking its current web DNS records. Keep a record of existing DNS and any previous site before cutover. Verify the domain, HTTPS, share link, and live-run behavior after it connects. [Pages Hugo guide](https://developers.cloudflare.com/pages/framework-guides/deploy-a-hugo-site/) · [Pages custom domain setup](https://developers.cloudflare.com/pages/configuration/custom-domains/)
