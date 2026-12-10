// Run with: node plugins/dsh-dispatcher/smoke-test.mjs
import assert from 'node:assert/strict'
import { setImmediate as drain } from 'node:timers/promises'
import test from 'node:test'
import { formatSessionReferenceMention, parseSessionReferenceText } from '@deepseek-ai/dsh-session-reference'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createTaskRelay } from './relay.js'
import { checkRule, planRepo } from './rules.js'
import { apply, sanitizeBrief } from './tools.js'

const blocks = text => [{ type: 'text', text }]
const taskFor = target => ({ target, task: `Check ${target} work`, ...(target === 'existing' ? { session_id: 'target' } : {}) })

// Model host services only: tool registration, request ids, claim tracking, summary
// extraction, delivery and the guard all come from the shipping plugin.
function host() {
  const listeners = new Map(), tools = new Map(), agents = new Map(), titles = new Map()
  const prompts = [], notices = [], warnings = [], resolutions = [], ghosts = [], flushes = []
  function emit(name, ...args) {
    for (const fn of listeners.get(name) ?? []) fn(...args)
  }
  function makeAgent(id, title) {
    const events = []
    const agent = { id, session: { id, events, eventsNewestFirst: () => events.toReversed() },
      followup(message) { notices.push({ id, message }) } }
    agents.set(id, agent)
    titles.set(id, title)
    return agent
  }
  const origin = makeAgent('dispatcher', 'Dispatcher'), target = makeAgent('target', 'Existing project')
  const ctx = {
    on(name, fn) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); return () => listeners.get(name).delete(fn) },
    effect(fn) { return fn() },
    logger: { warn: (...args) => warnings.push(args) },
    tools: { register(tool) { assert.ok(!tools.has(tool.name)); tools.set(tool.name, tool); return () => tools.delete(tool.name) } },
    agents, sessions: { async flush(session) { flushes.push(session.id) } },
    workspaceRegistry: { archivedSessionIds: [] },
    sessionQuery: {
      async listSessions() { return [{ header: { id: target.id, cwd: '/tmp' } }] },
      async readTitle(id) { return { title: titles.get(id) } },
      async observeSession(id) { return { events: [...agents.get(id).session.events], [Symbol.dispose]() {} } },
    },
    sessionController: {
      async create() { return { sessionId: makeAgent(`new-${agents.size}`, '').id } },
      async prompt(request) { prompts.push(request); return { accepted: true } },
      async resolveAgent(id) { resolutions.push(id); return agents.has(id) ? { agent: agents.get(id) } : { error: 'unavailable' } },
    },
    sessionTitle: { async rename(session, title) { titles.set(session.id, title) } },
    subagents: { async startActivation(options) {
      const ghost = { options, disposed: false }; ghosts.push(ghost)
      return { childId: 'ghost-1', name: 'ghost', result: Promise.resolve(), dispose() { ghost.disposed = true } }
    } },
  }
  ctx.dispatcher = { ...createTaskRelay(ctx), defaultCwd: () => '/tmp' }
  apply(ctx)
  const dispatch = args => tools.get('dispatch_task').execute(args, { agent: origin, signal: new AbortController().signal })
  function event(agent, type, data) {
    const session = agent.session
    const e = { seq: session.events.length + 1, time: Date.now(), type, data }
    session.events.push(e); emit('session/event', session, e)
  }
  function start(agent, turn, request) {
    event(agent, 'turn/start', { turn })
    if (!request) return
    const message = { role: 'user', content: request.content, source: { kind: 'user', rpcId: request.requestId } }
    emit('agent/inbox/claimed', { agent, message, turn })
    event(agent, 'user/message', message)
  }
  const reply = (agent, text, interrupted = false) => {
    const { turn } = agent.session.events.findLast(e => e.type === 'turn/start').data
    event(agent, 'assistant/message', { turn, step: 1, interrupted, message: { role: 'assistant', content: blocks(text) } })
  }
  const end = (agent, turn, kind = 'completed') => event(agent, 'turn/end', { turn, reason: { kind } })
  const idle = agent => emit('agent/status', { agent, status: 'idle' })
  return { ctx, emit, event, agents, origin, target, dispatch, prompts, notices, warnings, resolutions, ghosts, flushes, start, reply, end, idle }
}
const textOf = notice => notice.message.content.map(b => b.text).join('\n')

for (const kind of ['existing', 'new']) test(`${kind}: bounded result delivered once to originating Dispatcher`, async () => {
  const h = host()
  const task = 'Audit release ' + 'x'.repeat(5000) + 'TASK_TAIL'
  const result = await h.dispatch({ ...taskFor(kind), task, title: 'Release checklist' })
  const a = h.agents.get(result.session_id), [request] = h.prompts
  assert.equal(request.sessionId, a.id)
  h.start(a, 1); h.reply(a, 'Unrelated turn'); h.end(a, 1); h.idle(a)
  await drain(); assert.equal(h.notices.length, 0)
  h.start(a, 2, request); h.reply(a, 'Intermediate draft'); h.reply(a, 'Published: ' + 'y'.repeat(8000) + 'REPLY_TAIL')
  h.end(a, 2); h.idle(a); h.idle(a)
  await drain()
  assert.equal(h.notices.length, 1)
  const [notice] = h.notices, text = textOf(notice)
  assert.equal(notice.id, h.origin.id); assert.equal(notice.message.source.kind, 'dispatcher-relay')
  for (const expected of [a.id, result.title, 'Audit release', 'Published:']) assert.ok(text.includes(expected), `notice missing ${expected}`)
  assert.doesNotMatch(text, /TASK_TAIL|REPLY_TAIL|Unrelated turn|Intermediate draft|Interrupted draft/)
  // The notice hands the model the target's mention, so the reply can name it as a chip.
  const [ref] = parseSessionReferenceText(text.match(/^Mention[^:]*: (.+)$/m)[1]).references
  assert.deepEqual(ref, { sessionId: a.id, label: result.title }); assert.equal(result.mention, formatSessionReferenceMention(ref))
  assert.ok(text.length < 5000); assert.deepEqual(h.flushes, [h.origin.id])
  h.start(a, 3); h.reply(a, 'Later work'); h.end(a, 3); h.idle(a)
  await drain(); assert.equal(h.notices.length, 1)
})

test('fast target can start and finish inside prompt(); rejected prompts leave no registration', async () => {
  const h = host()
  let request
  h.ctx.sessionController.prompt = async r => { request = r; throw new Error('queue closed') }
  await assert.rejects(h.dispatch(taskFor('existing')), /queue closed/)
  const complete = (r, turn) => { h.start(h.target, turn, r); h.reply(h.target, 'Final result'); h.end(h.target, turn); h.idle(h.target) }
  complete(request, 1); await drain(); assert.equal(h.notices.length, 0)
  h.ctx.sessionController.prompt = async r => { complete(r, 2); return { accepted: true } }
  await h.dispatch(taskFor('existing')); await drain(); assert.equal(h.notices.length, 1)
})

test('two queued dispatches to one target retain their own result and status', async () => {
  const h = host(), a = h.target
  await Promise.all(['first assignment', 'second assignment'].map(task => h.dispatch({ ...taskFor('existing'), task })))
  assert.notEqual(h.prompts[0].requestId, h.prompts[1].requestId)
  for (const [i, request] of h.prompts.entries()) {
    h.start(a, i + 1, request); h.reply(a, i ? 'Partial result' : 'First result', Boolean(i)); h.end(a, i + 1, i ? 'aborted' : 'completed')
  }
  h.idle(a); await drain()
  assert.equal(h.notices.length, 2)
  const first = h.notices.find(n => textOf(n).includes(h.prompts[0].content[0].text))
  const second = h.notices.find(n => textOf(n).includes(h.prompts[1].content[0].text))
  assert.ok(first && second); assert.notEqual(first, second)
  assert.match(textOf(first), /First result/); assert.doesNotMatch(textOf(second), /First result/); assert.match(textOf(second), /abort|cancel/i); assert.match(textOf(second), /interrupted.*Partial result/i)
})

test('a discarded queued task reports to its cold origin and is not resent on a flush failure', async () => {
  const h = host()
  await h.dispatch(taskFor('existing'))
  h.agents.delete(h.origin.id)
  const resumed = { ...h.origin, followup(message) { h.notices.push({ id: 'resumed', message }) } }
  h.ctx.sessionController.resolveAgent = async id => { assert.equal(id, h.origin.id); return { agent: resumed } }
  h.ctx.sessions.flush = async () => { throw new Error('checkpoint unavailable') }
  const request = h.prompts[0]
  const message = { role: 'user', content: request.content, source: { kind: 'user', rpcId: request.requestId } }
  h.emit('agent/inbox/discarded', { agent: h.target, message }); await drain()
  h.emit('agent/created', { agent: resumed }); await drain()
  assert.equal(h.notices.length, 1); assert.equal(h.notices[0].id, 'resumed')
  assert.match(textOf(h.notices[0]), /discard/i); assert.ok(h.warnings.length)
})

test('unavailable origin is resolved, failed delivery retained until activation', async () => {
  const h = host(), a = h.target
  await h.dispatch(taskFor('existing')); h.agents.delete(h.origin.id)
  h.start(a, 1, h.prompts[0]); h.reply(a, 'Waiting result'); h.end(a, 1); h.idle(a); await drain()
  assert.ok(h.resolutions.includes(h.origin.id)); assert.ok(h.warnings.length); assert.equal(h.notices.length, 0)
  h.agents.set(h.origin.id, h.origin); h.emit('agent/created', { agent: h.origin }); await drain()
  assert.equal(h.notices.length, 1); assert.match(textOf(h.notices[0]), /Waiting result/)
})

test('relay notice cannot dispatch; a subsequent human prompt can still use native ghost delivery', async () => {
  const h = host(), a = h.origin
  h.start(a, 1); h.event(a, 'user/message', { role: 'user', source: { kind: 'dispatcher-relay' }, content: blocks('Previous task completed') })
  h.event(a, 'user/message', { role: 'user', source: { kind: 'system-reminder' }, content: blocks('Context update') })
  for (const target of ['existing', 'new', 'ghost']) await assert.rejects(h.dispatch(taskFor(target)), /instead of dispatching/)
  assert.equal(h.prompts.length, 0); assert.equal(h.ghosts.length, 0); assert.equal(h.agents.size, 2)
  h.end(a, 1); h.start(a, 2); h.event(a, 'user/message', { role: 'user', source: { kind: 'user' }, content: blocks('Do another task') })
  const result = await h.dispatch(taskFor('ghost')); await drain()
  assert.equal(result.child_id, 'ghost-1'); assert.equal(h.ghosts[0].options.delivery, 'parent'); assert.ok(h.ghosts[0].disposed)
  assert.equal(h.prompts.length, 0); assert.equal(h.notices.length, 0)
})

test('brief mentions that would fail the receiving step are sent as plain text', async () => {
  const mention = (id, label) => formatSessionReferenceMention({ sessionId: id, label })
  const known = new Set(['a', 'b', 'c', 'd', 'target'])
  const brief = ['a', 'b', 'a', 'c', 'd'].map(id => mention(id, `Session ${id}`)).join(' ')
    + ` ${mention('target', 'Own [x]')} ${mention('ghost-z', 'Gone')} @[Bad](dsh-session:!!) [plan](/skills/plan/SKILL.md)`
  const out = sanitizeBrief(brief, { targetId: 'target', known })
  const kept = parseSessionReferenceText(out.text).references.map(r => r.sessionId)
  assert.deepEqual(kept, ['a', 'b', 'a', 'c'])
  assert.deepEqual(out.dropped.map(d => d.reason), ['limit', 'target', 'unknown', 'malformed'])
  assert.match(out.text, /Session d Own \[x\] Gone Bad \[plan\]\(\/skills\/plan\/SKILL\.md\)$/)

  const h = host()
  const result = await h.dispatch({ ...taskFor('existing'), task: `Continue with ${mention('target', 'Existing project')} in mind` })
  assert.equal(h.prompts[0].content[0].text, 'Continue with Existing project in mind')
  assert.deepEqual(result.brief_changes, [{ label: 'Existing project', reason: 'target' }]); assert.match(result.note, /plain text/)
  await h.dispatch({ ...taskFor('ghost'), task: `Review ${mention('target', 'Existing project')}` })
  assert.equal(h.ghosts[0].options.prompt[0].text, `Review ${mention('target', 'Existing project')}`)
})

test('repository sessions start in the clone and join the rule\'s workspace', async t => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-dispatch-ws-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const h = host()
  const rules = [checkRule({ match: 'payshield', path: `${root}/payshield/{repo}`, workspace: 'shared' })]
  h.ctx.dispatcher.planRepo = (repo, overrides) => planRepo(repo, { rules, root, ...overrides })
  const workspaces = [], creates = []
  Object.assign(h.ctx.workspaceRegistry, {
    async resolveByPath(path) { return workspaces.find(w => w.path === path) },
    async create(path) {
      const ws = { id: `ws-${workspaces.length + 1}`, path, title: path.split('/').at(-1), sessionIds: [], async attachSession(id) { this.sessionIds.push(id) } }
      workspaces.push(ws); return ws
    },
  })
  const create = h.ctx.sessionController.create
  h.ctx.sessionController.create = async request => { creates.push(request); return create(request) }

  await assert.rejects(h.dispatch({ target: 'new', task: 'Fix rate limits', repo: 'payshield/api' }), /not cloned/)
  for (const repo of ['api', 'web']) mkdirSync(join(root, 'payshield', repo, '.git'), { recursive: true })
  const first = await h.dispatch({ target: 'new', task: 'Fix rate limits', repo: 'payshield/api' })
  const second = await h.dispatch({ target: 'new', task: 'Update footer', repo: 'payshield/web' })
  assert.equal(workspaces.length, 1, 'one shared workspace, reused')
  assert.deepEqual(workspaces[0].sessionIds, [first.session_id, second.session_id])
  assert.deepEqual(creates.map(c => c.cwd), [join(root, 'payshield/api'), join(root, 'payshield/web')])
  assert.equal(first.workspace.path, join(root, 'payshield')); assert.equal(first.workspace.created, true); assert.equal(second.workspace.created, false)

  // Default rule: the repository folder is the workspace, so the session starts at its root.
  mkdirSync(join(root, 'eru123', 'prui', '.git'), { recursive: true })
  const own = await h.dispatch({ target: 'new', task: 'Refactor button', repo: 'eru123/prui' })
  assert.equal(own.workspace.path, join(root, 'eru123/prui'))
  assert.deepEqual(creates.at(-1), { workspaceId: own.workspace.id })
  const ghost = await h.dispatch({ target: 'ghost', task: 'Run tests', repo: 'eru123/prui' })
  assert.equal(h.ghosts.at(-1).options.cwd, join(root, 'eru123/prui')); assert.equal(ghost.target, 'ghost')
})
