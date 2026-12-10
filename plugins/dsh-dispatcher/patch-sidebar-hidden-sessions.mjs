// Patch DSH's sidebar so a session can be hidden from the workspace list through a small
// registry: `globalThis.__dshHiddenSessions` (a Set of session ids). The Dispatcher puts its own
// conversation there so only the sidebar launcher shows. Core has no "hidden" flag for ordinary
// sessions (only subagent children, blank-not-current, and archived are hidden).
//
// Also drops a workspace group whose every session is hidden this way, so the Dispatcher's
// working-directory workspace does not linger as an empty header; a workspace that gains a visible
// session (a dispatched task) renders again. Idempotent; keeps a `.orig` backup; re-run after a
// DSH upgrade.
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs'

const target = '/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-workspace/lib/client.js'

const edits = [
  {
    why: 'visibility filter: hide sessions named by the registry',
    // Only the function's opening is matched: what follows it changes between releases (0.2.3
    // also hides `side` sessions there), and the registry check goes first either way.
    from: 'function sessionVisible(session,current,archived,archivedFilter){',
    to:   'function sessionVisible(session,current,archived,archivedFilter){if(globalThis.__dshHiddenSessions!==undefined&&globalThis.__dshHiddenSessions.has(session.id))return false;',
  },
  {
    why: 'drop a workspace group whose every session is hidden by the registry',
    from: 'if(archivedFilter===`only`&&members.length===0)continue;groups.push(buildGroup(workspace.workspaceId,',
    to:   'if(archivedFilter===`only`&&members.length===0)continue;if(members.length===0&&workspace.sessionIds.length>0&&workspace.sessionIds.every(id=>globalThis.__dshHiddenSessions!==undefined&&globalThis.__dshHiddenSessions.has(id)))continue;groups.push(buildGroup(workspace.workspaceId,',
  },
]

const src = readFileSync(target, 'utf8')
if (src.includes('__dshHiddenSessions')) { console.log('[workspace] already patched'); process.exit(0) }
const backup = `${target}.orig`
if (!existsSync(backup)) copyFileSync(target, backup)
let out = src
for (const edit of edits) {
  const count = out.split(edit.from).length - 1
  if (count !== 1) throw new Error(`expected exactly 1 match, found ${count} for: ${edit.why}\n  -> ${edit.from}`)
  out = out.replace(edit.from, () => edit.to)
  console.log('[workspace] ok:', edit.why)
}
if (!out.includes('__dshHiddenSessions') || out.length - src.length > 500) throw new Error('implausible result; aborting before write')
writeFileSync(target, out)
console.log(`[workspace] written (+${out.length - src.length} chars); backup: ${backup}`)
