/**
 * @local/dsh-usage — Host half.
 *
 * Serves one read-only JSON report at `/dsh-usage/report`: provider-reported
 * token usage across every session stored on this Host — live, cold, archived,
 * and subagent sessions alike — plus a durable ledger that keeps the totals of
 * sessions whose logs later disappear (reported as "deleted").
 *
 * The fold mirrors @deepseek-ai/dsh-token-meter's `tokenUsage` projection:
 *  - an `assistant/message` contributes `data.usage`; an `assistant/attempt`
 *    contributes the last `usage` chunk of its embedded stream;
 *  - a later sample for the same (turn, step) replaces the earlier one, so a
 *    streaming attempt and its final message count once;
 *  - `llm/retry-started` closes that slot, so a retried attempt is billed again;
 *  - a fork's inherited prefix (seq < inheritedEventCount) belongs to its source.
 * It depends on no Harness package at runtime: only the `webServer` and
 * `sessionQuery` services.
 */

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

export const name = 'dsh-usage'
export const inject = ['webServer', 'sessionQuery']

/** Absolute path of the report route (exact match, GET and HEAD only). */
const ROUTE_PATH = '/dsh-usage/report'
/** Bump when the ledger's entry shape changes; older files are discarded. */
const LEDGER_VERSION = 1
/** A cached report is reused for this long before the logs are rescanned. */
const CACHE_MS = 3_000

const BUCKET_KEYS = ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens']

const emptyBuckets = () => ({
  inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0,
})

const nonNegative = (value) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0)

/** The last raw `usage` chunk of one compact Assistant stream, scanning backwards. */
function lastStreamUsage(stream) {
  if (!Array.isArray(stream)) return undefined
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index]
    if (record !== null && typeof record === 'object' && record.type === 'chunk'
      && record.chunk !== null && typeof record.chunk === 'object' && record.chunk.type === 'usage') {
      return record.chunk.usage
    }
  }
  return undefined
}

/** `provider/model` of the latest `request/header` before a billed attempt, when logged. */
function routeOf(header) {
  const config = header?.config
  if (config === null || typeof config !== 'object') return null
  const { provider, model } = config
  return typeof provider === 'string' && typeof model === 'string' ? `${provider}/${model}` : null
}

/**
 * Tokens one billed attempt processed: prompt traffic plus output. Reasoning
 * tokens are a subset of output (the token meter rejects `reasoning > output`),
 * so they are reported as a breakdown and never added again here.
 */
const totalOf = (buckets) => buckets.inputTokens + buckets.outputTokens
  + buckets.cacheReadTokens + buckets.cacheWriteTokens

/**
 * Fold one raw session log into usage totals.
 * @param events - contiguous raw events of one session, in seq order.
 * @param ownedFrom - number of fork-inherited events; earlier seqs belong to the source session.
 * @returns totals, per-route buckets, billed request count, and the last owned event time.
 */
export function foldSessionUsage(events, ownedFrom = 0) {
  const totals = { ...emptyBuckets(), requests: 0 }
  const byModel = new Map()
  let last = null
  let route = null
  let lastEventTime = 0
  const routeBuckets = (key) => {
    let buckets = byModel.get(key)
    if (buckets === undefined) {
      buckets = { ...emptyBuckets(), requests: 0 }
      byModel.set(key, buckets)
    }
    return buckets
  }
  for (const event of events) {
    if (event === null || typeof event !== 'object') continue
    const seq = typeof event.seq === 'number' ? event.seq : 0
    if (typeof event.time === 'number' && event.time > lastEventTime) lastEventTime = event.time
    if (event.type === 'request/header') {
      route = routeOf(event.data?.header)
      continue
    }
    if (seq < ownedFrom) continue
    const data = event.data ?? {}
    if (event.type === 'llm/retry-started') {
      if (last !== null && last.turn === data.turn && last.step === data.step) last = null
      continue
    }
    if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') continue
    const sample = event.type === 'assistant/message' ? data.usage : lastStreamUsage(data.stream)
    if (sample === null || typeof sample !== 'object') continue
    const buckets = {
      inputTokens: nonNegative(sample.inputTokens),
      outputTokens: nonNegative(sample.outputTokens),
      cacheReadTokens: nonNegative(sample.cacheReadTokens),
      cacheWriteTokens: nonNegative(sample.cacheWriteTokens),
      reasoningTokens: nonNegative(sample.reasoningTokens),
    }
    const previous = last !== null && last.turn === data.turn && last.step === data.step ? last : null
    const target = routeBuckets(previous?.route ?? route ?? 'unknown')
    if (previous === null) {
      totals.requests += 1
      target.requests += 1
    } else {
      for (const key of BUCKET_KEYS) totals[key] -= previous.buckets[key]
      for (const key of BUCKET_KEYS) target[key] -= previous.buckets[key]
    }
    for (const key of BUCKET_KEYS) totals[key] += buckets[key]
    for (const key of BUCKET_KEYS) target[key] += buckets[key]
    last = { turn: data.turn, step: data.step, buckets, route: previous?.route ?? route ?? 'unknown' }
  }
  return { totals, byModel, lastEventTime }
}

function emptyLedger() {
  return { version: LEDGER_VERSION, sessions: {} }
}

async function readLedger(path, logger) {
  let text
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    if (error?.code !== 'ENOENT') logger?.warn(`dsh-usage: ledger read failed at ${path}`, error)
    return emptyLedger()
  }
  try {
    const parsed = JSON.parse(text)
    if (parsed?.version === LEDGER_VERSION && parsed.sessions !== null && typeof parsed.sessions === 'object') return parsed
  } catch (error) {
    logger?.warn(`dsh-usage: ledger is not valid JSON at ${path}; rebuilding`, error)
  }
  return emptyLedger()
}

async function writeLedger(path, ledger) {
  await mkdir(dirname(path), { recursive: true })
  const temporary = `${path}.${process.pid}.tmp`
  await writeFile(temporary, JSON.stringify(ledger))
  await rename(temporary, path)
}

/** Same precedence as `dshHomePath`: a non-blank `$DSH_HOME`, else `~/.dsh`. */
function ledgerPath() {
  const configured = (process.env.DSH_HOME ?? '').trim()
  const home = configured === '' ? join(homedir(), '.dsh') : resolve(configured)
  return join(home, 'storages', 'dsh-usage-ledger.json')
}

/**
 * Scan every stored session and merge the results into the ledger.
 * @param ctx - plugin context with `sessionQuery`; `workspaceRegistry` is optional.
 * @param ledger - ledger to update in place.
 * @returns the report payload.
 */
export async function buildReport(ctx, ledger) {
  const records = await ctx.sessionQuery.listSessions()
  const archivedIds = new Set(ctx.get('workspaceRegistry')?.archivedSessionIds ?? [])
  const titles = new Map()
  if (records.length > 0) {
    try {
      const observations = await ctx.sessionQuery.readTitleSnapshots(records.map((record) => record.header.id))
      for (const observation of observations) {
        if (observation.status === 'fulfilled' && observation.value.title !== undefined) {
          titles.set(observation.value.session.id, observation.value.title.title)
        }
      }
    } catch (error) {
      ctx.logger.warn('dsh-usage: title fold failed; sessions keep their previous titles', error)
    }
  }
  const present = new Set()
  const unreadable = []
  for (const record of records) {
    const { header } = record
    present.add(header.id)
    let snapshot
    try {
      snapshot = await ctx.sessionQuery.readSession(header.id)
    } catch (error) {
      unreadable.push(header.id)
      ctx.logger.warn(`dsh-usage: session ${header.id} is unreadable; keeping its previous ledger row`, error)
      continue
    }
    const ownedFrom = typeof snapshot.inheritedEventCount === 'number' ? snapshot.inheritedEventCount : 0
    const { totals, byModel, lastEventTime } = foldSessionUsage(snapshot.events, ownedFrom)
    const previous = ledger.sessions[header.id]
    ledger.sessions[header.id] = {
      title: titles.get(header.id) ?? previous?.title ?? '',
      cwd: typeof header.cwd === 'string' ? header.cwd : previous?.cwd ?? null,
      createdAt: typeof header.createdAt === 'number' ? header.createdAt : previous?.createdAt ?? 0,
      subagent: header.origin === 'subagent' || header.parentSession !== undefined,
      archived: archivedIds.has(header.id),
      deleted: false,
      lastEventTime: lastEventTime || previous?.lastEventTime || 0,
      requests: totals.requests,
      ...totals,
      byModel: Object.fromEntries([...byModel].map(([route, buckets]) => [route, { ...buckets }])),
    }
  }
  // Sessions the ledger remembers but the Host no longer stores keep their last
  // totals and surface as deleted; a restored log refreshes its row above.
  for (const [id, entry] of Object.entries(ledger.sessions)) {
    if (!present.has(id)) entry.deleted = true
  }

  const overall = { ...emptyBuckets(), requests: 0 }
  const models = new Map()
  let archived = 0
  let deleted = 0
  let subagents = 0
  const sessions = []
  for (const [id, entry] of Object.entries(ledger.sessions)) {
    if (entry.deleted) deleted += 1
    if (entry.archived && !entry.deleted) archived += 1
    if (entry.subagent) subagents += 1
    overall.requests += entry.requests
    for (const key of BUCKET_KEYS) overall[key] += entry[key] ?? 0
    for (const [route, buckets] of Object.entries(entry.byModel ?? {})) {
      const target = models.get(route) ?? { ...emptyBuckets(), requests: 0 }
      target.requests += buckets.requests ?? 0
      for (const key of BUCKET_KEYS) target[key] += buckets[key] ?? 0
      models.set(route, target)
    }
    const { byModel: _byModel, ...row } = entry
    sessions.push({ id, ...row, totalTokens: totalOf(entry) })
  }
  sessions.sort((left, right) => right.totalTokens - left.totalTokens || right.lastEventTime - left.lastEventTime)
  return {
    generatedAt: Date.now(),
    totals: { ...overall, totalTokens: totalOf(overall) },
    counts: { sessions: sessions.length, archived, deleted, subagents },
    byModel: [...models].map(([route, buckets]) => ({ route, ...buckets, totalTokens: totalOf(buckets) }))
      .sort((left, right) => right.totalTokens - left.totalTokens),
    sessions,
    unreadable,
  }
}

/**
 * Register the report route and seed the ledger with one initial scan.
 * @param ctx - plugin context.
 */
export function apply(ctx) {
  const path = ledgerPath()
  let cached = null
  let inflight = null

  const refresh = () => {
    if (cached !== null && Date.now() - cached.at < CACHE_MS) return Promise.resolve(cached.report)
    if (inflight !== null) return inflight
    inflight = (async () => {
      const ledger = await readLedger(path, ctx.logger)
      const report = await buildReport(ctx, ledger)
      await writeLedger(path, ledger)
      cached = { at: Date.now(), report }
      return report
    })()
    inflight.catch(() => {}).finally(() => { inflight = null })
    return inflight
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: ROUTE_PATH,
    resource: async (request) => {
      // Same-origin reads only: the report carries session titles and the route
      // has no Host authentication of its own (loopback compositions only).
      // The resource URL uses a placeholder origin; the client's authority is
      // only in the `host` header.
      const site = request.headers.get('sec-fetch-site')
      const origin = request.headers.get('origin')
      const host = request.headers.get('host')
      let crossOrigin = false
      if (origin !== null) {
        try {
          crossOrigin = host === null || new URL(origin).host !== host
        } catch {
          crossOrigin = true
        }
      }
      if (site === 'cross-site' || crossOrigin) {
        return new Response(JSON.stringify({ error: 'Forbidden' }), {
          status: 403, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        })
      }
      try {
        const report = await refresh()
        return new Response(JSON.stringify(report), {
          status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        })
      } catch (error) {
        ctx.logger.warn('dsh-usage: report failed', error)
        return new Response(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }), {
          status: 500, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        })
      }
    },
  }))

  // Seed the ledger now so sessions deleted before the dialog first opens are
  // still remembered. Failures only log; the route retries on its next request.
  refresh().catch((error) => { ctx.logger.warn('dsh-usage: initial scan failed', error) })
}
