// Patch DSH's sidebar so the Dispatcher row is FIXED like Plugins: always visible, never
// offered in the More menu, no unpin control. Core hard-codes a single fixed id (`plugins`),
// so this widens it to a set. Idempotent; keeps a `.orig` backup; re-run after a DSH upgrade.
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs'

const target = '/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-sidebar/lib/client.js'

const edits = [
  {
    why: 'define the fixed set + membership helper beside the existing constant',
    from: 'const FIXED_PANEL_ID=`plugins`;',
    to:   'const FIXED_PANEL_ID=`plugins`;const FIXED_PANEL_IDS=new Set([`plugins`,`dispatcher`]);const isFixedPanel=id=>FIXED_PANEL_IDS.has(id);',
  },
  {
    why: 'setPinned: ignore unpin for every fixed panel',
    from: 'if(id===`plugins`||pinned!==current.includes(id))return;',
    to:   'if(isFixedPanel(id)||pinned!==current.includes(id))return;',
  },
  {
    why: 'row visibility: fixed panels stay listed regardless of pin state',
    from: 'panels.filter(({id})=>id===`plugins`||!hasEntryActions||!unpinned.includes(id))',
    to:   'panels.filter(({id})=>isFixedPanel(id)||!hasEntryActions||!unpinned.includes(id))',
  },
  {
    why: 'no unpin control on fixed rows',
    from: 'canUnpin:hasEntryActions&&id!==`plugins`',
    to:   'canUnpin:hasEntryActions&&!isFixedPanel(id)',
  },
  {
    why: 'fixed rows never appear in the More menu customization list',
    from: 'entries:panels.filter(({id})=>id!==`plugins`)',
    to:   'entries:panels.filter(({id})=>!isFixedPanel(id))',
  },
]

const src = readFileSync(target, 'utf8')
if (src.includes('isFixedPanel')) { console.log('[sidebar] already patched'); process.exit(0) }
const backup = `${target}.orig`
if (!existsSync(backup)) copyFileSync(target, backup)
let out = src
for (const edit of edits) {
  const count = out.split(edit.from).length - 1
  if (count !== 1) throw new Error(`expected exactly 1 match, found ${count} for: ${edit.why}\n  -> ${edit.from}`)
  out = out.replace(edit.from, () => edit.to)
  console.log('[sidebar] ok:', edit.why)
}
if (out.includes('isFixedPanel') === false || out.length - src.length > 400) throw new Error('implausible result; aborting before write')
writeFileSync(target, out)
console.log(`[sidebar] written (+${out.length - src.length} chars); backup: ${backup}`)
