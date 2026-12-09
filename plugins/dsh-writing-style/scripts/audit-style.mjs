#!/usr/bin/env node
// Audit tracked files for the mechanical writing-style rules. Read-only; exits 1 when it finds hits.
//   node scripts/audit-style.mjs [path...]      # defaults to every `git ls-files` path under cwd
//   node scripts/audit-style.mjs --max-words 25
// Checks: em/en dashes and arrows; vague words (etc., several, and so on); non-restrictive "which"
// in prose; sentences over the word limit (code fences, tables, headings and inline code stripped
// first). Rule files that quote the banned items are excluded.
import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'

const args = process.argv.slice(2)
const maxWords = Number(args[args.indexOf('--max-words') + 1] ?? 25) || 25
const paths = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--max-words')
const files = paths.length ? paths : execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean)
const excluded = /(style\.md|SKILL\.md|audit-style\.mjs|pnpm-lock\.yaml|package\.lock|\.gitignore)$/
const prose = /\.(md|txt|markdown)$/i
const text = /\.(md|txt|markdown|js|mjs|ts|tsx|jsx|yml|yaml|json|css|html|sh)$/i
const stripCode = (s) => s.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '')
const hits = []
for (const file of files) {
  if (excluded.test(file) || !text.test(file)) continue
  let content; try { content = readFileSync(file, 'utf8') } catch { continue }
  if (/\0/.test(content)) continue
  content.split('\n').forEach((line, i) => {
    const at = `${file}:${i + 1}`
    if (/[—–→]/u.test(line)) hits.push(`${at}  dash/arrow     ${line.trim().slice(0, 100)}`)
    if (/\b(etc\.|several|and so on)\b/i.test(line)) hits.push(`${at}  vague word     ${line.trim().slice(0, 100)}`)
    if (prose.test(file) && !line.trim().startsWith('#') && /\bwhich\b/i.test(stripCode(line)) && !/\bwhich\s+[A-Za-z0-9_-]+$/i.test(line.trim())) hits.push(`${at}  which          ${line.trim().slice(0, 100)}`)
  })
  if (prose.test(file)) {
    const body = stripCode(content).split('\n').filter(l => !l.trim().startsWith('|') && !l.trim().startsWith('#')).join(' ')
    for (const sentence of body.split(/(?<=[.!?])\s+/)) {
      const words = sentence.trim().split(/\s+/).filter(Boolean)
      if (words.length > maxWords) hits.push(`${file}:    long sentence (${words.length} words)  ${sentence.trim().slice(0, 80)}…`)
    }
  }
}
if (hits.length === 0) { console.log(`style audit: clean (${files.length} files, limit ${maxWords} words/sentence)`); process.exit(0) }
console.log(`style audit: ${hits.length} hit(s)\n` + hits.join('\n')); process.exit(1)
