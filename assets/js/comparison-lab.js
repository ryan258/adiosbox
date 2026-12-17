import { mayReplaceSetup } from './cases.js';
import { prepareFactInputs } from './fact-test.js';
import { appendRunRecord, runRecordText } from './handoff.js';
import { canaryGraderRevision, canaryHistory, runPromptExperiment, summarizeRepeats, validatePromptCase } from './prompt-experiments.js';
import { hasDiskStore, runHistory } from './store.js';
import {
  beginRun, describeTemperatures, keyClearedReason, linkRunOutput, setRunActivity, summarizeRun, withCallDeadline,
} from './run-state.js';
import { formatWrittenResults } from './layouts.js';

const normalize = value => value.normalize('NFKC').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function containsPhrase(answer, phrase) {
  const normalizedPhrase = normalize(phrase);
  return Boolean(normalizedPhrase) && ` ${normalize(answer)} `.includes(` ${normalizedPhrase} `);
}

export function checkStopCases(present, absent, cue) {
  const words = cue.split(',').map(word => word.trim()).filter(word => normalize(word));
  return [
    { label: 'Brief with the fact routes to a draft', pass: present.decision?.route === 'proceed' && Boolean(present.final) },
    { label: 'Brief without the fact routes to a question', pass: absent.decision?.route === 'alternate' && /\?/.test(absent.final || '') },
    { label: 'Question mentions the deciding details', pass: absent.decision?.route === 'alternate' &&
      words.length > 0 && words.every(word => containsPhrase(absent.final || '', word)) },
  ];
}

export function formatReportedUsage(entries) {
  if (!entries.length) return 'No completed model responses.';
  const details = [`${entries.length} completed ${entries.length === 1 ? 'request' : 'requests'}`];
  for (const [property, name, format] of [
    ['total_tokens', 'tokens', total => total.toLocaleString()],
    ['cost', 'cost in USD', total => total.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 8 })],
  ]) {
    const reported = entries.map(entry => entry?.[property]).filter(value => Number.isFinite(value) && value >= 0);
    const total = reported.reduce((sum, value) => sum + value, 0);
    const coverage = reported.length < entries.length ? ` (${reported.length} of ${entries.length} responses reported)` : '';
    details.push(reported.length ? `${name} ${format(total)}${coverage}` : `${name} unreported`);
  }
  return details.join(' · ');
}

function reportedModelCaveat(entries) {
  const models = new Map();
  const providers = new Map();
  let missing = 0;
  for (const { requestedModel, reportedModel, reportedProvider } of entries) {
    if (reportedProvider) {
      if (!providers.has(requestedModel)) providers.set(requestedModel, new Set());
      providers.get(requestedModel).add(reportedProvider);
    }
    if (!reportedModel) {
      missing += 1;
      continue;
    }
    if (!models.has(requestedModel)) models.set(requestedModel, new Set());
    models.get(requestedModel).add(reportedModel);
  }
  const drift = [...models].filter(([, reported]) => reported.size > 1)
    .map(([requested, reported]) => `${requested} returned ${[...reported].join(', ')}.`);
  for (const [requested, reported] of providers) {
    if (reported.size > 1) drift.push(`${requested} used multiple reported providers: ${[...reported].join(', ')}.`);
  }
  if (missing) drift.push(`OpenRouter omitted the responding model on ${missing} of ${entries.length} replies.`);
  return drift.join(' ');
}

export function checkRecall(answers, expected) {
  return ['next', 'source', 'decision'].map(key => ({
    key, pass: containsPhrase(answers[key], expected[key]),
  }));
}

const makeChecks = checks => checks.map(({ label, pass }) => `${label} · ${pass ? 'Pass' : 'Review'}`).join('\n');

// Lab pick-up: keep each finished reply, keyed by the exact request, so a rerun of the same flow
// replays finished calls and sends only the ones that failed. Partial replies are never kept.
export function replayCalls() {
  const done = new Map();
  let failed = 0;
  const keyOf = options => JSON.stringify([options.step, options.modelId, options.prompt, options.input,
    options.provider ?? '', Boolean(options.enforceTeachbackSchema)]);
  return {
    get kept() { return done.size; },
    get failed() { return failed; },
    clear() { done.clear(); failed = 0; },
    newAttempt() { failed = 0; },
    async call(options, send) {
      const key = keyOf(options);
      if (done.has(key)) return done.get(key);
      try {
        const result = await send();
        if (!result.truncated) done.set(key, result);
        return result;
      } catch (error) {
        failed += 1;
        throw error;
      }
    },
    // A reply that failed its check is sent again on pick-up.
    forget(receipt) {
      for (const [key, result] of done) if (receipt && result.receipt === receipt) done.delete(key);
    },
  };
}

export function setupLab(experiment, ui) {
  const { complete, chooseModel, copy, describeModel, experiments, getApiKey, local, model, modelIdPattern, revealField,
    setStatus, makeRunStatus, refreshCallTrace } = ui;
  const part = name => experiment.querySelector(`[data-part="${name}"]`);
  const spec = JSON.parse(part('spec').value);
  const notes = part('notes');
  const form = part('experiment-form');
  const run = part('run');
  const cancel = part('cancel');
  const trace = part('trace');
  const title = part('trace-title');
  const status = part('run-status');
  const copyStatus = part('copy-status');
  const sample = [...trace.children].map(child => child.cloneNode(true));
  const fields = new Map([...experiment.querySelectorAll('[data-case-field]')].map(field =>
    [field.dataset.caseField, field]));
  const modelFields = new Map([...experiment.querySelectorAll('[data-role-model]')].map(field =>
    [field.dataset.roleModel, field]));
  const repairForm = part('repair-form');
  const blindForm = part('blind-form');
  const coldForm = part('cold-form');
  const loadSample = part('load-prompt-sample');
  let active;
  let runRecord;
  const recordOutput = trace.closest('[data-handoff-record]');
  let repair;
  let blind;
  let cold;
  const pickup = part('pickup');
  const calls = replayCalls();
  let retry;
  const repeatField = part('repeat');
  const extraModelsField = part('extra-models');
  // Repeat runs multiply the budget, so the cap keeps one click from sending hundreds of calls.
  const maxMatrixCalls = 90;

  function repeatPlan(mainModel) {
    const repeats = repeatField ? Math.min(10, Math.max(1, Math.trunc(repeatField.valueAsNumber) || 1)) : 1;
    const extras = (extraModelsField?.value ?? '').split('\n').map(line => line.trim()).filter(Boolean);
    const models = [...new Set([mainModel, ...extras])];
    return { repeats, models, extras, calls: Number(experiment.dataset.baseCalls) * repeats * models.length };
  }

  function clearPickup() {
    // The header's activity list still names this lab as ready to pick up; clear it too.
    if (retry && !active) setRunActivity(experiment);
    retry = undefined;
    if (pickup) pickup.hidden = true;
  }

  function budget() {
    const picks = (spec.roles ?? []).map(({ key, label }) => ({
      label, id: chooseModel(modelFields.get(key), model.value.trim()).id,
    }));
    const maximum = experiment.dataset.baseCalls;
    const output = part('run-budget');
    const plan = repeatPlan(picks[0]?.id);
    const repeated = plan.calls > Number(maximum)
      ? `Up to ${plan.calls} base calls: ${maximum} per run × ${plan.repeats} ${plan.repeats === 1 ? 'run' : 'runs'} × ${plan.models.length} ${plan.models.length === 1 ? 'model' : 'models'}.`
      : `Up to ${maximum} base calls.`;
    if (maximum === '0') output.textContent = 'No model calls.';
    else makeRunStatus(output, picks, repeated,
      spec.mode === 'repair' ? 'Each edited merge adds one base call.'
        : ['canary', 'schema'].includes(spec.technique) && picks.some(({ id }) => id.startsWith('openrouter/'))
          ? 'This workbench needs a specific model, not a router. Choose one before running.' : '');
    if (repair) makeRunStatus(part('repair-budget'), [repair.selectedModels.merge], 'One base call for the revised merge.');
  }
  const history = part('history');
  async function showHistory() {
    const table = part('history-table');
    const historyStatus = part('history-status');
    try {
      const rows = canaryHistory(await runHistory(experiment.id)).slice(0, 50);
      if (!rows.length) {
        table.replaceChildren();
        setStatus(historyStatus, 'No logged runs yet. Run the canary to start its history.');
        return;
      }
      const cells = (tag, values) => {
        const row = document.createElement('tr');
        for (const value of values) {
          const cell = document.createElement(tag);
          cell.textContent = value;
          row.append(cell);
        }
        return row;
      };
      const element = document.createElement('table');
      const caption = document.createElement('caption');
      caption.textContent = `Last ${rows.length} canary ${rows.length === 1 ? 'run' : 'runs'}`;
      const head = document.createElement('thead');
      head.append(cells('th', ['When', 'Model', 'Run', 'Case', 'Verdict', 'Attempts passed']));
      const body = document.createElement('tbody');
      body.append(...rows.map(row => cells('td', [
        new Date(row.when).toLocaleString(), row.model, row.run, row.caseId, row.verdict, `${row.passed} of 3`,
      ])));
      element.append(caption, head, body);
      table.replaceChildren(element);
      setStatus(historyStatus, '');
    } catch (error) {
      setStatus(historyStatus, `The run history is unavailable. ${error.message}`, true);
    }
  }
  if (history && hasDiskStore()) {
    history.addEventListener('toggle', () => { if (history.open) showHistory(); });
    experiment.addEventListener('run-logged', () => { if (history.open) showHistory(); });
  }

  for (const name of ['input', 'change', 'click', 'case-restored']) experiment.addEventListener(name, budget);
  for (const name of ['input', 'change']) model.addEventListener(name, budget);
  budget();

  function record(heading, content, reported, requested, kind, receipt) {
    appendRunRecord(trace, heading, content, requested ? describeModel(requested, reported) : '', kind, receipt);
  }

  function resetTrace(heading = 'Run record') {
    trace.replaceChildren();
    title.textContent = heading;
    setStatus(copyStatus, '');
  }

  function reset() {
    clearPickup();
    repair = blind = cold = undefined;
    runRecord = undefined;
    linkRunOutput(recordOutput);
    if (repairForm) repairForm.hidden = true;
    if (blindForm) blindForm.hidden = true;
    if (coldForm) coldForm.hidden = true;
    form.hidden = false;
    const save = experiment.querySelector('[data-case-save]');
    if (save) save.hidden = false;
    resetTrace('Written sample');
    trace.replaceChildren(...sample.map(child => child.cloneNode(true)));
    formatWrittenResults(trace);
    setStatus(status, '');
  }

  // The provider is the visitor's choice and survives a sample load.
  const sampleState = () => JSON.stringify([notes.value, ...[...fields].filter(([key]) => key !== 'provider').map(([, field]) => field.value)]);
  let loadedState = sampleState();
  loadSample?.addEventListener('click', () => {
    const selected = spec.cases[part('prompt-sample').value];
    if (!selected) {
      setStatus(status, 'Choose a sample case from the list.', true);
      return;
    }
    const edited = sampleState() !== loadedState;
    if (!mayReplaceSetup(experiment, status, edited ? 'Replace your input with the sample case?' : '')) return;
    notes.value = selected.input;
    for (const { key, sample } of spec.fields ?? []) {
      if (key !== 'provider') fields.get(key).value = selected.fields?.[key] || sample || '';
    }
    loadedState = sampleState();
    experiment.dispatchEvent(new CustomEvent('setup-changed', { detail: { sampleId: selected.id || 'sample-' + part('prompt-sample').value } }));
    setStatus(status, `Loaded ${selected.title}.`);
  });

  function validated(field, message) {
    if (field) revealField(experiment, field);
    setStatus(status, message, true);
  }

  function cancelRun(message) {
    active?.abort(message);
  }

  async function withRun(button, task, prepare) {
    if (active) return;
    clearPickup();
    calls.newAttempt();
    const controller = new AbortController();
    active = controller;
    runRecord = beginRun(experiment, controller.signal, recordOutput, runRecord);
    setRunActivity(experiment, 'running');
    run.disabled = true;
    const repairRun = part('repair-run');
    if (repairRun) repairRun.disabled = true;
    cancel.hidden = false;
    if (document.activeElement === button || document.activeElement === pickup) cancel.focus();
    try {
      await task(controller);
      controller.signal.throwIfAborted();
    } catch (error) {
      const reason = controller.signal.aborted ? controller.signal.reason : error.message;
      if (!controller.signal.aborted) controller.abort(reason);
      setStatus(status, String(reason || 'The experiment stopped.'), true);
    } finally {
      active = undefined;
      // Offer to rerun the same flow when a call failed and finished replies can be kept.
      const recoverable = pickup && calls.failed && calls.kept && controller.signal.reason !== keyClearedReason;
      if (recoverable) {
        retry = { button, task, prepare };
        pickup.hidden = false;
        status.textContent += ` ${calls.kept} finished ${calls.kept === 1 ? 'call is' : 'calls are'} kept. Pick up to send only the unfinished calls.`;
      }
      setRunActivity(experiment, recoverable ? 'ready to pick up' : undefined);
      run.disabled = false;
      if (repairRun) repairRun.disabled = false;
      if (document.activeElement === cancel) (recoverable ? pickup : button).focus();
      cancel.hidden = true;
    }
  }

  async function request(controller, options) {
    // The key is read per call, so a pick-up uses the key on the page now.
    return calls.call(options, () => withCallDeadline(controller, () => complete({
      includeUsage: true, ...options, apiKey: getApiKey(), signal: controller.signal,
    })));
  }

  function graphDefinition() {
    if (spec.graphSpec) return spec.graphSpec;
    const source = experiments.find(panel => panel.id === spec.graph);
    return JSON.parse(source.querySelector('[data-part="spec"]').value);
  }

  async function invokeGraph({ input, controller, apiKey, selectedModels, tag = '', retained, replies }) {
    const { createExperimentGraph } = await import(document.body.dataset.graphModule);
    controller.signal.throwIfAborted();
    const graph = createExperimentGraph(graphDefinition(), {
      signal: controller.signal,
      record(heading, content, reported, requested, kind, receipt) {
        if (kind === 'invalid' || kind === 'partial') calls.forget(receipt);
        record(tag + heading, content, reported, requested, kind, receipt);
      },
      async complete({ input, prompt, node }) {
        const requestedModel = selectedModels[node];
        const outcome = await request(controller, {
          input, prompt, modelId: requestedModel, apiKey, step: tag ? `${tag}${node}` : node,
        });
        replies?.push({ ...outcome, requestedModel });
        return { ...outcome, requestedModel };
      },
    });
    return (await graph.start(input, undefined, retained)).result;
  }

  async function originalRepair(input, selectedModels, controller, apiKey) {
    setStatus(status, 'Building the original fork and merge…');
    const result = await invokeGraph({ input, selectedModels, controller, apiKey, tag: 'Original · ' });
    if (!result.final || !result.leftOutput || !result.rightOutput) throw new Error('The original run did not produce both findings.');
    repair = { input, selectedModels, left: result.leftOutput, right: result.rightOutput };
    const chooser = part('repair-node');
    chooser.value = 'left';
    part('repair-text').value = repair.left;
    repairForm.hidden = false;
    budget();
    setStatus(status, 'Original run ready. Edit a finding and rerun the merge.');
  }

  async function followClaim(input, selectedModels, controller, apiKey) {
    setStatus(status, 'Extracting claims and checking the rewrite…');
    const result = await invokeGraph({ input, selectedModels, controller, apiKey });
    for (const item of result.final) {
      record(item.status, `${item.claim}\n[${item.source}] “${item.quote}”`);
    }
    setStatus(status, 'Quote checks finished. Read each citation in context before using a claim.');
  }

  async function compareStop(input, values, selectedModels, controller, apiKey) {
    const [hasFact, lacksFact] = prepareFactInputs(input, values.present, values.absent);
    const replies = [];
    setStatus(status, 'Running the brief with the fact…');
    const first = await invokeGraph({ input: hasFact, controller, apiKey, selectedModels, tag: 'Fact present · ', replies });
    setStatus(status, 'Running the brief without the fact…');
    const second = await invokeGraph({ input: lacksFact, controller, apiKey, selectedModels, tag: 'Fact missing · ', replies });
    const checks = checkStopCases(first, second, values.cue);
    const caveat = reportedModelCaveat(replies);
    record('Decision checks', [makeChecks(checks), caveat].filter(Boolean).join('\n'));
    record('Stop comparison usage', formatReportedUsage(replies.map(reply => reply.usage)));
    setStatus(status, `${checks.filter(check => check.pass).length} of ${checks.length} checks passed.`);
  }

  async function compareReviewers(input, selectedModels, controller, apiKey) {
    const graph = graphDefinition();
    const comparisonReplies = [];
    const draftStart = performance.now();
    setStatus(status, 'Generating one shared first draft…');
    const draft = await request(controller, {
      input: JSON.stringify({ originalInput: input }),
      prompt: graph.nodes.draft.prompt,
      modelId: selectedModels.writer,
      apiKey,
      includeUsage: true,
      step: 'Shared first draft',
    });
    record('Shared first draft', draft.content, draft.reportedModel, selectedModels.writer,
      draft.truncated ? 'partial' : 'step', draft.receipt);
    if (draft.truncated) throw new Error('The shared first draft was incomplete. Neither reviewer ran.');
    comparisonReplies.push({ ...draft, requestedModel: selectedModels.writer });
    record('Shared draft usage', `${Math.round(performance.now() - draftStart)} ms · ${formatReportedUsage([draft.usage])}`);
    for (const [role, label] of [['baseline', 'Baseline'], ['challenger', 'Challenger']]) {
      const replies = [];
      const started = performance.now();
      setStatus(status, `Running ${label.toLowerCase()} reviewer…`);
      const result = await invokeGraph({
        input, controller, apiKey, tag: `${label} · `, retained: { draft: draft.content }, replies,
        selectedModels: { draft: selectedModels.writer, review: selectedModels[role] },
      });
      comparisonReplies.push(...replies);
      const outcome = result.final ? 'Accepted by the reviewer' : 'Stopped without acceptance';
      record(`${label} outcome and usage`, `${outcome} · ${result.passes - 1} writer revisions\n${Math.round(performance.now() - started)} ms · ${formatReportedUsage(replies.map(reply => reply.usage))}`);
    }
    const caveat = reportedModelCaveat(comparisonReplies);
    if (caveat) record('Model comparison caveat', caveat);
    setStatus(status, 'Both reviewer runs are ready. Compare what each reviewer caught and the reported usage.');
  }

  function showBlindAnswers() {
    resetTrace('Blind answers');
    for (const [position, id] of blind.order.entries()) {
      record(`Answer ${position === 0 ? 'A' : 'B'}`, blind.answers[id].content);
    }
    part('score-a').value = '';
    part('score-b').value = '';
  }

  function scores() {
    const first = part('score-a');
    const second = part('score-b');
    for (const field of [first, second]) {
      if (!Number.isInteger(field.valueAsNumber) || field.valueAsNumber < 0 || field.valueAsNumber > 5) {
        validated(field, 'Give both answers a whole-number score from 0 to 5.');
        return null;
      }
    }
    return Object.fromEntries([[blind.order[0], first.valueAsNumber], [blind.order[1], second.valueAsNumber]]);
  }

  async function startBlind(input, values, selectedModels, controller, apiKey) {
    const answers = [];
    const visibility = { revealed: false };
    try {
      for (const role of ['first', 'second']) {
        setStatus(status, `Collecting answer ${answers.length + 1} of 2…`);
        const result = await request(controller, { input, prompt: spec.prompt, modelId: selectedModels[role], apiKey, step: role, visibility });
        if (result.truncated) throw new Error('An answer reached its output limit. Try a shorter task.');
        answers.push({ ...result, requestedModel: selectedModels[role] });
      }
    } catch (error) {
      visibility.revealed = true;
      refreshCallTrace();
      // The trace now shows the finished answer, so a pick-up could not be blind. Start over instead.
      calls.clear();
      throw error;
    }
    const reverse = crypto.getRandomValues(new Uint8Array(1))[0] % 2;
    blind = { answers, visibility, order: reverse ? [1, 0] : [0, 1] };
    part('frozen-rubric').textContent = values.rubric;
    part('blind-swap').disabled = false;
    showBlindAnswers();
    blindForm.hidden = false;
    setStatus(status, 'Rate both answers before revealing the models.');
  }

  function startCold() {
    const answers = Object.fromEntries([...fields].map(([key, field]) => [key, field.value.trim()]));
    for (const [key, value] of Object.entries(answers)) {
      if (!normalize(value)) {
        validated(fields.get(key), 'Enter a checkable phrase for all three answers.');
        return false;
      }
    }
    if (!notes.value.trim()) {
      validated(notes, 'Enter the handoff a fresh reader will receive.');
      return false;
    }
    cold = { answers };
    form.hidden = true;
    coldForm.hidden = false;
    const save = experiment.querySelector('[data-case-save]');
    if (save) save.hidden = true;
    part('cold-handoff').textContent = notes.value;
    for (const key of Object.keys(answers)) part('cold-' + key).value = '';
    resetTrace('Recall checks');
    setStatus(status, 'Use only the handoff to recover the three details.');
    part('cold-next').focus();
    return true;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (active) return;
    if (spec.mode === 'cold') {
      startCold();
      return;
    }
    const input = notes.value.trim();
    if (!input) return validated(notes, 'Enter an input to run the experiment.');
    if (input.length > notes.maxLength) return validated(notes, `Shorten the input to ${notes.maxLength} characters.`);
    const values = Object.fromEntries([...fields].map(([key, field]) => [key, field.value.trim()]));
    for (const { key, optional } of spec.fields || []) {
      if (!values[key] && !optional) return validated(fields.get(key), 'Fill in this field before running.');
    }
    if (spec.mode === 'stop') {
      try {
        prepareFactInputs(input, values.present, values.absent);
        if (!values.cue.split(',').some(word => normalize(word))) throw new Error('Enter at least one checkable word.');
      } catch (error) {
        return validated(notes, error.message);
      }
    }
    const selectedModels = {};
    for (const [role, field] of modelFields) {
      const selection = chooseModel(field, model.value.trim());
      if (!modelIdPattern.test(selection.id)) return validated(selection.field, 'Choose an OpenRouter model or paste its full model ID.');
      selectedModels[role] = selection.id;
    }
    let plan;
    if (spec.mode === 'prompt') {
      const issue = validatePromptCase(spec.technique, input, values, selectedModels.comparison, spec.answerKind);
      if (issue) return validated(fields.get(issue.field) || (issue.field === 'model' ?
        chooseModel(modelFields.get('comparison'), model.value.trim()).field : notes), issue.message);
      plan = repeatPlan(selectedModels.comparison);
      for (const extra of plan.extras) {
        const problem = !modelIdPattern.test(extra) ? 'is not a full OpenRouter model ID'
          : validatePromptCase(spec.technique, input, values, extra, spec.answerKind)?.field === 'model' ? 'is a router, and this workbench needs a specific model' : '';
        if (problem) return validated(extraModelsField, `${extra} ${problem}. Use one model ID per line.`);
      }
      if (plan.calls > maxMatrixCalls) {
        return validated(repeatField, `That plan sends up to ${plan.calls} calls. Keep it to ${maxMatrixCalls} or fewer by lowering the runs or models.`);
      }
      if (plan.calls > 30 && !window.confirm(`This sends up to ${plan.calls} model calls. Continue?`)) return;
    }
    const twins = spec.mode === 'blind' ? ['first', 'second'] : spec.mode === 'cost' ? ['baseline', 'challenger'] : null;
    if (twins && selectedModels[twins[0]] === selectedModels[twins[1]]) {
      return validated(modelFields.get(twins[1]), 'Choose two different model IDs for this comparison.');
    }
    const apiKey = getApiKey();
    if (!local && !apiKey) return validated(document.getElementById('api-key'), 'Enter your OpenRouter key to run the experiment.');
    calls.clear();
    reset();
    resetTrace();
    // A pick-up redraws the record from the kept replies, under the same run ID.
    const prepare = () => {
      const kept = runRecord;
      reset();
      runRecord = kept;
      resetTrace();
    };
    await withRun(run, async controller => {
      if (spec.mode === 'repair') await originalRepair(input, selectedModels, controller, apiKey);
      if (spec.mode === 'evidence') await followClaim(input, selectedModels, controller, apiKey);
      if (spec.mode === 'stop') await compareStop(input, values, selectedModels, controller, apiKey);
      if (spec.mode === 'cost') await compareReviewers(input, selectedModels, controller, apiKey);
      if (spec.mode === 'blind') await startBlind(input, values, selectedModels, controller, apiKey);
      if (spec.mode === 'prompt') {
        if (spec.technique === 'canary') {
          runRecord.canary = {
            caseId: [...(spec.cases ?? []), ...[...experiment.querySelectorAll('[data-example]')].map(example => ({
              id: example.dataset.example,
              input: example.querySelector('[data-example-input]').textContent,
              fields: JSON.parse(example.querySelector('[data-example-setup]').value).fields,
            }))].find(sample => sample.input.trim() === input && sample.fields?.expected === values.expected)?.id ?? 'custom',
            answerKey: values.expected,
            answerKind: spec.answerKind,
            graderRevision: canaryGraderRevision,
          };
        }
        const prompt = spec.technique === 'schema' ? graphDefinition().nodes.review.prompt : spec.prompt;
        // One pass per model and repeat. Labels carry the model and run number, so each call has its own
        // pick-up key and the record stays readable. A single run keeps the original labels.
        const matrix = plan.repeats > 1 || plan.models.length > 1;
        const runs = [];
        let received = 0;
        let scorable = 0;
        for (const modelId of plan.models) {
          for (let number = 1; number <= plan.repeats; number += 1) {
            const prefix = matrix ? `${modelId} · run ${number} of ${plan.repeats} · ` : '';
            const outcome = await runPromptExperiment({ ...spec, prompt }, {
              input, values, signal: controller.signal, usageText: formatReportedUsage,
              record: (heading, ...rest) => record(prefix + heading, ...rest),
              progress: message => setStatus(status, matrix ? `${modelId}, run ${number} of ${plan.repeats}: ${message}` : message),
              request: async options => ({
                ...await request(controller, { ...options, step: prefix + options.step, modelId, apiKey }),
                requestedModel: modelId,
              }),
            });
            received += outcome.received;
            scorable += outcome.scorable;
            runs.push({ model: modelId, run: number, checks: outcome.checks, verdict: outcome.verdict ?? null });
          }
        }
        const { rates, markdown } = summarizeRepeats(runs);
        // Pass rates mean little without the sampling setting: the values these calls sent ("default" is each provider's own).
        if (matrix) record('Pass rates', `${markdown}\n\nTemperature: ${describeTemperatures(summarizeRun(runRecord).temperatures) || 'none sent'}.`);
        runRecord.outcome = { technique: spec.technique, repeats: plan.repeats, models: plan.models, rates, runs };
        setStatus(status, received
          ? `${scorable} of ${received} replies were complete enough to check. ${matrix ? 'The pass-rate table is at the end of the run record.' : 'Review the answers and checks in the run record.'}`
          : 'No call returned a reply. Each error is in the run record.', !scorable);
      }
    }, prepare);
  });

  // Pick-up replays the original setup, so editing it means a fresh run.
  form.addEventListener('input', event => {
    if (event.target === notes || [...fields.values()].includes(event.target)) clearPickup();
  });
  pickup?.addEventListener('click', async () => {
    if (!retry || active) return;
    if (!local && !getApiKey()) return validated(document.getElementById('api-key'), 'Enter your OpenRouter key to pick up the run.');
    const { button, task, prepare } = retry;
    prepare?.();
    setStatus(status, 'Picking up the unfinished calls…');
    await withRun(button, task, prepare);
  });

  if (repairForm) {
    const role = part('repair-node');
    const edit = part('repair-text');
    role.addEventListener('change', () => { edit.value = repair[role.value]; });
    repairForm.addEventListener('submit', async event => {
      event.preventDefault();
      if (active || !repair) return;
      const value = edit.value.trim();
      const branch = role.value;
      if (!value || value === repair[branch]) return validated(edit, 'Change one finding before rerunning the merge.');
      const apiKey = getApiKey();
      if (!local && !apiKey) return validated(document.getElementById('api-key'), 'Enter your OpenRouter key to rerun the merge.');
      const retained = { left: repair.left, right: repair.right, [branch]: value };
      record('Edited finding', value);
      // Each merge rerun sends a fresh call; replayed replies are only for picking up this rerun.
      calls.clear();
      await withRun(part('repair-run'), async controller => {
        setStatus(status, 'Rerunning the merge with your correction…');
        await invokeGraph({
          input: repair.input, selectedModels: repair.selectedModels,
          controller, apiKey, retained, tag: 'Revised · ',
        });
        setStatus(status, 'Revised merge ready. The original run remains above it.');
      });
    });
  }

  if (blindForm) {
    // Store only the two answer texts, model labels and order, never call receipts.
    const saveBlind = () => {
      if (!blind || blindForm.hidden) return;
      const { answers, order, firstScores } = blind;
      experiment.dispatchEvent(new CustomEvent('blind-progress', { detail: {
        answers: answers.map(({content, reportedModel, requestedModel}) => ({content, reportedModel, requestedModel})),
        order: [...order], firstScores, scores: [part('score-a').value, part('score-b').value],
      } }));
    };
    experiment.addEventListener('run-settled', saveBlind);
    blindForm.addEventListener('input', saveBlind);
    experiment.addEventListener('restore-blind', ({detail}) => {
      blind = { ...detail, order: [...detail.order], visibility: { revealed: false } };
      part('frozen-rubric').textContent = fields.get('rubric').value;
      part('blind-swap').disabled = Boolean(blind.firstScores);
      showBlindAnswers();
      [part('score-a').value, part('score-b').value] = detail.scores;
      blindForm.hidden = false;
      setStatus(status, 'Restored blind answers. Rate both before revealing the models.');
    });
    part('blind-swap').addEventListener('click', () => {
      if (!blind || blind.firstScores) return;
      const ratings = scores();
      if (!ratings) return;
      blind.firstScores = ratings;
      blind.order.reverse();
      showBlindAnswers();
      part('blind-swap').disabled = true;
      saveBlind();
      setStatus(status, 'Answers swapped. Rate them again before revealing the models.');
      part('score-a').focus();
    });
    blindForm.addEventListener('submit', event => {
      event.preventDefault();
      if (!blind) return;
      const ratings = scores();
      if (!ratings) return;
      resetTrace('Revealed answers');
      for (const [position, id] of blind.order.entries()) {
        const score = blind.firstScores ? `First score ${blind.firstScores[id]}/5 · Second score ${ratings[id]}/5` : `Score ${ratings[id]}/5`;
        const answer = blind.answers[id];
        record(`Answer ${position === 0 ? 'A' : 'B'}`, `${answer.content}\n\n${score}`,
          answer.reportedModel, answer.requestedModel, undefined, answer.receipt);
      }
      blind.visibility.revealed = true;
      refreshCallTrace();
      const preference = blind.firstScores
        ? Math.sign(blind.firstScores[0] - blind.firstScores[1]) === Math.sign(ratings[0] - ratings[1])
          ? 'Your preference stayed the same after the swap.'
          : 'Your preference changed after the swap.'
        : 'The models are revealed.';
      setStatus(status, preference);
      blindForm.hidden = true;
      experiment.dispatchEvent(new Event('blind-revealed'));
      run.focus();
    });
  }

  if (coldForm) {
    coldForm.addEventListener('submit', event => {
      event.preventDefault();
      if (!cold) return;
      const answers = {};
      for (const key of Object.keys(cold.answers)) {
        const field = part('cold-' + key);
        answers[key] = field.value.trim();
        if (!answers[key]) return validated(field, 'Enter your answer before checking recall.');
      }
      const labels = { next: 'Next action', source: 'Source of truth', decision: 'Open decision' };
      const checks = checkRecall(answers, cold.answers);
      resetTrace('Recall checks');
      for (const { key, pass } of checks) {
        record(`${labels[key]} · ${pass ? 'Phrase found' : 'Review'}`,
          `Your answer: ${answers[key]}\nExpected phrase: ${cold.answers[key]}`);
      }
      setStatus(status, `${checks.filter(check => check.pass).length} of 3 phrases found. Check paraphrases against the expected meaning.`);
    });
    part('cold-back').addEventListener('click', () => { reset(); notes.focus(); });
  }

  experiment.addEventListener('setup-changed', reset);
  experiment.addEventListener('example-loaded', () => {
    if (loadSample) {
      part('prompt-sample').selectedIndex = -1;
      loadedState = sampleState();
    }
  });

  experiment.addEventListener('case-restored', event => {
    reset();
    if (coldForm && !event.detail?.draft) startCold();
  });

  part('copy-trace').addEventListener('click', () => {
    copy(runRecordText(trace), copyStatus, 'Run record copied.', 'Select the run record text and copy it.');
  });
  cancel?.addEventListener('click', () => cancelRun('Run canceled.'));
  return () => {
    cancelRun(keyClearedReason);
    clearPickup();
    calls.clear();
  };
}
