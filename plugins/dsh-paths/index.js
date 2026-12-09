/**
 * @local/dsh-paths: keeps the overlay-root paths usable across container restarts.
 *
 * The persistent volume is /root/.dsh. Everything on the container's overlay root is lost on a
 * restart: /apps, the shell rc files, the git identity, and the SSH key. Their real files now live
 * under /root/.dsh/apps, and this plugin recreates each root-level path as a symlink to its real
 * file at every composition, before any session resumes. That keeps every session header, config
 * value, and script that names these paths valid, with no rewrite of session logs.
 *
 * A path that is a real file or directory (something an image ships) is never overwritten: the plugin
 * logs the condition instead.
 *
 * SSH is strict about permissions. The real files under dotfiles keep 700 for the .ssh directory and
 * 600 for the private key; a symlink to them preserves what ssh sees.
 */
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, rmSync, symlinkSync, unlinkSync } from 'node:fs'
import { dirname } from 'node:path'
import { execFileSync } from 'node:child_process'

export const name = 'paths'
export const inject = []

const APPS = '/root/.dsh/apps'
/**
 * root path -> real path. Order matters: a directory is linked before anything inside it.
 *
 * `replace: true` marks a file the image ships with a stock default, such as Debian's .bashrc. On a
 * fresh container that stock file exists before this plugin runs, and leaving it in place would
 * shadow the user's config. The stock copy is preserved once as `<name>.stock` on the persistent
 * volume, then replaced with the link. /apps keeps the safe rule: a real directory is never touched,
 * because an image may ship one that is meant to stay.
 */
const DOT = `${APPS}/dotfiles`
const LINKS = [
  { link: '/apps', target: APPS },
  { link: '/root/.bashrc', target: `${DOT}/.bashrc`, replace: true },
  { link: '/root/.profile', target: `${DOT}/.profile`, replace: true },
  { link: '/root/.gitconfig', target: `${DOT}/.gitconfig`, replace: true },
  { link: '/root/.ssh', target: `${DOT}/.ssh`, replace: true },
  { link: '/root/.cargo', target: `${DOT}/.cargo`, replace: true },
]

/** Keep the stock file once on the persistent volume, so nothing the image shipped is ever lost. */
function preserveStock(linkPath, stat) {
  const stock = `${DOT}/stock${linkPath}`
  mkdirSync(dirname(stock), { recursive: true })
  if (existsSync(stock)) return
  if (stat.isDirectory()) cpSync(linkPath, stock, { recursive: true })
  else copyFileSync(linkPath, stock)
}

/** Make `linkPath` a symlink to `target`. Returns a short description of what happened. */
function ensureLink(linkPath, target, replace) {
  let stat = null
  try { stat = lstatSync(linkPath) } catch { stat = null }
  if (stat === null) {
    symlinkSync(target, linkPath)
    return `linked ${linkPath} -> ${target}`
  }
  if (stat.isSymbolicLink()) {
    if (existsSync(linkPath)) return null // already a link that resolves
    unlinkSync(linkPath)
    symlinkSync(target, linkPath)
    return `relinked ${linkPath} -> ${target}`
  }
  if (!replace) {
    return `${linkPath} is a real ${stat.isDirectory() ? 'directory' : 'file'}; left untouched`
  }
  // A stock file the image shipped. Keep one copy, then put the link in its place.
  preserveStock(linkPath, stat)
  if (stat.isDirectory()) rmSync(linkPath, { recursive: true, force: true })
  else unlinkSync(linkPath)
  symlinkSync(target, linkPath)
  return `replaced stock ${linkPath} -> ${target} (stock copy kept at ${DOT}/stock${linkPath})`
}

export function apply(ctx) {
  if (!existsSync(APPS)) {
    ctx.logger?.warn?.(`[paths] ${APPS} is missing; root paths left as is`)
    return
  }
  for (const { link: linkPath, target, replace = false } of LINKS) {
    if (!existsSync(target)) {
      ctx.logger?.warn?.(`[paths] ${target} is missing; ${linkPath} left as is`)
      continue
    }
    const result = ensureLink(linkPath, target, replace)
    if (result === null) continue
    if (result.endsWith('left untouched')) ctx.logger?.warn?.(`[paths] ${result}`)
    else ctx.logger?.info?.(`[paths] ${result}`)
  }
  provisionTools(ctx)
  exposeRustToShells(ctx)
}

/**
 * Harness shells inherit the Host's own environment, and a non-login shell reads no rc file. So the
 * Rust toolchain is reachable only if the Host process carries the variables. Set them on process.env
 * at composition: every later shell call inherits them. This is what makes `cargo` work for an agent.
 */
function exposeRustToShells(ctx) {
  const rustup = `${DOT}/.rustup`
  const cargoBin = `${DOT}/.cargo/bin`
  if (!existsSync(cargoBin)) return
  process.env.RUSTUP_HOME = rustup
  process.env.CARGO_HOME = `${DOT}/.cargo`
  const parts = (process.env.PATH ?? '').split(':').filter(Boolean)
  if (!parts.includes(cargoBin)) process.env.PATH = [cargoBin, ...parts].join(':')
  ctx.logger?.info?.(`[paths] rust on the Host env: ${cargoBin}`)
}

/**
 * The DSH image ships no dev tools, and the harness needs git and ssh to push. Earlier containers had
 * them installed by hand at startup, which every recreate lost. Run the provisioning script when a
 * tool is missing; it is idempotent and installs only what is absent. Failures are logged and never
 * block startup, because the links above matter more than the tools.
 */
function provisionTools(ctx) {
  const script = `${DOT}/provision.sh`
  if (!existsSync(script)) return
  let report = ''
  try { report = execFileSync('bash', [script, '--check'], { encoding: 'utf8' }) } catch { return }
  // The report lists "apt missing: ...", the rust status, and the patch status. Provision only when
  // something is missing.
  if (!/missing: (?!none)|toolchain: missing|patches: missing/.test(report)) return
  try {
    const out = execFileSync('bash', [script], { encoding: 'utf8', timeout: 15 * 60 * 1000, env: { ...process.env, DEBIAN_FRONTEND: 'noninteractive' } })
    for (const line of out.split('\n').filter(Boolean)) ctx.logger?.info?.(line)
  } catch (error) {
    ctx.logger?.warn?.(`[paths] provisioning failed: ${String(error.message).split('\n')[0]}`)
  }
}
