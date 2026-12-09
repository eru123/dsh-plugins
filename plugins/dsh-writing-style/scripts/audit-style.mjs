#!/usr/bin/env node
// Audit tracked files for the mechanical writing-style rules. Read-only; exits 1 on hits.
//   node scripts/audit-style.mjs [path...]      # defaults to every `git ls-files` path under cwd
//   node scripts/audit-style.mjs --max-words 25
// Checks: em dashes, en dashes outside numeric ranges, and arrows; vague words (etc., several, and so on); non-restrictive "which"
// in prose; sentences over the word limit (code fences, tables, headings and inline code stripped
// first). Rule files that quote the banned items are excluded.
import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'

const args = process.argv.slice(2)
const maxWords = Number(args[args.indexOf('--max-words') + 1] ?? 25) || 25
const paths = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--max-words')
const files = paths.length ? paths : execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean)
// Rule files that quote the banned items as examples, and lockfiles, are never audited. A skill file
// that merely shares the name SKILL.md is prose and IS audited.
const excluded = /(^|\/)(style\.md|audit-style\.mjs|pnpm-lock\.yaml|package-lock\.json|\.gitignore)$|^user-writing-style\/SKILL\.md$/
const prose = /\.(md|txt|markdown)$/i
const text = /\.(md|txt|markdown|js|mjs|ts|tsx|jsx|yml|yaml|json|css|html|sh)$/i
// A line that contains "style-audit-ignore-next-block" (a YAML comment, say) skips the block that
// follows it. The block starts at the next non-blank line and includes every line indented at least
// as deep as it. It ends at the next non-blank line indented less, which is usually the parent's next
// sibling. A copied prompt section under a YAML list is one such block.
const stripIgnored = (s) => {
  const lines = s.split('\n'); const out = []
  for (let i = 0; i < lines.length; i++) {
    if (!/style-audit-ignore-next-block/.test(lines[i])) { out.push(lines[i]); continue }
    let j = i + 1
    while (j < lines.length && lines[j].trim() === '') j++
    const blockIndent = j < lines.length ? lines[j].match(/^\s*/)[0].length : 0
    while (j < lines.length && (lines[j].trim() === '' || lines[j].match(/^\s*/)[0].length >= blockIndent)) j++
    i = j - 1
  }
  return out.join('\n')
}
const stripCode = (s) => s.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '')
const hits = []
for (const file of files) {
  if (excluded.test(file) || !text.test(file)) continue
  let content; try { content = readFileSync(file, 'utf8') } catch { continue }
  if (/\0/.test(content)) continue
  content = stripIgnored(content) // ignored blocks never take part in any check
  content.split('\n').forEach((line, i) => {
    const at = `${file}:${i + 1}`
    // Quoted strings are data (a placeholder glyph, a fallback label), not prose. Skip them for dashes.
    const proseOnly = line.replace(/'[^'*\n]*'|"[^"\n]*"|\x60[^\x60\n]*\x60/g, '``')
    // A numeric range such as "52–55%" keeps its en dash: the rule targets dashes used as punctuation.
    if (/[—→]|(?<![\d])–(?!\d)/u.test(proseOnly)) hits.push(`${at}  dash/arrow     ${line.trim().slice(0, 100)}`)
    if (/\b(etc\.|several|and so on)\b/i.test(line)) hits.push(`${at}  vague word     ${line.trim().slice(0, 100)}`)
    // "which" as a relative clause ("the file, which I edited") is the target. A question or
    // determiner ("say which identity", "which account a token belongs to") is allowed: there the next
    // word is a noun-like token that the clause continues from, so require a comma before it, or a
    // following auxiliary/verb, to count it as a clause.
        const whichClause = /,\s*which\b|\bwhich\s+(?!of\b|one\b|identity\b|account\b|file\b|files\b|method\b|session\b|model\b|version\b|path\b|tool\b|preset\b|plugin\b|repo\b|branch\b|key\b|token\b|user\b|handle\b|row\b|entry\b|option\b|value\b|command\b|dir(?:ectory)?\b|name\b|id\b|line\b|lines\b|part\b|side\b|end\b|ones\b|kind\b|type\b|way\b|is\b|are\b|was\b|were\b|has\b|have\b|had\b)\w+/i.test(stripCode(line))
    if (prose.test(file) && !line.trim().startsWith('#') && whichClause) hits.push(`${at}  which          ${line.trim().slice(0, 100)}`)
  })
  if (prose.test(file)) {
    // One line at a time: a list item or table row is its own unit, so items never glue into fake sentences.
    const body = stripCode(content).split('\n').filter(l => !l.trim().startsWith('#'))
    for (const sentence of body.flatMap(l => l.replace(/^\s*(?:[-*]|\d+\.)\s+/, '').replace(/\|/g, '. ').split(/(?<=[.!?])\s+/))) {
      const words = sentence.replace(/\(https?:\/\/[^)]+\)/g, '(url)').trim().split(/\s+/).filter(Boolean)
      if (words.length > maxWords) hits.push(`${file}:    long sentence (${words.length} words)  ${sentence.trim().slice(0, 80)}…`)
    }
  }
}
if (hits.length === 0) { console.log(`style audit: clean (${files.length} files, limit ${maxWords} words/sentence)`); process.exit(0) }
console.log(`style audit: ${hits.length} hit(s)\n` + hits.join('\n')); process.exit(1)
