// Rebrand the frontend's static files: the whale icons become our mark (the two SVG favicons are
// written as text; the PNG icons for apple-touch and installed apps are copied from icons/, rendered
// from mark.svg), and the product name in <title> and the PWA manifest becomes SKIDDPH. Idempotent,
// keeps .orig backups. A DSH upgrade overwrites these files, so re-run afterwards and refresh.
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const dist = '/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-web-frontend/dist'

const CORAL = '#f27b4c'
const favicon = (ink) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="30 2 37 34"><g stroke="${ink}" stroke-width="2.6" stroke-linecap="round" fill="none"><path d="M46.6 10.4 39.6 26.6"/><path d="M51.6 10.4 44.6 26.6"/></g><path d="M55.5 22.8v5.4M52.8 25.5h5.4" stroke="${CORAL}" stroke-width="2" stroke-linecap="round" fill="none"/></svg>`

const write = (name, content) => {
  const target = join(dist, name)
  if (!existsSync(target) && !name.endsWith('.svg')) throw new Error(`missing frontend asset: ${target}`)
  if (existsSync(target) && !existsSync(`${target}.orig`)) copyFileSync(target, `${target}.orig`)
  writeFileSync(target, content)
  console.log('[icons] wrote', name)
}
const copy = (name) => {
  const target = join(dist, name)
  const source = join(here, 'icons', name)
  if (!existsSync(source)) throw new Error(`missing rendered icon: ${source}`)
  if (existsSync(target) && !existsSync(`${target}.orig`)) copyFileSync(target, `${target}.orig`)
  copyFileSync(source, target)
  console.log('[icons] copied', name)
}

write('favicon.svg', favicon('#1f2424'))
write('favicon-dark.svg', favicon('#e7e9e8'))
for (const name of ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']) copy(name)
// Product name in the static shell and the installed-app manifest.
const html = join(dist, 'index.html')
let htmlText = readFileSync(html, 'utf8')
if (htmlText.includes('DeepSeek')) {
  if (!existsSync(`${html}.orig`)) copyFileSync(html, `${html}.orig`)
  writeFileSync(html, htmlText.split('DeepSeek Harness').join('SKIDDPH Harness').split('DeepSeek').join('SKIDDPH'))
  console.log('[frontend] rebranded index.html')
} else console.log('[frontend] index.html already rebranded')
const manifest = join(dist, 'manifest.webmanifest')
const manifestText = readFileSync(manifest, 'utf8')
if (manifestText.includes('DeepSeek')) {
  if (!existsSync(`${manifest}.orig`)) copyFileSync(manifest, `${manifest}.orig`)
  writeFileSync(manifest, manifestText.replace('"name": "DeepSeek Harness"', '"name": "SKIDDPH Harness"').replace('"short_name": "DSH"', '"short_name": "SKIDDPH"'))
  console.log('[frontend] rebranded manifest')
} else console.log('[frontend] manifest already rebranded')
console.log('[frontend] done; refresh the page (installed apps may need a re-install to refresh their name and icons)')
