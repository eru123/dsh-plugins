/**
 * @local/dsh-paths: keeps `/apps` usable across container restarts.
 *
 * The persistent volume is /root/.dsh. /apps is a directory on the container's overlay root, so it is
 * lost on restart. The apps tree now lives at /root/.dsh/apps, and this plugin recreates the /apps
 * path as a symlink to it at every composition, before any session resumes. That keeps every session
 * header, config value, and script that names /apps valid, with no rewrite of session logs.
 *
 * If /apps exists as a real directory (an image that ships one), the link is not forced. The plugin
 * then only logs the condition, so nothing on the image is ever overwritten.
 */
import { existsSync, lstatSync, symlinkSync, unlinkSync } from 'node:fs'

export const name = 'paths'
export const inject = []

const LINK = '/apps'
const TARGET = '/root/.dsh/apps'

export function apply(ctx) {
  if (!existsSync(TARGET)) {
    ctx.logger?.warn?.(`[paths] ${TARGET} is missing; ${LINK} left as is`)
    return
  }
  let stat = null
  try { stat = lstatSync(LINK) } catch { stat = null }
  if (stat === null) {
    symlinkSync(TARGET, LINK, 'dir')
    ctx.logger?.info?.(`[paths] linked ${LINK} -> ${TARGET}`)
    return
  }
  if (stat.isSymbolicLink()) {
    if (existsSync(LINK)) return // already correct and resolving
    unlinkSync(LINK)
    symlinkSync(TARGET, LINK, 'dir')
    ctx.logger?.info?.(`[paths] relinked ${LINK} -> ${TARGET}`)
    return
  }
  // A real directory. Leave it alone and say so.
  ctx.logger?.warn?.(`[paths] ${LINK} is a real directory, not a link; left untouched`)
}
