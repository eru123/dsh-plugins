import { test } from 'node:test'
import assert from 'node:assert/strict'
import { foldSessionUsage, summarize, sinceOf, buildReport } from './index.js'

const HOUR = 3_600_000
const T0 = Date.UTC(2026, 11, 10, 9, 15)

const header = (time, model = 'glm-5.4') => ({ type: 'request/header', time, data: { header: { config: { provider: 'openllm-dev', model } } } })
const message = (time, turn, step, usage, seq) => ({ type: 'assistant/message', time, seq, data: { turn, step, usage } })
const usage = (inputTokens, outputTokens, cacheReadTokens = 0, cacheWriteTokens = 0) => ({ inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens })

test('fold files each billed request under the hour it started in', () => {
  const events = [
    header(T0),
    message(T0, 1, 1, usage(100, 10, 1000)),
    header(T0 + 2 * HOUR),
    message(T0 + 2 * HOUR, 2, 1, usage(50, 5)),
  ]
  const { totals, byHour } = foldSessionUsage(events)
  assert.equal(totals.requests, 2)
  assert.equal(totals.inputTokens, 150)
  const first = byHour.get(Math.floor(T0 / HOUR)).get('openllm-dev/glm-5.4')
  const later = byHour.get(Math.floor((T0 + 2 * HOUR) / HOUR)).get('openllm-dev/glm-5.4')
  assert.deepEqual([first.requests, first.inputTokens, first.cacheReadTokens], [1, 100, 1000])
  assert.deepEqual([later.requests, later.inputTokens], [1, 50])
})

test('a later sample for the same step replaces the earlier one in its original hour', () => {
  const events = [
    header(T0),
    message(T0, 1, 1, usage(100, 1)),
    message(T0 + HOUR, 1, 1, usage(100, 40)),
  ]
  const { totals, byHour } = foldSessionUsage(events)
  assert.equal(totals.requests, 1)
  assert.equal(totals.outputTokens, 40)
  assert.equal(byHour.size, 1)
  assert.equal(byHour.get(Math.floor(T0 / HOUR)).get('openllm-dev/glm-5.4').outputTokens, 40)
})

test('a retry bills the step again', () => {
  const events = [
    header(T0),
    message(T0, 1, 1, usage(100, 1)),
    { type: 'llm/retry-started', time: T0 + 1, data: { turn: 1, step: 1 } },
    message(T0 + 2, 1, 1, usage(100, 20)),
  ]
  const { totals } = foldSessionUsage(events)
  assert.equal(totals.requests, 2)
  assert.equal(totals.inputTokens, 200)
})

function ctxWith(sessions) {
  return {
    logger: { warn() {} },
    get: () => undefined,
    sessionQuery: {
      listSessions: async () => sessions.map(({ id }) => ({ header: { id, createdAt: T0 } })),
      readTitleSnapshots: async () => sessions.map(({ id, title }) => ({ status: 'fulfilled', value: { session: { id }, title: { title } } })),
      readSession: async (id) => ({ events: sessions.find((session) => session.id === id).events }),
    },
  }
}

test('ranged reports count only usage from the hour containing since', async () => {
  const ledger = { version: 2, sessions: {} }
  const ctx = ctxWith([
    { id: 'old', title: 'Old', events: [header(T0 - 48 * HOUR), message(T0 - 48 * HOUR, 1, 1, usage(500, 50))] },
    { id: 'mixed', title: 'Mixed', events: [header(T0 - 48 * HOUR), message(T0 - 48 * HOUR, 1, 1, usage(10, 1)), header(T0), message(T0, 2, 1, usage(20, 2, 200))] },
  ])
  const all = await buildReport(ctx, ledger)
  assert.equal(all.range.since, null)
  assert.equal(all.totals.requests, 3)
  assert.equal(all.counts.sessions, 2)

  const today = summarize(ledger, { since: T0 - 10 * 60_000 })
  assert.equal(today.range.since, T0 - 10 * 60_000)
  assert.equal(today.totals.requests, 1)
  assert.equal(today.totals.totalTokens, 222)
  assert.deepEqual(today.sessions.map((row) => row.id), ['mixed'])
  assert.deepEqual(today.sessions[0].models, ['openllm-dev/glm-5.4'])
  assert.equal(today.byModel[0].requests, 1)
  assert.equal(today.counts.sessions, 1)
})

test('version 1 ledger rows stay in all time and are counted as untracked in ranges', () => {
  const ledger = {
    version: 2,
    sessions: {
      legacy: { title: 'Legacy', deleted: true, requests: 4, inputTokens: 40, outputTokens: 4, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0, byModel: { 'a/b': { requests: 4, inputTokens: 40, outputTokens: 4, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0 } } },
    },
  }
  const all = summarize(ledger)
  assert.equal(all.totals.requests, 4)
  assert.equal(all.counts.deleted, 1)
  assert.deepEqual(all.sessions[0].models, ['a/b'])
  assert.equal('byModel' in all.sessions[0], false)
  const ranged = summarize(ledger, { since: T0 })
  assert.equal(ranged.totals.requests, 0)
  assert.equal(ranged.range.untracked, 1)
})

test('since is read from the query string and rejects junk', () => {
  assert.equal(sinceOf('http://placeholder/dsh-usage/report?since=1700000000000'), 1700000000000)
  assert.equal(sinceOf('/dsh-usage/report'), null)
  assert.equal(sinceOf('/dsh-usage/report?since=abc'), null)
  assert.equal(sinceOf('/dsh-usage/report?since=-5'), null)
  assert.equal(sinceOf('/dsh-usage/report?since='), null)
})
