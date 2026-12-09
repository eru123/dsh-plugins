// Core patch: make `/`, `@`, `$` (skills) and `#` (sessions) input-trigger characters in the Web
// composer pipeline. Idempotent over any previous state (unpatched, or patched by an older script).
// Keeps `.orig` backups. A DSH upgrade overwrites these bundles, so re-run this afterwards.
//
//   node core-patches/input-triggers.mjs
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs'

const N = '/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai'
const files = {
  trigger: `${N}/dsh-client-ui-input-trigger/lib/client.js`,
  conversation: `${N}/dsh-client-ui-conversation/lib/client.js`,
}

// Each edit lists the acceptable "from" variants (older patch states) and one target.
const edits = {
  trigger: [
    {
      why: "boundaryOk: `$$` and `##` never open a trigger; `#` stays dead after `/` (URL fragment) and `&` (HTML entity)",
      from: [
        "if(char===`/`){if(prev===`/`)return false;if(prev===`:`&&index>=2&&!WHITESPACE.test(draft.charAt(index-2)))return false}return true}",
        "if(char===`/`){if(prev===`/`)return false;if(prev===`:`&&index>=2&&!WHITESPACE.test(draft.charAt(index-2)))return false}if(char===`$`&&prev===`$`)return false;return true}",
      ],
      to: "if(char===`/`){if(prev===`/`)return false;if(prev===`:`&&index>=2&&!WHITESPACE.test(draft.charAt(index-2)))return false}if(char===`$`&&prev===`$`)return false;if(char===`#`&&(prev===`#`||prev===`/`||prev===`&`))return false;return true}",
    },
    {
      why: 'detectTrigger: scan for `$` and `#` like `/`; both stay live in the claimed tier (like `@`)',
      from: [
        "if(ch!==`/`)continue;if(guard.tier===`claimed`)continue;",
        "if(ch!==`/`&&ch!==`$`)continue;if(guard.tier===`claimed`&&ch===`/`)continue;",
      ],
      to: "if(ch!==`/`&&ch!==`$`&&ch!==`#`)continue;if(guard.tier===`claimed`&&ch===`/`)continue;",
    },
  ],
  conversation: [
    {
      why: 'scanTextRefs: decorate `$name` and `#name` tokens against the lexicon',
      from: ["const TEXT_REF_RE=/(^|\\s)([/@])([\\w-]+)/g;", "const TEXT_REF_RE=/(^|\\s)([/@$])([\\w-]+)/g;"],
      to: "const TEXT_REF_RE=/(^|\\s)([/@$#])([\\w-]+)/g;",
    },
    {
      why: 'scanTextRefs: `$name`/`#name` must end at whitespace/draft end, same as `/name`',
      from: ["if(trigger===`/`&&!SLASH_TOKEN_END_RE.test(draft.sli", "if(trigger!==`@`&&!SLASH_TOKEN_END_RE.test(draft.sli"],
      to: "if(trigger!==`@`&&!SLASH_TOKEN_END_RE.test(draft.sli",
    },
    {
      why: 'ReferenceChip: marker is a prop (default `@`) instead of hardcoded',
      from: ["function ReferenceChip({label,appearance,invalid})", "function ReferenceChip({label,appearance,invalid,marker=`@`})"],
      to: "function ReferenceChip({label,appearance,invalid,marker=`@`})",
    },
    {
      why: 'ReferenceChip: render the marker prop',
      from: ['className:ReferenceChip_module_css_default.marker,"aria-hidden":true,children:`@`})', 'className:ReferenceChip_module_css_default.marker,"aria-hidden":true,children:marker})'],
      to: 'className:ReferenceChip_module_css_default.marker,"aria-hidden":true,children:marker})',
    },
    {
      why: 'ReferenceChipNode.decorate: derive marker from the ref trigger char',
      from: [
        "decorate(){return(0,react_jsx_runtime.jsx)(ReferenceChip,{label:this.__label,appearance:this.__appearance,invalid:this.__invalid})}",
        "decorate(){return(0,react_jsx_runtime.jsx)(ReferenceChip,{label:this.__label,appearance:this.__appearance,invalid:this.__invalid,marker:this.__ref.charAt(0)})}",
      ],
      to: "decorate(){return(0,react_jsx_runtime.jsx)(ReferenceChip,{label:this.__label,appearance:this.__appearance,invalid:this.__invalid,marker:this.__ref.charAt(0)})}",
    },
    {
      why: 'TextRefNode: `/`, `$` and `#` tokens are openable (click previews the reference)',
      from: [
        "this.getTextContent().startsWith(`/`)&&composer_editor_module_css_default.openable",
        "(this.getTextContent().startsWith(`/`)||this.getTextContent().startsWith(`$`))&&composer_editor_module_css_default.openable",
      ],
      to: "(this.getTextContent().startsWith(`/`)||this.getTextContent().startsWith(`$`)||this.getTextContent().startsWith(`#`))&&composer_editor_module_css_default.openable",
    },
  ],
}

for (const [key, path] of Object.entries(files)) {
  const src = readFileSync(path, 'utf8')
  let out = src
  let changed = 0
  for (const edit of edits[key]) {
    if (out.includes(edit.to)) { console.log(`[${key}] ok (already): ${edit.why}`); continue }
    const matches = edit.from.filter(from => out.split(from).length - 1 === 1)
    if (matches.length !== 1) throw new Error(`[${key}] expected exactly one known form for: ${edit.why}`)
    out = out.replace(matches[0], () => edit.to)
    changed++
    console.log(`[${key}] patched: ${edit.why}`)
  }
  if (changed === 0) { console.log(`[${key}] nothing to do`); continue }
  const backup = `${path}.orig`
  if (!existsSync(backup)) copyFileSync(path, backup)
  if (out.length - src.length > 700 || out.length < src.length) throw new Error(`[${key}] implausible size change; aborting before write`)
  writeFileSync(path, out)
  console.log(`[${key}] written (${src.length} -> ${out.length} chars); backup: ${backup}`)
}
