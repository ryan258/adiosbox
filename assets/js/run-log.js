// The local run log across every experiment: what ran, on which models, what it cost, how it ended.
// Read-only. Rows are the launcher's runs/index.jsonl summaries (logged in app.js showAndLog).
import { runLog, runOutputs } from './store.js';
import { passRange } from './prompt-experiments.js';
import { describeTemperatures } from './run-state.js';
import { downloadText, localDay } from './run-export.js';
import { markDifferences, renderResult } from './layouts.js';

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

// One run's saved outputs as one Markdown text, step titles as headings, so two runs line up step by step.
export function comparableText(outputs) {
  return outputs.map(output => `#### ${output.title || 'Output'}\n\n${output.text ?? ''}`).join('\n\n');
}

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
  const compare = document.getElementById('run-log-compare');
  const comparison = document.getElementById('run-log-comparison');
  // Ticked rows by run ID, kept across filtering so a filter can find the second run.
  const picked = new Set();
  let comparing = 0;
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
    describePicks();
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
    for (const name of ['Compare', 'Started', 'Experiment', 'Models', 'Calls', 'Tokens', 'Cost', 'Time', 'Outcome', 'Outputs']) head.append(cell('th', name));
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
      const pick = document.createElement('input');
      pick.type = 'checkbox';
      pick.checked = picked.has(row.id);
      pick.disabled = !row.id;
      pick.setAttribute('aria-label', `Compare ${row.experiment}, ${row.when ? new Date(row.when).toLocaleString() : 'undated'}`);
      pick.addEventListener('change', () => {
        if (pick.checked) picked.add(row.id);
        else picked.delete(row.id);
        comparison.hidden = true;
        describePicks();
      });
      const line = document.createElement('tr');
      line.append(cell('td', pick),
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
    holder.colSpan = 10;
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

  function describePicks() {
    // A refreshed log may no longer hold a ticked run.
    for (const id of picked) if (!rows.some(row => row.id === id)) picked.delete(id);
    compare.disabled = picked.size !== 2;
    compare.textContent = picked.size === 2 ? 'Compare picked runs' : `Compare picked runs (${picked.size} of 2 picked)`;
  }

  // Two runs side by side: their setup line, then their outputs with lines found in only one highlighted.
  compare.addEventListener('click', async () => {
    const pair = [...new Map(rows.filter(row => picked.has(row.id)).map(row => [row.id, row])).values()];
    comparison.hidden = false;
    if (pair.length !== 2) {
      comparison.textContent = 'Tick exactly two runs in the table to compare them.';
      return;
    }
    const request = ++comparing;
    comparison.replaceChildren('Reading the saved outputs…');
    try {
      const loadedOutputs = await Promise.all(pair.map(row => runOutputs(row.id)));
      if (request !== comparing) return;
      if (loadedOutputs.some(({ outputs }) => !outputs.length)) {
        comparison.textContent = 'One of these runs has no saved outputs (it may have ended before any reply), so there is nothing to compare.';
        return;
      }
      const results = [];
      const sides = pair.map((row, index) => {
        const side = document.createElement('section');
        const result = document.createElement('div');
        result.className = 'result';
        const text = comparableText(loadedOutputs[index].outputs);
        result.dataset.source = text;
        result.dataset.resultState = 'live';
        renderResult(result, text || 'No saved outputs.');
        results.push(result);
        side.append(cell('h4', `${row.experiment} · ${row.when ? new Date(row.when).toLocaleString() : 'undated'}`),
          cell('p', [row.models || '—', row.temperature && `temperature ${row.temperature}`, `${row.calls} ${row.calls === 1 ? 'call' : 'calls'}`,
            row.cost == null ? 'cost unreported' : `$${row.cost.toFixed(4)}`, row.seconds == null ? '' : `${row.seconds.toFixed(1)} s`,
            row.outcome].filter(Boolean).join(' · ')), result);
        side.lastElementChild.previousElementSibling.className = 'help';
        return side;
      });
      markDifferences(results);
      const count = results.reduce((total, result) => total + result.querySelectorAll('.is-different').length, 0);
      const summary = cell('p', count ? `${count} highlighted ${count === 1 ? 'line appears' : 'lines appear'} in only one run.` : 'The saved outputs match line for line.');
      const grid = document.createElement('div');
      grid.className = 'run-log-pair';
      grid.append(...sides);
      comparison.replaceChildren(cell('h3', 'Compared runs'), summary, grid);
      comparison.scrollIntoView({ block: 'nearest' });
    } catch (error) {
      if (request === comparing) comparison.textContent = `The outputs are unavailable. ${error.message}`;
    }
  });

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
      // A comparison drawn from the old rows would no longer match the table.
      comparing += 1;
      comparison.hidden = true;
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
