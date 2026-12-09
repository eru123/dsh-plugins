#!/usr/bin/env node
// Measure an agent session's request efficiency from its DSH session log.
//   node scripts/analyze-session.mjs            # most recently written session
//   node scripts/analyze-session.mjs <id>       # a specific session id
// Reports: requests, tool calls per step, batching rate, cache hit ratio, cached/uncached tokens per
// request, requests per turn, and a lower-bound estimate of batchable steps (read-only runs and
// consecutive edit-only steps). Read-only: it only reads ~/.dsh/sessions.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { zstdDecompressSync } from 'node:zlib'
import { join } from 'node:path'

const root = join(homedir(), '.dsh', 'sessions')
const wanted = process.argv[2]
let best = null
for (const d of readdirSync(root)) for (const s of readdirSync(join(root, d))) {
  if (wanted && s !== wanted) continue
  const f = join(root, d, s, 'session.v4.jsonl.zstd'); if (!existsSync(f)) continue
  const st = statSync(f); if (!best || st.mtimeMs > best.mtime) best = { f, mtime: st.mtimeMs, id: s }
}
if (!best) { console.error('no session log found' + (wanted ? ` for ${wanted}` : '')); process.exit(1) }
const events = zstdDecompressSync(readFileSync(best.f)).toString().split('\n').filter(Boolean).map(l => JSON.parse(l))
const argsOf = e => { try { return JSON.parse(e.data.arguments) } catch { return {} } }
const readOnly = (name, args) => {
  if (['read', 'glob', 'grep', 'read_image', 'web_fetch'].includes(name)) return true
  if (name !== 'bash') return false
  const cmd = String(args?.command ?? '')
  if (/[>|]|\b(rm|mv|cp|mkdir|touch|chmod|ln|git (commit|push|checkout|switch|add|stash|reset)|pnpm|npm|npx|pip|apt|sed -i|tee)\b/.test(cmd)) return false
  return /^(ls|cat|head|tail|grep|rg|find|wc|stat|file|echo|pwd|which|git (status|log|diff|show|remote))\b/.test(cmd.trim()) || cmd.includes('grep') || cmd.includes('node -e')
}
const steps = new Map(), usage = [], perTurn = new Map()
for (const e of events) {
  if (e.type === 'tool/call') { const k = `${e.data.turn}.${e.data.step}`; if (!steps.has(k)) steps.set(k, []); steps.get(k).push({ name: e.data.name, ro: readOnly(e.data.name, argsOf(e)) }) }
  if (e.type === 'assistant/message') {
    const u = e.data.usage; if (u) usage.push({ in: u.inputTokens ?? 0, cache: u.cacheReadTokens ?? 0, out: u.outputTokens ?? 0 })
    perTurn.set(e.data.turn, (perTurn.get(e.data.turn) ?? 0) + 1)
  }
}
const keys = [...steps.keys()].sort((a, b) => { const [t1, s1] = a.split('.').map(Number), [t2, s2] = b.split('.').map(Number); return t1 - t2 || s1 - s2 })
const calls = keys.reduce((n, k) => n + steps.get(k).length, 0)
const multi = keys.filter(k => steps.get(k).length > 1).length
const sum = f => usage.reduce((n, u) => n + f(u), 0)
const requests = usage.length
const runsOf = pred => { const runs = []; let cur = []; for (const k of keys) { const s = steps.get(k); if (pred(s)) cur.push(k); else { if (cur.length) runs.push(cur); cur = [] } } if (cur.length) runs.push(cur); return runs }
const roRuns = runsOf(s => s.every(c => c.ro))
const editOnly = new Set(keys.filter(k => steps.get(k).every(c => ['edit', 'write'].includes(c.name))))
let editPairs = 0; const ek = keys.filter(k => editOnly.has(k)); for (let i = 1; i < ek.length; i++) if (ek[i - 1] === keys[keys.indexOf(ek[i]) - 1]) editPairs++
const saved = roRuns.reduce((n, r) => n + r.length - 1, 0) + editPairs
const turnCounts = [...perTurn.values()].sort((a, b) => a - b)
const pct = (a, b) => (a / Math.max(1, b) * 100).toFixed(1) + '%'
console.log(`session          ${best.id}`)
console.log(`requests         ${requests}`)
console.log(`tool calls       ${calls}  (${(calls / Math.max(1, keys.length)).toFixed(2)} per step with calls)`)
console.log(`batched steps    ${multi} of ${keys.length} (${pct(multi, keys.length)})  max calls/step ${Math.max(0, ...keys.map(k => steps.get(k).length))}`)
console.log(`cache hit        ${pct(sum(u => u.cache), sum(u => u.cache + u.in))}   cached/request ${Math.round(sum(u => u.cache) / Math.max(1, requests))}   uncached/request ${Math.round(sum(u => u.in) / Math.max(1, requests))}   output/request ${Math.round(sum(u => u.out) / Math.max(1, requests))}`)
console.log(`tokens total     cached ${sum(u => u.cache)}  uncached ${sum(u => u.in)}  output ${sum(u => u.out)}`)
console.log(`requests/turn    median ${turnCounts[Math.floor(turnCounts.length / 2)] ?? 0}  max ${Math.max(0, ...turnCounts)}  turns ${turnCounts.length}`)
console.log(`batchable (lb)   read-only runs ${roRuns.length} (longest ${Math.max(0, ...roRuns.map(r => r.length))}) + consecutive edit steps ${editPairs}  -> ~${saved} requests (${pct(saved, keys.length)})`)
