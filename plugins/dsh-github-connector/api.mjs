import { fileURLToPath } from 'node:url';
import { listProfiles, setupPath, profileIdPattern, createPatProfile, createSshProfile, removeProfile } from './auth.mjs';
import { selected, select } from './selection.mjs';
import { startDeviceLogin } from './device.mjs';

export const route = '/api/local.github-profiles';
const sessionPattern = /^[\x21-\x7e]{1,200}$/;
const tokenPattern = /^[-A-Za-z0-9._]{8,4096}$/;
const json = (status, value) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
// Coded failures become status codes. Messages never include user input.
const failureStatus = { 'bad-request': 400, 'bad-name': 400, exists: 409, 'not-found': 404, 'bad-token': 422, github: 502 };

// One API serves the session command and the browser route, so both see the same state.
export function createApi(namespace, { device = {} } = {}) {
  const runner = fileURLToPath(new URL('./run.mjs', import.meta.url));
  const flows = new Map();
  const state = session => ({
    profiles: listProfiles().map(({ id, method: type, login, publicKey }) => ({ name: id, type, login, publicKey })),
    selected: selected(session, namespace),
    cli: setupPath,
    runner,
  });
  const checkSession = session => { if (!sessionPattern.test(session ?? '')) throw Object.assign(new Error('bad-request'), { code: 'bad-request' }); };
  function selectProfile(session, name) {
    checkSession(session);
    if (name !== null && !state(session).profiles.some(p => p.name === name)) throw Object.assign(new Error('unknown'), { code: 'bad-request' });
    select(session, namespace, name);
  }
  async function handle(request) {
    try {
      const url = new URL(request.url);
      if (request.method === 'GET') {
        const session = url.searchParams.get('sessionId'), device = url.searchParams.get('device');
        checkSession(session);
        if (device !== null) {
          const flow = profileIdPattern.test(device) ? flows.get(device) : undefined;
          return flow ? json(200, { status: flow.state.status, login: flow.state.login ?? null }) : json(404, { error: 'not-found' });
        }
        return json(200, state(session));
      }
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json(415, { error: 'bad-request' });
      const body = await request.json();
      if (!body || typeof body !== 'object') return json(400, { error: 'bad-request' });
      checkSession(body.sessionId);
      if (body.remove !== undefined) {
        if (!profileIdPattern.test(body.remove ?? '')) return json(400, { error: 'bad-name' });
        removeProfile(body.remove);
        // A removed profile can no longer serve the session that selected it.
        if (selected(body.sessionId, namespace) === body.remove) select(body.sessionId, namespace, null);
        return json(200, state(body.sessionId));
      }
      if (body.cancel !== undefined) {
        if (!profileIdPattern.test(body.cancel ?? '')) return json(400, { error: 'bad-name' });
        flows.get(body.cancel)?.cancel();
        flows.delete(body.cancel);
        return json(200, state(body.sessionId));
      }
      if (body.create === undefined) {
        if (body.select !== undefined && body.select !== null && typeof body.select !== 'string') return json(400, { error: 'bad-request' });
        if (body.select !== undefined) selectProfile(body.sessionId, body.select);
        return json(200, state(body.sessionId));
      }
      if (!profileIdPattern.test(body.name ?? '')) return json(400, { error: 'bad-name' });
      if (flows.has(body.name) && body.create !== 'device') throw Object.assign(new Error('exists'), { code: 'exists' });
      if (body.create === 'pat') {
        if (typeof body.token !== 'string' || !tokenPattern.test(body.token)) return json(400, { error: 'bad-request' });
        await createPatProfile(body.name, body.token);
        return json(200, state(body.sessionId));
      }
      if (body.create === 'ssh') {
        const profile = createSshProfile(body.name);
        return json(200, { ...state(body.sessionId), publicKey: profile.publicKey });
      }
      if (body.create === 'device') {
        flows.get(body.name)?.cancel();
        const flow = startDeviceLogin(async token => (await createPatProfile(body.name, token, fetch, 'gh')).login, device);
        flows.set(body.name, flow);
        try { await flow.started; } catch (error) { flows.delete(body.name); throw error; }
        return json(200, { userCode: flow.state.userCode, verificationUri: flow.state.verificationUri, interval: flow.state.interval, expiresIn: Math.max(0, Math.round((flow.state.expiresAt - Date.now()) / 1000)) || null });
      }
      return json(400, { error: 'bad-request' });
    } catch (error) {
      const reason = error?.code;
      const code = typeof reason === 'string' && Object.hasOwn(failureStatus, reason) ? reason : 'unavailable';
      return json(failureStatus[code] ?? 500, { error: code });
    }
  }
  return {
    runner,
    state,
    select: selectProfile,
    handle,
    dispose() { for (const flow of flows.values()) flow.cancel(); flows.clear(); },
    forgetFinished(keepMs = 300000) { for (const [name, flow] of flows) if (flow.state.doneAt !== undefined && Date.now() - flow.state.doneAt > keepMs) flows.delete(name); },
  };
}
