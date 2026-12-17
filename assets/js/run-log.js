// The local run log across every experiment: what ran, on which models, what it cost, how it ended.
// Read-only. Rows are the launcher's runs/index.jsonl summaries (logged in app.js showAndLog).
import { runLog, runOutputs } from './store.js';
import { passRange } from './prompt-experiments.js';
import { describeTemperatures } from './run-state.js';
import { downloadText, localDay } from './run-export.js';

const shown = 200;

// One plain row per run, newest first. Exported for the tests.
export function logRows(summaries, titles = new Map()) {
  return [...summaries].reverse().map(summary => {
    const verdicts = (summary.outcome?.runs ?? []).map(run => run.verdict?.result).filter(Boolean);
    return {
      id: summary.runId ?? '',
      when: summary.startedAt ?? '',
      slug: summary.experiment ?? '',
      experiment: titles.get(summary.experiment) ?? summary.experiment ?? '',
      models: (summary.models ?? []).join(', '),
      // Runs logged before Temperature existed have no field: '' (unknown), not "default".
      temperature: Array.isArray(summary.temperatures) ? describeTemperatures(summary.temperatures) : '',
      calls: summary.calls ?? 0,
      tokens: summary.tokensReported ? summary.tokens : null,
      cost: summary.costReported ? summary.cost : null,
      seconds: Number.isFinite(summary.ms) ? summary.ms / 1000 : null,
      outcome: [summary.state, ...new Set(verdicts)].filter(Boolean).join(' · '),
      rates: summary.outcome?.rates ?? null,
    };
  });
}

const quote = value => {
    const text = value == null ? '' : String(value);
    // A leading =, +, -, @, tab or carriage return can run as a formula when the file opens in a spreadsheet.
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const csvText = lines => lines.map(line => line.map(quote).join(',')).join('\r\n') + '\r\n';

// Long format, one row per run, model, and check: ready for a pivot table.
export function checksCsv(rows) {
  const lines = rows.flatMap(row => Object.entries(row.rates ?? {}).flatMap(([model, checks]) =>
    Object.entries(checks).map(([check, { pass, runs, unscored }]) =>
      [row.when, row.experiment, row.slug, model, check, pass, runs, unscored, runs ? passRange(pass, runs) : ''])));
  return csvText([['started', 'experiment', 'slug', 'model', 'check', 'passed', 'runs', 'unscored', 'range_95'], ...lines]);
}

export function logCsv(rows) {
  const header = ['started', 'experiment', 'slug', 'models', 'temperature', 'calls', 'tokens', 'cost_usd', 'call_seconds', 'outcome'];
  const lines = rows.map(row => [row.when, row.experiment, row.slug, row.models, row.temperature, row.calls, row.tokens,
    row.cost == null ? '' : row.cost.toFixed(6), row.seconds == null ? '' : row.seconds.toFixed(1), row.outcome]);
  return csvText([header, ...lines]);
}

export function setupRunLog(experiments) {
  const panel = document.getElementById('run-log');
  if (!panel) return;
  const filter = document.getElementById('run-log-filter');
  const status = document.getElementById('run-log-status');
  const holder = document.getElementById('run-log-table');
  const csv = document.getElementById('run-log-csv');
  const checks = document.getElementById('run-log-checks');
  const titles = new Map(experiments.map(item => [item.id, item.querySelector('h2')?.textContent.trim() ?? item.id]));
  let rows = [];
  let visible = [];
  let loaded;
  let truncated = false;

  const cell = (tag, value) => {
    const node = document.createElement(tag);
    node.append(value);
    return node;
  };

  function draw() {
    const terms = filter.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    visible = rows.filter(row => terms.every(term =>
      `${row.experiment} ${row.slug} ${row.models} temperature ${row.temperature} ${row.outcome}`.toLocaleLowerCase().includes(term)));
    csv.disabled = !visible.length;
    checks.disabled = !visible.some(row => row.rates);
    if (!rows.length) {
      holder.replaceChildren();
      status.textContent = 'No logged runs yet. Finished runs appear here.';
      return;
    }
    const cost = visible.reduce((total, row) => total + (row.cost ?? 0), 0);
    const calls = visible.reduce((total, row) => total + row.calls, 0);
    const unpriced = visible.filter(row => row.cost == null && row.calls).length;
    status.textContent = `${visible.length} of ${rows.length}${truncated ? ' most recent' : ''} runs · ${calls} calls · $${cost.toFixed(4)} reported` +
      (unpriced ? ` · ${unpriced} without a reported cost` : '') +
      (visible.length > shown ? ` · newest ${shown} shown, all ${visible.length} in the CSV` : '') + '.';
    const head = document.createElement('tr');
    for (const name of ['Started', 'Experiment', 'Models', 'Calls', 'Tokens', 'Cost', 'Time', 'Outcome', 'Outputs']) head.append(cell('th', name));
    const body = document.createElement('tbody');
    for (const row of visible.slice(0, shown)) {
      const link = document.createElement('a');
      link.href = `#${row.slug}`;
      link.textContent = row.experiment;
      const view = document.createElement('button');
      view.type = 'button';
      view.className = 'text-button';
      view.textContent = 'View';
      view.setAttribute('aria-expanded', 'false');
      view.append(cell('span', ` outputs of ${row.experiment}, ${row.when ? new Date(row.when).toLocaleString() : 'undated'}`));
      view.lastChild.className = 'visually-hidden';
      view.addEventListener('click', () => show(row, view));
      const line = document.createElement('tr');
      line.append(
        cell('td', row.when ? new Date(row.when).toLocaleString() : '—'), cell('td', link), cell('td', [row.models || '—', row.temperature && `temperature ${row.temperature}`].filter(Boolean).join(' · ')),
        cell('td', String(row.calls)), cell('td', row.tokens == null ? '—' : row.tokens.toLocaleString('en-US')),
        cell('td', row.cost == null ? '—' : `$${row.cost.toFixed(4)}`),
        cell('td', row.seconds == null ? '—' : `${row.seconds.toFixed(1)} s`), cell('td', row.outcome || '—'), cell('td', view));
      body.append(line);
    }
    const table = document.createElement('table');
    table.append(cell('thead', head), body);
    holder.replaceChildren(table);
  }

  // The run's saved outputs as plain text, in a row under it; a second click closes them.
  async function show(row, button) {
    const line = button.closest('tr');
    if (line.nextElementSibling?.classList.contains('run-log-outputs')) {
      line.nextElementSibling.remove();
      button.setAttribute('aria-expanded', 'false');
      return;
    }
    const holder = document.createElement('td');
    holder.colSpan = 9;
    const shelf = document.createElement('tr');
    shelf.className = 'run-log-outputs';
    shelf.append(holder);
    line.after(shelf);
    button.setAttribute('aria-expanded', 'true');
    holder.textContent = 'Reading the saved outputs…';
    try {
      const { outputs } = await runOutputs(row.id);
      holder.replaceChildren(...(outputs.length ? outputs.map(output => {
        const block = document.createElement('section');
        block.append(cell('h4', [output.title, output.state].filter(Boolean).join(' · ') || 'Output'), cell('pre', output.text ?? ''));
        return block;
      }) : ['The log holds no outputs for this run (it may have ended before any reply).']));
    } catch (error) {
      holder.textContent = `The outputs are unavailable. ${error.message}`;
    }
  }

  // Opening the panel and a new run can both load; only the latest request may draw.
  let loading = 0;
  async function load() {
    const request = ++loading;
    status.textContent = 'Reading the run log…';
    try {
      const result = await runLog();
      if (request !== loading) return;
      ({ runs: loaded, truncated = false } = result);
      rows = logRows(loaded, titles);
      draw();
    } catch (error) {
      if (request !== loading) return;
      rows = [];
      holder.replaceChildren();
      csv.disabled = true;
      checks.disabled = true;
      status.textContent = `The run log is unavailable. ${error.message}`;
    }
  }

  panel.addEventListener('toggle', () => { if (panel.open) load(); });
  document.getElementById('run-log-refresh').addEventListener('click', load);
  filter.addEventListener('input', draw);
  for (const experiment of experiments) experiment.addEventListener('run-logged', () => { if (panel.open) load(); });
  function download(text, name, done) {
    downloadText(text, `adiosbox-${name}-${localDay()}.csv`, 'text/csv');
    status.textContent = done;
  }
  csv.addEventListener('click', () =>
    download(logCsv(visible), 'run-log', `${visible.length} ${visible.length === 1 ? 'run' : 'runs'} exported as CSV.`));
  checks.addEventListener('click', () => {
    const scored = visible.filter(row => row.rates).length;
    download(checksCsv(visible), 'pass-rates', `Pass rates from ${scored} scored ${scored === 1 ? 'run' : 'runs'} exported as CSV.`);
  });
}
