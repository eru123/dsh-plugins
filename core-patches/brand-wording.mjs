// Rename the product identity in shipped client bundles: every literal "DeepSeek Harness" becomes
// "SKIDDPH Harness". Provider and service names that do not contain "Harness" (DeepSeek API,
// DeepSeek Account, DeepSeek Search API, model names) are left untouched on purpose. Idempotent;
// keeps `.orig` backups; re-run after a DSH upgrade, then refresh.
//
//   node core-patches/brand-wording.mjs
import { readFileSync, writeFileSync, copyFileSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const N = '/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai'
const FROM = 'DeepSeek Harness'
const TO = 'SKIDDPH Harness'

let files = 0, hits = 0
// Every package with a browser bundle, not only dsh-client-ui-*: dsh 0.2.3 names the product in
// dsh-client-remote-connection too, and new packages keep arriving.
for (const dir of readdirSync(N)) {
  const path = join(N, dir, 'lib', 'client.js')
  if (!existsSync(path)) continue
  const src = readFileSync(path, 'utf8')
  const count = src.split(FROM).length - 1
  if (count === 0) continue
  if (!existsSync(`${path}.orig`)) copyFileSync(path, `${path}.orig`)
  writeFileSync(path, src.split(FROM).join(TO))
  files++; hits += count
  console.log(`[wording] ${dir}: ${count}`)
}
console.log(`[wording] done: ${hits} replacement(s) in ${files} bundle(s)`)
