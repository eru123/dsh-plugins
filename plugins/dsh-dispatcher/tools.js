/**
 * @local/dsh-dispatcher/tools: Host tool plugin mounted inside the `dispatcher` preset.
 *
 * Three model-facing tools:
 *   list_sessions: the roster of existing sessions worth dispatching to,
 *   read_session: a bounded read of one session's conversation (to judge context fit),
 *   dispatch_task: route a self-contained brief to an existing session, a new session,
 *                    or a ghost (sub-agent) that reports back and is disposed.
 *
 * Model routing: an explicit provider/model pair wins, then the configured task mode
 * (ctx.dispatcher.modeRoute), then the receiving session's default. Routes are preflighted
 * through ctx.llm before anything is created or queued.
 */
import { randomUUID } from 'node:crypto'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { HarnessError } from '@deepseek-ai/dsh-llm'
import { formatSessionReferenceMention } from '@deepseek-ai/dsh-session-reference'
import { MODES } from './index.js'

// The ready-made mention string the model copies verbatim. The Host's own formatter builds it, so
// the encoding always matches what the transcript chip and the Host parser expect.
const titleText = (title) => (typeof title === 'string' ? title : title?.title) ?? ''
const mentionOf = (sessionId, title) => formatSessionReferenceMention({ sessionId, label: titleText(title).trim() || sessionId })

export const name = 'tool-dispatch'
export const inject = ['tools', 'dispatcher', 'sessionController', 'sessionQuery', 'subagents', 'agents', 'llm', 'workspaceRegistry', 'sessionTitle', 'sessions']

const TARGETS = ['existing', 'new', 'ghost']

function textOf(message) {
  return (message?.content ?? []).filter(block => block.type === 'text').map(block => block.text).join('\n')
}

function truncate(text, max) {
  return text.length <= max ? text : `${text.slice(0, max)}\n…[truncated]`
}

function oneLine(text, max) {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`
}

const JSON_OUTPUT = {
  schema: { type: 'object', additionalProperties: true },
  render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
}

// Check trusted message provenance, not quoted text. Runtime context and tool
// results can follow the notice before the model attempts a dispatch.
async function isRelayTurn(ctx, sessionId, signal) {
  const observation = await ctx.sessionQuery.observeSession(sessionId, { signal })
  try {
    for (let i = observation.events.length - 1; i >= 0; i--) {
      const event = observation.events[i]
      if (event.type === 'turn/start') break
      if (event.type !== 'user/message') continue
      if (event.data.source.kind === 'dispatcher-relay') return true
      if (event.data.source.kind === 'user') return false
    }
    return false
  } finally {
    observation[Symbol.dispose]()
  }
}

/** Resolve the route for one dispatch: explicit pair > configured mode > none. */
async function resolveRoute(ctx, args) {
  if (args.provider !== undefined || args.model !== undefined) {
    if (args.provider === undefined || args.model === undefined) {
      throw new HarnessError('provider and model must be given together.', 'dispatcher/route')
    }
    return { route: { provider: args.provider, model: args.model, ...(args.reasoning_effort ? { reasoningEffort: args.reasoning_effort } : {}) }, note: undefined }
  }
  if (args.mode !== undefined) {
    const route = ctx.dispatcher.modeRoute(args.mode)
    if (route === undefined) {
      return { route: undefined, note: `Mode "${args.mode}" has no model configured in Settings, so the receiving session keeps its default model.` }
    }
    return { route, note: undefined }
  }
  return { route: undefined, note: undefined }
}

export function apply(ctx) {
  // ctx.effect(execute, label?): the callback comes FIRST. (Passing the label first throws
  // "runner.execute.call is not a function", which marks the whole preset broken.)
  ctx.effect(() => {
    const unregister = []

    unregister.push(ctx.tools.register(defineTool({
      name: 'list_sessions',
      description: 'List the user\'s existing chat sessions that can receive a dispatched task. Excludes subagent children, '
        + 'sessions that were never used, archived sessions, and the Dispatcher itself. Newest first. Call this before choosing '
        + 'target="existing" in dispatch_task, then confirm the fit with read_session. Each entry carries a ready-made '
        + 'mention string: copy it verbatim into your reply whenever you name that session, so it renders as an '
        + 'interactive chip. Never type a mention by hand.',
      parameters: {
        limit: { type: 'number', description: 'Maximum sessions to return (default 30, max 100).' },
      },
      output: JSON_OUTPUT,
      async execute(args, exec) {
        const self = exec.agent?.id
        const archived = new Set(ctx.workspaceRegistry.archivedSessionIds)
        const records = await ctx.sessionQuery.listSessions(exec.signal)
        const candidates = records
          .filter(record => record.header.id !== self && record.header.origin !== 'subagent' && !archived.has(record.header.id))
          .sort((a, b) => b.header.createdAt - a.header.createdAt)
        const limit = Math.min(Math.max(Math.trunc(args.limit ?? 30), 1), 100)
        // Resolve titles before slicing: a session without a title was never prompted and must
        // not consume the limit. Bounded so a very large history stays cheap.
        const titled = candidates.slice(0, Math.max(limit * 4, 100))
        const titles = await ctx.sessionQuery.readTitleSnapshots(titled.map(record => record.header.id), exec.signal)
        const sessions = []
        for (const [index, record] of titled.entries()) {
          if (sessions.length >= limit) break
          const result = titles[index]
          const title = result?.status === 'fulfilled' ? result.value.title?.title : undefined
          if (title === undefined) continue
          const live = ctx.agents.get(record.header.id)
          sessions.push({
            session_id: record.header.id,
            title,
            mention: mentionOf(record.header.id, title),
            cwd: record.header.cwd ?? null,
            preset: record.header.agentPreset ?? null,
            created: new Date(record.header.createdAt).toISOString(),
            live: live !== undefined,
          })
        }
        return { sessions, count: sessions.length, configured_modes: ctx.dispatcher.routes().map(route => route.id) }
      },
    })))

    unregister.push(ctx.tools.register(defineTool({
      name: 'read_session',
      description: 'Read one session\'s recent conversation: the latest user prompts and the last assistant reply, '
        + 'bounded in length. Use it to decide whether that session already holds context worth continuing for a task. '
        + 'The result carries a ready-made mention string for that session: copy it verbatim whenever you name it.',
      parameters: {
        session_id: { type: 'string', required: true, description: 'Session id from list_sessions.' },
        max_messages: { type: 'number', description: 'How many recent user prompts to return (default 6, max 30).' },
      },
      output: JSON_OUTPUT,
      async execute(args, exec) {
        const observation = await ctx.sessionQuery.observeSession(args.session_id, { signal: exec.signal })
        try {
          const users = []
          const assistants = []
          for (const event of observation.events) {
            if (event.type === 'user/message') {
              const text = textOf(event.data)
              if (text.trim() !== '') users.push({ seq: event.seq, source: event.data.source?.kind ?? 'user', text })
            } else if (event.type === 'assistant/message' && event.data.interrupted !== true) {
              const text = textOf(event.data.message)
              if (text.trim() !== '') assistants.push({ seq: event.seq, text })
            }
          }
          const max = Math.min(Math.max(Math.trunc(args.max_messages ?? 6), 1), 30)
          const titleSnapshot = await ctx.sessionQuery.readTitle(args.session_id, exec.signal)
          const title = titleSnapshot?.title?.title ?? null
          const last = assistants.at(-1)
          return {
            session_id: args.session_id,
            title,
            mention: mentionOf(args.session_id, title),
            cwd: observation.header.cwd ?? null,
            counts: { user_messages: users.length, assistant_messages: assistants.length, events: observation.events.length },
            recent_user_prompts: users.slice(-max).map(entry => ({ seq: entry.seq, source: entry.source, text: truncate(entry.text, 1200) })),
            last_assistant_reply: last === undefined ? null : truncate(last.text, 2000),
          }
        } finally {
          observation[Symbol.dispose]()
        }
      },
    })))

    unregister.push(ctx.tools.register(defineTool({
      name: 'dispatch_task',
      description: 'Hand a self-contained task brief to another session. target="existing" queues it into a session from '
        + 'list_sessions (it must already hold relevant context); target="new" creates a titled session for work the user will '
        + 'likely continue; target="ghost" runs it like a sub-agent that reports back here and is disposed (one-off tasks). '
        + 'Existing and new sessions also report back here when their dispatched turn ends. The brief must stand alone: goal, context and decisions from this conversation, constraints, expected deliverable.',
      parameters: {
        target: { type: 'string', required: true, enum: TARGETS, description: 'Where the task runs: existing, new, or ghost.' },
        task: { type: 'string', required: true, description: 'The complete, self-contained brief for the receiving session.' },
        session_id: { type: 'string', description: 'Required for target="existing": the session id from list_sessions.' },
        title: { type: 'string', description: 'Short title for target="new" (also used as the ghost\'s label). Defaults to the task\'s first words.' },
        mode: { type: 'string', enum: [...MODES], description: 'Configured task mode whose provider/model the task should run on. Omit to keep the session default.' },
        provider: { type: 'string', description: 'Explicit provider id; overrides mode. Must be given with model.' },
        model: { type: 'string', description: 'Explicit model id; overrides mode. Must be given with provider.' },
        reasoning_effort: { type: 'string', description: 'Optional reasoning effort for the explicit provider/model pair.' },
        cwd: { type: 'string', description: 'Working directory for target="new" or "ghost". Defaults to the Dispatcher\'s configured default working directory (Settings, Dispatcher tab). Pick an explicit cwd when the task belongs to a specific project.' },
        agent_preset: { type: 'string', description: 'Agent preset id for target="new" or "ghost". Defaults to the deployment default (new) or the parent preset (ghost).' },
      },
      output: JSON_OUTPUT,
      async execute(args, exec) {
        const agent = exec.agent
        if (agent === undefined) throw new HarnessError('dispatch_task needs a live Dispatcher agent.', 'dispatcher/no-agent')
        if (await isRelayTurn(ctx, agent.id, exec.signal)) {
          throw new HarnessError('Report this completion to the user instead of dispatching another task.', 'dispatcher/relay')
        }
        const task = args.task?.trim() ?? ''
        if (task === '') throw new HarnessError('task must not be empty.', 'dispatcher/task')
        const { route, note } = await resolveRoute(ctx, args)
        if (route !== undefined) await ctx.llm.resolveCallConfig(route, exec.signal)
        const content = [{ type: 'text', text: task }]
        const mode = args.mode ?? null
        // Tasks default to the configured working directory, not the Dispatcher session's own cwd:
        // the setting can change after the session was created, and the header cwd is immutable.
        const baseCwd = args.cwd ?? ctx.dispatcher.defaultCwd()

        if (args.target === 'ghost') {
          const activation = await ctx.subagents.startActivation({
            provider: 'spawn',
            label: oneLine(args.title ?? task, 60),
            prompt: content,
            parent: agent,
            signal: exec.signal,
            delivery: 'parent',
            cwd: baseCwd,
            ...(args.agent_preset === undefined ? {} : { agentPreset: args.agent_preset }),
            ...(route === undefined ? {} : { agentOptions: route }),
          })
          // Dispose once the ghost has settled and its notice reached this conversation.
          void activation.result.then(() => activation.dispose(), () => activation.dispose())
          return {
            target: 'ghost',
            name: activation.name,
            child_id: activation.childId,
            mode,
            route: route ?? null,
            note: note ?? 'The ghost reports its result back to this conversation when it finishes and is then disposed; it never appears in the session list.',
          }
        }

        if (args.target === 'existing') {
          if (args.session_id === undefined) throw new HarnessError('target="existing" requires session_id.', 'dispatcher/target')
          if (args.session_id === agent.id) throw new HarnessError('The Dispatcher cannot dispatch to its own session.', 'dispatcher/self')
          if (ctx.workspaceRegistry.archivedSessionIds.includes(args.session_id)) {
            throw new HarnessError('That session is archived; unarchive it before dispatching into it.', 'dispatcher/archived')
          }
          const header = (await ctx.sessionQuery.listSessions(exec.signal)).find(record => record.header.id === args.session_id)?.header
          if (header === undefined) throw new HarnessError(`No session "${args.session_id}" exists.`, 'dispatcher/not-found')
          if (header.origin === 'subagent') throw new HarnessError('That session is a subagent child; dispatch to its parent instead.', 'dispatcher/subagent')
          const resolved = await ctx.sessionController.resolveAgent(args.session_id)
          if (!('agent' in resolved)) throw new HarnessError(`Could not activate session "${args.session_id}": ${JSON.stringify(resolved.error)}`, 'dispatcher/activate')
          const title = await ctx.sessionQuery.readTitle(args.session_id, exec.signal)
          if (route !== undefined) resolved.agent.model.select(route)
          await ctx.dispatcher.promptTask(agent.id, {
            requestId: `dispatch-${randomUUID()}`,
            sessionId: args.session_id,
            mode: 'queue',
            content,
          }, exec.signal)
          return {
            target: 'existing',
            session_id: args.session_id,
            title: title?.title ?? null,
            mention: mentionOf(args.session_id, title?.title),
            cwd: header.cwd ?? null,
            mode,
            route: route ?? null,
            note: note ?? 'The task is queued into that session; it starts when the session is next idle. Name the session with the mention string.',
          }
        }

        if (args.target === 'new') {
          const created = await ctx.sessionController.create({
            cwd: baseCwd,
            ...(args.agent_preset === undefined ? {} : { agentPreset: args.agent_preset }),
          })
          const resolved = await ctx.sessionController.resolveAgent(created.sessionId)
          if (!('agent' in resolved)) throw new HarnessError(`Session created but could not be activated: ${JSON.stringify(resolved.error)}`, 'dispatcher/activate')
          if (route !== undefined) resolved.agent.model.select(route)
          const title = oneLine(args.title ?? task, 80)
          await ctx.sessionTitle.rename(resolved.agent.session, title)
          await ctx.dispatcher.promptTask(agent.id, {
            requestId: `dispatch-${randomUUID()}`,
            sessionId: created.sessionId,
            mode: 'queue',
            content,
          }, exec.signal)
          return {
            target: 'new',
            session_id: created.sessionId,
            title,
            mention: mentionOf(created.sessionId, title),
            cwd: baseCwd,
            preset: created.agentPreset ?? null,
            mode,
            route: route ?? null,
            note: note ?? 'The new session appears in the sidebar and starts working immediately. Name the session with the mention string.',
          }
        }

        throw new HarnessError(`Unknown target "${args.target}".`, 'dispatcher/target')
      },
    })))

    return () => { for (const dispose of unregister.splice(0)) dispose() }
  })
}
