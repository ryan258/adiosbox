import limits from '../limits.json' with { type: 'json' };

export const receipts = new WeakMap();
// Control-flow abort reasons. Recovery compares by identity, so the wording can change freely;
// toString keeps them readable wherever a status or run record shows the abort reason.
export class StopReason extends Error {
  toString() {
    return this.message;
  }
}
export const timeoutReason = new StopReason('OpenRouter took too long.');
export const keyClearedReason = new StopReason('Run canceled because the key was cleared.');

export async function withCallDeadline(controller, task, reason = timeoutReason) {
  controller.signal.throwIfAborted();
  const timer = setTimeout(() => controller.abort(reason), limits.callSeconds * 1000);
  try {
    return await task();
  } finally {
    clearTimeout(timer);
  }
}

// Lab modes that run a source graph, so their records and saved cases carry the graph revision.
export const graphLabModes = ['repair', 'evidence', 'stop', 'cost'];

const runsBySignal = new WeakMap();
const runsByOutput = new WeakMap();
const activity = new Map();
const latestRuns = new WeakMap();
const busy = ['running', 'waiting for your choice'];

export function beginRun(experiment, signal, output, previous) {
  const sourceId = experiment.dataset.labGraph;
  const source = sourceId && document.getElementById(sourceId);
  const usesGraph = experiment.hasAttribute('data-graph') || source ||
    graphLabModes.includes(experiment.dataset.lab);
  const run = previous ?? {
    id: crypto.randomUUID(),
    startedAt: new Date().toISOString(),
    experiment: experiment.id,
    experimentRevision: experiment.dataset.caseRevision,
    sourceRevision: source?.dataset.caseRevision,
    graphRevision: usesGraph ? document.body.dataset.graphRevision : undefined,
    appRevision: globalThis.document?.body.dataset.appRevision,
    attempts: [],
  };
  if (signal) runsBySignal.set(signal, run);
  if (output) linkRunOutput(output, run);
  latestRuns.set(experiment, run);
  if (experiment.dispatchEvent) experiment.dispatchEvent(new Event('play-start'));
  return run;
}

// A call outside the workbench's own run (the prediction's second opinion) gets a run of its own, so cost and the
// run log count it, without it becoming the workbench's latest run or the prediction's answer.
export function beginSideRun(experiment, signal, kind) {
  const run = { id: crypto.randomUUID(), startedAt: new Date().toISOString(), experiment: experiment.id, kind, attempts: [] };
  runsBySignal.set(signal, run);
  return run;
}

export function linkRunOutput(output, run) {
  if (run) runsByOutput.set(output, run);
  else runsByOutput.delete(output);
}

export function runForOutput(output) {
  return runsByOutput.get(output);
}

export function publicRunRecord(run) {
  return {
    ...run,
    attempts: run.attempts.filter(({ visibility }) => !visibility || visibility.revealed)
      .map(({ visibility, ...attempt }) => attempt),
  };
}

export function recordAttempt(signal, { step, modelId, temperature = null, request, visibility }) {
  const run = runsBySignal.get(signal);
  const attempt = { number: (run?.attempts.length ?? 0) + 1, step, requestedModel: modelId, temperature,
    startedAt: new Date().toISOString(), request, state: 'pending', visibility };
  run?.attempts.push(attempt);
  return {
    runId: run?.id,
    side: Boolean(run?.kind),
    attemptNumber: attempt.number,
    update({ response, ...fields }) {
      Object.assign(attempt, { finishedAt: new Date().toISOString() }, fields);
    },
  };
}

export function isRunBusy(experiment) {
  const state = activity.get(experiment);
  return state === 'running' || state === 'waiting for your choice';
}

// Totals for one run, from the attempts a person may see (blind calls count after reveal).
export function summarizeRun(run) {
  // A call the launcher's daily guard refused never reached OpenRouter, so it is not a call.
  const attempts = publicRunRecord(run).attempts.filter(attempt => attempt.finishedAt && attempt.state !== 'refused');
  const sum = values => values.reduce((total, value) => total + value, 0);
  const reported = property => attempts.map(attempt => attempt.usage?.[property]).filter(value => Number.isFinite(value) && value >= 0);
  const tokens = reported('total_tokens');
  const cost = reported('cost');
  return {
    calls: attempts.length,
    tokens: sum(tokens),
    tokensReported: tokens.length,
    cost: sum(cost),
    costReported: cost.length,
    ms: sum(attempts.map(attempt => attempt.elapsedMs).filter(Number.isFinite)),
    models: [...new Set(attempts.map(attempt => attempt.requestedModel).filter(Boolean))],
    // null means the provider's default; a run normally has one value.
    temperatures: [...new Set(attempts.map(attempt => attempt.temperature ?? null))],
  };
}

// How the run log and reports print summarizeRun's temperatures: null is the provider's default.
export const describeTemperatures = values => values.map(value => value === null ? 'default' : String(value)).join(' / ');

export function describeRunSummary(summary) {
  if (!summary.calls) return 'No calls finished.';
  const partial = (count, text) => count < summary.calls ? `${text} (${count} of ${summary.calls} reported)` : text;
  return [
    `${summary.calls} ${summary.calls === 1 ? 'call' : 'calls'}`,
    summary.tokensReported ? partial(summary.tokensReported, `${summary.tokens.toLocaleString('en-US')} tokens`) : 'tokens unreported',
    summary.costReported ? partial(summary.costReported, `$${summary.cost.toFixed(summary.cost && summary.cost < 0.01 ? 4 : 2)}`) : 'cost unreported',
    `${(summary.ms / 1000).toFixed(1)} s call time`,
  ].join(' · ');
}

// How a run ended, judged by its last finished call, so the run log can tell failures and cancels from replies.
export function settledState(run) {
  const last = run.attempts.findLast(attempt => attempt.outcome || attempt.state === 'aborted');
  if (last?.outcome === 'aborted' || last?.state === 'aborted') return 'canceled';
  return last?.outcome === 'failed' ? 'failed' : 'finished';
}

export function setRunActivity(experiment, state) {
  const settling = busy.includes(activity.get(experiment)) && !busy.includes(state);
  if (state) activity.set(experiment, state);
  else activity.delete(experiment);
  const status = document.getElementById('active-workbenches');
  status.replaceChildren();
  for (const [index, [panel, description]] of [...activity].entries()) {
    if (index) status.append(' · ');
    const link = document.createElement('a');
    link.href = '#' + panel.id;
    link.textContent = panel.querySelector('h2').textContent;
    status.append(link, ` (${description})`);
  }
  status.hidden = !activity.size;
  // One hook for every workbench: cost display and the local run log listen for this.
  const run = latestRuns.get(experiment);
  // A run can stop before any call (canceled while loading, refused locally); listeners waiting on it still need to know.
  if (settling) experiment.dispatchEvent(new Event('run-idle'));
  if (settling && run?.attempts.length) {
    experiment.dispatchEvent(new CustomEvent('run-settled', { detail: { run, state: state ?? settledState(run) } }));
  }
}
