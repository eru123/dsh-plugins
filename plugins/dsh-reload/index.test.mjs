// The gate waits for every agent to be idle, then a moment more. End to end, the plugin learns of
// a waiting restart from a stand-in console on a Unix socket, holds it while an agent runs, and
// asks for the restart once that agent is done. Its route relays the banner's buttons.
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { ROUTE, apply, createGate, frameReader } from './index.js'

const until = async (check, ms = 5000) => {
  const end = Date.now() + ms
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 20))
  return check()
}

test('the gate fires once, only after every agent has stayed idle', () => {
  const timers = []
  const agents = [{ status: 'running' }]
  const fired = []
  const gate = createGate({
    busy: () => agents.filter((a) => a.status === 'running'),
    fire: (pending) => fired.push(pending),
    setTimer: (fn) => { timers.push(fn); return timers.length },
    clearTimer: (id) => { timers[id - 1] = null },
  })
  const runTimers = () => { for (const [i, fn] of timers.entries()) if (fn) { timers[i] = null; fn() } }

  gate.update({ reason: 'x' })
  assert.equal(timers.filter(Boolean).length, 0, 'a running agent holds it')
  agents[0].status = 'idle'
  gate.poke()
  // A new turn inside the settle time cancels it.
  agents[0].status = 'running'
  gate.poke()
  runTimers()
  assert.deepEqual(fired, [])
  agents[0].status = 'idle'
  gate.poke()
  runTimers()
  assert.deepEqual(fired, [{ reason: 'x' }])
  gate.poke()
  runTimers()
  assert.equal(fired.length, 1, 'once per request')
  gate.update(null)
  assert.equal(gate.fired, false)
})

test('the event stream reader handles frames split across chunks', () => {
  const frames = []
  const read = frameReader((frame) => frames.push(frame))
  read('retry: 2000\n\nevent: restart\ndata: {"pending":')
  read('null}\n\n: ping\n\nevent: restart\ndata: {"pending":{"reason":"r"}}\n\n')
  assert.deepEqual(frames, [
    { event: 'restart', data: { pending: null } },
    { event: 'restart', data: { pending: { reason: 'r' } } },
  ])
})

test('end to end: a waiting restart is held while an agent runs, then requested', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-reload-'))
  after(() => rmSync(dir, { recursive: true, force: true }))
  const socketPath = join(dir, 'control.sock')

  // The console stand-in: one watch stream, and a log of the requests it gets.
  const watchers = new Set()
  const requests = []
  let pending = null
  const send = () => { for (const res of watchers) res.write(`event: restart\ndata: ${JSON.stringify({ pending, restarting: false })}\n\n`) }
  const server = http.createServer((req, res) => {
    if (req.url === '/v1/watch') {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      watchers.add(res)
      res.write(`event: restart\ndata: ${JSON.stringify({ pending, restarting: false })}\n\n`)
      req.on('close', () => watchers.delete(res))
      return
    }
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      requests.push({ path: req.url, body: JSON.parse(body || '{}') })
      if (req.url === '/v1/restart/cancel') { pending = null; send() }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true }))
    })
  })
  await new Promise((r) => server.listen(socketPath, r))
  after(() => { server.closeAllConnections(); server.close() })

  // A ctx with just what the plugin uses.
  const agents = [{ id: 's1', status: 'running' }]
  const listeners = {}
  const cleanups = []
  let route = null
  let prompt = null
  const ctx = {
    agents: { list: () => agents },
    on: (name, fn) => { listeners[name] = fn },
    effect: (fn) => { const off = fn(); if (off) cleanups.push(off) },
    get: () => ({ readTitle: async () => ({ title: 'Build the Files plugin' }) }),
    inject: (names, fn) => fn({
      effect: (f) => { const off = f(); if (off) cleanups.push(off) },
      connection: { fetch: { register: (entry) => { route = entry; return () => {} } } },
      systemPrompt: { section: (entry) => { prompt = entry } },
    }),
  }
  process.env.DSHXD_SOCKET = socketPath
  apply(ctx)
  after(() => { for (const off of cleanups) off(); delete process.env.DSHXD_SOCKET })

  assert.equal(route.path, ROUTE)
  assert.match(prompt.text, /dshxd restart --reason/)
  const get = async () => (await route.fetch(new Request('http://x' + ROUTE))).json()
  assert.ok(await until(() => watchers.size === 1), 'the plugin opens a watch')
  assert.equal((await get()).available, true)

  pending = { reason: 'new plugin', requestedAt: 'now' }
  send()
  await until(() => false, 300)
  let state = await get()
  assert.equal(state.phase, 'waiting')
  assert.deepEqual(state.busy, [{ id: 's1', title: null }])
  assert.equal(requests.length, 0, 'held while the agent runs')
  assert.equal((await get()).busy[0].title, 'Build the Files plugin', 'titles arrive once read')

  agents[0].status = 'idle'
  listeners['agent/status']()
  assert.ok(await until(() => requests.length === 1, 4000), 'requested after the settle time')
  assert.deepEqual(requests[0], { path: '/v1/restart', body: { when: 'now', reason: 'new plugin' } })
  assert.equal((await get()).phase, 'restarting')

  // The banner's buttons.
  const post = (body, type = 'application/json') => route.fetch(new Request('http://x' + ROUTE, { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(body) }))
  assert.equal((await post({ action: 'cancel' })).status, 200)
  assert.equal(requests.at(-1).path, '/v1/restart/cancel')
  assert.equal((await post({ action: 'nope' })).status, 400)
  assert.equal((await post({ action: 'now' }, 'text/plain')).status, 415, 'a plain form post from another site is refused')
})
