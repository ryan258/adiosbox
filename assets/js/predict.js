import { cleanProgress, sameScenario, verdict, reviewRequest } from './play-state.js';
import { beginSideRun, isRunBusy, settledState, withCallDeadline } from './run-state.js';
import { runOutputs } from './run-export.js';
import { sourceText } from './markdown.js';
import { renderResult } from './layouts.js';

const panels = new WeakMap();
export const progressFor = panel => panels.get(panel)?.save();
export const restoreProgress = (panel, record, changed) => panels.get(panel)?.restore(record, changed);

// cleanProgress refuses oversized progress, which would also block saving the case's inputs.
// Keep the start of very long responses instead; the full run is in the run record and the run log.
const responseLimit = 300_000;
const trim = text => typeof text === 'string' && text.length > responseLimit
  ? text.slice(0, responseLimit) + '\n\n[Trimmed for saving. The full response is in the run record.]' : text;
function capped(state) {
  const out = { ...state, answer: trim(state.answer), pair: state.pair?.map(trim) };
  if (state.parent) out.parent = { ...state.parent, answer: trim(state.parent.answer), pair: state.parent.pair?.map(trim) };
  return out;
}

function blank() {
  return { choice: '', custom: '', open: false, answer: '', review: '', warning: '', pending: false, label: '', question: '', source: '' };
}

export function setupPrediction(panel, { model, key, local, modelIdPattern, completeOnce, card }) {
  const part = name => panel.querySelector('[data-part="' + name + '"]');
  const form = part('experiment-form');
  const paired = panel.hasAttribute('data-versus') && !panel.hasAttribute('data-fact-test');
  const root = document.getElementById('prediction-template').content.firstElementChild.cloneNode(true);
  const get = name => root.querySelector('[data-predict="' + name + '"]');
  const options = root.querySelector('.prediction-options');
  const custom = get('custom');
  const reveal = get('reveal');
  const notes = part('notes');
  const fields = [...panel.querySelectorAll('[data-part="notes"],[data-part="minutes"],[data-part^="instructions"],[data-case-field]:not([data-case-field="provider"])')];
  const inputs = () => fields.map(field => field.value);
  const signature = () => JSON.stringify(inputs());
  const original = [...panel.querySelectorAll('[data-handoff-text]')].map(node => sourceText(node)).join('\n\n');
  const spec = JSON.parse(part('spec')?.value || '{}');
  const defaults = Object.fromEntries((spec.fields || []).map(f => [f.key, f.sample || '']));
  const samples = (spec.cases || []).map((sample, i) => ({
    name: sample.title, values: { notes: sample.input, ...defaults, ...sample.fields }, id: sample.id || 'sample-' + i,
    written: Object.entries(sample.fields || {}).map(([k,v]) => k + ' · ' + v).join('\n') || original,
  }));
  if (!samples.length) samples.push({ name: 'Original example', values: {}, written: original, id: 'main' });
  for (const el of panel.querySelectorAll('[data-example]')) {
    const setup = JSON.parse(el.querySelector('[data-example-setup]').value);
    samples.push({
      id: el.dataset.example, name: el.querySelector('summary').textContent.trim(),
      written: el.querySelector('p.result').textContent,
      values: { notes: el.querySelector('[data-example-input]').textContent, ...setup.fields, ...(setup.minutes ? { minutes: String(setup.minutes) } : {}) },
    });
  }
  function identify() {
    const current = fields.map(field => ({ name: field.dataset.caseField || field.dataset.part, value: field.value, original: field.defaultValue }));
    const matches = samples.filter(sample => sameScenario(current, sample.values));
    return matches.find(s => s.id === state.sampleId) || matches[0];
  }
  // Isolate prediction events from request fields. Generic form edits invalidate
  // graph checkpoints, so typing a prediction must never fire those handlers.
  const anchor = form.querySelector('.prompt-editor');
  if (anchor) anchor.before(root);
  else (part('minutes') || notes).after(root);
  // Keep answer fields editable, but out of sight until someone asks.
  const spoilers = [...form.querySelectorAll('[data-case-field]')].filter(field =>
    ['expected', 'cue', 'source'].includes(field.dataset.caseField) && spec.mode === 'prompt');
  const expected = form.querySelector('[data-case-field="invariant"]')?.closest('fieldset');
  if (spoilers.length || expected) {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'View or edit expected answers';
    details.append(summary);
    root.after(details);
    if (expected) details.append(expected);
    for (const field of spoilers) details.append(field.previousElementSibling, field);
  }
  const bench = panel.querySelector('.workbench');
  const expose = visible => bench.classList.toggle('awaiting-prediction', !visible);
  for (const name of ['input','change']) root.addEventListener(name, event => event.stopPropagation());
  let state = blank(), last = signature(), active, sample, next, current, runSource, beforeRun;
  const changed = () => { if (local) panel.dispatchEvent(new Event('progress-changed')); };
  const cancel = () => { active?.abort(); active = undefined; };
  const buttonFor = code => options.querySelector('[data-code="' + code + '"]');
  function showChoice() {
    for (const button of options.children) button.setAttribute('aria-pressed', String(button.dataset.code === state.choice));
    custom.parentElement.hidden = state.choice !== 'E';
    get('pick').textContent = state.choice ? 'You picked · ' + (state.choice === 'E' ? state.custom : state.label) : '';
    get('conclusion').textContent = verdict(current, state.choice) + (current.key ? 'Answer · ' + current.options[current.key.charCodeAt(0)-65] : '');
  }
  function choose(code) {
    state.choice = code;
    state.label = buttonFor(code)?.textContent || '';
    showChoice();
    if (code === 'E') custom.focus();
    changed();
  }
  // Formatted like any result, re-rendered only when the text changes; Raw text under it keeps the exact words.
  function show(element, text = '', name) {
    if (element.dataset.source === text) return;
    element.dataset.source = text;
    renderResult(element, text);
    // Up to three Raw text toggles share a panel; a hidden name tells them apart for voice control.
    const label = document.createElement('span');
    label.className = 'visually-hidden';
    label.textContent = ` of the ${name}`;
    element.querySelector(':scope > .raw-result > summary')?.append(label);
  }
  function showResults(restored = false) {
    get('warning').textContent = state.warning;
    show(get('answer'), state.answer, 'saved response');
    get('saved').hidden = !state.answer;
    get('saved').querySelector('summary').textContent = restored ? 'Restored response · no new call' : 'Response for this prediction';
    if (restored) get('saved').open = Boolean(state.answer);
    get('reviewBox').hidden = !state.answer || state.referenceOnly || Boolean(state.blind) || state.pending || isRunBusy(panel) ||
      panel.dataset.lab === 'cold' || panel.dataset.lab === 'blind' && !part('blind-form').hidden;
    show(get('opinion'), state.review, 'review');
    get('back').hidden = !state.parent;
    get('resume').hidden = !local || !state.checkpoint || isRunBusy(panel);
    get('cost').textContent = 'Send the case and response to ' + (model.value.trim() || 'the main model') + ' via OpenRouter. May use credits.';
  }
  function questionForSavedCase() {
    const candidate = identify();
    const index = samples.indexOf(candidate);
    if (index === 0) return card.question;
    if (candidate && card.focus[candidate.id]) return 'Will the model account for ' + card.focus[candidate.id] + '?';
    return card.more?.[index-1]?.question || card.probe.question;
  }
  function render(restored = false) {
    sample = identify();
    const index = samples.indexOf(sample);
    const baseline = index === 0;
    state.sampleId = sample?.id || '';
    const focus = card.focus[state.sampleId];
    current = baseline ? card : focus ? {
      question: 'Will the model account for ' + focus + '?',
      options: ['Yes, with evidence', 'Only in passing', 'It will miss the issue', 'The case leaves it open'],
      reason: sample.written,
    } : card.more?.[index-1] || card.probe;
    if (part('prompt-sample')) part('prompt-sample').selectedIndex = index >= 0 && index < spec.cases.length ? index : -1;
    next = samples[(index + 1) % samples.length];
    state.question = current.question;
    if (state.blind) {
      runSource = last;
      panel.dispatchEvent(new CustomEvent('restore-blind', { detail: state.blind }));
    }
    get('question').textContent = current.question;
    options.replaceChildren();
    for (const [i,label] of [...current.options.entries(), [4, 'Custom']]) {
      const button = document.createElement('button');
      button.type = 'button';
      const code = String.fromCharCode(i + 65);
      button.dataset.code = code;
      const letter = document.createElement('b');
      letter.textContent = code;
      button.append(letter, ' ' + label);
      button.addEventListener('click', () => choose(code));
      options.append(button);
    }
    custom.value = state.custom;
    showChoice();
    get('reason').textContent = sample ? current.reason || sample.written : 'Your setup differs from the written cases. Check the actual reply against your own facts.';
    get('check').textContent = focus
      ? 'Find the exact line in the reply that addresses ' + focus + '. Compare it to the written case. What is still missing?'
      : card.check;
    get('reference').hidden = Boolean(focus) || (index > 0 && !spec.cases?.[index]?.fields);
    show(get('written'), sample?.written || original, 'written solution');
    if (!baseline && sample && sample.id.startsWith('advanced-')) {
      get('reason').textContent += ' Check all three attempts independently. This challenge has its own history.';
    }
    get('twist').textContent = baseline && card.change ? card.change : 'What changes under a different constraint? ' + next.name;
    get('try').textContent = baseline && card.change ? 'Try this twist' : 'Try another case · ' + next.name;
    get('try').hidden = !!state.parent;
    get('status').textContent = '';
    get('review').disabled = false;
    reveal.open = state.open;
    get('reference').open = false;
    expose(Boolean(state.blind) || Boolean(runSource) || isRunBusy(panel) || (state.open && baseline && !state.answer));
    showResults(restored);
    if (restored && state.parent && state.parent.inputs.length !== fields.length) {
      delete state.parent;
      get('back').hidden = true;
      get('warning').textContent = 'The original field layout changed. The saved response is available for reference.';
    }
  }
  function refresh(event) {
    const now = signature();
    const requested = event.type === 'setup-changed' ? event.detail?.sampleId : '';
    if (last === now && (!requested || requested === state.sampleId)) return;
    last = now;
    cancel();
    // A paid response is never discarded by an edit: keep it for reference, as a restore does.
    const earlier = state.answer ? { answer: state.answer, referenceOnly: true,
      warning: state.referenceOnly ? state.warning : 'Response for an earlier setup. Run again to update it.' } : {};
    state = { ...blank(), ...earlier, sampleId: requested, parent: event.type === 'input' ? state.parent : undefined };
    render();
  }
  panel.addEventListener('input', refresh, true);
  panel.addEventListener('change', refresh, true);
  panel.addEventListener('setup-changed', refresh, true);
  options.addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    const target = buttonFor(event.key.length === 1 && /^[a-e]$/i.test(event.key) ? event.key.toUpperCase() : '');
    if (target) { event.preventDefault(); target.focus(); target.click(); }
  });
  custom.addEventListener('input', () => { state.custom = custom.value; showChoice(); changed(); });
  get('skip').onclick = () => { choose(''); part('run').focus(); };
  reveal.ontoggle = () => {
    if (state.open === reveal.open) return;
    state.open = reveal.open;
    if (reveal.open && sample === samples[0] && !state.answer) expose(true);
    changed();
  };
  function switchTo(values, progress, announcement) {
    if (isRunBusy(panel) || active) { get('warning').textContent = 'Finish or cancel the current request first.'; return; }
    fields.forEach((field,i) => { field.value = values[i]; });
    last = signature();
    state = progress;
    panel.dispatchEvent(new Event('setup-changed'));
    if (panel.dataset.lab !== 'cold') panel.dispatchEvent(new CustomEvent('case-restored', { detail: { draft: true } }));
    render(true);
    if (!get('warning').textContent) get('warning').textContent = announcement;
    changed();
    notes.focus();
  }
  get('try').onclick = () => {
    const parent = { ...state, open: true, inputs: inputs() };
    const values = fields.map(field => {
      if (sample === samples[0] && card.change) return field === notes ? field.value + '\n\n' + card.change : field.value;
      return next.values[field.dataset.caseField || field.dataset.part] ?? field.defaultValue;
    });
    switchTo(values, { ...blank(), sampleId: next.id, parent }, 'Loaded the next case into the input. Review it before running.');
  };
  get('back').onclick = () => {
    if (!state.parent) return;
    const { inputs, ...previous } = state.parent;
    if ((state.answer || state.choice) && !window.confirm('Return to the previous case? Save this twist first if you want to keep its progress.')) return;
    switchTo(inputs, previous, 'Returned to the previous case.');
  };
  model.addEventListener('change', () => showResults());
  get('review').onclick = async () => {
    const modelId = model.value.trim(), apiKey = key?.value.trim();
    const status = get('status');
    if (active || state.referenceOnly || state.blind || state.pending || isRunBusy(panel) || !state.answer) { status.textContent = 'Finish the current run first.'; return; }
    if (!modelIdPattern.test(modelId) || (!local && !apiKey)) { status.textContent = 'Choose a main model and check your connection settings.'; return; }
    const request = new AbortController();
    // Its own run, so the session total and the run log count this extra call.
    const run = beginSideRun(panel, request.signal, 'second opinion');
    active = request;
    get('review').disabled = true;
    status.textContent = 'Checking against the case…';
    const evidence = Object.fromEntries(fields.filter(f => !f.dataset.caseField ||
      ['baseline','changed','fact','rubric','present','absent'].includes(f.dataset.caseField))
      .map(f => [f.dataset.caseField || f.dataset.part, f.value]));
    try {
      const result = await withCallDeadline(request, () => completeOnce({
        ...reviewRequest(evidence, state.answer), modelId, apiKey, signal: request.signal,
        experiment: panel.id, step: 'Optional second opinion', includeUsage: true,
      }));
      if (active !== request) return;
      state.review = 'Second opinion · ' + (result.reportedModel || modelId) + (result.truncated ? ' · incomplete' : '') + '\n' + result.content;
      status.textContent = 'Review finished. Check its claims against the input.';
      showResults();
      changed();
    } catch (error) {
      if (active === request) status.textContent = 'Review failed. Your response is intact. ' + (error.message || 'Check the connection.');
    } finally {
      if (active === request) { active = undefined; get('review').disabled = false; }
      if (run.attempts.length) {
        panel.dispatchEvent(new CustomEvent('side-run-settled', { detail: { run, state: `second opinion · ${settledState(run)}` } }));
      }
    }
  };
  get('resume').onclick = () => {
    if (state.checkpoint) panel.dispatchEvent(new CustomEvent('resume-approval', {detail: state.checkpoint}));
  };
  panel.addEventListener('play-checkpoint', ({detail}) => {
    if (signature() !== runSource) return;
    state.checkpoint = detail;
    state.pending = false;
    showResults();
    changed();
  });
  panel.addEventListener('approval-used', () => {
    delete state.checkpoint;
    state.pending = true;
    showResults();
    changed();
  });
  // A run that ended without a single call sends no run-settled; do not leave the prediction waiting on it.
  panel.addEventListener('run-idle', () => {
    if (signature() !== runSource) return;
    // A run that produced no reply gives back the saved approval it started from, so Resume still works.
    const restore = Boolean(beforeRun?.checkpoint) && state.source === beforeRun.source && !state.checkpoint;
    if (restore) state.checkpoint = beforeRun.checkpoint;
    beforeRun = undefined;
    if (!restore && !state.pending) return;
    state.pending = false;
    showResults();
    changed();
  });
  panel.addEventListener('play-start', () => {
    cancel();
    get('status').textContent = '';
    get('review').disabled = false;
    expose(true);
    runSource = signature();
    beforeRun = { checkpoint: state.checkpoint, source: state.source };
    delete state.blind;
    delete state.checkpoint;
    state.pending = true;
    showResults();
    changed();
  });
  panel.addEventListener('play-reply', ({detail}) => {
    if (signature() !== runSource) return;
    state.answer = (state.source === detail.id ? state.answer + '\n\n' : '') + detail.text;
    state.referenceOnly = false;
    state.source = detail.id;
    state.review = '';
    changed();
  });
  panel.addEventListener('run-settled', ({detail:{run}}) => {
    if (signature() !== runSource) return;
    state.pending = false;
    // A run that failed before any reply keeps the approval it started from, so Resume still works.
    if (run.attempts.some(a => ['completed','truncated'].includes(a.outcome))) delete state.checkpoint;
    const results = part('trace') ? traceText() : runOutputs(panel, run)
      .map(o => [o.title, o.note, o.text].filter(Boolean).join('\n')).join('\n\n');
    if (results && run.attempts.some(a => ['completed','truncated'].includes(a.outcome))) {
      if (paired) {
        state.pair ??= ['', ''];
        state.pair[run.attempts[0].step === 'B' ? 1 : 0] = results;
        state.answer = state.pair.filter(Boolean).join('\n\n');
      } else state.answer = results;
      state.referenceOnly = false;
      state.source = run.id;
      state.review = '';
    }
    state.warning = run.attempts.some(a => a.state === 'pending') ? 'An unfinished request has an unknown outcome.'
      : state.answer && state.source !== run.id ? 'Previous response retained. This attempt did not replace it.' : '';
    showResults();
    changed();
  });
  function traceText() {
    return [...part('trace').querySelectorAll('[data-handoff-output]')].map(entry =>
      [...entry.querySelectorAll('[data-handoff-title],[data-handoff-model],[data-handoff-text]')]
        .map(node => sourceText(node)).join('\n')).join('\n\n');
  }
  panel.addEventListener('blind-progress', ({detail}) => {
    if (signature() !== runSource) return;
    state.blind = detail;
    state.answer = traceText();
    changed();
  });
  panel.addEventListener('blind-revealed', () => {
    delete state.blind;
    state.answer = traceText();
    showResults();
    changed();
  });
  part('cold-form')?.addEventListener('submit', () => {
    expose(true);
    state.answer = traceText();
    changed();
  });
  panels.set(panel, {
    save: () => cleanProgress(capped({ ...state, open: reveal.open })),
    restore(record, revisionChanged) {
      cancel();
      last = signature();
      state = cleanProgress(record.progress) || blank();
      if (state.question && state.question !== questionForSavedCase()) revisionChanged = true;
      if (revisionChanged && record.progress) {
        const earlier = [state.question, state.choice === 'E' ? state.custom : state.label,
          state.answer, state.review].filter(Boolean).join('\n\n');
        state = { ...blank(), answer: earlier, referenceOnly: true, warning: 'Earlier revision. Saved response is for reference only.' };
      }
      if (state.pending) {
        state.pending = false;
        state.warning = 'Interrupted run. The last request may have completed. Check the saved replies before running again.';
      }
      render(true);
    },
  });
  render();
  return () => { cancel(); get('review').disabled = false; get('status').textContent = ''; };
}
