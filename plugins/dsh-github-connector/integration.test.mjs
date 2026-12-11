import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const cwd = process.cwd();
// auth.mjs reads the home directory at import time, so every case runs in a child process with its own HOME.
function withHome(script, home, env = {}) {
  return spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd, env: { ...process.env, HOME: home, ...env }, encoding: 'utf8', timeout: 30000 });
}
function tempHome(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-connector-test-'));
  t.after(() => { assert.equal(path.dirname(home), os.tmpdir()); assert.ok(path.basename(home).startsWith('dsh-connector-test-')); fs.rmSync(home, { recursive: true, force: true }); });
  return home;
}
const github = { user: 'alice', token: 'synthetic_token_123' };

test('runner builds canonical GitHub URLs and refuses everything else', async () => {
  const { plan } = await import('./run.mjs');
  assert.equal(plan(['git', 'ls-remote', 'owner/repo'], 'pat').args.at(-1), 'https://github.com/owner/repo.git');
  assert.deepEqual(plan(['git', 'push', 'owner/repo.git', 'feature/x'], 'ssh').args.slice(-2), ['git@github.com:owner/repo.git', 'refs/heads/feature/x:refs/heads/feature/x']);
  assert.throws(() => plan(['gh', 'whoami'], 'ssh'));
  assert.throws(() => plan(['gh', 'auth', 'token'], 'gh'));
  for (const args of [['ls-remote', 'file:///tmp'], ['ls-remote', 'owner/...git'], ['fetch', '--help'], ['push', 'owner/repo', '+main'], ['push', 'owner/repo', 'main', '--force']]) assert.throws(() => plan(['git', ...args], 'pat'));
});

test('profiles, selections, route and runner agree per session', async t => {
  const home = tempHome(t);
  const result = withHome(`
    import assert from 'node:assert/strict';
    import { apply } from './index.js';
    import { createApi, route } from './api.mjs';
    import { selected } from './selection.mjs';
    import { spawnSync } from 'node:child_process';
    import fs from 'node:fs';
    fs.mkdirSync(process.env.HOME + '/.dsh/github-connector/work', { recursive: true, mode: 0o700 });
    fs.writeFileSync(process.env.HOME + '/.dsh/github-connector/work/method', 'pat', { mode: 0o600 });
    const disposers = [];
    let handler, resolve, register;
    const ctx = { get: () => ({ dir: 'profile-dir' }),
      inject(deps, ready) {
        if (deps[0] === 'connection') ready({ effect(fn) { const d = fn(); if (d) disposers.push(d); }, connection: { fetch: { register: x => { register = x; return async () => {}; } } } });
        if (deps[0] === 'systemPrompt') ready({ systemPrompt: { section() {} } });
      },
      commands: { register: x => { handler = x.handler; } }, shellEnv: { register: x => { resolve = x.resolve; } } };
    apply(ctx);
    assert.equal(register.path, '/api/local.github-profiles');
    assert.deepEqual(register.methods, ['GET', 'POST']);
    const vars = resolve({ agent: { session: { header: { id: 'A' } } } });
    assert.equal(vars.DSH_GITHUB_RUNNER, ${JSON.stringify(cwd)} + '/run.mjs');
    assert.equal(resolve({}).DSH_GITHUB_RUNNER, undefined);
    const call = (id, rawInput) => handler({ agent: { session: { header: { id } } }, rawInput });
    assert.equal(call('A', ' select bad').kind, 'error');
    assert.equal(call('A', ' select work').kind, 'success');
    assert.equal(JSON.parse(call('B', ' list').text).selected, null);
    assert.equal(selected('A', 'another-profile'), null);
    const env = { ...process.env, ...vars, DSH_SESSION_ID: 'A' };
    const run = e => spawnSync(process.execPath, [vars.DSH_GITHUB_RUNNER, 'nonsense'], { env: e, encoding: 'utf8' }).stderr;
    assert.ok(run(env).includes('git ls-remote OWNER/REPO'));
    assert.match(run({ ...env, DSH_SESSION_ID: 'B' }), /Select an existing/);
    assert.equal(call('A', ' clear').kind, 'success');
    assert.match(run(env), /Select an existing/);

    // Poll quickly but honor cancellation, as the real pause does.
    const api = createApi('profile-dir', { device: { pause: (ms, signal) => new Promise((resolve, reject) => { const timer = setTimeout(resolve, 2); signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true }); }) } });
    const get = (s, device) => api.handle(new Request('http://dsh.local' + route + '?sessionId=' + encodeURIComponent(s) + (device ? '&device=' + encodeURIComponent(device) : '')));
    const post = (body, type = 'application/json') => api.handle(new Request('http://dsh.local' + route, { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(body) }));
    const body = async r => ({ status: r.status, ...await r.json() });
    assert.equal((await get('')).status, 400);
    assert.equal((await get('B')).headers.get('cache-control'), 'no-store');
    assert.deepEqual(await body(await get('B')), { status: 200, profiles: [{ name: 'work', type: 'pat' }], selected: null, cli: ${JSON.stringify(cwd)} + '/auth.mjs', runner: ${JSON.stringify(cwd)} + '/run.mjs' });
    assert.equal((await post({ sessionId: 'B', select: 'work' }, 'text/plain')).status, 415);
    assert.equal((await post({ sessionId: 'B', select: 'missing' })).status, 400);
    assert.equal((await post({ sessionId: 'B', select: 5 })).status, 400);
    assert.equal((await post({ sessionId: 'B', create: 'git' })).status, 400);
    assert.equal((await body(await post({ sessionId: 'B', select: 'work' }))).selected, 'work');
    assert.equal(selected('B', 'profile-dir'), 'work');
    assert.equal((await body(await post({ sessionId: 'B', select: null }))).selected, null);

    // Tokens are verified with GitHub before they are stored, and never echoed back.
    const calls = [];
    globalThis.fetch = async (url, init) => { calls.push([url, init.headers.authorization]); return { ok: true, status: 200, json: async () => ({ login: ${JSON.stringify(github.user)} }) }; };
    assert.equal((await post({ sessionId: 'B', create: 'pat', name: 'Bad Name', token: ${JSON.stringify(github.token)} })).status, 400);
    assert.equal((await post({ sessionId: 'B', create: 'pat', name: 'alice', token: 'short' })).status, 400);
    const created = await body(await post({ sessionId: 'B', create: 'pat', name: 'alice', token: ${JSON.stringify(github.token)} }));
    assert.equal(created.status, 200);
    assert.equal(created.profiles.find(p => p.name === 'alice').login, 'alice');
    assert.ok(!JSON.stringify(created).includes(${JSON.stringify(github.token)}));
    assert.deepEqual(calls, [['https://api.github.com/user', 'Bearer ' + ${JSON.stringify(github.token)}]]);
    assert.equal((await post({ sessionId: 'B', create: 'pat', name: 'alice', token: 'synthetic_token_456' })).status, 409);
    assert.equal(fs.readFileSync(process.env.HOME + '/.dsh/github-connector/alice/token').includes(${JSON.stringify(github.token)}), false);
    globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
    assert.deepEqual(await body(await post({ sessionId: 'B', create: 'pat', name: 'bob', token: 'synthetic_token_456' })), { status: 422, error: 'bad-token' });
    globalThis.fetch = async () => { throw new TypeError('offline'); };
    assert.deepEqual(await body(await post({ sessionId: 'B', create: 'pat', name: 'bob', token: 'synthetic_token_456' })), { status: 502, error: 'github' });
    assert.equal(fs.existsSync(process.env.HOME + '/.dsh/github-connector/bob'), false);

    const ssh = await body(await post({ sessionId: 'B', create: 'ssh', name: 'deploy' }));
    assert.equal(ssh.status, 200);
    assert.match(ssh.publicKey, /^ssh-ed25519 [A-Za-z0-9+/=]+ dsh-github-connector$/);
    assert.equal(fs.statSync(process.env.HOME + '/.dsh/github-connector/deploy/identity').mode & 0o777, 0o600);

    // Device sign-in: the code is shown first, then polling stores the profile and reports the login.
    let polls = 0;
    globalThis.fetch = async url => {
      if (url.endsWith('/device/code')) return { ok: true, status: 200, json: async () => ({ device_code: 'device-1', user_code: 'ABCD-1234', verification_uri: 'https://github.com/login/device', expires_in: 900, interval: 0.01 }) };
      if (url.endsWith('/access_token')) return { ok: true, status: 200, json: async () => (++polls < 2 ? { error: 'authorization_pending' } : { access_token: 'device_token_123' }) };
      return { ok: true, status: 200, json: async () => ({ login: 'carol' }) };
    };
    const started = await body(await post({ sessionId: 'B', create: 'device', name: 'carol' }));
    assert.deepEqual(started, { status: 200, userCode: 'ABCD-1234', verificationUri: 'https://github.com/login/device', interval: 5, expiresIn: 900 });
    assert.equal((await post({ sessionId: 'B', create: 'pat', name: 'carol', token: 'synthetic_token_789' })).status, 409);
    for (let i = 0; i < 40 && (await body(await get('B', 'carol'))).status !== 'authorized'; i++) await new Promise(r => setTimeout(r, 10));
    assert.deepEqual(await body(await get('B', 'carol')), { status: 200, status: 'authorized', login: 'carol' });
    assert.equal((await body(await get('B'))).profiles.find(p => p.name === 'carol').type, 'gh');
    assert.equal((await get('B', 'nobody')).status, 404);

    // Cancel ends a pending sign-in before GitHub can create the profile.
    assert.equal((await post({ sessionId: 'B', create: 'device', name: 'dave' })).status, 200);
    assert.equal((await get('B', 'dave')).status, 200);
    assert.equal((await post({ sessionId: 'B', cancel: 'dave' })).status, 200);
    assert.equal((await get('B', 'dave')).status, 404);
    assert.equal((await post({ sessionId: 'B', cancel: '../x' })).status, 400);
    await new Promise(r => setTimeout(r, 30));
    assert.equal(fs.existsSync(process.env.HOME + '/.dsh/github-connector/dave'), false);

    // Removing the selected profile clears the session selection with it.
    assert.equal((await body(await post({ sessionId: 'B', select: 'deploy' }))).selected, 'deploy');
    assert.equal((await body(await post({ sessionId: 'B', remove: 'deploy' }))).selected, null);

    assert.equal((await body(await post({ sessionId: 'B', remove: 'alice' }))).profiles.some(p => p.name === 'alice'), false);
    assert.equal(fs.existsSync(process.env.HOME + '/.dsh/github-connector/alice'), false);
    assert.equal((await post({ sessionId: 'B', remove: '../work' })).status, 400);
    assert.equal((await post({ sessionId: 'B', remove: 'ghost' })).status, 404);
    assert.equal(fs.existsSync(process.env.HOME + '/.dsh/github-connector/.key'), true);
    for (const d of disposers) await d?.();
    console.log('ok');
  `, home);
  assert.equal(result.status, 0, result.stderr + result.stdout);
  assert.equal(result.stdout.trim(), 'ok');
});
