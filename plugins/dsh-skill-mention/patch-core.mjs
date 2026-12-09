// Patch DSH core client bundles to add `$` as a third input-trigger char.
// Every target must occur EXACTLY once or the script aborts before writing anything.
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs'

const N = '/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai'
const files = {
  trigger: `${N}/dsh-client-ui-input-trigger/lib/client.js`,
  conversation: `${N}/dsh-client-ui-conversation/lib/client.js`,
}

const edits = {
  trigger: [
    {
      why: 'boundaryOk: `$$` never opens a trigger (mirrors the `//` carve-out)',
      from: "if(char===`/`){if(prev===`/`)return false;if(prev===`:`&&index>=2&&!WHITESPACE.test(draft.charAt(index-2)))return false}return true}",
      to:   "if(char===`/`){if(prev===`/`)return false;if(prev===`:`&&index>=2&&!WHITESPACE.test(draft.charAt(index-2)))return false}if(char===`$`&&prev===`$`)return false;return true}",
    },
    {
      why: 'detectTrigger: scan for `$` like `/`; `$` stays live in the claimed tier (like `@`)',
      from: "if(ch!==`/`)continue;if(guard.tier===`claimed`)continue;",
      to:   "if(ch!==`/`&&ch!==`$`)continue;if(guard.tier===`claimed`&&ch===`/`)continue;",
    },
  ],
  conversation: [
    {
      why: 'scanTextRefs: decorate `$name` tokens against the lexicon',
      from: "const TEXT_REF_RE=/(^|\\s)([/@])([\\w-]+)/g;",
      to:   "const TEXT_REF_RE=/(^|\\s)([/@$])([\\w-]+)/g;",
    },
    {
      why: 'scanTextRefs: `$name` must end at whitespace/draft end, same as `/name`',
      from: "if(trigger===`/`&&!SLASH_TOKEN_END_RE.test(draft.sli",
      to:   "if(trigger!==`@`&&!SLASH_TOKEN_END_RE.test(draft.sli",
    },
    {
      why: 'ReferenceChip: marker is a prop (default `@`) instead of hardcoded',
      from: "function ReferenceChip({label,appearance,invalid})",
      to:   "function ReferenceChip({label,appearance,invalid,marker=`@`})",
    },
    {
      why: 'ReferenceChip: render the marker prop',
      from: 'className:ReferenceChip_module_css_default.marker,"aria-hidden":true,children:`@`})',
      to:   'className:ReferenceChip_module_css_default.marker,"aria-hidden":true,children:marker})',
    },
    {
      why: 'ReferenceChipNode.decorate: derive marker from the ref trigger char',
      from: "decorate(){return(0,react_jsx_runtime.jsx)(ReferenceChip,{label:this.__label,appearance:this.__appearance,invalid:this.__invalid})}",
      to:   "decorate(){return(0,react_jsx_runtime.jsx)(ReferenceChip,{label:this.__label,appearance:this.__appearance,invalid:this.__invalid,marker:this.__ref.charAt(0)})}",
    },
    {
      why: 'TextRefNode: `$name` tokens are openable (click opens SKILL.md) like `/name`',
      from: "this.getTextContent().startsWith(`/`)&&composer_editor_module_css_default.openable",
      to:   "(this.getTextContent().startsWith(`/`)||this.getTextContent().startsWith(`$`))&&composer_editor_module_css_default.openable",
    },
  ],
}

for (const [key, path] of Object.entries(files)) {
  const src = readFileSync(path, 'utf8')
  if (src.includes('char===`$`') || src.includes('[/@$]')) {
    console.log(`[${key}] already patched, skipping`)
    continue
  }
  const backup = `${path}.orig`
  if (!existsSync(backup)) copyFileSync(path, backup)
  let out = src
  for (const edit of edits[key]) {
    const count = out.split(edit.from).length - 1
    if (count !== 1) throw new Error(`[${key}] expected exactly 1 match, found ${count} for: ${edit.why}\n  -> ${edit.from}`)
    // Function replacer: a string replacement would interpret `$` sequences (`` $` ``, `$$`) as special patterns.
    out = out.replace(edit.from, () => edit.to)
    console.log(`[${key}] ok: ${edit.why}`)
  }
  const delta = out.length - src.length
  if (delta < 0 || delta > 600) throw new Error(`[${key}] implausible size delta ${delta}; aborting before write`)
  writeFileSync(path, out)
  console.log(`[${key}] written (chars ${src.length} -> ${out.length}, delta ${delta}); backup: ${backup}`)
}
