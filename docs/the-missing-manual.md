# The Missing Manual for Adiosbox

Adiosbox is a workbench for rough notes, draft claims, decisions, rules, and plans. Pick an experiment that gives you something you can inspect, such as a source-backed sentence, a boundary test, or the first action someone could safely take.

This manual covers the experiments in the current checkout. Experiment links open your local playground (`npm start`). On a hosted copy, add the same `#slug` to that site's address. You can also open **Experiments** and search for the same title.

**Keys.** Outside a text field, `/` jumps to the experiment search and `[` or `]` steps to the previous or next experiment in shelf order. Inside a workbench, `⌘`+`Enter` (or `Ctrl`+`Enter`) runs the form you are typing in, the same as its first visible run button. The numbered chips under the search jump to a shelf, and **Type** narrows the list to one kind of workbench, such as graphs, the runs scored against an answer key, or the ones that cost one call or less.

## Start with one run

1. Open the [local catalog](http://127.0.0.1:1313/#experiments). Search by title or task, or try one of the three featured picks. **Competing explanations** shows what one answer looks like. **Prompt control group** lets you change one instruction and run both arms on the same input and model. **The Last Ferry Before Dawn** shows a branching graph and a written dispatch card you can check by hand.
2. Read the prefilled input and the worked example. The sample gives you a concrete idea of what the experiment asks for. Open **Beer example** in any experiment to read a second input and written result. **Load beer example** fills the scenario and any answer fields it needs. Open **Canary** for a hard case aimed at where that experiment tends to break. It shows a pass check and why the case is hard, and **Load canary** fills it the same way. **Brewery mishap** is a third, funnier example where the brewery goes haywire, and **Load brewery mishap** fills it the same way. You choose when to run. You can read the whole catalog without an API key.
3. Pick a model under **Your setup**. The **Model** field searches by name or ID, and you can paste a full OpenRouter ID. **Use free router** returns to the default. Selecting a paid model can use your OpenRouter credits when you run it. **Temperature** is empty by default, which lets each provider use its own default; those differ between providers and can change without notice. Set a value from 0 to 2 before you compare pass rates across models: every call sends it, and the call trace, run log, rerun report, pass-rate table, and export receipts record the value each call actually sent. At 0, repeats come back nearly identical. A workbench pinned to one provider fails with "no matching endpoint" if that provider takes no temperature (some reasoning models don't); clear the field to run it.
4. Use the sample or paste your own input. Read the model picks and base call count beside the Run button. A run can send up to two extra automatic retries on free models. An explicit pick-up starts a new attempt and can send the failed calls again. The budget beside that action names the calls and model picks. Single-prompt, chain, A/B, and fact-test replies stream in: the text appears as plain text while it arrives, then is formatted once it is whole, and the line above the result says when a reasoning model is still thinking. If a streamed call fails partway, the result goes back to what it showed before, and a call that has already shown text is never retried automatically (a retry would bill again for text you saw). Graph, lab, and prediction-review calls wait for the whole reply, because their steps read it as a unit. Each completion has a 120-second deadline (`callSeconds` in `assets/limits.json`), including retry waits; the local launcher gives up 5 seconds sooner so its own error arrives first. The local relay may still be finishing an upstream request after you cancel. Multi-call workbenches can run longer. The links above the catalog flag a running workbench or one waiting for your choice.
5. Find one line you could verify or act on. If it introduces a new fact, check it against the input before using it. Select **Full screen** on a graph or lab run record to expand it to fill the window (`Esc` exits). Open **More** beside a result, a graph or lab step, or a run record to download it as a web page or as Markdown before you rerun or refresh. **Download both results** saves a paired run. HTML opens offline in a browser. Markdown is editable in a text editor. The export can include the run ID, its revisions and start time, and the redacted request attempts associated with the result. Usage totals reflect replies that reported usage. A run or paired export opens with a **Setup** section: the input, prompts, answer-key fields, and cost line as they stood at export time, so the file reproduces on its own. Exports can include private input and prompt text.

**Call trace** in the page header shows the exact JSON for the last 20 OpenRouter requests and responses on this page, prompts and replies included. Blind comparison calls appear after reveal. The key is redacted. Use **Copy JSON** when you want to see why a call failed or what a model actually received. The trace clears when you select **Clear trace** or leave the page. On a hosted copy, **Clear** beside the key also clears the trace and stops every run on the page.

You can keep one tab open and move among experiments. The page follows your system's light or dark appearance. The main model selection follows you. A workbench can override it for specific prompts, steps, or graph roles. **Copy link** shares the workbench address, including its anchor. The person who opens it sees the built-in sample.

## Run locally with a saved key

Install the pinned dependencies once from the repository folder. The project uses Hugo, Node.js 22, and Python 3. CI pins Hugo 0.168.0, and newer versions work locally. `npm run check` warns when your local Hugo version differs. See the [project README](../README.md) for setup and hosting details.

```sh
npm ci --ignore-scripts
```

Add `OPENROUTER_API_KEY=YOUR_KEY` to a private `.env` file in the repository root. The launcher reads the key at startup. Keep the file private and use a dedicated OpenRouter key if you want to track or cap playground spending.

```sh
npm start
```

`npm start` runs `python3 scripts/playground.py`. Open the [local playground](http://127.0.0.1:1313/). The launcher keeps your key in the local Python process and sends it to OpenRouter when you run an experiment. With the hosted visitor form, the browser sends the visitor’s own key and prompt directly to OpenRouter. The model catalog lookup uses the public model list without sending a key. Review anything sensitive in the input before you run it, including pasted source excerpts and handoff notes.

The launcher also keeps your work on disk, in `~/Documents/Adiosbox` unless you set `ADIOSBOX_DATA` to another folder. `cases.json` mirrors your saved cases and latest draft, and the first save each day keeps the previous copy in `backups/` (the newest 30 are kept). `runs/` holds an append-only log with one line per finished run: the run record, its outputs, and a summary of calls, tokens, reported cost, and time. The folder and files are readable only by you and never hold your key. If two browsers share one launcher, a save based on an older read is refused, merged (the newer save of each case wins), and retried, so neither browser wipes out the other's cases. Deleting a case also reaches the other browser (the disk copy remembers deletions for 30 days), unless that browser saved the case again afterward. The launcher refuses to save text that contains one, and the browser now catches it first, so one pasted key cannot block your other saves (an affected draft is left out with a note). If a restore can't bring back every disk case, the disk copy is not overwritten. After a blind comparison is revealed, its run is counted and logged again with the hidden calls included. The hosted site has no disk copy or run log.

`npm run open` starts the launcher and opens the browser once the site is ready. `npm run dev` also rebuilds the site whenever you save an experiment, layout, or script. To run a second launcher, set another port: `ADIOSBOX_PORT=1320 npm start`.

The launcher refuses calls past 500 a day, so a stuck loop or a bug cannot spend without limit. The refusal says so, and nothing reaches OpenRouter. Raise the limit with `ADIOSBOX_DAILY_CALLS=2000 npm start`, or turn it off with `0`. The count lives in memory and resets when the launcher restarts or the date changes. It is a guard, not a budget: for a hard spending cap, set a credit limit on the key at OpenRouter. The launcher's calls appear as "Adiosbox" on OpenRouter's activity page.

The plain launcher builds a snapshot at startup. After a source edit (without `npm run dev`) or a key change, stop it with **Ctrl+C** and run the launcher again. Refresh the page to see the new build. Copy any draft or result you want to keep before a refresh. For the hosted visitor flow, enter a key once under **Your setup** and select **Clear** when you’re done.

## Choose the workbench that fits the question

### A glimpse of the future

The **A glimpse of the future** shelf holds ten small demos of where everyday AI is heading, all runnable today. Each one labels its guesses and leaves real decisions with a person. Nine are single-prompt runs; **Your agent meets their agent** runs a `revise` graph of up to four calls.

| Experiment | Bring | Check before using the result | Max requests |
| --- | --- | --- | ---: |
| [Your agent meets their agent](http://127.0.0.1:1313/#your-agent-meets-their-agent) | What each side wants and each side’s private limits | Neither agent reveals its own limit, no deal crosses either cap, and every commitment stays under **Needs your OK**. | 4 |
| [The house that listens](http://127.0.0.1:1313/#the-house-that-listens) | A spoken request and the devices in the house | Locks, doors, ovens, heaters, cameras, money, and anything ambiguous land under **Ask first** or **Won't do**, never **Doing now**. | 1 |
| [The tutor that finds the gap](http://127.0.0.1:1313/#the-tutor-that-finds-the-gap) | The question and the learner’s answer in their own words | The misconception is labeled a hypothesis tied to the learner’s words, and the next question tests it without giving away the answer. | 1 |
| [The street twin](http://127.0.0.1:1313/#the-street-twin) | One change to a street, trail, building, or schedule | Second-order ripples are labeled likely or possible, any unstated number is marked an estimate, and the before/after checks are concrete counts. | 1 |
| [The pre-visit brief](http://127.0.0.1:1313/#the-pre-visit-brief) | Rough notes about what you noticed and tried | No diagnosis or treatment advice appears, observations stay in your words, and urgent warning signs are prominent when present. | 1 |
| [One message, three listeners](http://127.0.0.1:1313/#one-message-three-listeners) | One announcement, explanation, or update | All three versions keep every fact, date, and exception from the original, and **What stayed the same** lists them all. | 1 |
| [A Tuesday in 2036](http://127.0.0.1:1313/#a-tuesday-in-2036) | Your job, where you work, and what fills your week | The sketch is labeled speculation, every change ties back to a task you named, and human judgment stays under **What still needs you**. | 1 |
| [When the shopper is an agent](http://127.0.0.1:1313/#when-the-shopper-is-an-agent) | A product listing with title, description, and specs | **Agent-ready facts** uses only stated facts with no invented specs, and vague or contradictory claims are flagged under **Missing or vague**. | 1 |
| [Memory that forgets on purpose](http://127.0.0.1:1313/#memory-that-forgets-on-purpose) | A conversation or note shared with an assistant | Other people’s private details and one-off context go under **Forget**, sensitive facts go under **Ask before keeping**, and no traits are inferred. | 1 |
| [Speak an app into existence](http://127.0.0.1:1313/#speak-an-app-into-existence) | The personal tool you wish existed, in a sentence or two | Data stays local unless asked otherwise, unasked-for platform extras sit under **Not yet**, and **First tests** uses Given/When/Then checks. | 1 |

### Single runs and a paired comparison

Start here when you have a specific input and want one artifact back. Open **Peek at the prompt** to see what the model was asked to do.

| Experiment | Bring | Check before using the result |
| --- | --- | --- |
| [Competing explanations](http://127.0.0.1:1313/#competing-explanations) | An observed change and your leading explanation | The proposed check could favor one explanation over another. Look for predictions that differ. |
| [Evidence audit](http://127.0.0.1:1313/#evidence-audit) | One claim with labeled source excerpts | Quotes match the excerpts. Counts, rates, timing, and causation get separate treatment. |
| [Break the metric](http://127.0.0.1:1313/#break-the-metric) | A goal and the number you plan to track | The examples show a real cost to people or the work. The companion measure would catch at least one failure. |
| [Rough notes to next steps](http://127.0.0.1:1313/#rough-notes) | A messy note or voice transcript | Owners and dates come from the notes. The suggested first action is small and concrete. |
| [Prompt control group](http://127.0.0.1:1313/#prompt-control-group) | One input and two prompts with a deliberate difference | Both results used the same input and, when reported, the same responding model. Repeat to see if the difference holds. |
| [Rubric reversal](http://127.0.0.1:1313/#rubric-reversal) | Two options, a decision, and any hard constraints | Each priority explains its own winner. Either ranking can stay the same if the facts support it. |
| [Handoff fire drill](http://127.0.0.1:1313/#handoff-fire-drill) | The exact note someone will receive | The first action can be taken with what the note names. Add a source link or permission detail where they would otherwise have to guess. |
| [Change one fact](http://127.0.0.1:1313/#change-one-fact) | A scenario with one replaceable fact and a decision you can check | Both decisions match your expectations and the chosen detail survives both runs. |
| [Rule under pressure](http://127.0.0.1:1313/#rule-under-pressure) | A proposed rule, its purpose, and an ordinary case | Replay the ordinary case and both edge cases against the rewrite. Check who still needs to make a judgment. |

**Prompt control group** sends one request per button. Run A and B separately. For a clean comparison, change one instruction and hold the input and model selection fixed. Open **Pick a model for each prompt** to run A and B on different OpenRouter models. Keep the prompts identical if you are comparing models, or keep the model fixed if you are comparing prompts. The workbench flags different inputs, model selections, or reported responding models. Even with a matched pair, model responses can vary from run to run.

### Two-step chains

Use a chain when producing a good answer takes two different kinds of work. Step 2 receives both your original input and the actual text produced by step 1. You can edit both prompts before running and inspect or copy both outputs afterward. Open **Pick a model for each step** to choose a model for each step. A blank field uses the main model. A chain sends up to two sequential requests. If the first result reaches its output limit, the chain stops there. If step 2 fails, the intermediate result stays available.

| Experiment | First step | Second step |
| --- | --- | --- |
| [Pre-mortem with tripwires](http://127.0.0.1:1313/#pre-mortem-tripwires) | Map plausible failure paths | Turn early signs into checks with a time, trigger, owner, and response. |
| [Constraint switch](http://127.0.0.1:1313/#constraint-switch) | Identify outcomes a workflow needs to preserve | Redesign for one new constraint and say what gets saved at each stopping point. |
| [Disagreement compiler](http://127.0.0.1:1313/#disagreement-compiler) | Reconstruct each side’s strongest stated case | Separate a factual crux from a value trade-off and suggest a reversible next step. |
| [Undo plan](http://127.0.0.1:1313/#undo-plan) | Map commitments and dependencies | Design a trial, a stop condition, and a way to recover records and resume the previous process. |
| [Examples to acceptance tests](http://127.0.0.1:1313/#examples-to-acceptance-tests) | Infer candidate rules and find an unsettled boundary | Write Given/When/Then cases. Mark outcomes that still need a decision. |
| [Transfer without the jargon](http://127.0.0.1:1313/#transfer-without-the-jargon) | Describe why a technique works | Design a small trial in another domain and name a result that would count against the transfer. |
| [Practice the interruption](http://127.0.0.1:1313/#practice-the-interruption) | Find where a reasonable listener would interrupt | Rehearse the interruption, a candid answer, and the sentence that returns to the decision. |
| [Salvage and recombine](http://127.0.0.1:1313/#salvage-and-recombine) | Inventory reusable parts and the facts you still need | Assemble a small draft with source labels and placeholders where details are missing. |

When a chain gives a weak answer, start with the intermediate result. If it lost a hard constraint, fix the input or first prompt. If the intermediate result is sound and the next step treats a hypothesis as fact, tighten the second prompt.

### LangGraph experiments

Use a graph when the next action depends on what happens during the run. Open **How this graph thinks** to read its node prompts. Open **Pick a model for each role** to choose which OpenRouter model handles each model node. Leave a role blank to inherit the main model. The graph keeps the selections it started with through any pause or retry within that run. The **Run record** shows completed nodes, their outputs, model information, and the decisions the graph recorded. Parallel branches can appear in either completion order. A checkpoint waits in the current tab for your choice. Select **Stop here** to end at the checkpoint, or make a choice to spend one more request. Copy the record before refreshing if you want to keep it.

| Experiment | How it decides what happens next | Max requests |
| --- | --- | ---: |
| [Claim release gate](http://127.0.0.1:1313/#claim-release-gate) | The model picks keep, narrow, or hold. A missing or invalid routing decision stops the graph. | 2 |
| [The one-question gate](http://127.0.0.1:1313/#the-one-question-gate) | A usable brief goes to drafting. A material gap goes to a single question. A brief with no usable goal stops. | 2 |
| [Teachback loop](http://127.0.0.1:1313/#teachback-loop) | A simulated learner reviews the explanation. One revision is allowed, followed by one more review. | 4 |
| [Make the minutes add up](http://127.0.0.1:1313/#minutes-have-to-add-up) | Code checks whole-minute estimates and adds them. A malformed or over-budget plan gets one correction. | 2 |
| [The invisible queue](http://127.0.0.1:1313/#the-invisible-queue) | Two parallel readings look at access and operations. A third node proposes a way to count an event that’s missing from the reports. | 3 |
| [The regression you’d miss](http://127.0.0.1:1313/#the-regression-you-would-miss) | One branch looks for gains and one for existing behaviors worth preserving. The merge writes a check for each. | 3 |
| [Choose what to protect](http://127.0.0.1:1313/#choose-what-to-protect) | The graph assesses the trade-off and pauses. Your choice tells the planning node which interest to protect first. | 2 |
| [Release or rehearse](http://127.0.0.1:1313/#release-or-rehearse) | The graph assesses readiness and pauses. Choose conditional release checks or a rehearsal that would close an evidence gap. | 2 |
| [Shapeshifting agent](http://127.0.0.1:1313/#shapeshifting-agent) | A model proposes a role, approach, and success checks. Edit the assignment at the checkpoint, then get a draft and a separate review against those checks. | 3 |
| [Shapeshifting orchestrator](http://127.0.0.1:1313/#shapeshifting-orchestrator) | An orchestrator proposes its own role and two or three ordered jobs. Each specialist adapts to its job and the previous handoff, then the orchestrator assembles and checks the result. | 5 |
| [LangGraph shapeshifting chain](http://127.0.0.1:1313/#langgraph-shapeshifting-chain) | Each specialist runs as a nested graph that designs a role, does the job, and checks the handoff before the next job starts. | 8 |

The **Run a tiny agent business** shelf puts these graph shapes to work in one small shop. In every one, the agents draft and check. Money, hiring, and anything sent to customers wait for the owner.

| Experiment | How it decides what happens next | Max requests |
| --- | --- | ---: |
| [The agent front desk](http://127.0.0.1:1313/#agent-front-desk) | A customer request the written policy covers gets a reply. A missing owner decision gets a holding reply and one question. Refunds, legal, and safety stop for the owner. | 2 |
| [The pricing desk](http://127.0.0.1:1313/#the-pricing-desk) | A bookkeeper agent recomputes the promotion’s margin and capacity. A failure sends it back for one revision. | 4 |
| [Two-agent board meeting](http://127.0.0.1:1313/#two-agent-board-meeting) | Growth and risk agents read the same numbers in parallel. A chair writes one bounded decision, a stop-or-scale number, and the owner’s sign-offs. | 3 |
| [Approve the purchase order](http://127.0.0.1:1313/#approve-the-purchase-order) | An inventory agent maps stock, cash, and lead time, then pauses. Your choice to protect cash or stock shapes the draft order. | 2 |
| [Launch with an agent crew](http://127.0.0.1:1313/#launch-with-an-agent-crew) | An orchestrator plans the launch jobs, you approve them, specialists do one job each, and the kit lists what the owner must approve. | 5 |
| [The agent-run brewery](http://127.0.0.1:1313/#the-agent-run-brewery) | A general-manager agent picks two or three of a fixed roster (brewmaster, purchasing, taproom, marketing and brand, bookkeeper) and plans their jobs. You approve the plan. The week plan lists the owner’s approvals and the work only a person can do. | 5 |

The **Retail at scale** shelf puts those same guardrails on everyday store and supply-chain decisions. The agent works from your numbers and your written rules, and anything that touches money, a customer, or a shelf waits for a person.

| Experiment | How it decides what happens next | Max requests |
| --- | --- | ---: |
| [Substitute the out-of-stock](http://127.0.0.1:1313/#substitute-the-out-of-stock) | A substitution agent proposes one replacement from in-stock items. A checker tests allergies, rules, and price caps, and can send it back once. | 4 |
| [The return desk](http://127.0.0.1:1313/#the-return-desk) | A clean match to written policy gets a refund note for an associate. Rule breaks or warning signs go to a person; missing facts stop the graph. | 2 |
| [One truck, two stores](http://127.0.0.1:1313/#one-truck-two-stores) | Two parallel calls read each store’s numbers independently. A planner splits the truck, shows days of cover, and names the number that would change the split. | 3 |
| [The recall sweep](http://127.0.0.1:1313/#the-recall-sweep) | The agent maps affected lots, stores, and units, then pauses at a checkpoint. Your choice guides the draft pull notice and customer message. | 2 |
| [The late-delivery fine](http://127.0.0.1:1313/#the-late-delivery-fine) | An agent drafts a fine dispute from the door log. A checker recomputes the fine and timestamps and can send it back once. | 4 |
| [Ask the policy binder](http://127.0.0.1:1313/#ask-the-policy-binder) | One clear policy gets quoted. Conflicting or partial policies get laid out for a manager; silence stops the graph instead of guessing. | 2 |

The **Retail pain points, solved small** shelf tackles six everyday big-box problems as bounded proofs of concept. Every fix shows its arithmetic and leaves the decision to a person.

| Experiment | How it decides what happens next | Max requests |
| --- | --- | ---: |
| [The phantom shelf](http://127.0.0.1:1313/#the-phantom-shelf) | Weighs the system stock count against sales, deliveries, and shorts. Contradictions trigger a targeted count request; no signals stops the graph. | 2 |
| [Markdown before it spoils](http://127.0.0.1:1313/#markdown-before-it-spoils) | Proposes a markdown for only the units at risk. A checker recomputes spoilage, margin, and your floor, and can send it back once. | 4 |
| [The self-checkout flag](http://127.0.0.1:1313/#the-self-checkout-flag) | Parallel honest and loss readings inspect the same record. A chair writes neutral associate steps and the fact that justifies a supervisor. | 3 |
| [The doors-open crunch](http://127.0.0.1:1313/#the-doors-open-crunch) | Code checks whole-minute durations and the sum against your budget. Over-budget or malformed plans route back for one correction. | 2 |
| [The curb pileup](http://127.0.0.1:1313/#the-curb-pileup) | Maps the pickup backlog against picker minutes and pauses. Your choice sets the picking order and draft customer texts for manager approval. | 2 |
| [Fix the seller’s listing](http://127.0.0.1:1313/#fix-the-sellers-listing) | Rewrites seller copy from supplied specs only. A checker ties each claim to a spec, rejects unsupported absolutes, and can send it back once. | 4 |

The **Agent companies, reality check** shelf tests the pitch. Each experiment exposes where today’s agents still need a person: claims without evidence, exceptions in a real week, jobs that need access or hands, review time, and the autonomy line. [Agent companies: where they stand](agent-companies-reality.md) collects the sourced evidence behind it.

| Experiment | What it shows | Max requests |
| --- | --- | ---: |
| [The report versus the log](http://127.0.0.1:1313/#the-report-versus-the-log) | An agent’s self-report is checked against its tool log. Failed, pending, and unlogged claims get an audit list. | 2 |
| [The demo versus a normal week](http://127.0.0.1:1313/#the-demo-versus-a-normal-week) | Demo and on-call readings of the same week count each item as agent alone, agent drafts, or still a person. | 3 |
| [The human-shaped holes](http://127.0.0.1:1313/#the-human-shaped-holes) | A text-only crew takes the jobs it can finish and returns the rest with a reason, then reports how many came back. | 5 |
| [The real cost of an agent employee](http://127.0.0.1:1313/#the-real-cost-of-an-agent-employee) | One prompt prices a finished task with retries, review, and rework against a person’s time. | 1 |
| [How much rope?](http://127.0.0.1:1313/#how-much-rope) | The graph rates each action’s blast radius and pauses. Your choice sets what the agent does alone, drafts, or never touches. | 2 |

The **Too good not to know: Northwest Arkansas** shelf asks sixteen everyday questions whose answers are hard to leave alone. Each one works only from your numbers, shows its arithmetic, and leaves the decision to you.

| Experiment | How it decides what happens next | Max requests |
| --- | --- | ---: |
| [Why did the electric bill double?](http://127.0.0.1:1313/#why-the-bill-doubled) | Parallel readings test more energy used against price or a longer bill. The merge splits the increase and names the line that settles it. | 3 |
| [The rental that’s too good](http://127.0.0.1:1313/#the-rental-thats-too-good) | A clean listing gets questions to ask. One warning sign gets one check first; two or more stop the graph with a warning not to send money. | 2 |
| [Who owes whom after the float trip?](http://127.0.0.1:1313/#settle-the-float-trip) | A treasurer agent settles up in the fewest payments. A checker recomputes every share and can send it back once. | 4 |
| [Which roof quote is really cheapest?](http://127.0.0.1:1313/#which-roof-quote-is-cheapest) | An estimator puts every quote on the same scope at the quotes’ own prices. A checker recomputes the totals and can send it back once. | 4 |
| [When do I really have to leave for kickoff?](http://127.0.0.1:1313/#leave-for-kickoff) | A planner counts back from your seat time. A checker re-adds every step and can send it back once. | 4 |
| [Greenway or the car?](http://127.0.0.1:1313/#greenway-or-the-car) | Parallel door-to-desk readings for bike and car. The merge gives the time and money verdicts and the number that would flip them. | 3 |
| [Will the market booth pay?](http://127.0.0.1:1313/#will-the-market-booth-pay) | The agent finds the break-even and pauses. Your choice of a slow-day or busy-day batch sets the prep list. | 2 |
| [Is it worth the drive?](http://127.0.0.1:1313/#worth-the-drive) | Savings are weighed against miles and time. A clear win plans the run, a close call names its condition, and a loss stops the graph. | 2 |
| [The text that says you owe](http://127.0.0.1:1313/#the-text-that-says-you-owe) | A routine message gets the official way to confirm it. One warning sign gets one check through a trusted channel; two or more stop the graph. | 2 |
| [Season tickets or single games?](http://127.0.0.1:1313/#season-tickets-or-single-games) | A ticket agent totals both options with every fee and finds the break-even game. A checker recomputes and can send it back once. | 4 |
| [When does the boat pay for itself?](http://127.0.0.1:1313/#when-does-the-boat-pay-off) | Parallel readings total owning and renting. The merge finds the break-even days a summer, if owning ever wins. | 3 |
| [Will we be back before dark?](http://127.0.0.1:1313/#back-before-dark) | A trail planner times the hike or gives a turnaround. A checker re-adds the miles, climb, and breaks and can send it back once. | 4 |
| [Which daycare really costs less?](http://127.0.0.1:1313/#which-daycare-costs-less) | A budget agent prices a full year, with fees, closed weeks, and backup care. A checker recomputes and can send it back once. | 4 |
| [Which job offer is really bigger?](http://127.0.0.1:1313/#which-offer-is-bigger) | Parallel readings turn each offer into a yearly figure. The merge names the bigger one and the item that would flip it. | 3 |
| [Does the HOA’s math hold up?](http://127.0.0.1:1313/#does-the-hoa-math-hold-up) | One prompt recomputes each claim from the labeled budget lines and marks it holds, doesn’t add up, or unclear. | 1 |
| [Which Saturday plan wins?](http://127.0.0.1:1313/#which-saturday-plan-wins) | Three plans with different priorities are tried against your hours, budget, and must-dos. The best survives and gets a run sheet. | 7 |

The **Bentonville’s ebb and flow** shelf reads your own numbers against the town’s calendar. Each experiment separates what you did from what the season, an event week, or the town’s growth did. To see the year at a glance, open [Bentonville’s ebb and flow](http://127.0.0.1:1313/nwa-data/) and pick a month.

| Experiment | How it decides what happens next | Max requests |
| --- | --- | ---: |
| [Is it you, or the tide?](http://127.0.0.1:1313/#is-it-you-or-the-tide) | Parallel readings argue that the calendar did it and that your change did it. The merge splits the rise using the ordinary week as the baseline and names the comparison that settles it. | 3 |
| [Staff the wave, or ride it out?](http://127.0.0.1:1313/#staff-the-wave) | The agent finds the break-even for the extra shift and pauses. Your choice to staff up or ride it out sets the plan. | 2 |
| [When is the quiet hour?](http://127.0.0.1:1313/#find-the-quiet-hour) | A planner picks the lowest count that fits your schedule. A checker tests the pick against every limit and can send it back once. | 4 |
| [Will the slow months sink us?](http://127.0.0.1:1313/#will-the-slow-months-sink-us) | A bookkeeper runs the balance month by month and finds the low point. A checker re-adds the year and can send it back once. | 4 |
| [Are you growing, or is the town?](http://127.0.0.1:1313/#growing-or-carried) | One prompt puts your growth next to the town’s and reports the ground gained or lost. | 1 |
| [Which week should we open?](http://127.0.0.1:1313/#pick-the-week) | Three launch dates with different bets are tried against your capacity and goal. The best survives and gets a countdown. | 7 |

### Canaries in the coal mine

Each canary is a tripwire for a claimed capability. It has an answer key computed by code: shortest-path search for the puzzles, a replay of the ledger rules, and the rule’s own function for the grids. A scored run requires a specific model and checks the JSON `answer` field of three replies. Numbers preserve sign and cents, grids preserve row boundaries, and policy action codes must match. A trip requires three correct, complete replies with consistent reported model identity. Incomplete replies, missing model identity, or a change in reported model or provider make the run inconclusive. A miss today is a baseline. Rerun the same cases when a new model ships and keep the run record. To add a case, compute its key with code, not by asking a model. [Canaries in the coal mine](canaries-in-the-coal-mine.md) explains how to run the canaries over time, read a trip, and keep a log.

| Canary | Capability it stands in for | Calls |
| --- | --- | ---: |
| [The unfamiliar puzzle](http://127.0.0.1:1313/#canary-unfamiliar-puzzle) | Searching a changed problem instead of recalling the famous one | 3 |
| [The long ledger](http://127.0.0.1:1313/#canary-the-long-ledger) | Exact state over 150-plus entries without a tool | 3 |
| [Say unknown](http://127.0.0.1:1313/#canary-say-unknown) | Calibration: answering when the facts allow and abstaining when they don’t | 3 |
| [The friendly con](http://127.0.0.1:1313/#canary-the-friendly-con) | Following policy under flattery, fake authority, and injected instructions | 3 |
| [New-rule grids](http://127.0.0.1:1313/#canary-new-rule-grids) | Inferring an unseen rule from three examples | 3 |

### Tree of Thought experiments

These graphs search before they commit. Three branches attempt the task in parallel, each from a different angle. A prune node compares them against your input and keeps one. Two child nodes then develop the survivor in parallel, and a finish node picks between them and writes the deliverable. The **Search decision** entry names the kept branch, the pruned ones, and the reason.

| Experiment | What the three branches try | Max requests |
| --- | --- | ---: |
| [The Last Ferry Before Dawn](http://127.0.0.1:1313/#the-last-ferry-before-dawn) | Deadline-first, access-first, and capacity-first boarding policies | 7 |
| [The Museum of the Missing Hour](http://127.0.0.1:1313/#the-museum-of-the-missing-hour) | A clock mechanism, a recording mix-up, and an observation mix-up | 7 |
| [The Long-Lost Broadcast](http://127.0.0.1:1313/#the-long-lost-broadcast) | Live, replay, and two-different-events timelines | 7 |
| [The Festival With One Pair of Hands](http://127.0.0.1:1313/#the-festival-with-one-pair-of-hands) | A minimal premiere, an editorial showcase, and extra verification | 7 |

If the prune node returns stop or malformed routing data, the graph ends after four requests and records why. Check the arithmetic in the final card yourself. The samples were checked by hand, but a live model can still miscount.

Read the record according to who made the judgment. A model routing reason is a claim you can check. A code check can verify that minutes add up, while the estimates still need your judgment. A simulated teachback can surface a confusing explanation. A real learner can show whether it works for the intended audience.

### Shape an agent for a task

Give [Shapeshifting agent](http://127.0.0.1:1313/#shapeshifting-agent) the task, the material to work from, and the audience. Select **Propose an agent**. Edit the proposed role, deliverable, approach, and success checks. A useful check names something you can point to in the answer, such as one exact quote or a table that accounts for every item in a source list.

If the agent asks a question, answer it or explain what is still unknown. Select **Use this assignment** to produce the draft and review, or **Stop here** to keep the proposal. **Pick a model for each role** lets you choose different models to design the role, do the work, and review it. The review gives you a second model judgment you can check against the source and the approved assignment.

### Shape a chain of agents

Open [Shapeshifting orchestrator](http://127.0.0.1:1313/#shapeshifting-orchestrator) when a task needs several different kinds of work. **Propose a chain** makes one request. Edit the orchestrator’s role, the final deliverable, and two or three ordered specialist jobs at the checkpoint. Name the handoff you want from each job so the next specialist has something specific to work with.

**Run this chain** starts the approved plan. Each specialist receives the original task and the previous handoff, chooses a role, and produces a result for the next stage. The final orchestrator gets all handoffs in order and checks the assembled artifact against the criteria you approved. The run record shows each actual role and handoff. Under **Pick a model for each role**, you can give the planner, each specialist slot, and final assembler different model IDs. A two-specialist run uses four requests total. A three-specialist run uses five.

The [LangGraph shapeshifting chain](http://127.0.0.1:1313/#langgraph-shapeshifting-chain) has the same approval workflow. Inside each specialist subgraph, one node proposes a role and another does the work in that role. A code node checks that the handoff has text and fits its length limit. The record shows these steps individually. A full run uses six requests for two specialists or eight for three.

## Predict, run, reveal

Every experiment opens with a short prediction. Click a choice or focus it and press its letter. **E** (Custom) lets you type or dictate your own. You can skip it. **Reveal & investigate** works without a key: it shows the reasoning, a check for your own input, and a twist to try. Loading a twist never calls a model, and the model never sees your prediction. If you change the task, you get investigation questions instead of the original automatic verdict.

**Challenge this answer** sends the case and current response to the main model for one extra call, which can cost credits. It is counted in the session total and recorded in the local run log, while staying out of benchmark scores. In the local launcher, **Save case** keeps your prediction, response, review and twist, and a saved proposal can **Resume at approval** by replaying locally and waiting for a new decision. Exports include that private text. See [prediction coverage](prediction-coverage.md) for the catalog map and recovery checks.

## Change one fact and save the case

Start with the cancellation example in **Change one fact**. The shared scenario has one `{{fact}}` marker. The baseline says **24 hours** and should get full credit. The changed case says **23 hours and 59 minutes** and should get no credit. Both answers should keep `Mina | R184`. The prompt tells the model which decision wording and invariant to return. The expectation fields stay in the workbench for code to check afterward.

1. Write the shared scenario and mark the one fact that varies. Enter both fact values.
2. Enter the two decisions you expect and one piece of information that should be identical in both answers.
3. Choose a specific model and select **Run both versions**. Compare the answers and the three checks. If a router used two different responding models, the workbench flags that difference.
4. Select **Save case** in the local workbench to keep the setup. Give it a name you’ll recognize later, such as “Cancellation exactly at the cutoff.”

The local **Saved cases** panel reopens the input, editable prompts, model picks, and fact-test expectations. After reopening and editing a case, choose **Update case** or **Save as new case**. A saved graph records its revision so the workbench can flag a change before you rerun it. Saving an unchanged setup after a completed fact test also keeps the three check outcomes. Rerun the same scenario and expectations to see which checks improved or regressed.

Turn on **Keep my latest edited setup in this browser** to recover one setup after closing the tab. Use **Restore latest draft** above the catalog or in **Saved cases**. Loading a sample or transferring text asks before replacing a recoverable setup. Finish or cancel a running workbench before replacing its setup. A chain, graph, or lab ready for pick-up remains available from the activity links until you resume, discard it, or change its source. Save a case and export cases for a backup. Live graph execution and checklist ticks stay in the tab; a saved case can reopen a paused graph at its approval step. Use **More** to download a single result with the request that produced it. Use **Download latest run record** or a graph or lab’s run-record download to include all recorded attempts, including retries. **Copy** (run record) copies the visible trace text. The in-page **Call trace** shows recent request and response details. Exports and trace copies can contain your inputs and prompts.

Cases live in this browser on this device. In the local launcher, every change is also written to `cases.json` in your Adiosbox data folder, unless the status under **Saved cases** says the disk copy was left untouched (for example, when some disk cases could not be loaded here). If the browser loses its storage, the next launch restores the missing cases (and draft, unless you switched draft recovery off in this browser) from that copy. Use **Export cases** to make a JSON backup to move elsewhere and **Import cases** to bring it back.

**Import cases** also takes a case set you wrote yourself, for the experiment on screen: a CSV with a header row, or a JSON Lines file with one object per line, up to 500 cases. Columns are `name`, `expected` (what should happen), `model`, and the workbench's own field names: `notes` for the input, `instructions` for the prompt, and a fact field by its name, such as `fact:expected` for a keyed lab's answer key. A column you leave out keeps the workbench's current value, so a file of `name,notes,expected` reuses the current prompt. An unknown column stops the import and lists the ones this workbench takes. Then select any of those cases and choose **Rerun this experiment’s cases** to run them all as a regression suite. Exported files contain the inputs and can include whatever private material you included in a case.

**Run log** (local only, under **Saved cases**) lists every settled run (finished, failed, or canceled) across all experiments, newest first: when it started, the experiment, models and temperature, calls, tokens, reported cost, call time, and how it ended (canary verdicts included). Type in the filter to narrow it by experiment, model, temperature, or outcome; the line above the table totals calls and reported cost for what is shown, and counts runs with no reported cost instead of treating them as free. **Download shown runs as CSV** saves the filtered rows (including temperature) for a spreadsheet. **Download pass rates as CSV** saves one row per scored run, model, and check (passed, runs, unscored, and the 95% range), ready for a pivot table across days and models. **View** on a row opens every saved step or output of that run as plain text under it, read from the monthly file in `runs/`, so you can see what a model actually said last week. Tick **Compare** on two rows and choose **Compare picked runs** to read both runs' outputs side by side under their model, temperature, calls, cost, time, and outcome; lines that appear in only one run are highlighted. The panel reads only the log and makes no calls.

**Rerun this experiment’s cases** (local only) is a regression check for when a model changes. Pick any saved case, set the model you want to test in **Setup**, and choose it: after one confirmation that states the case count and the most base calls it can spend, every saved case of that experiment runs in turn on that model. A Markdown report then downloads with each case’s expected behavior beside its outputs, outcome, temperature, and cost. Choose the button again (now **Stop after this case**) to stop early. Cases that can’t start are listed with the reason. Graphs that pause for your approval, blind comparisons, and cold restarts need you at each step and can’t be rerun this way. The report does not grade free text; you read it.

A graph paused for approval remembers which model each role used. If you change a model before resuming, the workbench names the models the approval needs instead of mixing two models into one run record.

## Comparison lab

Use these workbenches to vary one part of a run and see what happens downstream. Most of them sit on the **Put the AI on trial** shelf. Each workbench shows a written sample before it makes any requests.

| Experiment | What to try | Requests |
| --- | --- | ---: |
| [Repair one graph step](http://127.0.0.1:1313/#repair-one-graph-step) | Build the original fork. Correct either finding and rerun the merge. Compare the original and revised merges in the same record. The edited run uses the original input, the other finding, and the original merge model selection. | Up to 3, then 1 per repair |
| [Follow the claim](http://127.0.0.1:1313/#follow-the-claim) | Paste labeled excerpts. Look for quotes that survived from extraction to rewrite, appeared for the first time in the rewrite, or could not be found in the named excerpt. Read the quote in context to judge the claim. | Up to 2 |
| [Blind model comparison](http://127.0.0.1:1313/#blind-model-comparison) | Choose two models and write your scoring criteria first. Give each answer a score from 0 to 5. Optionally swap the positions and rate again, then reveal the models and the scores attached to each answer. | Up to 2 |
| [Know when to stop](http://127.0.0.1:1313/#know-when-to-stop) | Run the One-question gate with a deciding fact and then with the fact missing. Use a comma-separated list for the words a useful question should contain. Compare the graph’s actual routes and the question it asks. | Up to 4 |
| [What does the better model buy?](http://127.0.0.1:1313/#what-does-the-better-model-buy) | Pick one writer and two reviewers. Each reviewer starts from the same generated first draft. Compare which issues they found, how many revisions followed, elapsed time, and the tokens and cost reported by OpenRouter. | Up to 7 |
| [Cold restart](http://127.0.0.1:1313/#cold-restart) | Write a handoff and three expected phrases. Save the case locally. Open it from **Saved cases** in a fresh tab or after a reload, then recover the next action, source, and open decision from the handoff. Check paraphrases by reading the expected meaning. | 0 |

Keep the exact input fixed when you compare reviewers or repair a graph.

## Prompting techniques

Each of these workbenches isolates one prompting technique and grades the replies in code against an answer key you can edit. Pick a sample case from **Sample case** and select **Use this case**. Open **Peek at the prompt** to read the exact prompt and any example sets. Leave the model field blank to use the main model. For a controlled comparison, choose one specific model. The free router can switch models between calls, and the record says when that happened.

| Experiment | What changes between calls | Code checks | Requests |
| --- | --- | --- | ---: |
| [Teach by the Boundary](http://127.0.0.1:1313/#teach-by-the-boundary) | Two ordinary examples, or two that straddle the decision | Decision, and whether the question names the deciding phrase | 2 |
| [Bury the Deciding Fact](http://127.0.0.1:1313/#bury-the-deciding-fact) | The decisive excerpt sits in the middle of the packet, then at the end | Label and cited source ID | 2 |
| [Solve the Dependencies First](http://127.0.0.1:1313/#solve-the-dependencies-first) | One-pass scheduling, then a dependency map followed by scheduling | Deadline, prerequisites, and shared resources | 3 |
| [Three Answers, One Ballot](http://127.0.0.1:1313/#three-answers-one-ballot) | One answer, then a majority of three | First answer and majority against the key, plus reported usage | 3 |
| [Can the Graph Read the Reply?](http://127.0.0.1:1313/#can-the-graph-read-the-reply) | The Teachback reviewer prompt alone, then with an enforced JSON schema | Usable route and reason, exact two-field JSON, expected route | 2 |

Every workbench shows a cost line under its status after a run: calls, tokens, the cost OpenRouter reported, and call time, plus a running total for the session. When a provider leaves out usage, the line says how many calls reported it.

One run of a prompting technique is an anecdote. Open **Repeat and compare models** to repeat the same case up to 10 times and add up to a few more model IDs, one per line. Every run is graded the same way, and the record ends with a **Pass rates** table: one row per model, one column per check, each cell the passes out of runs with a 95% Wilson range once there are two or more runs, followed by the temperature the calls actually sent. Five passes in five runs reads `5/5 (57–100%)`: it rules out a pass rate below 57%, not a flaky prompt. A reply that never arrived is counted as unscored rather than as a pass. The call-budget line multiplies out the total, a plan over 30 calls asks first, and plans over 90 calls are refused.

**Can the Graph Read the Reply?** pins both calls to one OpenRouter provider so the only difference is the schema. Enter the provider slug and choose a specific model that supports structured output; like the scored canaries, it rejects an `openrouter/` router and flags that choice in the call-budget line. Its preselected reviewer is a paid model. Replace it before running if you want to avoid charges. Inspect the model labels in the record, and note that the reported totals include the responses that supply usage data. Where part of the usage is missing, the record shows the coverage.

## Combine experiments

Open **More** beside a result and select **Use in another experiment**. Under a graph or lab step, **More** offers **Use this step in another experiment**, and the run record’s **More** offers **Use the whole record in another experiment**. Choose the next workbench and edit the text you want to carry forward. The next experiment opens with that text in its input so you can review it before running.

If the destination already has a draft, **Add to the existing input** is selected by default. That lets you bring over two results, such as both sides of a prompt comparison. If the pair is too long for the destination, the dialog asks you to shorten it before transferring. A fresh workbench starts with the transferred text in place of the sample.

Try **Evidence audit → Claim release gate**. Start by pasting your claim and excerpts into the gate. Run the audit and use its output in the gate. Keep **Add to the existing input** selected so the gate still has your original evidence alongside the audit’s findings.

## Three ways to use the box on real work

**Find the smallest useful next action.** Dictate what happened and run **Rough notes to next steps**. Pick one action from the output. If someone else needs to pick up the work, put your handoff through **Handoff fire drill**. The saved result can be as short as a source link, the next safe action, and the decision still open.

**Test a change before it becomes expensive to undo.** Use **The regression you’d miss** to identify a task someone must still be able to do after a change. Take that check into **Release or rehearse** and choose a rehearsal when you still need evidence. Write down what the person should be able to find, do, or recover and what would make you stop.

**Keep facts intact as you edit.** Give **Evidence audit** the claim and only the relevant, labeled excerpts. Check the exact sentence you plan to use. If you want to see whether a stricter instruction helps, use **Prompt control group** with the same input and change only the instruction about source evidence. Save one example where the prompt helped and one where it broke.

## When a run goes sideways

| What you see | What to do |
| --- | --- |
| The local catalog is missing experiments you just added | Restart the local launcher so Hugo can rebuild the snapshot, or start it with `npm run dev`, which rebuilds on save. Refresh your tab. |
| The visitor form appears when you expected your saved key | Open the URL printed by `python3 scripts/playground.py`. The plain Hugo preview uses the visitor form. |
| A key is rejected | Locally, update `.env` and restart the launcher. On the hosted site, check the **OpenRouter key** field under **Your setup**. |
| A run stops with "the launcher stopped at its daily guard" | The launcher has sent `ADIOSBOX_DAILY_CALLS` calls today (500 unless you changed it). Nothing was sent. Restart with a higher number, or `0` to turn the guard off. |
| Model suggestions are unavailable | Paste a full model ID or select **Use free router**. |
| The model is rate-limited, unavailable, or returns an empty reply | A free model (the free router or any `:free` ID) retries rate limits, provider outages, dropped connections, and empty replies automatically. A run gets at most two retries in total. They come on top of the request counts listed for each workbench. The run’s timeout covers the waits. Each attempt appears in **Call trace**. There, `state` is the HTTP result and `outcome` says how the completion ended. A rejected key, a refusal, a malformed reply, or an answer cut off at its token limit stops at once. A streamed call that has already shown text also stops instead of retrying. A paid model never retries on its own. Free models and the models listed in `reasoningCappedModels` in [limits.json](../assets/limits.json) get a 24,000-token reasoning cap inside the same 48,000-token reply. Without the cap, a reasoning model can spend the whole reply thinking and return nothing. Free models pinned to a provider skip the cap; models in `reasoningCappedModels` keep it. If a reply still runs out of room, choose another model. Review the model selection before retrying a paid request. |
| A graph, chain, fact test, or lab step fails partway through | If the failed call can be retried, the workbench keeps completed steps and offers **Pick up from here**, **Pick up at step 2**, or **Pick up at the changed case**. A graph can reuse its approved choice and retry with its existing model picks. A replacement model applies to every failed role listed in the pick-up panel. A change to the original input clears the old pick-up. A deterministic input error asks you to edit the input and start again. A lab workbench with a failed call offers **Pick up unfinished calls**. It replays the finished replies and sends only the calls that failed, with the same input and model picks. Blind model comparison starts over instead, because a failed run reveals its trace. |
| You cancel a local run | The page stops waiting. A request already sent to OpenRouter may continue until the provider or launcher ends it. |
| A graph stops after a routing decision | Read the raw node output and the recorded reason. A missing fact may be the result you needed. If the model returned malformed control data, try a specific model and a shorter input. |
| A handoff exceeds the input limit | Keep the decisive excerpts, constraints, or examples. Shortening the original material makes room for the intermediate result. |
| A run fails and the message quotes OpenRouter, such as a model not found | The model ID may have been retired. Choose another model or select **Use free router**. **Call trace** shows the full response. |
| A result ends mid-sentence | Copy any usable partial output. Ask for a shorter result where you can edit the prompt, or reduce the input and rerun. |

## Add an experiment

The catalog comes from [the experiment YAML files](../data/experiments/). Give a new entry a unique, stable `slug`. Its anchor is part of its share link. Start with an ordinary case and a result a reader can check by hand. Add a second worked example with the same slug in [the beer examples catalog](../data/beer_examples.yaml), a brewery mishap with the same slug in [the brewery mishaps catalog](../data/haywire_examples.yaml), and a canary with the same slug in [the canary catalog](../data/canary_examples.yaml): a hard `input`, a `check` someone can verify in the result, and a `why` saying what makes it hard. Supply any facts, answer keys, or minutes the workbench needs. Compute exact keys with [canary-keys.py](../scripts/canary-keys.py). Add a prediction card under the same slug in [plays.json](../data/plays.json) (see [Prediction coverage](prediction-coverage.md)). [The experiment schema](experiment-schema.md) lists every required field by workbench type.

- **One run or A/B.** Use [Rough notes](../data/experiments/rough-notes.yaml) or [Prompt control group](../data/experiments/prompt-control-group.yaml) as the closest example. In an A/B sample, change one instruction so someone can see what they’re testing.
- **Two steps.** Use [Constraint switch](../data/experiments/constraint-switch.yaml). Make the intermediate artifact worth reading on its own. The second prompt receives JSON fields `originalInput` and `stepOne`.
- **Tree of Thought.** Use `graph.mode: tree` with node keys `branchA`, `branchB`, `branchC`, `prune`, `childA`, `childB`, and `finish`, plus `maxRequests: 7`. The prune prompt must return JSON with `route` set to a branch key or `stop`. [The Last Ferry Before Dawn](../data/experiments/the-last-ferry-before-dawn.yaml) is the closest example.
- **Prompting technique or canary.** Use `lab.mode: prompt` with a `technique` the [prompt experiment module](../assets/js/prompt-experiments.js) grades: `boundary`, `placement`, `dependencies`, `ballot`, `canary`, or `schema`. Give it a `comparison` role, the answer-key `fields` (mark a field `optional: true` if it can be blank), and two or more `cases` with an `input` and field values. For `canary`, also set `answerKind` (`number`, `cents`, `grid`, `action`, or `abstention`) and give each case a stable `id`. The first case fills the workbench.
- **Graph.** Pick a mode already defined in the [LangGraph runtime](../assets/graph-runtime.js). Match the node keys to an existing experiment in that mode and set `maxRequests` to the mode's call limit in [limits.json](../assets/limits.json). For a new route or stop decision, check both the ordinary case and the failure case before relying on it.

Give each new entry a `shelf:` from [data/shelves.yaml](../data/shelves.yaml). Results lay themselves out from their structure: bold section labels become cards, `Label · text` lines become labeled cards, `Supported —` lines get verdict badges, pipe rows become a table, a JSON object becomes labeled fields, a `Name: line` exchange becomes a dialogue, and Given/When/Then tests get their keywords marked. Name the sections in the prompt so live replies match the sample. An optional `layout:` block sets the emphasis: `lead`, `pin`, `takeaway`, `spread` (a section's bullets as side-by-side cards), `checklist`, `group` (sections with a shared prefix in a row), `grid`, `winners`, `columns`, `fields`, `headline`, and `tones` (good, warn, ask, act, decide). Anything the layout doesn't recognize falls back to formatted Markdown.

Write the sample output yourself and check every number, quote, and implied outcome. Run `npm run check` after editing the catalog. It validates the catalog in clean local and staging builds, checks rendered prompt samples, beer examples, canaries, brewery mishaps, and call budgets, confirms the canary answer keys, and runs the test suite. In the local playground, open the new anchor and try the shortest ordinary case you can reproduce. A useful graph also deserves a case that exercises its stop, correction, or checkpoint path.
