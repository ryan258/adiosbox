# Experiment schema

One file in `data/experiments/` is one workbench. The build validates these rules ([validate-catalog.html](../layouts/_partials/validate-catalog.html), [graph-contract.html](../layouts/_partials/graph-contract.html), [play-contract.html](../layouts/_partials/play-contract.html)), so a missing field fails `npm run check` with the slug and the field it wants. This page says the same rules in one place. When they disagree, the validator wins; fix this page.

The fastest start is to copy an experiment of the same type and change it. Keep existing slugs stable: share links and saved cases use them.

## Every experiment

| Field | Required | Rule |
| --- | --- | --- |
| `slug` | yes | Lowercase words joined by `-`, unique. It is the share-link anchor. |
| `order` | yes | Positive whole number, unique. Sorts experiments inside a shelf. |
| `shelf` | yes | A `key` from [shelves.yaml](../data/shelves.yaml). A blurb that spells out a count ("Six ways…") must match the shelf, so update it when you add one. Every slug listed in `shelves.yaml`'s `startHere` array must also exist in `data/experiments/`. |
| `title`, `description` | yes | Shown on the catalog card and the workbench header. |
| `inputLabel`, `placeholder` | yes | Label and placeholder of the main input. |
| `layout` | no | How the reply is arranged (see [Layouts](#layouts)). Every label it names must appear in the worked result (a test checks this). |

Every slug also needs:

- one entry each in [beer_examples.yaml](../data/beer_examples.yaml), [haywire_examples.yaml](../data/haywire_examples.yaml) (`title`, `input`, `result`), and [canary_examples.yaml](../data/canary_examples.yaml) (`title`, `input`, `check`, `why`). Example `fields` may only use field keys the workbench has, and every input must fit the input limit.
- a prediction card in [plays.json](../data/plays.json): `question`, two to four `options`, `reason`, `check`, `probe.options`, and `focus` for `beer`, `canary`, and `haywire`. Optional: `key` (the correct option letter), `change` (the twist), `more` (one card per extra lab case), and `audit: true`, which appends the card's `check` to the prompt as a self-audit. See [prediction-coverage.md](prediction-coverage.md).

Limits come from [limits.json](../assets/limits.json): prompts and inputs up to `promptChars`/`inputChars` (48,000), example inputs up to the workbench's input limit, lab and ledger sample inputs up to 3,000 characters.

## Pick one workbench type

Exactly one of these shapes applies. The type sets the run button, the call budget, and the result area.

### Single prompt (1 call)

| Field | Required | Rule |
| --- | --- | --- |
| `instructions` | yes | The system prompt, within the prompt limit. |
| `sampleNotes` | yes | The worked input. |
| `sampleResult` | yes | The worked reply, written as the model should answer. |

### Chain (2 calls)

A single prompt plus `stageOne` (step 1's label) and `chain` with `title`, `instructions`, and `sampleResult` for step 2. Step 2 receives `{"originalInput", "stepOne"}` as JSON.

### Comparison (1 call per arm)

A single prompt plus `comparison` with `instructions` and `sampleResult` for prompt B. Also give `comparison.guide`, one sentence on what to compare; it is not validated, but the workbench shows it above the run buttons.

### Fact test (2 calls)

`sampleNotes` must contain exactly one `{{fact}}` marker. `factTest` needs `baseline`, `changed`, `baselineDecision`, `changedDecision`, `invariant`, and `sampleResult` (the changed case's worked reply); the top-level `sampleResult` is the baseline's.

### Graph (LangGraph, fixed budget)

| Field | Required | Rule |
| --- | --- | --- |
| `method` | yes | One paragraph: what each call does and where it stops. |
| `maxRequests` | yes | Must equal the mode's budget in `limits.json` `graphCalls`. |
| `sampleNotes` | yes | Within the input limit. |
| `sampleTrace` | yes | A list of `{title, text}` steps, as a real run would record them. |
| `graph.mode` | yes | One of the modes below. |
| `graph.nodes.<name>` | yes | `title` and `prompt` for every node the mode needs. |

| Mode | Calls | Nodes | Extra fields |
| --- | --- | --- | --- |
| `route` | 2 | classify, proceed, alternate | `graph.routes` with `proceed`, `alternate`, `stop` labels |
| `revise` | 4 | draft, review | — |
| `ledger` | 2 | draft | top-level `sampleMinutes`; every example needs `minutes` |
| `fork` | 3 | left, right, merge | — |
| `tree` | 7 | branchA, branchB, branchC, prune, childA, childB, finish | — |
| `checkpoint` | 2 | prepare, finish | `checkpointQuestion`; `graph.options`: two or more `{id, label, instruction}`, no `id: stop` |
| `adaptive` | 3 | profile, execute, review | `checkpointQuestion` |
| `orchestrated` | 5 | plan, specialist, assemble | `checkpointQuestion`; `graph.roleModels` with plan, specialist-1…3, assemble |
| `orchestrated-subgraphs` | 8 | plan, shape, work, assemble | as `orchestrated` |
| `evidence` | 2 | extract, rewrite | used by the evidence lab |

### Lab

| Field | Required | Rule |
| --- | --- | --- |
| `lab.mode` | yes | `blind`, `evidence`, `repair`, `stop`, `cost`, `cold`, or `prompt` |
| `lab.help`, `lab.runLabel` | yes | The lab's explanation and run button text. |
| `lab.roles` | yes | One `{key, label}` per role the mode needs: blind (first, second), evidence (extract, rewrite), repair (left, right, merge), stop (classify, proceed, alternate), cost (writer, baseline, challenger), prompt (comparison). |
| `lab.samples` | yes | At least one `{title, text}` worked step. |
| `lab.graph` or `lab.graphSpec` | evidence, repair, stop, cost | The slug of a graph experiment, or an inline graph, of mode evidence, fork, route, or revise respectively. |
| `sampleNotes` | non-prompt labs | Up to 3,000 characters. |

A **prompt-technique lab** (`mode: prompt`) also needs:

- `technique`: `boundary`, `placement`, `dependencies`, `ballot`, `canary`, or `schema` (schema also needs a `revise` graph);
- `fields`: the answer-key fields, `{key, label, optional?, sample?}`, including the grader's: boundary (expected, cue), placement (fact, expected, source), ballot (expected), canary (expected), schema (provider, expected, cue);
- `cases`: two or more `{title, input, fields}`; every required field filled, each value up to 800 characters;
- for canaries, `answerKind` (`number`, `cents`, `grid`, `action`, or `abstention`) and a stable `id` on every case. Compute canary keys with [canary-keys.py](../scripts/canary-keys.py), never with a model; see [Canaries in the coal mine](canaries-in-the-coal-mine.md).

## Layouts

`layout` arranges a reply that uses bold or heading section labels. Each value names labels from the worked result; `npm run check` fails if a named label never appears there.

| Key | Effect |
| --- | --- |
| `lead` | Shown first and larger. |
| `pin` | Pinned above the other sections as a card. |
| `takeaway` | The closing line, set apart. |
| `checklist` | A list section rendered as checkable items. |
| `spread` | A list section rendered as side-by-side cards. |
| `headline`, `fields`, `columns`, `group`, `grid`, `winners` | Field rows, table columns, grouping, and score grids for structured replies. |
| `tones` | Maps section labels to a tone: `good`, `warn`, `ask`, `act`, or `decide`. |

Anything a layout doesn't recognize falls back to plain Markdown, so a model that ignores the format still produces a readable result.

## Before you commit

1. `npm run check`: both builds, canary keys, and the tests.
2. In the browser: open the share link, read the sample, load all three companion cases, and check the call budget beside the run button.
3. If live calls are authorized: one run with a specific model, then download the run record.
