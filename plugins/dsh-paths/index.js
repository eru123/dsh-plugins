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
import { existsSync, lstatSync, symlinkSync, unlinkSync } from 'node:fs'

export const name = 'paths'
export const inject = []

const APPS = '/root/.dsh/apps'
/** root path -> real path. Order matters: a directory is linked before anything inside it. */
const LINKS = [
  ['/apps', APPS],
  ['/root/.bashrc', `${APPS}/dotfiles/.bashrc`],
  ['/root/.profile', `${APPS}/dotfiles/.profile`],
  ['/root/.gitconfig', `${APPS}/dotfiles/.gitconfig`],
  ['/root/.ssh', `${APPS}/dotfiles/.ssh`],
  ['/root/.cargo', `${APPS}/dotfiles/.cargo`],
]

/** Make `linkPath` a symlink to `target`. Returns a short description of what happened. */
function ensureLink(linkPath, target) {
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
  return `${linkPath} is a real ${stat.isDirectory() ? 'directory' : 'file'}; left untouched`
}

export function apply(ctx) {
  if (!existsSync(APPS)) {
    ctx.logger?.warn?.(`[paths] ${APPS} is missing; root paths left as is`)
    return
  }
  for (const [linkPath, target] of LINKS) {
    if (!existsSync(target)) {
      ctx.logger?.warn?.(`[paths] ${target} is missing; ${linkPath} left as is`)
      continue
    }
    const result = ensureLink(linkPath, target)
    if (result === null) continue
    if (result.endsWith('left untouched')) ctx.logger?.warn?.(`[paths] ${result}`)
    else ctx.logger?.info?.(`[paths] ${result}`)
  }
}
