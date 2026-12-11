// The pairing store, the bridge's command round trip and refusals, and the Browser page route.
// The extension itself is tested in a real Chromium (see README, "Testing").
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { after, test } from 'node:test'
import { createStore, CODE_TTL_MS } from './store.js'
import { createBridge, BrowserUnavailable } from './bridge.js'
import { elementLines } from './tools.js'
import { zipFolder } from './zip.js'

const dir = mkdtempSync(join(tmpdir(), 'dsh-browser-'))
after(() => rmSync(dir, { recursive: true, force: true }))

test('a code pairs once, expires, and only a token hash is stored', () => {
  let now = 1_000_000
  const file = join(dir, 'store.json')
  const store = createStore(file, { now: () => now })
  assert.equal(store.pair('123456', 'x'), null, 'no code yet')
  const code = store.newCode()
  assert.match(code.value, /^\d{6}$/)
  assert.equal(store.pair('000000' === code.value ? '111111' : '000000', 'x'), null, 'a wrong code fails')
  assert.equal(store.pair(code.value, 'x'), null, 'and ends the code')
  const second = store.newCode()
  const paired = store.pair(second.value, 'Chrome on Windows')
  assert.ok(paired.token.length > 30)
  assert.equal(store.pair(second.value, 'again'), null, 'a code works once')
  assert.equal(store.browserFor(paired.token).name, 'Chrome on Windows')
  assert.equal(store.browserFor('nope'), null)
  assert.ok(!readFileSync(file, 'utf8').includes(paired.token), 'the token itself is not on disk')
  assert.equal(createStore(file).browserFor(paired.token).id, paired.id, 'pairings survive a restart')
  const third = store.newCode()
  now += CODE_TTL_MS + 1
  assert.equal(store.pair(third.value, 'late'), null, 'an expired code fails')
  assert.equal(store.revoke(paired.id), true)
  assert.equal(store.browserFor(paired.token), null)
})

/** Requests to a bridge served on a TCP port, the way dshxd forwards to its socket. */
function serve(bridge) {
  const server = http.createServer((req, res) => bridge.handle(req, res))
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)))
}
const request = (server, method, path, { token, body } = {}) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port: server.address().port, method, path, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' } }, (res) => {
    let text = ''
    res.on('data', (c) => { text += c })
    res.on('end', () => resolve({ status: res.statusCode, body: text ? JSON.parse(text) : null }))
  })
  req.on('error', reject)
  req.end(body === undefined ? undefined : JSON.stringify(body))
})

test('commands reach a polling browser and results come back', async () => {
  const store = createStore(join(dir, 'bridge.json'))
  const bridge = createBridge({ store, pollMs: 300 })
  const server = await serve(bridge)
  after(() => server.close())

  await assert.rejects(bridge.send('tabs'), (e) => e instanceof BrowserUnavailable && e.code === 'offline')
  assert.equal((await request(server, 'GET', '/__browser/poll', { token: 'wrong' })).status, 401)
  assert.equal((await request(server, 'POST', '/__browser/pair', { body: { code: '999999' } })).status, 401)

  const code = store.newCode().value
  const { body: paired } = await request(server, 'POST', '/__browser/pair', { body: { code, name: 'Test Chrome' } })
  const token = paired.token
  assert.deepEqual((await request(server, 'GET', '/__browser/poll', { token })).body, { commands: [] }, 'an idle poll ends empty')

  // The browser is polling when the agent sends.
  const poll = request(server, 'GET', '/__browser/poll', { token })
  await new Promise((r) => setTimeout(r, 50))
  const result = bridge.send('look', { tab: 3 })
  const { body: delivered } = await poll
  assert.equal(delivered.commands.length, 1)
  assert.deepEqual({ type: delivered.commands[0].type, args: delivered.commands[0].args }, { type: 'look', args: { tab: 3 } })
  await request(server, 'POST', '/__browser/result', { token, body: { id: delivered.commands[0].id, ok: true, value: { title: 'Hi' } } })
  assert.deepEqual(await result, { title: 'Hi' })

  // A command queued between polls waits for the next one.
  const queued = bridge.send('tabs')
  queued.catch(() => {})
  const { body: next } = await request(server, 'GET', '/__browser/poll', { token })
  await request(server, 'POST', '/__browser/result', { token, body: { id: next.commands[0].id, ok: false, error: 'The user did not allow agents on x.com.', code: 'denied' } })
  await assert.rejects(queued, (e) => e instanceof BrowserUnavailable && e.code === 'denied' && /x\.com/.test(e.message))

  // Stop fails what is waiting and refuses what comes next.
  const waiting = bridge.send('tabs')
  waiting.catch(() => {})
  await request(server, 'POST', '/__browser/status', { token, body: { stopped: true, tabs: [] } })
  await assert.rejects(waiting, (e) => e.code === 'stopped')
  await assert.rejects(bridge.send('tabs'), (e) => e.code === 'stopped')
  assert.equal(bridge.state().browsers[0].status.stopped, true)
  await request(server, 'POST', '/__browser/status', { token, body: { stopped: false } })

  // A command times out when the browser never answers.
  await assert.rejects(bridge.send('tabs', {}, { timeoutMs: 100 }), (e) => e.code === 'timeout')

  // Revoking disconnects at once.
  const hanging = request(server, 'GET', '/__browser/poll', { token })
  await new Promise((r) => setTimeout(r, 50))
  store.revoke(paired.id)
  bridge.drop(paired.id)
  assert.equal((await hanging).status, 401)
  assert.equal((await request(server, 'GET', '/__browser/poll', { token })).status, 401)
})

test('elements read as numbered lines', () => {
  assert.equal(elementLines([{ n: 1, role: 'link', name: 'Docs' }, { n: 2, role: 'textbox', name: 'Search', value: 'x', state: 'focused' }]),
    '[1] link "Docs"\n[2] textbox "Search" value="x" (focused)')
})

test('the extension download is a valid zip with the manifest at its top', async () => {
  const { writeFileSync } = await import('node:fs')
  const file = join(dir, 'ext.zip')
  writeFileSync(file, zipFolder(new URL('./extension', import.meta.url).pathname, 'skiddph-browser'))
  const listing = JSON.parse(execFileSync('python3', ['-c', 'import json,sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(json.dumps(z.namelist()))', file], { encoding: 'utf8' }))
  for (const name of ['manifest.json', 'background.js', 'offscreen.js', 'page.js', 'popup.html', 'approve.html', 'icon-128.png']) {
    assert.ok(listing.includes(`skiddph-browser/${name}`), name)
  }
})
