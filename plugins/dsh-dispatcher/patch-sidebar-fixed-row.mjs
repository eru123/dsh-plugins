// Patch DSH's sidebar so some panel rows are FIXED like Plugins: always visible, never offered in
// the More menu, no unpin control. Core hard-codes a single fixed id (`plugins`), so this widens it
// to a set. Idempotent; keeps a `.orig` backup; re-run after a DSH upgrade.
//
//   node plugins/dsh-dispatcher/patch-sidebar-fixed-row.mjs
//
// Add or remove an id in FIXED and re-run: an older patched set is widened in place.
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs'

const target = '/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-sidebar/lib/client.js'

/** Panel ids that always show, never get an unpin control, and never enter the More menu. */
const FIXED = ['plugins', 'dispatcher', 'schedules', 'dsh-files']
const SET_NOW = `new Set([${FIXED.map(id => `\`${id}\``).join(',')}])`
const esc = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, (ch) => '\\' + ch)

// `from` is one string or a list of acceptable forms (strings or RegExps); `to` is the replacement.
// A replacement function is used throughout, because `$` in a string replacement is special.
const edits = [
  {
    why: 'define the fixed set + membership helper beside the existing constant (widening an older patched set)',
    // The pristine form, or an older patched set. The pristine string is also a prefix of the patched
    // text, so try the patched form first and accept the pristine one only when no patched form exists.
    from: [/const FIXED_PANEL_ID=`plugins`;const FIXED_PANEL_IDS=new Set\(\[[^\]]*\]\);const isFixedPanel=id=>FIXED_PANEL_IDS\.has\(id\);/, 'const FIXED_PANEL_ID=`plugins`;'],
    firstMatchOnly: true,
    to: `const FIXED_PANEL_ID=\`plugins\`;const FIXED_PANEL_IDS=${SET_NOW};const isFixedPanel=id=>FIXED_PANEL_IDS.has(id);`,
  },
  {
    why: 'setPinned: ignore unpin for every fixed panel',
    from: 'if(id===`plugins`||pinned!==current.includes(id))return;',
    to: 'if(isFixedPanel(id)||pinned!==current.includes(id))return;',
  },
  {
    why: 'row visibility: fixed panels stay listed regardless of pin state',
    from: 'panels.filter(({id})=>id===`plugins`||!hasEntryActions||!unpinned.includes(id))',
    to: 'panels.filter(({id})=>isFixedPanel(id)||!hasEntryActions||!unpinned.includes(id))',
  },
  {
    why: 'no unpin control on fixed rows',
    from: 'canUnpin:hasEntryActions&&id!==`plugins`',
    to: 'canUnpin:hasEntryActions&&!isFixedPanel(id)',
  },
  {
    why: 'fixed rows never appear in the More menu customization list',
    from: 'entries:panels.filter(({id})=>id!==`plugins`)',
    to: 'entries:panels.filter(({id})=>!isFixedPanel(id))',
  },
]

const src = readFileSync(target, 'utf8')
if (src.includes(`FIXED_PANEL_IDS=${SET_NOW};`)) { console.log('[sidebar] already patched with the current fixed set'); process.exit(0) }
const backup = `${target}.orig`
if (!existsSync(backup)) copyFileSync(target, backup)
let out = src
let changed = 0
for (const edit of edits) {
  if (typeof edit.to === 'string' && out.includes(edit.to)) { console.log(`[sidebar] ok (already): ${edit.why}`); continue }
  const forms = Array.isArray(edit.from) ? edit.from : [edit.from]
  const count = (form) => (out.match(new RegExp(typeof form === 'string' ? esc(form) : form.source, 'g')) ?? []).length
  let form
  if (edit.firstMatchOnly) {
    // Take the first form that occurs exactly once; later forms are fallbacks.
    form = forms.find(candidate => count(candidate) === 1)
  } else {
    const matching = forms.filter(candidate => count(candidate) === 1)
    if (matching.length !== 1) throw new Error(`expected exactly one known form for: ${edit.why}`)
    form = matching[0]
  }
  if (form === undefined) throw new Error(`no known form found for: ${edit.why}`)
  out = typeof form === 'string' ? out.replace(form, () => edit.to) : out.replace(new RegExp(form.source), () => edit.to)
  changed++
  console.log(`[sidebar] patched: ${edit.why}`)
}
if (changed === 0) { console.log('[sidebar] nothing to do'); process.exit(0) }
if (out.length - src.length > 700 || out.length < src.length) throw new Error('implausible size change; aborting before write')
writeFileSync(target, out)
console.log(`[sidebar] written (${src.length} -> ${out.length} chars); backup: ${backup}`)
