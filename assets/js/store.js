// The local launcher keeps a disk copy of saved cases and a run log (scripts/playground.py).
// Hosted builds have no launcher, so nothing here runs there and nothing persists.
export const hasDiskStore = () => Boolean(globalThis.document?.body.hasAttribute('data-local-openrouter'));

async function call(method, path, body) {
  const headers = { 'X-Adiosbox-Store': '1' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin', cache: 'no-store', redirect: 'error',
  });
  if (!response.ok) {
    // The launcher explains disk problems itself (which file, what to do); fall back to a generic line.
    const said = await response.json().then(value => value?.error, () => '');
    const error = new Error(said || {
      400: 'The launcher refused it: the data is invalid or looks like it holds an OpenRouter key.',
      413: 'It is larger than the launcher accepts.',
      507: 'The launcher could not write its data folder.',
    }[response.status] || `The launcher answered ${response.status}. Restart it if you just updated Adiosbox.`);
    error.conflict = response.status === 409;
    throw error;
  }
  return response.json();
}

export const loadDiskCases = () => call('GET', '/api/store/cases');
export const saveDiskCases = payload => call('PUT', '/api/store/cases', payload);
export const logRun = entry => call('POST', '/api/store/runs', entry);
export const runLog = () => call('GET', '/api/store/runs');
export const runOutputs = id => call('GET', `/api/store/runs?run=${encodeURIComponent(id)}`);
export const runHistory = slug => call('GET', `/api/store/runs?experiment=${encodeURIComponent(slug)}`)
  .then(({ runs }) => runs);
