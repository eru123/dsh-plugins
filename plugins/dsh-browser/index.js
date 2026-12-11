/**
 * @local/dsh-browser: Host half.
 *
 * Lets agents use tabs in the user's own Chrome, through the SKIDDPH Browser extension (in
 * extension/). The extension connects to the bridge (bridge.js) on a Unix socket, which the
 * dshxd proxy exposes at /__browser/. The agent tools (tools.js) send it one command each.
 *
 * Without DSH_BROWSER_SOCKET (outside dshxd) there is no bridge: no tools are added, and the
 * Browser page says browser control is not available here.
 */
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createStore } from './store.js'
import { createBridge } from './bridge.js'
import { browserTools, GUIDANCE } from './tools.js'
import { zipFolder } from './zip.js'

export const name = 'dsh-browser'
export const inject = ['tools']
export const ROUTE = '/api/local.dsh-browser'

const EXTENSION_DIR = join(dirname(fileURLToPath(import.meta.url)), 'extension')

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
})

export function apply(ctx) {
  const socketPath = process.env.DSH_BROWSER_SOCKET || ''
  const log = ctx.logger ?? console
  const store = createStore(join(homedir(), '.dsh', 'browser', 'browsers.json'))
  const bridge = createBridge({ store, log })
  let listening = false
  let bridgeError = null

  if (socketPath) {
    ctx.effect(() => {
      let close = null
      let disposed = false
      bridge.listen(socketPath).then((closer) => {
        if (disposed) return void closer()
        close = closer
        listening = true
      }, (error) => {
        bridgeError = error.message
        log.warn?.(`dsh-browser: the browser bridge could not listen on ${socketPath}: ${error.message}`)
      })
      return () => { disposed = true; listening = false; void close?.() }
    }, 'dsh-browser: bridge')

    ctx.effect(() => {
      const off = browserTools(ctx, bridge).map((tool) => ctx.tools.register(tool))
      return () => { for (const dispose of off) dispose() }
    }, 'dsh-browser: tools')

    ctx.inject(['systemPrompt'], (scoped) => {
      scoped.systemPrompt.section({ name: 'local:dsh-browser', order: 470, text: GUIDANCE })
    })
  }

  function state() {
    const code = store.currentCode()
    return {
      available: Boolean(socketPath) && listening,
      reason: !socketPath ? 'This Harness does not run in dshxd, so browsers cannot connect to it.' : bridgeError,
      code: code ? { value: code.value, expiresAt: new Date(code.expiresAt).toISOString() } : null,
      ...bridge.state(),
    }
  }

  async function handle(request) {
    const url = new URL(request.url)
    if (request.method === 'GET') {
      if (url.searchParams.get('file') === 'extension') {
        return new Response(zipFolder(EXTENSION_DIR, 'skiddph-browser'), {
          status: 200,
          headers: { 'content-type': 'application/zip', 'content-disposition': 'attachment; filename="skiddph-browser.zip"', 'cache-control': 'no-store' },
        })
      }
      return json(200, state())
    }
    if (!request.headers.get('content-type')?.startsWith('application/json')) return json(415, { error: 'Send JSON.' })
    let body
    try { body = await request.json() } catch { return json(400, { error: 'Send a JSON object.' }) }
    if (body?.action === 'code') {
      if (!socketPath) return json(409, { error: state().reason })
      store.newCode()
      return json(200, state())
    }
    if (body?.action === 'revoke' && typeof body.id === 'string') {
      store.revoke(body.id)
      bridge.drop(body.id)
      return json(200, state())
    }
    return json(400, { error: 'action must be "code" or "revoke".' })
  }

  ctx.inject(['connection'], (scoped) => {
    scoped.effect(() => scoped.connection.fetch.register({ path: ROUTE, methods: ['GET', 'POST'], requestBody: 'buffered', fetch: handle }), 'dsh-browser: route')
  })
}
