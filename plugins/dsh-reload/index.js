/**
 * @local/dsh-reload: Host half.
 *
 * Restarts DSH to load plugin changes without anyone pressing Restart, in the dshxd container.
 * The container's console owns the DSH process and takes requests on a Unix socket, whose path it
 * passes in DSHXD_SOCKET. A restart asked for "when idle" (by `dshxd restart` in an agent's shell,
 * or by "Update plugins") waits there for this plugin, the one part that can see the sessions:
 *
 *   1. This plugin keeps a watch open on the socket and learns of the waiting request.
 *   2. It waits until no agent is running, then a little longer, and checks again.
 *   3. It asks the console to restart now. The console stops DSH, re-links plugins, re-runs the
 *      patch scripts and starts DSH. Open pages notice and reload by themselves (client.js).
 *
 * Outside dshxd there is no socket, and the plugin does nothing but answer "not available".
 */
import http from 'node:http'

export const name = 'dsh-reload'
export const inject = ['agents']

export const ROUTE = '/api/local.dsh-reload'
/** How long every agent must stay idle before the restart. A new turn in that time resets it. */
export const SETTLE_MS = 2000
const RETRY_MS = 3000
const RECHECK_MS = 5000

/** One JSON request to the console over its socket. Resolves to the parsed answer. */
export function control(socketPath, method, path, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body)
    const req = http.request({
      socketPath, method, path,
      headers: payload === undefined ? {} : { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) },
    })
    req.setTimeout(10_000, () => req.destroy(new Error('the console did not answer')))
    req.on('response', (res) => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => { text += chunk })
      res.on('end', () => {
        try { resolve(JSON.parse(text)) } catch { resolve({ ok: false, error: text || `status ${res.statusCode}` }) }
      })
    })
    req.on('error', reject)
    req.end(payload)
  })
}

/** Splits an event stream into { event, data } frames as text arrives. */
export function frameReader(onFrame) {
  let buffer = ''
  return (chunk) => {
    buffer += chunk
    let end
    while ((end = buffer.indexOf('\n\n')) !== -1) {
      const frame = buffer.slice(0, end)
      buffer = buffer.slice(end + 2)
      let event = 'message'
      const data = []
      for (const line of frame.split('\n')) {
        if (line.startsWith('event: ')) event = line.slice(7)
        else if (line.startsWith('data: ')) data.push(line.slice(6))
      }
      if (data.length === 0) continue
      try { onFrame({ event, data: JSON.parse(data.join('\n')) }) } catch { /* A frame that is not JSON is not ours. */ }
    }
  }
}

/**
 * The waiting logic, apart from DSH so it can be tested. `busy()` lists running agents, `fire()`
 * asks for the restart. Call `update(pending)` when the console's request changes and `poke()`
 * whenever an agent's status may have changed.
 */
export function createGate({ busy, fire, settleMs = SETTLE_MS, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let pending = null
  let timer = null
  let fired = false
  const stop = () => { if (timer !== null) { clearTimer(timer); timer = null } }
  function poke() {
    if (pending === null || fired) return stop()
    if (busy().length > 0) return stop()
    if (timer !== null) return
    timer = setTimer(() => {
      timer = null
      // Something may have started in the meantime.
      if (pending === null || fired || busy().length > 0) return
      fired = true
      fire(pending)
    }, settleMs)
  }
  return {
    update(next) {
      pending = next
      if (next === null) fired = false
      poke()
    },
    poke,
    reset() { fired = false; poke() },
    get pending() { return pending },
    get fired() { return fired },
    dispose: stop,
  }
}

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
})

export function apply(ctx) {
  const socketPath = process.env.DSHXD_SOCKET || ''
  let disposed = false
  let connected = false
  let restarting = false
  let lastError = null
  let request = null
  const titles = new Map()

  const running = () => ctx.agents.list().filter((agent) => agent.status === 'running')
  const titleOf = (id) => {
    if (!titles.has(id)) {
      titles.set(id, null)
      const query = (() => { try { return ctx.get('sessionQuery') } catch { return undefined } })()
      query?.readTitle?.(id).then((snapshot) => { if (snapshot?.title) titles.set(id, snapshot.title) }, () => {})
    }
    return titles.get(id)
  }

  const gate = createGate({
    busy: running,
    fire(pending) {
      restarting = true
      ctx.logger?.info?.(`dsh-reload: every session is idle; restarting${pending.reason ? ` (${pending.reason})` : ''}`)
      control(socketPath, 'POST', '/v1/restart', { when: 'now', reason: pending.reason || 'every session idle' }).then((answer) => {
        if (answer.ok === false) { restarting = false; lastError = answer.error; gate.reset() }
      }, (error) => { restarting = false; lastError = error.message; gate.reset() })
    },
  })

  // The watch: the console sends the restart state on open and on every change.
  function watch() {
    if (disposed || socketPath === '') return
    request = http.request({ socketPath, path: '/v1/watch' })
    request.on('response', (res) => {
      connected = true
      lastError = null
      res.setEncoding('utf8')
      const read = frameReader(({ event, data }) => {
        if (event !== 'restart') return
        restarting = Boolean(data.restarting)
        gate.update(data.pending ?? null)
      })
      res.on('data', read)
      res.on('end', () => { connected = false; retry() })
      res.on('error', () => { connected = false; retry() })
    })
    request.on('error', (error) => { connected = false; lastError = error.code ?? error.message; retry() })
    request.end()
  }
  let retryTimer = null
  function retry() {
    if (disposed || retryTimer !== null) return
    retryTimer = setTimeout(() => { retryTimer = null; watch() }, RETRY_MS)
  }

  ctx.effect(() => {
    watch()
    // Status events drive the gate; this catches anything they could miss.
    const recheck = setInterval(() => gate.poke(), RECHECK_MS)
    return () => {
      disposed = true
      clearInterval(recheck)
      clearTimeout(retryTimer)
      gate.dispose()
      request?.destroy()
    }
  }, 'dsh-reload: watch the console')

  ctx.on('agent/status', () => gate.poke())
  ctx.on('agent/disposed', () => gate.poke())

  function state() {
    const busy = gate.pending === null ? [] : running().map((agent) => ({ id: agent.id, title: titleOf(agent.id) }))
    return {
      available: socketPath !== '' && connected,
      pending: gate.pending,
      phase: restarting ? 'restarting' : gate.pending ? 'waiting' : 'idle',
      busy,
      error: lastError,
    }
  }

  async function handle(request) {
    if (request.method === 'GET') return json(200, state())
    if (!request.headers.get('content-type')?.startsWith('application/json')) return json(415, { error: 'Send JSON.' })
    if (socketPath === '') return json(409, { error: 'DSH is not running in dshxd, so it cannot restart itself.' })
    let body
    try { body = await request.json() } catch { return json(400, { error: 'Send a JSON object.' }) }
    const routes = {
      now: ['/v1/restart', { when: 'now', reason: 'restarted from the banner' }],
      cancel: ['/v1/restart/cancel', {}],
      idle: ['/v1/restart', { when: 'idle', reason: typeof body?.reason === 'string' ? body.reason.slice(0, 200) : '' }],
    }
    const target = routes[body?.action]
    if (!target) return json(400, { error: 'action must be "now", "cancel" or "idle".' })
    try {
      const answer = await control(socketPath, 'POST', ...target)
      if (body.action === 'now' && answer.ok !== false) restarting = true
      return json(answer.ok === false ? 409 : 200, { ...answer, state: state() })
    } catch (error) {
      return json(502, { error: `The dshxd console did not answer: ${error.message}` })
    }
  }

  ctx.inject(['connection'], (scoped) => {
    scoped.effect(() => scoped.connection.fetch.register({ path: ROUTE, methods: ['GET', 'POST'], requestBody: 'buffered', fetch: handle }), 'dsh-reload: route')
  })

  // Agents learn the command only where it works.
  if (socketPath !== '') {
    ctx.inject(['systemPrompt'], (scoped) => {
      scoped.systemPrompt.section({
        name: 'local:dsh-reload',
        order: 480,
        text: 'This Harness runs in the dshxd container, which can restart it to load plugin changes. After you create or change a DSH plugin (its Host code, client code, package.json, locale files or bundle patch) and the change is ready, run `dshxd restart --reason "SHORT REASON"` in the shell as your last step, then finish your reply normally. DSH restarts once every session is idle, this one included, and open pages reload by themselves. A brand-new plugin must be linked first with `dsh plugin --profile web add link:/absolute/path/to/plugin`. `dshxd plugins update` takes the newest commit of the built-in plugins repository and restarts the same way. Do not restart for changes outside plugins, and never pass --now unless the user asks: it ends every turn in progress, yours too.',
      })
    })
  }
}
