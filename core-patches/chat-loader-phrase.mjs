// Let the brand plugin supply the in-conversation loading phrase. dsh-client-ui-chat's RunningStatus
// builds "Deep diving for {duration} ···" from its locale; this patch routes the label and the
// screen-reader twin through globalThis.__dshLoadingLabel / __dshLoadingPhrase when the brand plugin
// has installed them, and otherwise leaves the original behaviour untouched.
// Idempotent; exact-match-once; function replacer; .orig backup. Re-run after a DSH upgrade.
//
//   node core-patches/chat-loader-phrase.mjs
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs'

const target = '/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-chat/lib/client.js'

const DURATION = 'formatRunDuration(Math.max(1e3,now-startTime),t).map(part=>part.text).join(``)'
const ORIGINAL_LABEL = `const label=startTime===void 0?t(\`chat.deepDiving\`):t(\`chat.deepDivingFor\`,{duration:${DURATION}});`
const PATCHED_LABEL = `const __brandPhrase=globalThis.__dshLoadingPhrase,__brandLabel=globalThis.__dshLoadingLabel;const __duration=startTime===void 0?void 0:${DURATION};const label=__brandLabel?__brandLabel(startTime,__duration):startTime===void 0?t(\`chat.deepDiving\`):t(\`chat.deepDivingFor\`,{duration:__duration});`
const ORIGINAL_A11Y = 'jsx)(`span`,{className:accessibility_module_css_default.visuallyHidden,role:`status`,"aria-live":`polite`,"aria-atomic":`true`,children:t(`chat.deepDiving`)})'
const PATCHED_A11Y = 'jsx)(`span`,{className:accessibility_module_css_default.visuallyHidden,role:`status`,"aria-live":`polite`,"aria-atomic":`true`,children:__brandPhrase?__brandPhrase(startTime)??t(`chat.deepDiving`):t(`chat.deepDiving`)})'

const edits = [
  { why: 'label: brand-provided phrase per turn, locale fallback', from: ORIGINAL_LABEL, to: PATCHED_LABEL },
  { why: 'screen-reader twin: the same stable per-turn phrase', from: ORIGINAL_A11Y, to: PATCHED_A11Y },
]

const src = readFileSync(target, 'utf8')
if (src.includes('__dshLoadingLabel')) { console.log('[loader-phrase] already patched'); process.exit(0) }
let out = src
for (const edit of edits) {
  const count = out.split(edit.from).length - 1
  if (count !== 1) throw new Error(`expected exactly 1 match, found ${count} for: ${edit.why}`)
  out = out.replace(edit.from, () => edit.to)
  console.log('[loader-phrase] ok:', edit.why)
}
const backup = `${target}.orig`
if (!existsSync(backup)) copyFileSync(target, backup)
writeFileSync(target, out)
console.log(`[loader-phrase] written (+${out.length - src.length} chars); backup: ${backup}`)
