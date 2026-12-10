// Runs the real list_sessions / read_session tool code against a mocked ctx, and checks that the
// `mention` they return parses back to the same session id and title through the Host parser.
// Run: node plugins/dsh-dispatcher/smoke-list-mention.mjs
import assert from 'node:assert/strict'
import { parseSessionReferenceText } from '@deepseek-ai/dsh-session-reference'

const ID = 'session-7263f2cb-03c5-4649-9481-380ce63f7fcc'
const TITLE = 'Create GitHub SSH Keys'
const snapshot = { byId: { [ID]: { id: ID, title: TITLE, cwd: '/root', updatedAt: Date.now() } }, ids: [ID] }
const ctx = {
  dispatcher: { routes: () => [], defaultCwd: () => '/root/.dsh/apps', promptTask: async () => ({}) },
  workspaceRegistry: { archivedSessionIds: new Set() },
  agents: { get: () => undefined },
  sessionQuery: {
    listSessions: async () => [{ header: { id: ID, origin: 'user', createdAt: 1, cwd: '/root' } }],
    readTitleSnapshots: async () => [{ status: 'fulfilled', value: { title: { title: TITLE } } }],
    readTitle: async () => ({ title: TITLE }),
    observeSession: () => ({ header: { cwd: '/root' }, events: [], [Symbol.dispose]() {} }),
  },
}
const registered = []
const tools = { register: (tool) => { registered.push(tool); return () => {} } }
// tools.js is a Cordis plugin: apply(ctx) registers the tools inside ctx.effect(() => {...}), and the
// effect body runs at once. The mock runs it and keeps the disposer.
let dispose = () => {}
const pluginCtx = { ...ctx, tools, effect: (run) => { dispose = run() ?? (() => {}) } }
const mod = await import('./tools.js')
mod.apply(pluginCtx)
const byName = Object.fromEntries(registered.map(t => [t.name, t]))
assert.ok(byName.list_sessions, 'list_sessions registered')
assert.ok(byName.read_session, 'read_session registered')
const exec = { signal: new AbortController().signal, agent: { id: 'session-dispatcher' } }
const listed = await byName.list_sessions.execute({}, exec)
assert.equal(listed.sessions[0].session_id, ID)
const parsedList = parseSessionReferenceText(listed.sessions[0].mention).references[0]
assert.equal(parsedList.sessionId, ID); assert.equal(parsedList.label, TITLE)
const read = await byName.read_session.execute({ session_id: ID }, exec)
const parsedRead = parseSessionReferenceText(read.mention).references[0]
assert.equal(read.title, TITLE)
assert.equal(parsedRead.sessionId, ID); assert.equal(parsedRead.label, TITLE)
console.log('LIST/READ MENTION SMOKE PASSED:', JSON.stringify({ list: listed.sessions[0].mention.slice(0, 50) + '…', read: read.mention.slice(0, 50) + '…' }))
