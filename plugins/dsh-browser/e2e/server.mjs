// A stand-in Harness for the extension test (run by drive.py): the bridge over HTTP at /__browser/, test pages,
// and /agent/<tool> to run the real tools with a fake agent context.
import http from 'node:http'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore } from '../store.js'
import { createBridge } from '../bridge.js'
import { browserTools } from '../tools.js'

const dir = mkdtempSync(join(tmpdir(), 'dshb-'))
const store = createStore(join(dir, 'browsers.json'))
const bridge = createBridge({ store, log: console, pollMs: 8000 })
// The real chain: the bridge on a Unix socket, behind dshxd's proxy with Basic Auth on.
if (process.env.DSHXD_APP) {
  const socketPath = join(dir, 'browser.sock')
  await bridge.listen(socketPath)
  const { createProxyServer } = await import(`${process.env.DSHXD_APP}/lib/proxy.js`)
  const { loadConfig } = await import(`${process.env.DSHXD_APP}/lib/config.js`)
  const config = loadConfig({ PROXY_USERNAME: 'admin', PROXY_PASSWORD: 'secret' })
  const upstream = { forwardRequest: (req, res) => { res.writeHead(200); res.end('dsh') }, forwardUpgrade: () => {} }
  const { server: front } = createProxyServer({ config, upstream, token: null, browserSocket: socketPath })
  front.listen(4891, '127.0.0.1', () => console.log('dshxd proxy on 4891'))
}
const saved = []
const ctx = {
  get(name) {
    if (name === 'llm') return { resolveModelInfo: async () => ({ inputModalities: ['text', 'image'] }) }
    if (name === 'attachments') return { saveImage: async ({ data, mediaType, name }) => { saved.push({ bytes: data.length, mediaType }); return { attachmentId: `att-${saved.length}`, mediaType, bytes: data.length, width: 1, height: 1, name } } }
    if (name === 'workingDirectory') return { ensure: async () => join(dir, 'cwd') }
    return undefined
  },
}
const tools = Object.fromEntries(browserTools(ctx, bridge).map((t) => [t.name, t]))
const exec = () => ({ agent: { session: { requestHeader: () => ({ config: { provider: 'p', model: 'm' } }) }, options: {} }, signal: new AbortController().signal })

const PAGES = {
  '/one.html': `<!doctype html><title>Page one</title><body style="font:16px sans-serif;margin:40px">
    <h1>Deploy docs #214</h1><p id="out">Nothing clicked yet.</p>
    <button onclick="document.getElementById('out').textContent='Build log opened'">Open build log</button>
    <a href="/two.html">Go to page two</a>
    <form onsubmit="event.preventDefault();document.getElementById('out').textContent='Searched for '+this.q.value">
      <input name="q" placeholder="Search runs"> <input type="password" name="pw" placeholder="Password"> <button>Search</button>
    </form>
    <div style="height:2000px"></div><p>Bottom of page one</p></body>`,
  '/two.html': `<!doctype html><title>Page two</title><body style="font:16px sans-serif;margin:40px"><h1>Second page</h1><a href="http://localhost:PORT/elsewhere.html">Leave for another site</a></body>`,
  '/elsewhere.html': `<!doctype html><title>Elsewhere</title><h1>Another site</h1>`,
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  if (url.pathname.startsWith('/__browser/')) console.log(new Date().toISOString().slice(11,23), req.method, url.pathname)
  if (url.pathname.startsWith('/__browser/')) return bridge.handle(req, res).catch((e) => { res.writeHead(e.status ?? 500); res.end(e.message) })
  if (url.pathname === '/code') { const c = store.newCode(); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(c)) }
  if (url.pathname === '/state') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ...bridge.state(), saved })) }
  if (url.pathname.startsWith('/agent/')) {
    const name = url.pathname.slice(7)
    let body = ''
    for await (const chunk of req) body += chunk
    try {
      const value = await tools[name].execute(JSON.parse(body || '{}'), exec())
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ ok: true, summary: value.summary, image: Boolean(value.image), path: value.path ?? null }))
    } catch (error) {
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ ok: false, error: error.message, code: error.code ?? null }))
    }
  }
  const page = PAGES[url.pathname]
  if (page) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(page.replace('PORT', server.address().port)) }
  res.writeHead(404); res.end('no')
})
server.listen(Number(process.env.PORT || 4890), '127.0.0.1', () => console.log('listening', server.address().port))
