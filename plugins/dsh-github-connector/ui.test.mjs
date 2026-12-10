import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('./client.js', import.meta.url), 'utf8');
const settle = async (rounds = 8) => { for (let i = 0; i < rounds; i++) { await new Promise(resolve => setImmediate(resolve)); } };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const route = 'api/local.github-profiles';

// A small React model that renders nested function components, each with its own hook slots.
function createRuntime() {
  const stores = new Map();
  const ids = new Map();
  let pending = [], current = null, nextId = 0;
  const changed = (a, b) => !a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));
  const ensure = init => { const s = stores.get(current); const i = s.index++; if (!(i in s.hooks)) s.hooks[i] = init; return s.hooks[i]; };
  const React = {
    createElement(type, props, ...children) { return { type, props: { ...(props ?? {}), children: children.flat(Infinity) } }; },
    useState(init) { const hook = ensure({ value: typeof init === 'function' ? init() : init }); return [hook.value, next => { hook.value = typeof next === 'function' ? next(hook.value) : next; }]; },
    useRef(init) { const hook = ensure({ ref: { current: init } }); return hook.ref; },
    useEffect(fn, deps) { const hook = ensure({}); if (!hook.deps || changed(hook.deps, deps)) { hook.deps = deps; pending.push(() => { hook.cleanup?.(); hook.cleanup = fn(); }); } },
    useCallback(fn, deps) { const hook = ensure({}); if (!hook.deps || changed(hook.deps, deps)) { hook.deps = deps; hook.fn = fn; } return hook.fn; },
  };
  function render(node, path) {
    if (node === null || node === undefined || typeof node === 'boolean') return null;
    if (typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map((child, i) => render(child, `${path}[${i}]`));
    // A portal's children render in another container. Keep the marker so tests can see where it went.
    if (node.portal) { const out = render(node.portal, `${path}/portal`); out.portal = true; return out; }
    const { type, props } = node;
    if (typeof type === 'function') {
      if (!ids.has(type)) ids.set(type, type.name || `anon${nextId++}`);
      const key = props.key === undefined ? '' : `#${props.key}`;
      const componentPath = `${path}/${ids.get(type)}${key}`;
      const store = stores.get(componentPath) ?? { hooks: [], index: 0 };
      store.index = 0; stores.set(componentPath, store);
      const outer = current; current = componentPath;
      let out; try { out = type(props); } finally { current = outer; }
      return render(out, componentPath);
    }
    return { type, props: { ...props, children: render(props.children ?? [], `${path}/${type}`) } };
  }
  return { React, flush(tree) { pending = []; const out = render(tree, 'root'); for (const effect of pending) effect(); return out; } };
}

// Walk a rendered tree. Function components are already expanded, so every element has a string type.
function walk(node, visit, path = '') {
  if (node === null || node === undefined || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach((child, i) => walk(child, visit, `${path}[${i}]`)); return; }
  visit(node, path);
  walk(node.props?.children, visit, `${path}/${node.type}`);
}
const all = (tree, predicate) => { const out = []; walk(tree, node => { if (predicate(node)) out.push(node); }); return out; };
const text = node => { const pieces = []; walk(node, child => { if (typeof child !== 'object') return; for (const piece of [child.props?.children ?? []].flat(Infinity)) if (typeof piece === 'string') pieces.push(piece); }); return pieces.join(' ').replace(/\s+/g, ' ').trim(); };
const hasClass = (node, name) => typeof node.props?.className === 'string' && node.props.className.split(/\s+/).includes(name);
const byClass = (tree, name) => all(tree, node => hasClass(node, name));
const byText = (tree, type, label) => all(tree, node => node.type === type && text(node) === label)[0];
const byId = (tree, id) => all(tree, node => node.props?.id === id)[0];
const click = node => node.props.onClick?.({ preventDefault() {}, stopPropagation() {} });
const submit = form => form.props.onSubmit({ preventDefault() {} });
const type = (node, value) => node.props.onChange({ target: { value } });
const rowOf = (tree, name) => all(tree, node => node.props?.['data-profile'] === name)[0];
const radioOf = (tree, name) => all(rowOf(tree, name), node => node.props?.role === 'radio')[0];
const noneRadio = tree => all(tree, node => node.props?.role === 'radio' && /No profile/.test(text(node)))[0];
const checked = tree => all(tree, node => node.props?.role === 'radio' && node.props['aria-checked'] === 'true');
const kebabOf = (tree, name) => all(tree, node => node.type === 'button' && node.props['aria-label'] === `More actions for ${name}`)[0];
const menuItem = (tree, label) => all(tree, node => node.props?.role === 'menuitem' && text(node) === label)[0];
const key = (node, k) => node.props.onKeyDown({ key: k, preventDefault() {}, target: {} });

// A stateful stand-in for the connector's Host route.
function fakeHost(initial) {
  const state = { profiles: [], selected: null, runner: '/runner/run.mjs', ...initial };
  const calls = [];
  const host = { gate: false, release: null, rejectWith: null };
  const flow = { status: 'pending', polls: 0, answer: 'authorized' };
  let nextError = null;
  const fetch = async (url, init = {}) => {
    calls.push({ url, init });
    const reply = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
    if (init.method !== 'POST') {
      if (url.includes('device=')) { flow.polls++; if (flow.polls >= 2) { flow.status = flow.answer; if (flow.status === 'authorized') state.profiles = [...state.profiles, { name: flow.name, type: 'gh', login: 'carol' }]; } return reply({ status: flow.status, login: flow.status === 'authorized' ? 'carol' : null }); }
      return reply(state);
    }
    const body = JSON.parse(init.body);
    if (nextError) { const error = nextError; nextError = null; return reply({ error }, { exists: 409, 'bad-token': 422, github: 502 }[error] ?? 400); }
    if (body.select !== undefined) {
      if (host.rejectWith) { const error = host.rejectWith; host.rejectWith = null; return reply({ error }, 400); }
      if (host.gate) await new Promise(resolve => { host.release = resolve; });
      state.selected = body.select; return reply(state);
    }
    if (body.remove !== undefined) { state.profiles = state.profiles.filter(p => p.name !== body.remove); if (state.selected === body.remove) state.selected = null; return reply(state); }
    if (body.create === 'pat') { state.profiles = [...state.profiles, { name: body.name, type: 'pat', login: body.name }]; return reply(state); }
    if (body.create === 'ssh') { state.profiles = [...state.profiles, { name: body.name, type: 'ssh' }]; return reply({ ...state, publicKey: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5 test-key dsh-github-connector' }); }
    if (body.create === 'device') { flow.status = 'pending'; flow.polls = 0; flow.name = body.name; return reply({ userCode: 'ABCD-1234', verificationUri: 'https://github.com/login/device', interval: 0.02, expiresIn: 900 }); }
    return reply({ error: 'bad-request' }, 400);
  };
  // One object, so a test's `host.rejectWith = ...` reaches the fetch closure.
  return Object.assign(host, { state, calls, flow, fetch, failWith: error => { nextError = error; }, posts: () => calls.filter(c => c.init.method === 'POST').map(c => JSON.parse(c.init.body)) });
}

async function open(host, { manage = true, narrow = false } = {}) {
  const runtime = createRuntime();
  let slot, dict;
  const clipboard = [];
  const listeners = new Map();
  const on = target => (type, fn) => listeners.set(`${target}.${type}`, fn);
  const ctx = {
    effect(fn) { fn(); },
    locale: { register(ns, dictionaries) { dict = dictionaries; } },
    slots: { inject(name, fn) { fn(); }, register(opts, render) { slot = { ...opts, render }; } },
  };
  // The DOM is otherwise absent, so a portal needs a stand-in body and a factory that records it.
  const React = runtime.React;
  const portal = { targets: [] };
  const reactDom = { createPortal: (child, container) => { portal.targets.push(container); return { portal: child, container }; } };
  const body = { tagName: 'BODY' };
  vm.runInNewContext(source, {
    window: { addEventListener: on('window'), removeEventListener() {}, getSelection: () => ({}), ...(narrow ? { matchMedia: query => ({ matches: query === '(max-width: 640px)', addEventListener() {}, removeEventListener() {} }) } : {}), __ModuleLoader__: { load(mod) { mod.factory(name => { assert.ok(['react', 'react-dom'].includes(name), name); return name === 'react' ? React : reactDom; }).apply(ctx); } } },
    document: { hidden: false, body, addEventListener: on('document'), removeEventListener() {} },
    navigator: { clipboard: { writeText: async value => { clipboard.push(value); } } },
    fetch: host.fetch, URLSearchParams, setTimeout, clearTimeout,
  });
  const t = key => dict.en[key] ?? key;
  const render = () => runtime.flush(slot.render({ session: 'A', t }));
  const app = { t, dict, render, clipboard, listeners, fire: type => listeners.get(type)?.(), dock: () => app.render(), dialog: () => all(app.render(), node => node.type === 'dialog')[0] };
  app.portalsToBody = () => portal.targets.length > 0 && portal.targets.every(target => target === body);
  app.chip = () => all(app.dock(), node => hasClass(node, 'lghc-chip'))[0];
  app.pop = () => byClass(app.dock(), 'lghc-pop')[0];
  app.toast = () => byClass(app.dock(), 'lghc-toast')[0];
  app.option = label => all(app.pop(), node => node.props?.role === 'option' && byClass(node, 'lghc-name').some(n => text(n) === label))[0];
  app.dock();
  await settle();
  const dialog = app.dialog();
  let opened = 0;
  dialog.props.ref.current = { showModal() { opened++; }, close() {} };
  app.opened = () => opened;
  if (manage) {
    const chip = app.chip();
    click(chip);
    const entry = app.pop() ? all(app.pop(), node => node.type === 'button' && node.props['aria-label'] === 'Manage GitHub profiles')[0] : null;
    if (entry) click(entry);
    await settle();
  }
  return app;
}
const goTo = async (app, method) => {
  if (!byClass(app.dialog(), 'lghc-seg').length) { click(byText(app.dialog(), 'button', 'Add profile') ?? byText(app.dialog(), 'button', 'Sign in with GitHub')); await settle(); }
  if (method) { click(all(app.dialog(), node => node.props?.role === 'radio' && byClass(app.dialog(), 'lghc-seg').length && text(node).startsWith(method))[0]); await settle(); }
};
const formOf = dialog => all(dialog, node => node.type === 'form')[0];
// One poll: render to arm the timer, wait past the poll interval, then render the update as React would.
const poll = async app => { app.dialog(); await wait(45); app.dialog(); };
const profiles = { profiles: [{ name: 'work', type: 'ssh', publicKey: 'ssh-ed25519 AAAAwork dsh-github-connector' }, { name: 'personal', type: 'gh', login: 'alice' }], selected: null };

test('locale keys match and the dock is one compact chip', async () => {
  const app = await open(fakeHost(profiles), { manage: false });
  assert.deepEqual(Object.keys(app.dict.en).sort(), Object.keys(app.dict.zh).sort());
  const dock = app.dock();
  assert.equal(dock.type, 'span');
  assert.equal(dock.props.style.whiteSpace, 'nowrap');
  assert.equal(dock.props.style.display, 'inline-flex');
  assert.equal(all(dock, n => n.type === 'select').length, 0, 'no native dropdown');
  const chip = app.chip();
  assert.ok(chip.props.style.height <= 22);
  assert.equal(chip.props['aria-haspopup'], 'listbox');
  assert.equal(chip.props['aria-expanded'], 'false');
  assert.equal(text(byClass(chip, 'lghc-chip-label')[0]), 'No profile');
});
test('the chip opens a quick switcher; choosing a profile switches, shows a toast, and Undo restores', async () => {
  const host = fakeHost(profiles);
  const app = await open(host, { manage: false });
  click(app.chip());
  assert.equal(app.chip().props['aria-expanded'], 'true');
  const pop = app.pop();
  assert.equal(pop.props.role, 'dialog');
  assert.equal(text(byClass(pop, 'lghc-pop-head')[0]), 'GitHub profile for this session');
  assert.deepEqual(all(pop, n => n.props?.role === 'option').map(n => text(byClass(n, 'lghc-name')[0])), ['work', 'personal', 'No profile']);
  assert.equal(app.option('No profile').props['aria-selected'], 'true');
  assert.match(text(app.option('personal')), /@alice/);
  click(app.option('personal'));
  await settle();
  assert.equal(host.state.selected, 'personal');
  assert.equal(app.pop(), undefined, 'the popover closes after a choice');
  assert.equal(text(byClass(app.chip(), 'lghc-chip-label')[0]), 'personal');
  assert.match(app.chip().props.title, /Only connector commands use this profile/);
  assert.match(text(app.toast()), /Now using/); assert.match(text(app.toast()), /personal/); assert.match(text(app.toast()), /@alice/); assert.ok(byText(app.toast(), 'button', 'Undo'));
  assert.equal(app.toast().props.role, 'status');
  click(byText(app.toast(), 'button', 'Undo'));
  await settle();
  assert.equal(host.state.selected, null);
  assert.equal(app.toast(), undefined);
  click(app.chip());
  click(app.option('work'));
  await settle();
  click(app.chip());
  click(app.option('No profile'));
  await settle();
  assert.match(text(app.toast()), /No GitHub profile in this session/);
  assert.deepEqual(host.posts(), [{ sessionId: 'A', select: 'personal' }, { sessionId: 'A', select: null }, { sessionId: 'A', select: 'work' }, { sessionId: 'A', select: null }]);
});
test('choosing the current profile sends nothing, and Escape closes the switcher', async () => {
  const host = fakeHost({ ...profiles, selected: 'work' });
  const app = await open(host, { manage: false });
  click(app.chip());
  assert.ok(app.option('work').props['aria-selected'] === 'true');
  click(app.option('work'));
  await settle();
  assert.equal(host.posts().length, 0);
  click(app.chip());
  key(app.pop(), 'Escape');
  assert.equal(app.pop(), undefined);
});
test('a failed switch returns to the previous profile and explains in the switcher', async () => {
  const host = fakeHost(profiles);
  const app = await open(host, { manage: false });
  click(app.chip());
  host.rejectWith = 'bad-request';
  click(app.option('work'));
  await settle();
  assert.equal(host.state.selected, null, 'the server kept the old selection');
  assert.equal(text(byClass(app.chip(), 'lghc-chip-label')[0]), 'No profile', 'the chip goes back to the previous choice');
  assert.equal(app.chip().props['aria-busy'], 'false');
  assert.equal(app.toast(), undefined, 'a failure is not announced as a switch');
  const pop = app.pop();
  assert.ok(pop, 'the switcher stays open for a retry');
  assert.equal(text(byClass(pop, 'lghc-alert')[0]), 'Check the name and token, then try again.');
  assert.equal(all(pop, n => n.props?.role === 'option').every(n => !n.props.disabled), true, 'the list unlocks');
  assert.equal(app.option('No profile').props['aria-selected'], 'true', 'the check mark returns to the real selection');
  // A retry goes through the same optimistic path and succeeds.
  click(app.option('work'));
  await settle();
  assert.equal(host.state.selected, 'work');
  assert.equal(app.pop(), undefined);
  assert.match(text(app.toast()), /Now using/);
});
test('the dialog lists profiles as one radio group; the radio is the only in-use marker', async () => {
  const app = await open(fakeHost({ ...profiles, selected: 'personal' }));
  const dialog = app.dialog();
  assert.equal(text(byClass(dialog, 'lghc-title')[0]), 'GitHub profiles');
  assert.equal(all(dialog, n => n.props?.role === 'radiogroup').length, 1);
  assert.deepEqual(checked(dialog).map(r => text(byClass(r, 'lghc-name')[0])), ['personal']);
  assert.match(text(rowOf(dialog, 'personal')), /personal @alice Browser sign-in/);
  assert.match(text(rowOf(dialog, 'work')), /work SSH key/);
  assert.ok(noneRadio(dialog), 'No profile is a choice in the group');
  for (const gone of ['lghc-banner', 'lghc-badge', 'lghc-card', 'lghc-grid']) assert.equal(byClass(dialog, gone).length, 0, gone);
  assert.equal(all(dialog, n => n.type === 'button' && /^(Use|In use|Stop using|Remove)$/.test(text(n))).length, 0, 'no per-row action buttons');
  assert.match(text(byClass(dialog, 'lghc-foot')[0]), /Add profile Changes apply immediately/);
});
test('selecting a row switches the session, and No profile clears it', async () => {
  const host = fakeHost(profiles);
  const app = await open(host);
  click(radioOf(app.dialog(), 'work'));
  await settle();
  assert.equal(host.state.selected, 'work');
  assert.equal(radioOf(app.dialog(), 'work').props['aria-checked'], 'true');
  assert.ok(hasClass(byClass(rowOf(app.dialog(), 'work'), 'lghc-item')[0] ?? rowOf(app.dialog(), 'work'), 'lghc-item-selected'));
  assert.equal(text(byClass(app.chip(), 'lghc-chip-label')[0]), 'work', 'the chip follows the dialog');
  click(noneRadio(app.dialog()));
  await settle();
  assert.equal(host.state.selected, null);
  assert.deepEqual(host.posts(), [{ sessionId: 'A', select: 'work' }, { sessionId: 'A', select: null }]);
});
test('the ⋯ menu holds rare actions; Remove asks for confirmation inline', async () => {
  const host = fakeHost({ ...profiles, selected: 'work' });
  const app = await open(host);
  assert.equal(all(app.dialog(), n => n.props?.role === 'menu').length, 0);
  click(kebabOf(app.dialog(), 'personal'));
  let menu = all(app.dialog(), n => n.props?.role === 'menu')[0];
  assert.deepEqual(all(menu, n => n.props?.role === 'menuitem').map(text), ['View on GitHub', 'Remove…']);
  assert.equal(menuItem(menu, 'View on GitHub').props.href, 'https://github.com/alice');
  key(menu, 'Escape');
  assert.equal(all(app.dialog(), n => n.props?.role === 'menu').length, 0, 'Escape closes the menu');
  click(kebabOf(app.dialog(), 'work'));
  menu = all(app.dialog(), n => n.props?.role === 'menu')[0];
  assert.deepEqual(all(menu, n => n.props?.role === 'menuitem').map(text), ['Copy public key', 'Remove…']);
  click(menuItem(menu, 'Copy public key'));
  await settle();
  assert.deepEqual(app.clipboard, ['ssh-ed25519 AAAAwork dsh-github-connector']);
  click(kebabOf(app.dialog(), 'work'));
  click(menuItem(app.dialog(), 'Remove…'));
  let confirm = all(app.dialog(), n => n.props?.role === 'alertdialog')[0];
  assert.match(text(confirm), /Remove “work”\?/); assert.match(text(confirm), /The saved credential is deleted from the DSH host\. Revoke it on GitHub too\./);
  assert.equal(host.posts().length, 0);
  click(byText(confirm, 'button', 'Cancel'));
  assert.equal(all(app.dialog(), n => n.props?.role === 'alertdialog').length, 0);
  click(kebabOf(app.dialog(), 'work'));
  click(menuItem(app.dialog(), 'Remove…'));
  click(byText(app.dialog(), 'button', 'Remove profile'));
  await settle();
  assert.deepEqual(host.posts(), [{ sessionId: 'A', remove: 'work' }]);
  assert.equal(rowOf(app.dialog(), 'work'), undefined);
  assert.ok(rowOf(app.dialog(), 'personal'), 'other profiles stay');
  assert.equal(noneRadio(app.dialog()).props['aria-checked'], 'true', 'removing the selected profile clears the session');
});
test('a selection whose profile is gone shows a warning row', async () => {
  const app = await open(fakeHost({ ...profiles, selected: 'old' }));
  assert.match(text(rowOf(app.dialog(), 'old')), /old This profile no longer exists on the DSH host\./);
  assert.equal(radioOf(app.dialog(), 'old').props['aria-checked'], 'true');
  assert.equal(kebabOf(app.dialog(), 'old'), undefined);
  assert.match(text(byClass(app.chip(), 'lghc-chip-label')[0]), /old · Unavailable/);
});
test('Add profile opens one form: name first, then a method picker that recommends the browser', async () => {
  const app = await open(fakeHost(profiles));
  await goTo(app);
  const dialog = app.dialog();
  assert.equal(text(byClass(dialog, 'lghc-title')[0]), 'Add GitHub profile');
  const seg = byClass(dialog, 'lghc-seg')[0];
  assert.equal(seg.props.role, 'radiogroup');
  assert.deepEqual(all(seg, n => n.props?.role === 'radio').map(text), ['Browser Recommended', 'Token', 'SSH key']);
  assert.equal(all(seg, n => n.props?.role === 'radio' && n.props['aria-checked'] === 'true').map(text)[0], 'Browser Recommended');
  assert.ok(byId(dialog, 'lghc-name'));
  click(all(dialog, node => node.type === 'button' && node.props['aria-label'] === 'Back')[0]);
  await settle();
  assert.equal(text(byClass(app.dialog(), 'lghc-title')[0]), 'GitHub profiles');
});
test('browser sign-in shows a large code, numbered steps, a countdown, then offers "Use in this session"', async () => {
  const host = fakeHost(profiles);
  const app = await open(host);
  await goTo(app);
  let dialog = app.dialog();
  assert.equal(byText(dialog, 'button', 'Start sign-in').props.disabled, true);
  type(byId(dialog, 'lghc-name'), 'carol');
  submit(formOf(app.dialog()));
  await settle();
  dialog = app.dialog();
  assert.deepEqual(host.posts(), [{ sessionId: 'A', create: 'device', name: 'carol' }]);
  assert.equal(text(byClass(dialog, 'lghc-code-big')[0]), 'ABCD-1234');
  assert.equal(byText(dialog, 'a', 'Open github.com/login/device').props.href, 'https://github.com/login/device');
  assert.equal(all(byClass(dialog, 'lghc-steps')[0], n => n.type === 'li').length, 3);
  assert.match(text(byClass(dialog, 'lghc-status')[0]), /Waiting for you to approve on GitHub… 15:00/);
  assert.equal(byId(dialog, 'lghc-name').props.disabled, true);
  assert.equal(all(byClass(dialog, 'lghc-seg')[0], n => n.props?.role === 'radio' && n.props.disabled).length, 2, 'the method locks while signing in');
  click(byText(dialog, 'button', 'Copy code'));
  await settle();
  assert.deepEqual(app.clipboard, ['ABCD-1234']);
  await poll(app); await poll(app); await settle();
  dialog = app.dialog();
  assert.equal(text(byClass(dialog, 'lghc-success-title')[0]), 'Profile added');
  assert.match(text(byClass(dialog, 'lghc-success')[0]), /Signed in as carol/);
  click(byText(dialog, 'button', 'Use in this session'));
  await settle();
  assert.equal(host.posts().at(-1).select, 'carol');
  assert.equal(text(byClass(app.dialog(), 'lghc-title')[0]), 'GitHub profiles');
  assert.match(text(rowOf(app.dialog(), 'carol')), /carol @carol Browser sign-in/);
  assert.equal(radioOf(app.dialog(), 'carol').props['aria-checked'], 'true');
});
test('a cancelled sign-in explains what happened and "Start again" begins a new flow', async () => {
  const host = fakeHost(profiles);
  host.flow.answer = 'denied';
  const app = await open(host);
  await goTo(app);
  type(byId(app.dialog(), 'lghc-name'), 'carol');
  submit(formOf(app.dialog()));
  await settle();
  await poll(app); await poll(app); await settle();
  let dialog = app.dialog();
  assert.match(text(byClass(dialog, 'lghc-status')[0]), /The sign-in was cancelled on GitHub/);
  click(byText(dialog, 'button', 'Start again'));
  await settle();
  dialog = app.dialog();
  assert.equal(host.posts().filter(p => p.create === 'device').length, 2);
  assert.equal(text(byClass(dialog, 'lghc-code-big')[0]), 'ABCD-1234');
  click(byText(dialog, 'button', 'Cancel sign-in'));
  await settle();
  assert.equal(byText(app.dialog(), 'button', 'Start sign-in').props.disabled, false);
});
test('"Cancel sign-in" ends the flow on the host and unlocks the form', async () => {
  const host = fakeHost(profiles);
  const app = await open(host);
  await goTo(app);
  type(byId(app.dialog(), 'lghc-name'), 'carol');
  submit(formOf(app.dialog()));
  await settle();
  click(byText(app.dialog(), 'button', 'Cancel sign-in'));
  await settle();
  assert.ok(host.posts().some(p => p.cancel === 'carol'));
  assert.equal(byClass(app.dialog(), 'lghc-code-big').length, 0);
  assert.equal(byId(app.dialog(), 'lghc-name').props.disabled, false);
});
test('the token form hides the token, validates the name live, and reports host errors', async () => {
  const host = fakeHost(profiles);
  const app = await open(host);
  await goTo(app, 'Token');
  let dialog = app.dialog();
  assert.equal(byId(dialog, 'lghc-token').props.type, 'password');
  assert.equal(byText(dialog, 'a', 'Create one on GitHub').props.href, 'https://github.com/settings/personal-access-tokens/new');
  type(byId(dialog, 'lghc-name'), 'Bad Name');
  dialog = app.dialog();
  assert.equal(text(byClass(dialog, 'lghc-hint-error')[0]), 'Use 1 to 48 lowercase letters, digits, hyphens or underscores.');
  assert.equal(byText(dialog, 'button', 'Save token').props.disabled, true);
  type(byId(dialog, 'lghc-name'), 'work');
  dialog = app.dialog();
  assert.equal(text(byClass(dialog, 'lghc-hint-warn')[0]), 'A profile with this name already exists.');
  type(byId(dialog, 'lghc-name'), 'alice');
  type(byId(dialog, 'lghc-token'), 'synthetic_token_123');
  click(all(dialog, node => node.props['aria-label'] === 'Show token')[0]);
  dialog = app.dialog();
  assert.equal(byId(dialog, 'lghc-token').props.type, 'text');
  host.failWith('bad-token');
  submit(formOf(dialog));
  await settle();
  dialog = app.dialog();
  assert.deepEqual(host.posts(), [{ sessionId: 'A', create: 'pat', name: 'alice', token: 'synthetic_token_123' }]);
  assert.equal(text(byClass(dialog, 'lghc-alert')[0]), 'GitHub rejected this token. Check it and try again.');
  submit(formOf(dialog));
  await settle();
  dialog = app.dialog();
  assert.equal(text(byClass(dialog, 'lghc-success-title')[0]), 'Profile added');
  assert.match(text(byClass(dialog, 'lghc-success')[0]), /Signed in as alice/);
  click(byText(dialog, 'button', 'Back to profiles'));
  await settle();
  assert.match(text(rowOf(app.dialog(), 'alice')), /alice @alice Token/);
});
test('the name entered before switching methods is kept', async () => {
  const app = await open(fakeHost(profiles));
  await goTo(app);
  type(byId(app.dialog(), 'lghc-name'), 'keepme');
  await goTo(app, 'SSH key');
  assert.equal(byId(app.dialog(), 'lghc-name').props.value, 'keepme');
  assert.ok(byText(app.dialog(), 'button', 'Generate key'));
});
test('SSH generates a key, locks the name, copies the key, and finishes in the session', async () => {
  const host = fakeHost(profiles);
  const app = await open(host);
  await goTo(app, 'SSH key');
  type(byId(app.dialog(), 'lghc-name'), 'deploy');
  assert.equal(byId(app.dialog(), 'lghc-name').props.disabled, false);
  submit(formOf(app.dialog()));
  await settle();
  let dialog = app.dialog();
  assert.deepEqual(host.posts(), [{ sessionId: 'A', create: 'ssh', name: 'deploy' }]);
  assert.equal(byId(dialog, 'lghc-name').props.disabled, true);
  assert.equal(text(byClass(dialog, 'lghc-code')[0]), 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5 test-key dsh-github-connector');
  click(byText(dialog, 'button', 'Copy'));
  await settle();
  assert.equal(app.clipboard[0], 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5 test-key dsh-github-connector');
  assert.equal(text(byText(app.dialog(), 'button', 'Copied')), 'Copied');
  assert.equal(byText(app.dialog(), 'a', 'Add it on GitHub').props.href, 'https://github.com/settings/ssh/new');
  click(byText(app.dialog(), 'button', 'Use in this session'));
  await settle();
  assert.equal(host.state.selected, 'deploy');
  assert.equal(radioOf(app.dialog(), 'deploy').props['aria-checked'], 'true');
});
test('every color follows the theme tokens; only the overlays are literal and theme-aware', async () => {
  const app = await open(fakeHost(profiles));
  click(app.chip());
  await goTo(app);
  const tree = app.dock();
  const css = text(all(tree, node => node.type === 'style')[0]);
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(css), false);
  const literals = css.match(/rgba?\([^)]*\)/g) ?? [];
  assert.equal(literals.length, 2);
  assert.match(css, /\.lghc>dialog::backdrop,\.lghc-scrim\{background:rgba\(0,0,0,\.4\)\}/);
  assert.match(css, /body\[data-ds-dark-theme\] \.lghc>dialog::backdrop,body\[data-ds-dark-theme\] \.lghc-scrim\{background:rgba\(0,0,0,\.62\)\}/);
  for (const node of all(tree, n => n.props?.style && typeof n.props.style === 'object')) {
    for (const [property, value] of Object.entries(node.props.style)) {
      if (/color|background|border|shadow|fill|stroke/i.test(property)) assert.ok(/^(var\(|transparent$|inherit$|currentColor$|none$|0$)/.test(String(value)), `${property}: ${value}`);
    }
  }
});
test('an empty account shows an empty state whose action opens the add form', async () => {
  const app = await open(fakeHost({ profiles: [], selected: null }));
  assert.match(text(byClass(app.dialog(), 'lghc-empty')[0]), /No profiles yet.*Sign in with GitHub/);
  click(byText(app.dialog(), 'button', 'Sign in with GitHub'));
  await settle();
  assert.equal(text(byClass(app.dialog(), 'lghc-title')[0]), 'Add GitHub profile');
});
test('without profiles, the chip becomes a "Set up GitHub" entry that opens the dialog', async () => {
  const app = await open(fakeHost({ profiles: [], selected: null }), { manage: false });
  const entry = byText(app.dock(), 'button', 'Set up GitHub');
  assert.ok(entry, 'dock shows a text entry');
  assert.ok(entry.props.style.height <= 22);
  click(entry);
  assert.equal(app.opened(), 1);
});
test('a failed action shows an alert under the heading instead of failing silently', async () => {
  const host = fakeHost(profiles);
  const app = await open(host);
  host.failWith('bad-request');
  click(radioOf(app.dialog(), 'work'));
  await settle();
  assert.equal(text(byClass(app.dialog(), 'lghc-alert')[0]), 'Check the name and token, then try again.');
  assert.equal(radioOf(app.dialog(), 'work').props['aria-checked'], 'false');
  click(radioOf(app.dialog(), 'work'));
  await settle();
  assert.equal(host.state.selected, 'work');
  assert.equal(byClass(app.dialog(), 'lghc-alert').length, 0, 'the alert clears on the next success');
});
test('a failed "Use in this session" stays on the success panel and explains', async () => {
  const host = fakeHost(profiles);
  const app = await open(host);
  await goTo(app, 'Token');
  type(byId(app.dialog(), 'lghc-name'), 'alice');
  type(byId(app.dialog(), 'lghc-token'), 'synthetic_token_123');
  submit(formOf(app.dialog()));
  await settle();
  host.failWith('bad-request');
  click(byText(app.dialog(), 'button', 'Use in this session'));
  await settle();
  assert.equal(text(byClass(app.dialog(), 'lghc-success-title')[0]), 'Profile added');
  assert.equal(text(byClass(app.dialog(), 'lghc-alert')[0]), 'Check the name and token, then try again.');
  click(byText(app.dialog(), 'button', 'Use in this session'));
  await settle();
  assert.equal(text(byClass(app.dialog(), 'lghc-title')[0]), 'GitHub profiles');
  assert.equal(host.state.selected, 'alice');
});
test('the dialog wraps text, labels itself, and honors reduced motion', async () => {
  const app = await open(fakeHost(profiles));
  const css = text(all(app.dock(), node => node.type === 'style')[0]);
  assert.match(css, /\.lghc-dlg\{[^}]*white-space:normal/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)/);
  assert.equal(app.dialog().props['aria-labelledby'], 'lghc-title');
  assert.equal(all(app.dialog(), node => node.type === 'h3')[0].props.id, 'lghc-title');
});
test('dock panels portal to the body; the dialog menu stays in the dialog', async () => {
  const host = fakeHost(profiles);
  const app = await open(host);
  // The switcher.
  click(app.chip());
  await settle();
  assert.ok(app.pop(), 'switcher is open');
  assert.ok(app.pop().portal, 'switcher renders through a portal');
  assert.ok(app.portalsToBody(), 'switcher targets document.body');
  // The toast after a switch.
  click(app.option('work'));
  await settle();
  assert.ok(app.toast()?.portal, 'toast renders through a portal');
  // The per-profile menu, from the management dialog.
  const managed = await open(fakeHost(profiles));
  click(all(managed.dialog(), node => node.props['aria-haspopup'] === 'menu')[0]);
  await settle();
  const menu = byClass(managed.dialog(), 'lghc-menu')[0];
  // The menu stays inside the modal dialog. A modal dialog sits in the top layer, where the composer
  // seat cannot clip it, and it makes the rest of the page inert, so a menu portaled to the body
  // would render behind the dialog and ignore clicks.
  assert.ok(menu, 'menu is open');
  assert.equal(menu.portal, undefined, 'menu stays inside the dialog');
  // Nothing floating from the dock stays inside the dock subtree, where the composer seat would clip it.
  const inside = app => ['lghc-pop', 'lghc-toast'].flatMap(name => all(app.dock(), node => hasClass(node, name) && !node.portal));
  assert.deepEqual([...inside(app), ...inside(managed)], []);
});
test('Escape and ArrowDown work from the chip itself', async () => {
  const app = await open(fakeHost(profiles));
  const chip = app.chip();
  let prevented = 0;
  chip.props.onKeyDown({ key: 'ArrowDown', preventDefault() { prevented++; } });
  await settle();
  assert.equal(prevented, 1, 'ArrowDown opens the switcher');
  assert.ok(app.pop());
  // Escape is handled on the panel when focus moves into it, as it does right after opening.
  app.pop().props.onKeyDown({ key: 'Escape', preventDefault() { prevented++; } });
  await settle();
  assert.equal(prevented, 2, 'Escape closes it');
  assert.equal(app.pop(), undefined);
});
test('choosing "No profile" is optimistic too, and locks the list the same way', async () => {
  const host = fakeHost({ ...profiles, selected: 'work' });
  const app = await open(host, { manage: false });
  click(app.chip());
  host.gate = true;
  click(app.option('No profile'));
  await settle();
  assert.equal(host.state.selected, 'work', 'the server has not answered');
  assert.equal(text(byClass(app.chip(), 'lghc-chip-label')[0]), 'No profile', 'the chip clears at once');
  assert.equal(app.chip().props['aria-busy'], 'true');
  assert.equal(app.option('No profile').props['aria-selected'], 'true');
  assert.equal(all(app.option('No profile'), n => hasClass(n, 'lghc-spin')).length, 1, 'the "No profile" row shows the spinner');
  assert.match(text(app.option('No profile')), /Switching/);
  host.gate = false; host.release();
  await settle();
  assert.equal(host.state.selected, null);
  assert.equal(app.pop(), undefined);
  assert.match(text(app.toast()), /No GitHub profile in this session/);
});
test('Undo applies at once and waits with the same indicator', async () => {
  const host = fakeHost(profiles);
  const app = await open(host, { manage: false });
  click(app.chip());
  click(app.option('personal'));
  await settle();
  assert.equal(host.state.selected, 'personal');
  host.gate = true;
  click(byText(app.toast(), 'button', 'Undo'));
  await settle();
  assert.equal(app.toast(), undefined, 'the toast leaves when Undo starts');
  assert.equal(host.state.selected, 'personal', 'the server has not answered yet');
  assert.equal(text(byClass(app.chip(), 'lghc-chip-label')[0]), 'No profile', 'the chip restores the previous choice at once');
  assert.equal(app.chip().props['aria-busy'], 'true');
  assert.equal(app.chip().props.disabled, true);
  host.gate = false; host.release();
  await settle();
  assert.equal(host.state.selected, null);
  assert.equal(app.chip().props['aria-busy'], 'false');
});
test('a failed Undo shows the selection the server really holds', async () => {
  const host = fakeHost(profiles);
  const app = await open(host, { manage: false });
  click(app.chip());
  click(app.option('personal'));
  await settle();
  host.rejectWith = 'bad-request';
  click(byText(app.toast(), 'button', 'Undo'));
  await settle();
  assert.equal(host.state.selected, 'personal', 'the server kept the newer selection');
  assert.equal(text(byClass(app.chip(), 'lghc-chip-label')[0]), 'personal', 'the chip returns to the real selection');
  assert.equal(app.chip().props['aria-busy'], 'false');
  assert.equal(app.chip().props.disabled, false);
  assert.match(app.chip().props.title, /Check the name and token/);
});
test('the dialog list marks the clicked row at once and shows a spinner until the server confirms', async () => {
  const host = fakeHost(profiles);
  const app = await open(host);
  const radios = () => all(app.dialog(), n => n.props?.role === 'radio');
  // Match a row by its name element: the row text also holds the handle and type.
  const named = name => radios().find(n => byClass(n, 'lghc-name').some(x => text(x) === name));
  host.gate = true;
  click(named('work'));
  await settle();
  assert.equal(host.state.selected, null, 'the server has not answered');
  assert.equal(named('work').props['aria-checked'], 'true', 'the clicked row is checked at once');
  assert.equal(named('No profile').props['aria-checked'], 'false');
  assert.equal(named('personal').props['aria-checked'], 'false');
  const isWork = n => byClass(n, 'lghc-name').some(x => text(x) === 'work');
  assert.ok(radios().filter(n => !isWork(n)).every(n => n.props.disabled), 'the other rows lock while it waits');
  assert.equal(named('work').props.disabled, false, 'the chosen row keeps focus, as in any radio group');
  const row = all(app.dialog(), n => hasClass(n, 'lghc-item') && byClass(n, 'lghc-name').some(x => text(x) === 'work'))[0];
  assert.equal(byClass(row, 'lghc-spin').length, 1, 'the chosen row shows a spinner');
  host.gate = false; host.release();
  await settle();
  assert.equal(host.state.selected, 'work');
  assert.equal(named('work').props['aria-checked'], 'true', 'the choice holds after the server confirms');
  assert.ok(radios().every(n => !n.props.disabled), 'the rows unlock');
  assert.equal(byClass(app.dialog(), 'lghc-spin').length, 0, 'the spinner leaves');
});
test('a refused selection in the dialog list goes back to the real selection', async () => {
  const host = fakeHost(profiles);
  const app = await open(host);
  const named = name => all(app.dialog(), n => n.props?.role === 'radio').find(n => byClass(n, 'lghc-name').some(x => text(x) === name));
  host.rejectWith = 'bad-request';
  click(named('personal'));
  await settle();
  assert.equal(host.state.selected, null);
  assert.equal(named('personal').props['aria-checked'], 'false', 'the refused row is no longer checked');
  assert.equal(named('No profile').props['aria-checked'], 'true', 'the real selection is shown again');
  assert.equal(text(byClass(app.dialog(), 'lghc-alert')[0]), 'Check the name and token, then try again.');
});

// ---- phones: under 640px wide ----
const sheetRoot = app => all(app.dock(), node => hasClass(node, 'lghc-sheet-root'))[0];
test('on a phone the dock chip shows only the avatar, with a dot when a profile is active', async () => {
  const app = await open(fakeHost({ ...profiles, selected: 'personal' }), { manage: false, narrow: true });
  const chip = app.chip();
  assert.ok(hasClass(chip, 'lghc-chip-compact'));
  assert.ok(chip.props.style.height <= 22, 'the dock line keeps its height; the hit area grows through ::after');
  assert.equal(byClass(chip, 'lghc-chip-label').length, 0, 'no name in the dock');
  assert.equal(byClass(chip, 'lghc-chip-dot').length, 1);
  assert.equal(chip.props['aria-label'], 'Switch GitHub profile: personal', 'the name stays in the accessible label');
  click(chip);
  click(app.option('No profile'));
  await settle();
  assert.equal(byClass(app.chip(), 'lghc-chip-dot').length, 0, 'no dot without a profile');
  const css = text(all(app.dock(), node => node.type === 'style')[0]);
  assert.match(css, /\.lghc-chip-compact::after\{content:"";position:absolute;inset:-11px\}/, '44px touch target');
});
test('on a phone the switcher is a bottom sheet with a scrim, and the toast spans the screen', async () => {
  const host = fakeHost(profiles);
  const app = await open(host, { manage: false, narrow: true });
  click(app.chip());
  const root = sheetRoot(app);
  assert.ok(root?.portal, 'the sheet renders through a portal');
  assert.ok(app.portalsToBody());
  const sheet = app.pop();
  assert.ok(hasClass(sheet, 'lghc-sheet'));
  assert.equal(sheet.props.role, 'dialog');
  assert.equal(sheet.props['aria-modal'], 'true');
  assert.equal(sheet.props.style, undefined, 'not positioned from the chip');
  assert.match(text(byClass(sheet, 'lghc-sheet-head')[0]), /GitHub profile.*For this session · connector commands only/);
  assert.deepEqual(all(sheet, n => n.props?.role === 'option').map(n => text(byClass(n, 'lghc-name')[0])), ['work', 'personal', 'No profile']);
  click(app.option('personal'));
  await settle();
  assert.equal(host.state.selected, 'personal');
  assert.equal(app.pop(), undefined);
  const toast = app.toast();
  assert.ok(hasClass(toast, 'lghc-toast-full'));
  assert.equal(toast.props.style.left, 12);
  assert.equal(toast.props.style.right, 12);
});
test('on a phone the scrim, the close button, a swipe down and Escape all close the sheet', async () => {
  const app = await open(fakeHost(profiles), { manage: false, narrow: true });
  click(app.chip());
  click(byClass(sheetRoot(app), 'lghc-scrim')[0]);
  assert.equal(app.pop(), undefined, 'scrim');
  click(app.chip());
  click(all(app.pop(), n => n.type === 'button' && n.props['aria-label'] === 'Close')[0]);
  assert.equal(app.pop(), undefined, 'close button');
  click(app.chip());
  app.pop().props.onTouchStart({ touches: [{ clientY: 100 }] });
  app.pop().props.onTouchEnd({ changedTouches: [{ clientY: 150 }] });
  assert.ok(app.pop(), 'a short drag keeps it open');
  app.pop().props.onTouchStart({ touches: [{ clientY: 100 }] });
  app.pop().props.onTouchEnd({ changedTouches: [{ clientY: 220 }] });
  assert.equal(app.pop(), undefined, 'swipe down');
  click(app.chip());
  key(app.pop(), 'Escape');
  assert.equal(app.pop(), undefined, 'Escape');
});
test('on a phone ⋯ opens an action sheet inside the dialog; Remove still confirms under the row', async () => {
  const host = fakeHost({ ...profiles, selected: 'personal' });
  const app = await open(host, { narrow: true });
  click(kebabOf(app.dialog(), 'personal'));
  const sheet = byClass(app.dialog(), 'lghc-action')[0];
  assert.ok(sheet, 'action sheet is open');
  assert.equal(sheet.portal, undefined, 'it stays inside the modal dialog');
  assert.equal(sheet.props.role, 'menu');
  assert.equal(byClass(app.dialog(), 'lghc-menu').length, 0, 'no dropdown menu on a phone');
  assert.equal(text(all(byClass(sheet, 'lghc-action-head')[0], n => n.type === 'b')[0]), 'personal');
  assert.match(text(byClass(sheet, 'lghc-action-head')[0]), /· @alice/);
  assert.deepEqual(all(sheet, n => n.props?.role === 'menuitem').map(text), ['View on GitHub', 'Remove…']);
  click(byText(sheet, 'button', 'Cancel'));
  assert.equal(byClass(app.dialog(), 'lghc-action').length, 0, 'Cancel closes it');
  click(kebabOf(app.dialog(), 'work'));
  click(byClass(byClass(app.dialog(), 'lghc-action-root')[0], 'lghc-scrim')[0]);
  assert.equal(byClass(app.dialog(), 'lghc-action').length, 0, 'the scrim closes it');
  click(kebabOf(app.dialog(), 'work'));
  assert.deepEqual(all(byClass(app.dialog(), 'lghc-action')[0], n => n.props?.role === 'menuitem').map(text), ['Copy public key', 'Remove…']);
  click(menuItem(app.dialog(), 'Remove…'));
  assert.equal(byClass(app.dialog(), 'lghc-action').length, 0);
  click(byText(all(app.dialog(), n => n.props?.role === 'alertdialog')[0], 'button', 'Remove profile'));
  await settle();
  assert.deepEqual(host.posts(), [{ sessionId: 'A', remove: 'work' }]);
});
test('on a phone the dialog fills the screen and keeps touch-sized controls', async () => {
  const app = await open(fakeHost(profiles), { narrow: true });
  const css = text(all(app.dock(), node => node.type === 'style')[0]);
  const phone = css.slice(css.indexOf('@media (max-width:640px){'));
  assert.match(phone, /\.lghc-dlg\{width:100vw;max-width:100vw;height:100dvh;max-height:100dvh;margin:0;border:0;border-radius:0/);
  assert.match(phone, /\.lghc-input\{height:44px;font-size:16px\}/, '16px inputs stop iOS from zooming');
  assert.match(phone, /\.lghc-pick\{min-height:64px/);
  assert.match(css, /env\(safe-area-inset-bottom,0px\)/);
});
