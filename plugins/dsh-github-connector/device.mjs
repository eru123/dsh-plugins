// GitHub device sign-in: the flow `gh auth login --web` runs. The device flow has no client secret.
const clientId = '178c6fc778ccc68e1d6a'; // GitHub CLI's public OAuth application
const coded = (code, message) => Object.assign(new Error(message), { code });
const sleep = (ms, signal) => new Promise((resolve, reject) => {
  const timer = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
});
async function post(url, body, signal, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(url, { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'dsh-github-connector' }, body: JSON.stringify(body), signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) });
  } catch (error) { if (signal.aborted) throw error; throw coded('github', 'The DSH host could not reach GitHub.'); }
  if (!response.ok) throw coded('github', 'GitHub did not answer the sign-in request.');
  return response.json();
}

/**
 * Start one device sign-in. `onAuthorized(token)` stores the profile and returns the GitHub login.
 * `started` resolves once the user code is known, so the caller can show it.
 */
export function startDeviceLogin(onAuthorized, { fetchImpl = fetch, pause = sleep } = {}) {
  const controller = new AbortController();
  const state = { status: 'pending', userCode: '', verificationUri: 'https://github.com/login/device', interval: 5, expiresAt: undefined, login: undefined, doneAt: undefined };
  let announce;
  const started = new Promise((resolve, reject) => { announce = { resolve, reject }; });
  const finish = status => { state.status = status; state.doneAt = Date.now(); };
  const run = async () => {
    try {
      const code = await post('https://github.com/login/device/code', { client_id: clientId, scope: 'repo' }, controller.signal, fetchImpl);
      state.userCode = typeof code.user_code === 'string' ? code.user_code : '';
      if (typeof code.verification_uri === 'string' && /^https:\/\/github\.com\/login\/device$/.test(code.verification_uri)) state.verificationUri = code.verification_uri;
      state.interval = Number(code.interval) >= 5 ? Math.min(Number(code.interval), 60) : 5;
      const deadline = Date.now() + (Number(code.expires_in) > 0 ? Number(code.expires_in) : 900) * 1000;
      state.expiresAt = deadline;
      announce.resolve();
      while (Date.now() < deadline) {
        await pause(state.interval * 1000, controller.signal);
        const token = await post('https://github.com/login/oauth/access_token', { client_id: clientId, device_code: code.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }, controller.signal, fetchImpl);
        if (typeof token.access_token === 'string') { state.login = await onAuthorized(token.access_token); finish('authorized'); return; }
        if (token.error === 'slow_down') state.interval += 5;
        else if (token.error === 'expired_token') { finish('expired'); return; }
        else if (token.error === 'access_denied') { finish('denied'); return; }
      }
      finish('expired');
    } catch (error) {
      announce.reject(error);
      if (!controller.signal.aborted) finish(typeof error.code === 'string' ? error.code : 'error');
    }
  };
  run();
  return { state, started, cancel: () => controller.abort() };
}
