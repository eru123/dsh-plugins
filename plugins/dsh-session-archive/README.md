# @local/dsh-session-archive

Gives the agent in every conversation a `session_archive` tool. It archives or unarchives a conversation through the Host's workspace registry (`ctx.workspaceRegistry`), the same service the sidebar uses.

## The tool

`session_archive` takes these parameters:

| Parameter | Meaning |
|---|---|
| `action` | `archive` or `unarchive`. |
| `sessionId` | Optional. The target conversation. Omit it to act on the current conversation. |
| `stopActivity` | Optional, default `false`. See "Running work". |

The result is compact JSON: `{ action, sessionId, status }`. The status is `archived`, `unarchived`, `already-archived`, `already-unarchived`, or `scheduled`.

Archive hides the conversation from the sidebar's default list, blocks new model steps in it, and clears its pin. Unarchive restores it to its previous place. The registry checks that a session exists before it archives, but not before it unarchives, so an unknown id also returns `already-unarchived`.

## Running work

A session with running work (a turn, a job, a subagent, a schedule) is refused by default. The failure names that work and tells the model to call again with `stopActivity: true` to stop the work and archive. This matches the sidebar, where the refusal opens the "stop and archive" confirmation. The parameter description asks the model to check with the user first.

## Archive of the current conversation

The tool cannot archive its own conversation at once. Stopping the session's work cancels the turn that runs the tool call, and the tool pipeline then replaces the result with "tool call aborted". So the tool returns `scheduled` at once. When the Agent next reports `agent/status` `idle`, the plugin calls `archiveSession(id, { stopActivity: true })`. By then the turn has committed its results, and only leftover jobs, subagents, and schedules are stopped. If that late archive fails, the plugin logs a warning and the model is not told.

An `unarchive` call for that conversation in the same turn cancels the pending archive. The plugin forgets pending ids when it unloads.

A delegated subagent is not a conversation. When a subagent omits `sessionId`, the tool acts on the root conversation. That archive waits for the root conversation's turn to end.

## Files

- `index.js`: the tool and the idle handler.
- `cordis.patch.yml`: inserts the root-level row `session-archive`.
- `locale/en.json`, `icon.svg`: Plugin Manager metadata.
- `node_modules`: a symlink to the installation's `node_modules` (see the repo README).

## Test

1. Ask the agent to archive another conversation by id. The tool returns `archived`, and the sidebar's default list no longer shows it.
2. Ask again. The tool returns `already-archived`.
3. Archive a session that runs a turn, without `stopActivity`. The call fails with `SESSION_ARCHIVE_ACTIVE` and names the work.
4. Ask the agent to archive the current conversation. The tool returns `scheduled`, and the conversation is archived when the turn ends.
