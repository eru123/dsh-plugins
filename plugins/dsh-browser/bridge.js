/**
 * The bridge between the Host and paired Chrome extensions.
 *
 * It is a small HTTP server on a Unix socket. In dshxd, the proxy forwards /__browser/ to it,
 * ahead of Basic Auth, because the extension cannot send that login. Every request except pair
 * and hello must carry a paired token.
 *
 * The extension long-polls for commands (GET /poll answers at once when one is queued, or after
 * POLL_MS with none) and posts each result back (POST /result). Long-polling works through any
 * HTTPS proxy. A browser counts as connected while it polled within ONLINE_MS.
 *
 *   POST /__browser/pair    { code, name }            -> { id, token }
 *   GET  /__browser/hello                             -> { ok, product }
 *   GET  /__browser/poll                              -> { commands: [{ id, type, args }] }
 *   POST /__browser/result  { id, ok, value | error }
 *   POST /__browser/status  { stopped, paused, tabs }
 */
import http from 'node:http'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, rmSync, statSync, chmodSync } from 'node:fs'
import { dirname } from 'node:path'

export const POLL_MS = 25_000
export const ONLINE_MS = 45_000
const MAX_BODY = 32 * 1024 * 1024

/** A failure the agent should read as an instruction, not a bug. */
export class BrowserUnavailable extends Error {
  constructor(message, code) {
    super(message)
    this.name = 'BrowserUnavailable'
    this.code = code
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('body too large'), { status: 413 }))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (chunks.length === 0) return resolve({})
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(Object.assign(new Error('send JSON'), { status: 400 }))
      }
    })
    req.on('error', reject)
  })
}

function reply(res, status, body) {
  if (res.writableEnded || res.destroyed) return
  const text = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(text) })
  res.end(text)
}

export function createBridge({ store, log, now = () => Date.now(), pollMs = POLL_MS, onlineMs = ONLINE_MS, product = 'SKIDDPH Harness' }) {
  // Connected browsers by paired id.
  const browsers = new Map()
  const listeners = new Set()
  const changed = () => { for (const listener of listeners) listener() }

  function connection(id) {
    let entry = browsers.get(id)
    if (!entry) {
      entry = { id, lastSeen: 0, waiting: null, waitTimer: null, queue: [], pending: new Map(), status: { stopped: false, paused: false, tabs: [] } }
      browsers.set(id, entry)
    }
    return entry
  }

  function flush(entry) {
    if (!entry.waiting || entry.queue.length === 0) return
    const res = entry.waiting
    entry.waiting = null
    clearTimeout(entry.waitTimer)
    reply(res, 200, { commands: entry.queue.splice(0) })
  }

  function failPending(entry, error) {
    for (const [, waiter] of entry.pending) {
      clearTimeout(waiter.timer)
      waiter.reject(error)
    }
    entry.pending.clear()
    entry.queue = []
  }

  const online = (entry) => now() - entry.lastSeen < onlineMs

  /** Ends a revoked browser's connection at once. */
  function drop(id) {
    const entry = browsers.get(id)
    if (!entry) return
    if (entry.waiting) reply(entry.waiting, 401, { error: 'This browser was unpaired.' })
    failPending(entry, new BrowserUnavailable('The browser was unpaired.', 'unpaired'))
    browsers.delete(id)
    changed()
  }

  /** The browser that commands go to: the one seen most recently. */
  function current() {
    let best = null
    for (const entry of browsers.values()) {
      if (!online(entry) || !store.list().some((b) => b.id === entry.id)) continue
      if (!best || entry.lastSeen > best.lastSeen) best = entry
    }
    return best
  }

  /**
   * Sends one command to the current browser. Resolves to its value; rejects with
   * BrowserUnavailable when no browser is connected, the user stopped control, or it timed out.
   */
  function send(type, args = {}, { timeoutMs = 60_000, signal } = {}) {
    const entry = current()
    if (!entry) {
      return Promise.reject(new BrowserUnavailable('No browser is connected. Ask the user to open Chrome with the SKIDDPH Browser extension paired to this Harness (sidebar, Browser).', 'offline'))
    }
    if (entry.status.stopped) {
      return Promise.reject(new BrowserUnavailable('The user stopped browser control. Do not use the browser again unless the user asks.', 'stopped'))
    }
    const id = randomUUID()
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        entry.pending.delete(id)
        entry.queue = entry.queue.filter((command) => command.id !== id)
        reject(new BrowserUnavailable(`The browser did not answer within ${Math.round(timeoutMs / 1000)} seconds.`, 'timeout'))
      }, timeoutMs)
      entry.pending.set(id, { resolve, reject, timer })
      signal?.addEventListener('abort', () => {
        const waiter = entry.pending.get(id)
        if (!waiter) return
        clearTimeout(waiter.timer)
        entry.pending.delete(id)
        entry.queue = entry.queue.filter((command) => command.id !== id)
        reject(signal.reason ?? new Error('aborted'))
      }, { once: true })
      entry.queue.push({ id, type, args })
      flush(entry)
    })
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://bridge.invalid')
    const path = url.pathname.replace(/^\/__browser/, '') || '/'
    const endpoint = `${req.method} ${path}`
    if (endpoint === 'GET /hello') return reply(res, 200, { ok: true, product })
    if (endpoint === 'POST /pair') {
      const body = await readBody(req)
      const paired = store.pair(body.code, body.name)
      if (!paired) return reply(res, 401, { error: 'That code is wrong or expired. Make a new one in the Harness: sidebar, Browser.' })
      log?.info?.(`dsh-browser: paired ${body.name || 'a browser'}`)
      changed()
      return reply(res, 200, { ...paired, product })
    }

    const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '')
    const browser = store.browserFor(token)
    if (!browser) return reply(res, 401, { error: 'This browser is not paired with this Harness.' })
    const entry = connection(browser.id)
    const wasOnline = online(entry)
    entry.lastSeen = now()
    if (!wasOnline) changed()

    if (endpoint === 'GET /poll') {
      if (entry.waiting) reply(entry.waiting, 200, { commands: [] })
      clearTimeout(entry.waitTimer)
      entry.waiting = res
      entry.waitTimer = setTimeout(() => {
        if (entry.waiting === res) {
          entry.waiting = null
          entry.lastSeen = now()
          reply(res, 200, { commands: [] })
        }
      }, pollMs)
      res.on('close', () => { if (entry.waiting === res) { entry.waiting = null; clearTimeout(entry.waitTimer) } })
      return flush(entry)
    }
    if (endpoint === 'POST /result') {
      const body = await readBody(req)
      const waiter = entry.pending.get(body.id)
      if (waiter) {
        entry.pending.delete(body.id)
        clearTimeout(waiter.timer)
        if (body.ok) waiter.resolve(body.value ?? {})
        else waiter.reject(body.code === 'stopped' || body.code === 'denied' || body.code === 'blocked'
          ? new BrowserUnavailable(String(body.error || 'Refused by the browser.'), body.code)
          : new Error(String(body.error || 'The browser could not do that.')))
      }
      return reply(res, 200, { ok: true })
    }
    if (endpoint === 'POST /status') {
      const body = await readBody(req)
      const stopped = Boolean(body.stopped)
      entry.status = { stopped, paused: Boolean(body.paused), tabs: Array.isArray(body.tabs) ? body.tabs.slice(0, 50) : [], recording: Boolean(body.recording) }
      if (stopped) failPending(entry, new BrowserUnavailable('The user stopped browser control. Do not use the browser again unless the user asks.', 'stopped'))
      changed()
      return reply(res, 200, { ok: true })
    }
    return reply(res, 404, { error: 'unknown endpoint' })
  }

  /** Listens on a Unix socket. Resolves to a closer. */
  function listen(socketPath) {
    mkdirSync(dirname(socketPath), { recursive: true })
    if (existsSync(socketPath) && statSync(socketPath).isSocket()) rmSync(socketPath)
    const server = http.createServer((req, res) => {
      handle(req, res).catch((error) => reply(res, error.status ?? 500, { error: error.message }))
    })
    server.requestTimeout = 0
    return new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(socketPath, () => {
        try { chmodSync(socketPath, 0o600) } catch { /* best effort */ }
        resolve(() => new Promise((done) => {
          for (const entry of browsers.values()) {
            if (entry.waiting) reply(entry.waiting, 503, { error: 'The Harness is restarting.' })
            failPending(entry, new BrowserUnavailable('The Harness is restarting.', 'offline'))
          }
          server.closeAllConnections?.()
          server.close(() => done())
        }))
      })
    })
  }

  /** What the Browser page shows. */
  function state() {
    const live = current()
    return {
      browsers: store.list().map((b) => {
        const entry = browsers.get(b.id)
        return {
          ...b,
          online: Boolean(entry && online(entry)),
          lastSeen: entry?.lastSeen ? new Date(entry.lastSeen).toISOString() : null,
          active: live?.id === b.id,
          status: entry?.status ?? null,
        }
      }),
    }
  }

  return { handle, listen, send, drop, state, current, onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn) } }
}
