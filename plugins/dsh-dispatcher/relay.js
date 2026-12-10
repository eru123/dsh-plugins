import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { formatSessionReferenceMention } from '@deepseek-ai/dsh-session-reference'

function bounded(text, limit) {
  return text.length <= limit ? text : `${text.slice(0, limit - 1)}…`
}

function textOf(content) {
  return content.filter(block => block.type === 'text').map(block => block.text).join('\n').trim()
}

/** Host-lifetime registry. Admission, turn claim, and delivery are distinct boundaries. */
export function createTaskRelay(ctx) {
  const targets = new Map() // target id -> request id -> task
  let disposed = false
  ctx.effect(() => () => {
    disposed = true
    targets.clear()
  })

  function forget(task) {
    const group = targets.get(task.targetId)
    if (!group || !group.delete(task.requestId)) return
    if (!group.size) targets.delete(task.targetId)
  }

  async function deliver(task) {
    if (disposed || !task.accepted || !task.outcome || task.delivering) return
    task.delivering = true
    try {
      let title = '(untitled)', label = task.targetId
      try {
        const snapshot = await ctx.sessionQuery.readTitle(task.targetId)
        if (snapshot?.title) title = label = bounded(snapshot.title, 120)
      } catch { /* The id and task label still identify an untitled/unavailable session. */ }
      // Only existing and new sessions pass through the relay; ghosts report via the subagent path.
      // The notice is not user-sourced, so the Host leaves this mention unexpanded for the model.
      const mention = formatSessionReferenceMention({ sessionId: task.targetId, label })
      if (disposed) return
      let agent = ctx.agents.get(task.dispatcherId)
      if (!agent) {
        const resolved = await ctx.sessionController.resolveAgent(task.dispatcherId)
        if ('error' in resolved) throw resolved.error
        agent = resolved.agent
      }
      if (disposed) return
      const text = `Dispatched task update: ${task.outcome}\nSummarize this result for the user. This is a notice, not a new task to dispatch.\nTarget: ${title} (${task.targetId})\nMention (copy verbatim when you name this session): ${mention}\nTask: ${task.label}\nLast assistant reply: ${task.reply || '(no assistant text)'}`
      agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'dispatcher-relay' } }))
      // followup appended the input. A checkpoint failure does not undo that append;
      // replaying the followup would wake the Dispatcher a second time.
      forget(task)
      try {
        if (await ctx.sessions.flush(agent.session) === false) {
          ctx.logger.warn(`Dispatcher relay: queued notice for ${task.requestId}, but no durability listener participated`)
        }
      } catch (error) {
        ctx.logger.warn(`Dispatcher relay: queued notice for ${task.requestId}, but flushing failed: ${error}`)
      }
    } catch (error) {
      ctx.logger.warn(`Dispatcher relay: could not deliver ${task.requestId} to ${task.dispatcherId}; retaining notice: ${error}`)
    } finally {
      task.delivering = false
    }
  }

  function taskFor(agent, message) {
    if (message.source.kind !== 'user') return undefined
    return targets.get(agent.id)?.get(message.source.rpcId)
  }

  // DSH claims each queued message before pre-step admission. A blocked or failed
  // step can close a turn without ever recording a user/message on the surface.
  ctx.on('agent/inbox/claimed', ({ agent, message, turn }) => {
    const task = taskFor(agent, message)
    if (task && task.turn === undefined && !task.outcome) task.turn = turn
  })
  ctx.on('agent/inbox/discarded', ({ agent, message }) => {
    const task = taskFor(agent, message)
    if (!task || task.turn !== undefined || task.outcome) return
    task.outcome = 'discarded before starting'
    void deliver(task)
  })
  ctx.on('session/event', (session, { type, data }) => {
    if (type !== 'turn/end' && type !== 'assistant/message') return
    const group = targets.get(session.id)
    if (!group) return
    for (const task of group.values()) {
      if (task.turn === undefined || task.turn !== data.turn || task.outcome) continue
      if (type === 'assistant/message') {
        // A later tool-only or interrupted message is not a successful final
        // answer. Never substitute text from an earlier step for that message.
        const text = textOf(data.message.content)
        task.reply = text && `${data.interrupted ? '(interrupted) ' : ''}${bounded(text, 2000)}`
      } else {
        task.outcome = data.reason.kind
        void deliver(task)
      }
    }
  })
  // Retry undelivered notices when their originating Dispatcher comes back online.
  ctx.on('agent/created', ({ agent }) => {
    for (const group of targets.values()) {
      for (const task of group.values()) {
        if (task.dispatcherId === agent.id && task.outcome) void deliver(task)
      }
    }
  })

  return {
    async promptTask(dispatcherId, request, signal) {
      const { sessionId: targetId, requestId } = request
      const group = targets.get(targetId) ?? new Map()
      if (group.has(requestId)) throw new Error(`Dispatcher request already tracked: ${requestId}`)
      const label = bounded(textOf(request.content).replace(/\s+/g, ' '), 160)
      const task = { targetId, requestId, dispatcherId, label, accepted: false }
      targets.set(targetId, group)
      group.set(requestId, task)
      try {
        const ack = await ctx.sessionController.prompt(request, signal)
        task.accepted = true
        void deliver(task) // A fast turn can finish before prompt() returns its receipt.
        return ack
      } catch (error) {
        forget(task)
        throw error
      }
    },
  }
}
