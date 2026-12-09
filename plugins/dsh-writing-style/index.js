/**
 * @local/dsh-writing-style: Host half.
 *
 * Registers one GLOBAL system-prompt section (root context, not agent.ctx), so every agent in every
 * preset receives the style rules: the prompt assembly merges the global layer into each scope, and
 * no shipped preset registers a same-named section to shadow it. The text is read from style.md at
 * each assembly (cached by mtime), so editing that file takes effect on the next model step without
 * a recomposition or a core patch.
 */
import { readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'writing-style'
export const inject = ['systemPrompt']

const here = dirname(fileURLToPath(import.meta.url))
const STYLE_FILE = join(here, 'style.md')

export function apply(ctx) {
  let cached = ''
  let mtime = -1
  const text = () => {
    try {
      const current = statSync(STYLE_FILE).mtimeMs
      if (current !== mtime) { cached = readFileSync(STYLE_FILE, 'utf8'); mtime = current }
    } catch (error) {
      console.error('[writing-style] could not read style.md:', error)
    }
    return cached
  }
  // After the persona prefix and before the tool guidance; interpolate off so quoted phrases stay literal.
  ctx.effect(() => ctx.systemPrompt.section({ name: 'writing-style', order: 450, interpolate: false, text }), 'writing-style: section')
}
