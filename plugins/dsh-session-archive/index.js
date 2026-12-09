/**
 * @local/dsh-session-archive: Host half.
 *
 * Registers one global agent tool, `session_archive`, over `ctx.workspaceRegistry`,
 * so the agent in a conversation can archive or restore a conversation the way the
 * sidebar does. The registry keeps its own rules: an archive of a session with running
 * work is refused, unless the call asks to stop that work.
 *
 * The current conversation is the one case the registry cannot serve from inside a tool call.
 * Stopping the session's work cancels the turn that runs the call, and the tool pipeline
 * then replaces the result with "tool call aborted". So the tool only records the request,
 * answers `scheduled`, and the archive runs with `stopActivity: true` when the Agent next
 * reports `idle`. By then the turn has committed its results, and only leftover work
 * (jobs, subagents, schedules) remains to stop.
 *
 * A delegated subagent does not count as a conversation: "the current conversation" resolves
 * to the root session the subagent works for, never to its own hidden child session.
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import { errorChain, HarnessError } from '@deepseek-ai/dsh-llm'
import { WorkspaceActiveSessionError, WorkspaceUnknownSessionError } from '@deepseek-ai/dsh-workspace'

export const name = 'tool-session-archive'
export const inject = ['tools', 'workspaceRegistry', 'sessions']

const ACTIONS = ['archive', 'unarchive']
const STATUSES = ['archived', 'unarchived', 'already-archived', 'already-unarchived', 'scheduled']

const DESCRIPTION =
  'Archive or unarchive a conversation, as the sidebar\'s archive action does. '
  + 'Use it when the user asks to archive, hide, restore, or bring back a conversation. '
  + 'The result is a short JSON status.'

const ACTION_DESCRIPTION =
  'archive hides the conversation from the sidebar\'s default list, blocks new model steps in it, and clears its pin. '
  + 'unarchive restores an archived conversation to its previous place.'

const SESSION_ID_DESCRIPTION =
  'Session id of the target conversation. Omit to act on the current conversation. '
  + 'An archive of the current conversation returns status "scheduled" and applies when its turn ends.'

const STOP_ACTIVITY_DESCRIPTION =
  'Default false: when the target has running work (a turn, jobs, subagents, schedules), the call fails and lists that work. '
  + 'True stops the work and archives. Ask the user before you set it. '
  + 'Not needed for the current conversation: its archive always stops the work left in it.'

const OUTPUT = {
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      action: { type: 'string', enum: ACTIONS, required: true },
      sessionId: { type: 'string', required: true },
      status: { type: 'string', enum: STATUSES, required: true },
    },
  },
  render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
}

const outcome = (action, sessionId, status) => ({ action, sessionId, status })

/** One activity family as the model reads it, for example `job [build, test]`. */
function describeActivity({ kind, items }) {
  const names = (items ?? []).map(item => item.label || item.id)
  return names.length === 0 ? kind : `${kind} [${names.join(', ')}]`
}

/** Turn a registry refusal into a failure that tells the model its next step. */
function archiveFailure(error, sessionId) {
  if (error instanceof WorkspaceUnknownSessionError) {
    return new HarnessError(
      `No session "${sessionId}" exists. Check the id, or omit sessionId to act on the current conversation.`,
      'SESSION_ARCHIVE_UNKNOWN_SESSION',
      { cause: error },
    )
  }
  if (error instanceof WorkspaceActiveSessionError) {
    const activity = error.activity.map(describeActivity).join(', ')
    return new HarnessError(
      `Session "${sessionId}" has running work (${activity}), so it was not archived. `
      + 'Wait for it to finish, or call again with stopActivity: true to stop it and archive.',
      'SESSION_ARCHIVE_ACTIVE',
      { cause: error },
    )
  }
  return error
}

/** The conversation a caller belongs to: a subagent child walks up to its root ancestor. */
function conversationOf(ctx, agent) {
  let header = agent.session.header
  const visited = new Set()
  while (header.origin === 'subagent' && header.parentSession !== undefined && !visited.has(header.id)) {
    visited.add(header.id)
    const parent = ctx.sessions.get(header.parentSession)
    if (parent === undefined) break
    header = parent.header
  }
  return header.id
}

export function apply(ctx) {
  // Conversations whose own archive waits for their turn to end. The idle handler removes
  // the id before it archives, so a repeated idle signal cannot archive twice.
  const deferred = new Set()

  const archiveWhenIdle = async (sessionId) => {
    try {
      await ctx.workspaceRegistry.archiveSession(sessionId, { stopActivity: true })
    } catch (error) {
      ctx.logger.warn(`session-archive: deferred archive of "${sessionId}" failed: ${errorChain(error)}`)
    }
  }

  ctx.effect(() => ctx.on('agent/status', ({ agent, status }) => {
    if (status === 'idle' && deferred.delete(agent.id)) void archiveWhenIdle(agent.id)
  }, { global: true }), 'session-archive: idle archive')

  ctx.effect(() => ctx.tools.register(defineTool({
    name: 'session_archive',
    description: DESCRIPTION,
    parameters: {
      action: { type: 'string', required: true, enum: ACTIONS, description: ACTION_DESCRIPTION },
      sessionId: { type: 'string', description: SESSION_ID_DESCRIPTION },
      stopActivity: { type: 'boolean', description: STOP_ACTIVITY_DESCRIPTION },
    },
    output: OUTPUT,
    async execute(args, exec) {
      const self = exec.agent === undefined ? undefined : conversationOf(ctx, exec.agent)
      if (args.sessionId === undefined && self === undefined) {
        throw new HarnessError('session_archive has no current conversation here. Pass sessionId.', 'SESSION_ARCHIVE_NO_SESSION')
      }
      const sessionId = args.sessionId ?? self
      const registry = ctx.workspaceRegistry
      const archived = registry.archivedSessionIds.includes(sessionId)

      if (args.action === 'unarchive') {
        // The last call decides: an archive still waiting for this turn to end is dropped.
        deferred.delete(sessionId)
        if (!archived) return outcome('unarchive', sessionId, 'already-unarchived')
        await registry.unarchiveSession(sessionId)
        return outcome('unarchive', sessionId, 'unarchived')
      }

      if (archived) return outcome('archive', sessionId, 'already-archived')
      if (sessionId === self) {
        deferred.add(sessionId)
        return outcome('archive', sessionId, 'scheduled')
      }
      try {
        await registry.archiveSession(sessionId, args.stopActivity === true ? { stopActivity: true } : {})
      } catch (error) {
        throw archiveFailure(error, sessionId)
      }
      return outcome('archive', sessionId, 'archived')
    },
    presentCall: (args) => ({
      card: 'generic',
      title: args.action === 'archive' ? 'Archive conversation' : 'Unarchive conversation',
      kind: 'move',
      rawInput: args.sessionId ?? 'current conversation',
    }),
  })))
}
