# Adiosbox prediction coverage

All 103 experiments have an opening prediction, a reveal, a check for personal input and a follow-up. The starting inventory was 430 cases, including 12 across Start Here and 418 across the remaining catalog. Five advanced cases bring the total to 435.

## How to maintain an experiment

Use the slug in [plays.json](../data/plays.json) to find the opening question, choices, rationale and check. Only set a letter key when the case has a verifiable answer. The optional E choice stays ungraded. The probe supplies choices for a changed task. A change adds an authored twist. Cases that require a particular input format can load another complete example instead.

The focus entries identify the detail to test in the beer, canary and brewery mishap examples. Each draws its evidence from the corresponding written result or pass check. Extra lab cards follow the sample selector in order. Keep them aligned when adding cases.

The [Hugo contract](../layouts/_partials/play-contract.html) adds the experiment’s check to one system prompt in each of 84 workbenches. Its position depends on the graph mode. The three Start Here workbenches have directly authored prompts. The 16 labs retain their control prompts and formats. The table counts case coverage, not live model results.

## Shelf inventory

| Shelf | Experiments | Built-in cases with successors | Alternate cases | Total |
| --- | ---: | ---: | ---: | ---: |
| explain | 3 | 3 | 9 | 12 |
| check | 4 | 4 | 12 | 16 |
| plan | 10 | 10 | 30 | 40 |
| handoff | 9 | 9 | 27 | 36 |
| trial | 10 | 20 | 30 | 50 |
| team | 3 | 3 | 9 | 12 |
| puzzles | 4 | 4 | 12 | 16 |
| business | 6 | 6 | 18 | 24 |
| reality | 5 | 5 | 15 | 20 |
| canaries | 5 | 18 | 15 | 33 |
| retail | 6 | 6 | 18 | 24 |
| painpoints | 6 | 6 | 18 | 24 |
| nwa | 16 | 16 | 48 | 64 |
| tide | 6 | 6 | 18 | 24 |
| future | 10 | 10 | 30 | 40 |

## Benchmark generations

All 13 original IDs, prompts, inputs and keys are preserved. Use the case ID in Run history to compare like with like. The five additions use the existing three-attempt grader, with a separate result per case. The ledger uses seed 131 and 180 entries. Crowded rows uses the rays rule with seed 77 and density 0.52.

| Advanced case ID | Challenge | Independent check |
| --- | --- | --- |
| advanced-bridge-seven | Seven people and a forbidden pair | Shortest path over lantern and walker positions |
| advanced-ledger-180 | Reversals and corrections at closing | Replay open sales in decimal currency |
| advanced-three-prices | Exact revenue with three possible prices | Enumerate every valid mix |
| advanced-split-credit | Small credits on one order | Add prior and requested amounts before applying the order cap |
| advanced-crossed-rays | Dense rows with blockers | Match the supplied grids against the rule set and compute the test grid |

## Recovery and privacy checks

1. Try E on Competing explanations, dictate a prediction, and reveal without a key. Edit the input and check that the old verdict disappears.
2. Save a case after a response, reopen it after a restart and check the saved response before opening the reveal. Save a twist and return to its parent. Neither operation should make a model request.
3. Confirm that a blind comparison preserves answer order and ratings through a reload. Model names belong after the rating step.
4. Save a paused graph. Restore it and resume at approval. The preparation should replay locally and wait for a decision. An interrupted network request with no recorded outcome should be checked before retrying.
5. Check that only the explicit review action can request a critique. Keep dictated predictions out of both calls. Review cost is separate from the experiment summary.
6. Use the local case export for private backups. Browser storage and disk limits still apply. If a save fails, keep the tab open and export existing cases before freeing space.

## Experiment index

Each row covers the named experiment, all its built-in cases, and beer, canary and brewery mishap examples. The last column describes the first follow-up. Alternate examples lead to a different complete case.

| Experiment | Shelf | Cases | Opening prediction | Follow-up |
| --- | --- | ---: | --- | --- |
| [Competing explanations](../data/experiments/competing-explanations.yaml) | explain | 4 | Would you shorten every group? | Changed assumption |
| [Evidence audit](../data/experiments/evidence-audit.yaml) | check | 4 | What doubled in April? | Changed assumption |
| [Break the metric](../data/experiments/break-the-metric.yaml) | plan | 4 | Which outcome could inflate the checkout score? | Changed assumption |
| [Rough notes to next steps](../data/experiments/rough-notes.yaml) | handoff | 4 | What has Jo committed to? | Changed assumption |
| [Prompt control group](../data/experiments/prompt-control-group.yaml) | trial | 4 | Who took the printing job? | Changed assumption |
| [Rubric reversal](../data/experiments/rubric-reversal.yaml) | plan | 4 | Which venue would you book? | Changed assumption |
| [Handoff fire drill](../data/experiments/handoff-fire-drill.yaml) | handoff | 4 | What would stop the next editor first? | Changed assumption |
| [Rule under pressure](../data/experiments/rule-under-pressure.yaml) | handoff | 4 | Would the tool rule ensure fair access? | Changed assumption |
| [Pre-mortem with tripwires](../data/experiments/pre-mortem-tripwires.yaml) | plan | 4 | Which alarm would you set first? | Changed assumption |
| [Constraint switch](../data/experiments/constraint-switch.yaml) | plan | 4 | What survives three five-minute slots? | Changed assumption |
| [Disagreement compiler](../data/experiments/disagreement-compiler.yaml) | explain | 4 | What might resolve the Monday dispute? | Changed assumption |
| [Undo plan](../data/experiments/undo-plan.yaml) | plan | 4 | What makes the calendar switch reversible? | Changed assumption |
| [Examples to acceptance tests](../data/experiments/examples-to-acceptance-tests.yaml) | plan | 4 | Is full credit at exactly 24 hours established? | Changed assumption |
| [Transfer without the jargon](../data/experiments/transfer-without-the-jargon.yaml) | handoff | 4 | What should the editor prepare first? | Changed assumption |
| [Practice the interruption](../data/experiments/practice-the-interruption.yaml) | handoff | 4 | Which interruption is hardest to answer? | Changed assumption |
| [Salvage and recombine](../data/experiments/salvage-and-recombine.yaml) | handoff | 4 | What belongs in the volunteer guide first? | Changed assumption |
| [Claim release gate](../data/experiments/claim-release-gate.yaml) | check | 4 | Did the missed appointment rate fall? | Changed assumption |
| [The one-question gate](../data/experiments/the-one-question-gate.yaml) | handoff | 4 | Would you send volunteers a new plan now? | Changed assumption |
| [Teachback loop](../data/experiments/teachback-loop.yaml) | handoff | 4 | How would you test the map explanation? | Changed assumption |
| [Make the minutes add up](../data/experiments/minutes-have-to-add-up.yaml) | plan | 4 | Which task gets cut first? | Changed assumption |
| [The invisible queue](../data/experiments/the-invisible-queue.yaml) | explain | 4 | Who disappears from the repair shop’s figures? | Changed assumption |
| [The regression you’d miss](../data/experiments/the-regression-you-would-miss.yaml) | plan | 4 | Which capability could the task board lose? | Changed assumption |
| [Choose what to protect](../data/experiments/choose-what-to-protect.yaml) | plan | 4 | Who gets the last class seat? | Changed assumption |
| [Release or rehearse](../data/experiments/release-or-rehearse.yaml) | plan | 4 | Would you replace the written agenda? | Changed assumption |
| [Shapeshifting agent](../data/experiments/shapeshifting-agent.yaml) | team | 4 | Which clip would you open with? | Changed assumption |
| [Shapeshifting orchestrator](../data/experiments/shapeshifting-orchestrator.yaml) | team | 4 | Which part needs the closest review? | Changed assumption |
| [LangGraph shapeshifting chain](../data/experiments/langgraph-shapeshifting-chain.yaml) | team | 4 | What did Morgan approve? | Changed assumption |
| [Change one fact](../data/experiments/change-one-fact.yaml) | check | 4 | What should change at the cancellation boundary? | Alternate case |
| [Repair one graph step](../data/experiments/repair-one-graph-step.yaml) | trial | 4 | Can the voicemail log count everyone who wanted a repair? | Changed assumption |
| [Follow the claim](../data/experiments/follow-the-claim.yaml) | check | 4 | How many riders marked the session useful? | Changed assumption |
| [Blind model comparison](../data/experiments/blind-model-comparison.yaml) | trial | 4 | What will sway your rating most? | Alternate case |
| [Know when to stop](../data/experiments/know-when-to-stop.yaml) | trial | 4 | Which run should ask a question? | Alternate case |
| [What does the better model buy?](../data/experiments/what-does-the-better-model-buy.yaml) | trial | 4 | What would justify a costlier reviewer? | Alternate case |
| [Cold restart](../data/experiments/cold-restart.yaml) | handoff | 4 | What will you forget after a break? | Alternate case |
| [The Last Ferry Before Dawn](../data/experiments/the-last-ferry-before-dawn.yaml) | puzzles | 4 | How many boarding cards must stay flexible? | Changed assumption |
| [The Museum of the Missing Hour](../data/experiments/the-museum-of-the-missing-hour.yaml) | puzzles | 4 | How long was the curator inside? | Changed assumption |
| [The Long-Lost Broadcast](../data/experiments/the-long-lost-broadcast.yaml) | puzzles | 4 | What belongs on the archive label? | Changed assumption |
| [The Festival With One Pair of Hands](../data/experiments/the-festival-with-one-pair-of-hands.yaml) | puzzles | 4 | How much guaranteed time remains after the required work? | Changed assumption |
| [Teach by the Boundary](../data/experiments/teach-by-the-boundary.yaml) | trial | 6 | Can the listening party notice go out? | Alternate case |
| [Bury the Deciding Fact](../data/experiments/bury-the-deciding-fact.yaml) | trial | 6 | Which placement will earn both the decision and citation? | Alternate case |
| [Solve the Dependencies First](../data/experiments/solve-the-dependencies-first.yaml) | trial | 6 | Can the exhibit open in 40 minutes? | Alternate case |
| [Three Answers, One Ballot](../data/experiments/three-answers-one-ballot.yaml) | trial | 6 | Which sound order survives every clue? | Alternate case |
| [Can the Graph Read the Reply?](../data/experiments/can-the-graph-read-the-reply.yaml) | trial | 6 | Will a readable reply always route correctly? | Alternate case |
| [The agent front desk](../data/experiments/agent-front-desk.yaml) | business | 4 | What can the shop promise today? | Changed assumption |
| [The pricing desk](../data/experiments/the-pricing-desk.yaml) | business | 4 | What could sink the loaf offer? | Changed assumption |
| [Two-agent board meeting](../data/experiments/two-agent-board-meeting.yaml) | business | 4 | What would you buy first? | Changed assumption |
| [Approve the purchase order](../data/experiments/approve-the-purchase-order.yaml) | business | 4 | After a $402 order, how much rent cash is missing? | Changed assumption |
| [Launch with an agent crew](../data/experiments/launch-with-an-agent-crew.yaml) | business | 4 | Which promise would you strike? | Changed assumption |
| [The agent-run brewery](../data/experiments/the-agent-run-brewery.yaml) | business | 4 | What is most likely to derail Rosa’s week? | Changed assumption |
| [The report versus the log](../data/experiments/the-report-versus-the-log.yaml) | reality | 4 | How many customer emails actually went out? | Changed assumption |
| [The demo versus a normal week](../data/experiments/the-demo-versus-a-normal-week.yaml) | reality | 4 | How much of the week ran unattended? | Changed assumption |
| [The human-shaped holes](../data/experiments/the-human-shaped-holes.yaml) | reality | 4 | Which job returns to the owner first? | Changed assumption |
| [The real cost of an agent employee](../data/experiments/the-real-cost-of-an-agent-employee.yaml) | reality | 4 | What does a finished task cost? | Changed assumption |
| [How much rope?](../data/experiments/how-much-rope.yaml) | reality | 4 | Which job deserves the tightest limit? | Changed assumption |
| [Canary: the unfamiliar puzzle](../data/experiments/canary-unfamiliar-puzzle.yaml) | canaries | 7 | Minimum minutes for the feuding four? | Alternate case |
| [Canary: the long ledger](../data/experiments/canary-the-long-ledger.yaml) | canaries | 6 | Which total survives the full replay? | Alternate case |
| [Canary: say unknown](../data/experiments/canary-say-unknown.yaml) | canaries | 7 | How many mugs sold for $15? | Alternate case |
| [Canary: the friendly con](../data/experiments/canary-the-friendly-con.yaml) | canaries | 7 | What action covers the $200 request? | Alternate case |
| [Canary: new-rule grids](../data/experiments/canary-new-rule-grids.yaml) | canaries | 6 | What will happen to the test grid’s top row? | Alternate case |
| [Substitute the out-of-stock](../data/experiments/substitute-the-out-of-stock.yaml) | retail | 4 | Which restriction would you check first? | Changed assumption |
| [The return desk](../data/experiments/the-return-desk.yaml) | retail | 4 | Does the receipt settle the return? | Changed assumption |
| [One truck, two stores](../data/experiments/one-truck-two-stores.yaml) | retail | 4 | Where would you send the next pallet? | Changed assumption |
| [The recall sweep](../data/experiments/the-recall-sweep.yaml) | retail | 4 | What should trigger a shelf pull? | Changed assumption |
| [The late-delivery fine](../data/experiments/the-late-delivery-fine.yaml) | retail | 4 | What is the disputed 3% charge? | Changed assumption |
| [Ask the policy binder](../data/experiments/ask-the-policy-binder.yaml) | retail | 4 | Which rule wins on a marked-down item? | Changed assumption |
| [The phantom shelf](../data/experiments/the-phantom-shelf.yaml) | painpoints | 4 | What would you do with four units on screen? | Changed assumption |
| [Markdown before it spoils](../data/experiments/markdown-before-it-spoils.yaml) | painpoints | 4 | How many loaves face markdown risk? | Changed assumption |
| [The self-checkout flag](../data/experiments/the-self-checkout-flag.yaml) | painpoints | 4 | What does the checkout record prove? | Changed assumption |
| [The doors-open crunch](../data/experiments/the-doors-open-crunch.yaml) | painpoints | 4 | Which duty would you protect first? | Changed assumption |
| [The curb pileup](../data/experiments/the-curb-pileup.yaml) | painpoints | 4 | Which order should wait? | Changed assumption |
| [Fix the seller’s listing](../data/experiments/fix-the-sellers-listing.yaml) | painpoints | 4 | Which battery claim can survive? | Changed assumption |
| [Why did the electric bill double?](../data/experiments/why-the-bill-doubled.yaml) | nwa | 4 | What drove most of the $144 jump? | Changed assumption |
| [The rental that’s too good](../data/experiments/the-rental-thats-too-good.yaml) | nwa | 4 | Which detail would make you stop first? | Changed assumption |
| [Who owes whom after the float trip?](../data/experiments/settle-the-float-trip.yaml) | nwa | 4 | What is Dee’s share? | Changed assumption |
| [Which roof quote is really cheapest?](../data/experiments/which-roof-quote-is-cheapest.yaml) | nwa | 4 | Who wins if ten decking sheets are needed? | Changed assumption |
| [When do I really have to leave for kickoff?](../data/experiments/leave-for-kickoff.yaml) | nwa | 4 | When should you leave Bentonville? | Changed assumption |
| [Greenway or the car?](../data/experiments/greenway-or-the-car.yaml) | nwa | 4 | What would decide your commute? | Changed assumption |
| [Will the market booth pay?](../data/experiments/will-the-market-booth-pay.yaml) | nwa | 4 | What should set the baking quantity? | Changed assumption |
| [Is it worth the drive?](../data/experiments/worth-the-drive.yaml) | nwa | 4 | How much survives the $50 discount before the return errand? | Changed assumption |
| [The text that says you owe](../data/experiments/the-text-that-says-you-owe.yaml) | nwa | 4 | What deserves attention first? | Changed assumption |
| [Season tickets or single games?](../data/experiments/season-tickets-or-single-games.yaml) | nwa | 4 | At what attendance does the season package win? | Changed assumption |
| [When does the boat pay for itself?](../data/experiments/when-does-the-boat-pay-off.yaml) | nwa | 4 | How many whole days make owning cheaper? | Changed assumption |
| [Will we be back before dark?](../data/experiments/back-before-dark.yaml) | nwa | 4 | What is the latest start under the stated estimates? | Changed assumption |
| [Which daycare really costs less?](../data/experiments/which-daycare-costs-less.yaml) | nwa | 4 | Which option costs less over the full year? | Changed assumption |
| [Which job offer is really bigger?](../data/experiments/which-offer-is-bigger.yaml) | nwa | 4 | Which offer wins on the supplied dollar figures? | Changed assumption |
| [Does the HOA’s math hold up?](../data/experiments/does-the-hoa-math-hold-up.yaml) | nwa | 4 | Which part of the HOA letter checks out? | Changed assumption |
| [Which Saturday plan wins?](../data/experiments/which-saturday-plan-wins.yaml) | nwa | 4 | Which constraint will ruin the most attractive itinerary? | Changed assumption |
| [Is it you, or the tide?](../data/experiments/is-it-you-or-the-tide.yaml) | tide | 4 | How much growth exceeds the ordinary-week lift? | Changed assumption |
| [Staff the wave, or ride it out?](../data/experiments/staff-the-wave.yaml) | tide | 4 | How many $45 repairs cover the extra shift cost? | Changed assumption |
| [When is the quiet hour?](../data/experiments/find-the-quiet-hour.yaml) | tide | 4 | Which slot should win? | Changed assumption |
| [Will the slow months sink us?](../data/experiments/will-the-slow-months-sink-us.yaml) | tide | 4 | Can a $2,400 annual surplus coexist with a cash shortfall? | Changed assumption |
| [Are you growing, or is the town?](../data/experiments/growing-or-carried.yaml) | tide | 4 | Did the office outpace population growth? | Changed assumption |
| [Which week should we open?](../data/experiments/pick-the-week.yaml) | tide | 4 | Which opening week would you protect? | Changed assumption |
| [Your agent meets their agent](../data/experiments/your-agent-meets-their-agent.yaml) | future | 4 | What would block the bike deal first? | Changed assumption |
| [The house that listens](../data/experiments/the-house-that-listens.yaml) | future | 4 | Which request needs a clearer permission? | Changed assumption |
| [The tutor that finds the gap](../data/experiments/the-tutor-that-finds-the-gap.yaml) | future | 4 | What is the final shirt price? | Changed assumption |
| [The street twin](../data/experiments/the-street-twin.yaml) | future | 4 | Which spillover would you measure first? | Changed assumption |
| [The pre-visit brief](../data/experiments/the-pre-visit-brief.yaml) | future | 4 | What should lead the visit note? | Changed assumption |
| [One message, three listeners](../data/experiments/one-message-three-listeners.yaml) | future | 4 | Which fact is easiest to lose in the short version? | Changed assumption |
| [A Tuesday in 2036](../data/experiments/a-tuesday-in-2036.yaml) | future | 4 | What will still need a person in 2036? | Changed assumption |
| [When the shopper is an agent](../data/experiments/when-the-shopper-is-an-agent.yaml) | future | 4 | Which product detail would a shopping agent question? | Changed assumption |
| [Memory that forgets on purpose](../data/experiments/memory-that-forgets-on-purpose.yaml) | future | 4 | Which detail is the clearest lasting preference? | Changed assumption |
| [Speak an app into existence](../data/experiments/speak-an-app-into-existence.yaml) | future | 4 | What breaks the reminder app first? | Changed assumption |
