import { cleanProgress } from './play-state.js';
import { progressFor, restoreProgress } from './predict.js';
import limits from '../limits.json' with { type: 'json' };
import { describeRunSummary, describeTemperatures, graphLabModes, isRunBusy, summarizeRun } from './run-state.js';
import { downloadText, localDay, runOutputs } from './run-export.js';
import { hasDiskStore, loadDiskCases, saveDiskCases } from './store.js';

const prefix = 'adiosbox.case.1.';
const draftKey = 'adiosbox.draft.1';
const draftSetting = 'adiosbox.keep-draft.1';
// Deletions as {id, deletedAt}, shared through the disk copy so another browser does not bring a deleted case back.
const deletedKey = 'adiosbox.deleted.1';
const markerDays = 30;
const draftId = '00000000-0000-4000-8000-000000000000';
const format = 'adiosbox-cases';
const schemaVersion = 1;
const fieldName = /^(?:notes|instructions(?:-b)?|minutes|(?:role|fact):[A-Za-z][A-Za-z0-9-]*)$/;
// Must catch everything KEY_TEXT in scripts/playground.py refuses, or one case blocks every disk save.
const keyPattern = /sk-or-v1-[\w-]{16,}/i;

// Copy disk cases into storage when this browser lacks them or holds an older save of the same case
// (another browser on this launcher edited it). Otherwise the browser copy wins.
// skipped counts entries that would not validate or fit, so the caller can refuse to mirror a partial library.
export function restoreCases(cases, storage, deleted = []) {
  let restored = 0;
  let skipped = 0;
  const markers = mergeMarkers(readMarkers(storage), deleted);
  const text = JSON.stringify(markers);
  if (text !== (storage.getItem(deletedKey) ?? '[]')) {
    try {
      storage.setItem(deletedKey, text);
    } catch {
      // A full browser still applies the markers below; they stay on disk for next time.
    }
  }
  // A deletion beats every save made before it, here or on disk; a save made after it wins.
  const deletedAt = new Map(markers.map(({ id, deletedAt }) => [id, deletedAt]));
  for (const [id, when] of deletedAt) {
    const local = storage.getItem(prefix + id);
    if (local !== null && savedAtOf(local) <= when) storage.removeItem?.(prefix + id);
  }
  for (const value of Array.isArray(cases) ? cases : []) {
    try {
      const record = cleanCase(value);
      if (record.savedAt <= (deletedAt.get(record.id) ?? -Infinity)) continue;
      const existing = storage.getItem(prefix + record.id);
      if (existing !== null && !(savedAtOf(existing) < record.savedAt)) continue;
      storage.setItem(prefix + record.id, JSON.stringify(record));
      restored += 1;
    } catch {
      skipped += 1;
    }
  }
  return { restored, skipped };
}

export function readMarkers(storage) {
  try {
    return mergeMarkers(JSON.parse(storage.getItem(deletedKey) ?? '[]'));
  } catch {
    return [];
  }
}

// Valid, newest per id, and younger than markerDays.
export function mergeMarkers(...lists) {
  const cutoff = Date.now() - markerDays * 86_400_000;
  const newest = new Map();
  for (const marker of lists.flat()) {
    if (!/^[a-f0-9-]{36}$/.test(marker?.id ?? '') || !Number.isSafeInteger(marker.deletedAt) || marker.deletedAt < cutoff) continue;
    if (!(newest.get(marker.id) >= marker.deletedAt)) newest.set(marker.id, marker.deletedAt);
  }
  return [...newest].map(([id, deletedAt]) => ({ id, deletedAt }));
}

function savedAtOf(text) {
  try {
    return JSON.parse(text)?.savedAt;
  } catch {
    return undefined; // Unreadable: keep it for recovery rather than overwrite it.
  }
}

export function cleanCase(value) {
  if (!value || !/^[a-f0-9-]{36}$/.test(value.id ?? '') ||
      !/^[a-z0-9-]+$/.test(value.experiment ?? '') ||
      !Number.isSafeInteger(value.savedAt) ||
      typeof value.name !== 'string' || !value.name.trim() || value.name.length > 100 ||
      typeof value.expected !== 'string' || value.expected.length > 1500 ||
      typeof value.model !== 'string' || value.model.length > 200 ||
      typeof value.revision !== 'string' || value.revision.length > 140 ||
      typeof value.graphRevision !== 'string' || value.graphRevision.length > 100 ||
      !value.fields || typeof value.fields !== 'object' || Array.isArray(value.fields)) {
    throw new Error('The case data has an invalid format.');
  }
  const fields = Object.entries(value.fields);
  if (fields.length > 50 || fields.some(([name, value]) =>
    !fieldName.test(name) || typeof value !== 'string' || value.length > limits.inputChars)) {
    throw new Error('A saved input or model field has an invalid format.');
  }
  if ([value.name, value.expected, value.model, value.revision, value.graphRevision, ...fields.map(([, content]) => content)]
    .some(content => keyPattern.test(content))) {
    throw new Error('Remove the OpenRouter key from the case before saving or importing.');
  }
  const receipt = value.receipt;
  // Only fact-test workbenches produce receipts; restore shows one only on such a workbench.
  if (receipt != null && (!Array.isArray(receipt) || receipt.length !== 3 || receipt.some(check => typeof check !== 'boolean'))) {
    throw new Error('The saved fact-test checks have an invalid format.');
  }
  const { id, experiment, name, expected, model, revision, graphRevision, savedAt } = value;
  return { id, experiment, name, expected, model, revision, graphRevision, savedAt, fields: Object.fromEntries(fields), receipt, progress: cleanProgress(value.progress) };
}

// RFC 4180 CSV: quoted values may hold commas, doubled quotes, and line breaks. Blank lines are skipped.
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { value += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else value += char;
    } else if (char === '"' && !value) quoted = true;
    else if (char === ',') { row.push(value); value = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(value);
      rows.push(row);
      row = [];
      value = '';
    } else value += char;
  }
  if (quoted) throw new Error('A quoted CSV value never closes.');
  if (value || row.length) rows.push([...row, value]);
  return rows.filter(line => line.some(cell => cell.trim()));
}

// A case set (CSV with a header row, or JSON Lines) as one plain object per case.
export function readCaseSet(text, fileName) {
  text = text.replace(/^\uFEFF/, '');
  // ponytail: numbers count non-blank lines and rows, so they drift past a blank line or a multiline cell.
  let rows;
  if (/\.jsonl$/i.test(fileName)) {
    rows = text.split(/\r?\n/).filter(line => line.trim()).map((line, index) => {
      let value;
      try { value = JSON.parse(line); } catch { throw new Error(`Line ${index + 1} is not valid JSON.`); }
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Line ${index + 1} is not a JSON object.`);
      return value;
    });
  } else {
    const [header = [], ...lines] = parseCsv(text);
    // A trailing comma on the header makes an empty, unused column; drop it rather than refuse the file.
    while (header.length && !header.at(-1).trim() && lines.every(line => !line[header.length - 1]?.trim())) header.pop();
    const names = header.map(name => name.trim());
    if (new Set(names).size !== names.length) throw new Error('Two CSV columns have the same name.');
    rows = lines.map((line, index) => {
      if (line.slice(names.length).some(cell => cell.trim())) throw new Error(`Row ${index + 2} has more values than the header has columns.`);
      // A short row leaves its missing columns out, so they keep the workbench's values.
      return Object.fromEntries(names.flatMap((name, column) => column < line.length ? [[name, line[column]]] : []));
    });
  }
  if (!rows.length) throw new Error('The file has no cases.');
  if (rows.length > 500) throw new Error('Import at most 500 cases at a time.');
  return rows;
}

// One imported row over the workbench's current setup. Columns: name, expected, model, and the workbench's own
// field names ("fact:" may be left off). A missing column keeps the current value; an unknown one stops the import.
export function caseFromRow(row, setup, index) {
  const extra = { name: `Imported case ${index + 1}`, expected: '', model: setup.model };
  // A keyed lab's answer key is fact:expected; plain "expected" stays the case's own expected behavior.
  const columns = new Map(Object.keys(setup.fields).map(key => {
    const short = key.replace(/^fact:/, '');
    return [short in extra ? key : short, key];
  }));
  const fields = { ...setup.fields };
  for (const [column, value] of Object.entries(row)) {
    if (typeof value !== 'string') throw new Error(`Case ${index + 1}: "${column}" must be text.`);
    // A textarea stores \n only, so a Windows line break would read as an unsaved edit once the case opens.
    const text = value.replace(/\r\n?/g, '\n');
    if (Object.hasOwn(extra, column)) extra[column] = text.trim() || extra[column];
    else if (columns.has(column) || Object.hasOwn(fields, column)) fields[columns.get(column) ?? column] = text;
    else throw new Error(`Case ${index + 1} has a column this workbench does not use: "${column}". Use name, expected, model, ${[...columns.keys()].join(', ')}.`);
  }
  return { ...extra, fields };
}

function confirmSetupReplacement(experiment, message = '') {
  const detail = { message, asked: false };
  return experiment.dispatchEvent(new CustomEvent('before-replace-setup', { cancelable: true, detail })) &&
    (detail.asked || !message || window.confirm(message));
}

export function mayReplaceSetup(experiment, status, message = '', { keepDraft = false } = {}) {
  if (isRunBusy(experiment)) {
    status.textContent = 'Finish or cancel the run before replacing this setup.';
    status.setAttribute('data-error', '');
    return false;
  }
  if (keepDraft) return !message || window.confirm(message);
  return confirmSetupReplacement(experiment, message);
}

// The rerun report: each saved case's expected behavior beside what came back. Exported for the tests.
export function rerunReport({ title, slug, model, date, total, results }) {
  const fence = text => {
    const ticks = '`'.repeat(Math.max(3, ...[...String(text).matchAll(/`+/g)].map(([run]) => run.length + 1)));
    return `${ticks}text\n${text}\n${ticks}`;
  };
  const lines = [`# Rerun: ${title}`, '', `- Experiment: \`${slug}\``, `- Model: \`${model}\``, `- When: ${date}`,
    `- Cases: ${results.length} of ${total} run`, ''];
  for (const [index, result] of results.entries()) {
    lines.push(`## ${index + 1}. ${result.name}`, '', `**Expected:** ${result.expected || '(none written)'}`, '',
      `**Outcome:** ${result.state}${result.temperature ? ` · temperature ${result.temperature}` : ''}${result.cost ? ` · ${result.cost}` : ''}${result.note ? ` · ${result.note}` : ''}`, '');
    for (const output of result.outputs ?? []) lines.push(`### ${output.title || 'Output'}`, '', fence(output.text), '');
  }
  lines.push('Judge each output against its expected behavior yourself; this report does not grade free text.', '');
  return lines.join('\n');
}

export function matchingCaseReceipt(setup, revision, recent, saved) {
  const matches = candidate => candidate?.model === setup.model &&
    Object.keys(candidate.fields).length === Object.keys(setup.fields).length &&
    Object.entries(setup.fields).every(([name, value]) => candidate.fields[name] === value);
  if (recent?.checks && matches(recent.setup)) return recent.checks;
  return saved?.revision === revision && matches(saved) ? saved.receipt ?? null : null;
}

function workbenchFields(experiment) {
  const fields = new Map();
  for (const name of ['notes', 'instructions', 'instructions-b', 'minutes']) {
    const field = experiment.querySelector(`[data-part="${name}"]`);
    if (field) fields.set(name, field);
  }
  for (const field of experiment.querySelectorAll('[data-role-model]:not([data-role-model="pickup"])')) {
    fields.set('role:' + field.dataset.roleModel, field);
  }
  for (const field of experiment.querySelectorAll('[data-case-field]')) {
    fields.set('fact:' + field.dataset.caseField, field);
  }
  return fields;
}

export function readCaseSetup(experiment, model) {
  return {
    model,
    fields: Object.fromEntries([...workbenchFields(experiment)].map(([name, field]) => [name, field.value])),
  };
}

export function setupCases(experiments, model, openExperiment) {
  const byId = new Map(experiments.map(experiment => [experiment.id, experiment]));
  const get = id => document.getElementById(id);
  const library = get('saved-cases');
  const select = get('saved-case');
  const summary = get('saved-case-summary');
  const libraryStatus = get('case-library-status');
  const fileInput = get('case-file');
  const dialog = get('save-case');
  const caseName = get('case-name');
  const expected = get('case-expected');
  const saveStatus = get('save-case-status');
  const graphRevision = document.body.dataset.graphRevision || '';
  const recentChecks = new WeakMap();
  const openedCases = new WeakMap();
  const saveSubmit = get('case-save-submit');
  const saveCopy = get('case-save-copy');
  const keepDraft = get('keep-draft');
  const draftOpen = get('draft-open');
  const draftStatus = get('draft-status');
  const quickDraft = get('draft-quick-open');
  const diskStatus = get('case-disk-status');
  let records = [];
  let saving;
  // The browser copy stays the working copy; every change is mirrored to the launcher's data folder.
  // Mirroring waits until missing cases are restored from disk, so a cleared browser cannot wipe the disk copy.
  let diskReady = false;
  let mirrorTimer;
  // One disk save at a time. Each reads the library when it starts, so the last one to land is the newest.
  let mirrorQueue = Promise.resolve();
  let restoredNote = '';
  // The disk copy's revision when this browser last read or wrote it; a save that names an older one is refused.
  let diskRevision;
  let retrying = false;

  function mirror() {
    if (!hasDiskStore()) return;
    clearTimeout(mirrorTimer);
    if (!diskReady) return;
    mirrorTimer = setTimeout(() => { mirrorQueue = mirrorQueue.then(saveToDisk); }, 400);
  }

  async function saveToDisk() {
    // A draft that fails validation (say, a pasted key) is left out rather than blocking every case.
    let draft = null;
    let draftNote = '';
    try {
      draft = keepDraft.checked ? readDraft() || null : null;
    } catch (error) {
      draftNote = ` The draft was left out: ${error.message}`;
    }
    // The mirror replaces cases.json, so a case this browser cannot read would vanish from disk too.
    const unreadable = unreadableCount();
    if (unreadable) {
      show(diskStatus, `Saved in this browser only. ${unreadable} stored ${unreadable === 1 ? 'case is' : 'cases are'} unreadable here, so the disk copy is left as it was. Export your cases to keep a backup.`, true);
      return;
    }
    try {
      ({ revision: diskRevision } = await saveDiskCases({ format, schemaVersion, cases: readCases(), draft,
        deleted: readMarkers(localStorage), revision: diskRevision }));
      show(diskStatus, `${restoredNote}Disk copy saved at ${new Date().toLocaleTimeString()}.${draftNote}`, Boolean(draftNote));
      restoredNote = '';
    } catch (error) {
      if (error.conflict && !retrying) {
        // Another browser saved since this one read the disk copy. Merge its cases in, then save once more.
        retrying = true;
        try {
          if (await restoreFromDisk()) await saveToDisk();
        } finally {
          retrying = false;
        }
        return;
      }
      show(diskStatus, `Saved in this browser only. ${error.message}`, true);
    }
  }

  function unreadableCount() {
    let count = 0;
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key?.startsWith(prefix)) continue;
      try {
        if (key !== prefix + cleanCase(JSON.parse(localStorage.getItem(key))).id) count += 1;
      } catch {
        count += 1;
      }
    }
    return count;
  }

  function write(key, value) {
    localStorage.setItem(key, value);
    mirror();
  }

  function erase(key) {
    localStorage.removeItem(key);
    mirror();
  }

  function openLibraryFromLink() {
    if (window.location.hash === '#saved-cases') library.open = true;
  }
  document.querySelectorAll('a[href="#saved-cases"]').forEach(link => {
    link.addEventListener('click', () => { library.open = true; });
  });
  window.addEventListener('hashchange', openLibraryFromLink);
  openLibraryFromLink();

  function show(element, message, error = false) {
    element.textContent = message;
    element.toggleAttribute('data-error', error);
  }

  function readCases() {
    const found = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key?.startsWith(prefix)) continue;
      try {
        const value = cleanCase(JSON.parse(localStorage.getItem(key)));
        if (key === prefix + value.id) found.push(value);
      } catch {
        // Keep unreadable local entries for recovery and skip them in the picker.
      }
    }
    return found.sort((a, b) => b.savedAt - a.savedAt);
  }

  function revisionFor(experiment) {
    const source = byId.get(experiment.dataset.labGraph);
    return [experiment.dataset.caseRevision, source?.dataset.caseRevision].filter(Boolean).join(':');
  }

  function graphRevisionFor(experiment) {
    return experiment.hasAttribute('data-graph') ||
      graphLabModes.includes(experiment.dataset.lab) ? graphRevision : '';
  }

  function selectedCase() {
    return records.find(record => record.id === select.value);
  }

  function describeSelection() {
    const selected = selectedCase();
    const experiment = byId.get(selected?.experiment);
    get('case-open').disabled = !selected || !experiment;
    get('case-delete').disabled = !selected;
    // During a rerun this button is Stop, which must stay usable whatever is selected.
    get('case-rerun').disabled = !stopRerun && (!selected || !experiment || !rerunnable(experiment));
    get('case-export').disabled = records.length === 0;
    summary.textContent = selected
      ? [experiment?.querySelector('h2').textContent || 'Experiment unavailable in this build', experiment?.dataset.lab !== 'cold' && selected.expected]
        .filter(Boolean).join(' · ')
      : 'Use Save case on an experiment to keep its setup.';
  }

  function refresh(preferred = select.value) {
    try {
      records = readCases();
    } catch {
      show(libraryStatus, 'This browser blocked local case storage.', true);
      return;
    }
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = records.length ? 'Choose a case' : 'No saved cases yet';
    const options = records.map(record => {
      const option = document.createElement('option');
      option.value = record.id;
      option.textContent = `${record.name} · ${new Date(record.savedAt).toLocaleString()}`;
      return option;
    });
    select.replaceChildren(placeholder, ...options);
    select.value = records.some(record => record.id === preferred) ? preferred : '';
    describeSelection();
  }

  for (const experiment of experiments) {
    experiment.addEventListener('fact-checked', event => recentChecks.set(experiment, event.detail));
    experiment.querySelector('[data-case-save]')?.addEventListener('click', () => {
      saving = experiment;
      const opened = openedCases.get(experiment);
      caseName.value = opened?.name ?? experiment.querySelector('h2').textContent;
      expected.value = experiment.dataset.caseExpected || '';
      saveSubmit.textContent = opened ? 'Update case' : 'Save case';
      saveCopy.hidden = !opened;
      get('save-case-source').textContent = experiment.querySelector('h2').textContent;
      show(saveStatus, '');
      dialog.showModal();
      caseName.select();
    });
  }

  get('save-case-form').addEventListener('submit', event => {
    event.preventDefault();
    if (!saving) return;
    if (!caseName.value.trim()) {
      show(saveStatus, 'Give the case a name.', true);
      caseName.focus();
      return;
    }
    let record;
    const opened = event.submitter === saveCopy ? null : openedCases.get(saving);
    try {
      const setup = readCaseSetup(saving, model.value);
      const lastRun = recentChecks.get(saving);
      const revision = revisionFor(saving);
      const receipt = matchingCaseReceipt(setup, revision, lastRun, openedCases.get(saving));
      record = cleanCase({
        ...setup,
        progress: progressFor(saving),
        receipt,
        id: opened?.id ?? crypto.randomUUID(),
        experiment: saving.id,
        name: caseName.value.trim(),
        expected: expected.value.trim(),
        revision,
        graphRevision: graphRevisionFor(saving),
        savedAt: Date.now(),
      });
    } catch (error) {
      show(saveStatus, error.message, true);
      return;
    }
    try {
      if (opened) {
        const stored = localStorage.getItem(prefix + opened.id);
        if (!stored || JSON.stringify(cleanCase(JSON.parse(stored))) !== JSON.stringify(opened)) {
          show(saveStatus, 'This case changed in storage. Reopen it or save as a new case.', true);
          return;
        }
      }
      write(prefix + record.id, JSON.stringify(record));
    } catch {
      show(saveStatus, 'The browser could not save this case. Check storage access or export older cases to free space.', true);
      return;
    }
    openedCases.set(saving, record);
    saving.dataset.caseExpected = record.expected;
    saving.dispatchEvent(new CustomEvent('case-saved', { detail: record }));
    saving = undefined;
    dialog.close();
    refresh(record.id);
    library.open = true;
    show(libraryStatus, `${opened ? 'Updated' : 'Saved'} ${record.name}.`);
  });

  get('save-case-cancel').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { if (!dialog.open) saving = undefined; });
  select.addEventListener('change', describeSelection);

  function restore(record, status, draft = false, quiet = false) {
    const experiment = byId.get(record?.experiment);
    if (!experiment) return false;
    const fields = workbenchFields(experiment);
    const edited = !quiet && [...fields].some(([name, field]) =>
      field.value !== field.defaultValue && field.value !== record.fields[name]);
    if (!mayReplaceSetup(experiment, status, edited ? 'Replace the current workbench input with this saved setup?' : '',
      { keepDraft: true })) return false;
    for (const [name, field] of fields) field.value = record.fields[name] ?? field.defaultValue;
    model.value = record.model;
    model.dispatchEvent(new CustomEvent('change', { detail: { restored: true } }));
    if (draft) openedCases.delete(experiment);
    else openedCases.set(experiment, record);
    experiment.dataset.caseExpected = record.expected;
    const revisionChanged = record.revision !== revisionFor(experiment) ||
      (Boolean(record.graphRevision) && record.graphRevision !== graphRevision);
    const context = experiment.querySelector('[data-case-context]');
    context.textContent = [
      draft ? 'Restored your latest draft.' : `Opened ${record.name}.`,
      record.expected && experiment.dataset.lab !== 'cold' && `Expected behavior · ${record.expected}`,
      record.receipt && experiment.hasAttribute('data-fact-test') && `Saved run · ${record.receipt.filter(Boolean).length} of 3 checks passed.`,
      revisionChanged && 'This case was saved with a different experiment revision. A new run uses the current version.',
    ].filter(Boolean).join('\n');
    context.hidden = false;
    recentChecks.delete(experiment);
    experiment.dispatchEvent(new CustomEvent('case-restored', { detail: draft ? { draft: true } : record }));
    restoreProgress(experiment, record, revisionChanged);
    show(status, draft ? 'Restored your latest draft.' : `Opened ${record.name}.`);
    const coldForm = experiment.querySelector('[data-part="cold-form"]');
    const firstField = coldForm && !coldForm.hidden
      ? experiment.querySelector('[data-part="cold-next"]') : fields.get('notes');
    openExperiment(experiment, firstField);
    return true;
  }

  get('case-open').addEventListener('click', () => restore(selectedCase(), libraryStatus));

  // Rerun every saved case of one experiment on the current model, then download a dated report.
  const rerun = get('case-rerun');
  let stopRerun = null;
  rerun.addEventListener('click', async () => {
    if (stopRerun) {
      stopRerun();
      return;
    }
    const experiment = byId.get(selectedCase()?.experiment);
    if (!experiment || !rerunnable(experiment)) return;
    const cases = records.filter(record => record.experiment === experiment.id).sort((a, b) => a.savedAt - b.savedAt);
    const title = experiment.querySelector('h2').textContent.trim();
    const modelId = model.value.trim();
    // Unsaved edits would be replaced without the usual prompt, so ask for a save first.
    const fields = workbenchFields(experiment);
    const dirty = [...fields].some(([, field]) => field.value !== field.defaultValue) &&
      !cases.some(record => [...fields].every(([name, field]) => field.value === (record.fields[name] ?? field.defaultValue)));
    if (dirty) {
      show(libraryStatus, `“${title}” has unsaved input. Save it as a case or load its sample, then rerun.`, true);
      return;
    }
    const calls = callsPerRun(experiment, modelId);
    if (!window.confirm(`Rerun ${cases.length} saved ${cases.length === 1 ? 'case' : 'cases'} of “${title}” on ${modelId}? ` +
      `That is up to ${cases.length * calls} base calls${calls > baseCalls(experiment) ? ' (this lab’s repeat and extra-model settings apply to every case)' : ''}, plus any retries, billed to your OpenRouter key. ` +
      'Model overrides saved with a case are cleared, so every role uses this model. ' +
      'The workbench’s current result is replaced; earlier runs stay in the run log.')) return;
    let stopped = false;
    stopRerun = () => { stopped = true; show(libraryStatus, 'Stopping after the current case…'); };
    rerun.textContent = 'Stop after this case';
    const results = [];
    try {
      for (const [index, record] of cases.entries()) {
        if (stopped) break;
        show(libraryStatus, `Rerunning case ${index + 1} of ${cases.length}: ${record.name}…`);
        if (!restore(record, libraryStatus, false, true)) break;
        model.value = modelId;
        // A case's saved role models would override the model the report names.
        for (const field of experiment.querySelectorAll('[data-role-model]')) field.value = '';
        model.dispatchEvent(new CustomEvent('change', { detail: { restored: true } }));
        // An A/B workbench runs each arm from its own button; run both so the comparison survives.
        const arms = [];
        for (const button of runButtons(experiment)) {
          arms.push(await runOnce(experiment, button));
          if (arms.at(-1).state === 'timed out') break;
        }
        const result = arms.length < 2 ? arms[0] ?? { state: 'not run', note: 'No run button was available.' } : {
          state: arms.map(arm => arm.state).join(' / '),
          cost: arms.map(arm => arm.cost).filter(Boolean).join('; '),
          temperature: [...new Set(arms.map(arm => arm.temperature).filter(Boolean))].join(' / '),
          note: arms.map(arm => arm.note).filter(Boolean).join(' '),
          outputs: arms.flatMap(arm => arm.outputs ?? []),
        };
        results.push({ name: record.name, expected: record.expected, ...result });
        if (arms.some(arm => arm.state === 'timed out')) break;
      }
    } finally {
      stopRerun = null;
      rerun.textContent = 'Rerun this experiment’s cases';
      // The rerun cleared role models and changed the model, so Save must not default to updating the last case.
      openedCases.delete(experiment);
      describeSelection();
    }
    if (!results.length) return;
    const date = new Date();
    downloadText(rerunReport({ title, slug: experiment.id, model: modelId, date: date.toISOString(), total: cases.length, results }),
      `adiosbox-rerun-${experiment.id}-${localDay(date)}.md`, 'text/markdown');
    const ran = results.filter(result => result.state !== 'not run').length;
    const failed = results.filter(result => /failed|canceled/.test(result.state)).length;
    show(libraryStatus, `${stopped ? 'Stopped. ' : ''}${ran} of ${cases.length} cases ran${failed ? ` (${failed} failed or canceled)` : ''}${ran < results.length ? `, ${results.length - ran} could not start (reasons in the report)` : ''}. The report downloaded${ran ? ', and each run is in the run log' : ''}.`, ran < results.length || failed > 0);
  });

  // Mirrors repeatPlan in comparison-lab.js: prompt labs multiply by runs per model and extra models.
  function callsPerRun(experiment, modelId) {
    const repeat = experiment.querySelector('[data-part="repeat"]');
    const repeats = repeat ? Math.min(10, Math.max(1, Math.trunc(repeat.valueAsNumber) || 1)) : 1;
    const extras = (experiment.querySelector('[data-part="extra-models"]')?.value ?? '').split('\n').map(line => line.trim()).filter(Boolean);
    return baseCalls(experiment) * repeats * new Set([modelId, ...extras]).size;
  }

  // Prompt workbenches have no data-base-calls: chains and fact tests make two calls, and a rerun runs both A/B arms.
  function baseCalls(experiment) {
    return Number(experiment.dataset.baseCalls) || (experiment.hasAttribute('data-chain') ||
      experiment.hasAttribute('data-fact-test') || experiment.querySelector('[data-part="run-b"]') ? 2 : 1);
  }

  function runButtons(experiment) {
    const first = [...experiment.querySelectorAll('form button[type="submit"]')].find(item => !item.disabled && item.checkVisibility());
    const second = experiment.querySelector('form button[data-part="run-b"]');
    return [first, second].filter((button, index, list) => button && list.indexOf(button) === index);
  }

  function rerunnable(experiment) {
    return !['checkpoint', 'adaptive', 'orchestrated', 'orchestrated-subgraphs'].includes(experiment.dataset.graphMode) &&
      !['blind', 'cold'].includes(experiment.dataset.lab);
  }

  // Submit one run button and wait for that run to settle.
  function runOnce(experiment, button) {
    return new Promise(resolve => {
      const limit = setTimeout(() => finish({ state: 'timed out', note: 'Still running; the rerun stopped here.' }),
        (callsPerRun(experiment, model.value.trim()) * 3 + 1) * limits.callSeconds * 1000);
      const settled = ({ detail: { run, state } }) => finish({ state, cost: describeRunSummary(summarizeRun(run)),
        temperature: describeTemperatures(summarizeRun(run).temperatures), outputs: runOutputs(experiment, run) });
      // Refused before any call (say, no key or a router where a specific model is required): read why.
      const idle = () => setTimeout(() => finish({ state: 'not run',
        note: experiment.querySelector('[data-part="run-status"]')?.textContent.trim() || 'The run did not start.' }), 0);
      function finish(result) {
        clearTimeout(limit);
        experiment.removeEventListener('run-settled', settled);
        experiment.removeEventListener('run-idle', idle);
        resolve(result);
      }
      experiment.addEventListener('run-settled', settled);
      experiment.addEventListener('run-idle', idle);
      button.form.requestSubmit(button);
      if (!isRunBusy(experiment)) setTimeout(() => { if (!isRunBusy(experiment)) idle(); }, 0);
    });
  }

  function readDraft() {
    const saved = localStorage.getItem(draftKey);
    return saved && cleanCase(JSON.parse(saved));
  }

  function refreshDraft() {
    try {
      keepDraft.checked = localStorage.getItem(draftSetting) === 'yes';
      const draft = keepDraft.checked && readDraft();
      draftOpen.disabled = !draft || !byId.has(draft.experiment);
      quickDraft.hidden = draftOpen.disabled;
      show(draftStatus, draft ? `Latest draft · ${draft.name}` : '');
    } catch {
      draftOpen.disabled = true;
      quickDraft.hidden = true;
      show(draftStatus, 'The browser could not read the last draft.', true);
    }
  }

  function keepSetup(experiment) {
    if (!keepDraft.checked) return;
    try {
      const record = cleanCase({
        ...readCaseSetup(experiment, model.value),
        progress: progressFor(experiment),
        id: draftId, experiment: experiment.id, savedAt: Date.now(),
        name: experiment.querySelector('h2').textContent,
        expected: experiment.dataset.caseExpected || '',
        revision: revisionFor(experiment), graphRevision: graphRevisionFor(experiment),
      });
      write(draftKey, JSON.stringify(record));
      draftOpen.disabled = false;
      quickDraft.hidden = false;
      const message = `Latest draft · ${record.name}`;
      if (draftStatus.textContent !== message) show(draftStatus, message);
    } catch (error) {
      show(draftStatus, `Draft could not be kept. ${error.message}`, true);
    }
  }

  keepDraft.addEventListener('change', () => {
    try {
      if (keepDraft.checked) write(draftSetting, 'yes');
      else {
        // An explicit "no", so a draft on disk (from another browser) does not switch recovery back on here.
        localStorage.setItem(draftSetting, 'no');
        erase(draftKey);
      }
      refreshDraft();
    } catch {
      keepDraft.checked = false;
      show(draftStatus, 'The browser could not change draft recovery.', true);
    }
  });
  function restoreDraft() {
    library.open = true;
    try {
      restore(readDraft(), draftStatus, true);
    } catch {
      show(draftStatus, 'The browser could not restore the draft.', true);
    }
  }
  draftOpen.addEventListener('click', restoreDraft);
  quickDraft.addEventListener('click', restoreDraft);
  model.addEventListener('change', event => {
    if (!keepDraft.checked || event.detail?.restored) return;
    try {
      const draft = readDraft();
      if (draft) {
        write(draftKey, JSON.stringify(cleanCase({ ...draft, model: model.value, savedAt: Date.now() })));
        refreshDraft();
      } else {
        const current = experiments.find(experiment => !experiment.hidden);
        if (current) keepSetup(current);
      }
    } catch (error) {
      show(draftStatus, `Draft could not be kept. ${error.message}`, true);
    }
  });
  for (const experiment of experiments) {
    experiment.addEventListener('before-replace-setup', event => {
      if (!keepDraft.checked) return;
      try {
        const draft = readDraft();
        if (!draft) return;
        const detail = event.detail;
        detail.asked = true;
        const draftMessage = `This action will replace the recoverable setup for “${draft.name}”.`;
        if (!window.confirm([draftMessage, detail.message].filter(Boolean).join(' ') + (detail.message ? '' : ' Continue?'))) {
          event.preventDefault();
        }
      } catch (error) {
        show(draftStatus, `The browser could not read the last draft. ${error.message}`, true);
        event.preventDefault();
      }
    });
    const fields = new Set(workbenchFields(experiment).values());
    for (const name of ['input', 'change']) experiment.addEventListener(name, event => {
      if (fields.has(event.target)) keepSetup(experiment);
    });
    experiment.addEventListener('progress-changed', () => keepSetup(experiment));
    experiment.addEventListener('setup-changed', () => keepSetup(experiment));
  }

  get('case-delete').addEventListener('click', () => {
    const record = selectedCase();
    if (!record || !window.confirm(`Delete the saved case “${record.name}” from this browser?`)) return;
    try {
      // Erase first: on a full browser that frees the room the marker needs.
      localStorage.removeItem(prefix + record.id);
      localStorage.setItem(deletedKey, JSON.stringify(mergeMarkers(readMarkers(localStorage), [{ id: record.id, deletedAt: Date.now() }])));
      mirror();
      refresh('');
      show(libraryStatus, `Deleted ${record.name}.`);
    } catch {
      refresh('');
      show(libraryStatus, 'The browser could not finish deleting this case. Free some browser storage and delete it again if it returns.', true);
    }
  });

  get('case-export').addEventListener('click', () => {
    downloadText(JSON.stringify({ format, schemaVersion, cases: records }, null, 2), `adiosbox-cases-${localDay()}.json`, 'application/json');
    show(libraryStatus, 'Case export ready.');
  });

  get('case-import').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    const added = [];
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Choose an export smaller than 10 MB.');
      if (/\.(csv|jsonl)$/i.test(file.name)) {
        // A case set for the experiment open now: each row is the current setup with its columns filled in.
        const experiment = experiments.find(item => !item.hidden);
        if (!experiment) throw new Error('Open the experiment these cases are for, then import the file.');
        const setup = readCaseSetup(experiment, model.value);
        const now = Date.now();
        const cases = readCaseSet(await file.text(), file.name).map((row, index) => {
          const record = caseFromRow(row, setup, index);
          try {
            return cleanCase({ ...record, id: crypto.randomUUID(), experiment: experiment.id,
              revision: revisionFor(experiment), graphRevision: graphRevisionFor(experiment), savedAt: now + index });
          } catch (error) {
            throw new Error(`Case ${index + 1} (${record.name.slice(0, 40)}): ${error.message}`);
          }
        });
        const title = experiment.querySelector('h2').textContent.trim();
        if (!window.confirm(`Add ${cases.length} ${cases.length === 1 ? 'case' : 'cases'} to “${title}”? Columns you left out keep the workbench’s current values.`)) {
          show(libraryStatus, 'Import canceled. Nothing was added.');
          return;
        }
        for (const record of cases) {
          write(prefix + record.id, JSON.stringify(record));
          added.push(prefix + record.id);
        }
        refresh();
        show(libraryStatus, `Added ${cases.length} ${cases.length === 1 ? 'case' : 'cases'} to “${title}”. Select one and choose Rerun this experiment’s cases to run them all.`);
        return;
      }
      const imported = JSON.parse(await file.text());
      if (imported?.format !== format || imported.schemaVersion !== schemaVersion || !Array.isArray(imported.cases)) {
        throw new Error('Choose an Adiosbox case export.');
      }
      const cases = imported.cases.map(cleanCase);
      const deleted = new Set(readMarkers(localStorage).map(({ id }) => id));
      for (const record of cases) {
        const key = prefix + record.id;
        if (localStorage.getItem(key) !== null) continue;
        // Importing a deleted case brings it back on purpose; saving it now keeps the old deletion from winning.
        write(key, JSON.stringify(deleted.has(record.id) ? { ...record, savedAt: Date.now() } : record));
        added.push(key);
      }
      refresh();
      const count = added.length;
      show(libraryStatus, `Imported ${count} new ${count === 1 ? "case" : "cases"}. Existing copies were kept.`);
    } catch (error) {
      for (const key of added) erase(key);
      show(libraryStatus, `Import stopped. ${error.message}`, true);
    }
  });

  window.addEventListener('storage', event => {
    if (event.key === null || event.key.startsWith(prefix)) refresh();
    if (event.key === null || event.key === draftKey || event.key === draftSetting) refreshDraft();
  });
  refresh();
  refreshDraft();
  restoreFromDisk();

  // Add disk cases this browser lacks or holds an older save of. Returns true when mirroring may continue.
  async function restoreFromDisk() {
    if (!hasDiskStore()) return false;
    let disk;
    try {
      disk = await loadDiskCases();
    } catch (error) {
      // Without a readable disk copy, mirroring stays off so it cannot overwrite what is on disk.
      diskReady = false;
      show(diskStatus, `The disk copy is unavailable, so cases are saved in this browser only. ${error.message}`, true);
      return false;
    }
    const { restored, skipped } = restoreCases(disk?.cases, localStorage, disk?.deleted);
    let draftNote = '';
    if (disk?.draft && localStorage.getItem(draftKey) === null && localStorage.getItem(draftSetting) !== 'no') {
      // A draft that no longer validates must not switch off disk saves for the cases.
      try {
        localStorage.setItem(draftKey, JSON.stringify(cleanCase(disk.draft)));
        localStorage.setItem(draftSetting, 'yes');
      } catch (error) {
        draftNote = `The saved draft on disk was not restored: ${error.message} `;
      }
    }
    refresh();
    refreshDraft();
    // Mirroring replaces cases.json, so it stays off while this browser lacks any disk case.
    if (skipped) {
      diskReady = false;
      show(diskStatus, `${skipped} saved ${skipped === 1 ? 'case' : 'cases'} on disk could not be loaded here, so the disk copy is left untouched and new saves stay in this browser only. Export your cases, then free browser storage or fix ${skipped === 1 ? 'that case' : 'those cases'} in cases.json.`, true);
      return false;
    }
    diskRevision = disk?.revision;
    diskReady = true;
    restoredNote = draftNote + (restored ? `Restored ${restored} saved ${restored === 1 ? 'case' : 'cases'} from the disk copy. ` : '');
    if (!retrying) mirror();
    return true;
  }
}
