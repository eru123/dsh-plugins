/**
 * Paired browsers and pairing codes, kept in one JSON file on the Host.
 *
 * A pairing code is six digits, lives five minutes, and works once. Pairing trades it for a
 * token that the extension sends with every request. Only a SHA-256 hash of each token is
 * stored, so the file cannot be used to connect. Revoking a browser removes its hash, and the
 * bridge drops its connection.
 */
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const CODE_TTL_MS = 5 * 60_000
const MAX_BROWSERS = 10

const hash = (token) => createHash('sha256').update(token).digest('hex')

export function createStore(file, { now = () => Date.now() } = {}) {
  let state = { browsers: [] }
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    if (Array.isArray(parsed?.browsers)) state = { browsers: parsed.browsers.filter((b) => typeof b?.id === 'string' && typeof b?.tokenHash === 'string') }
  } catch {
    // Nothing paired yet.
  }
  let code = null // { value, expiresAt }

  function save() {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    const temporary = `${file}.tmp`
    writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 })
    renameSync(temporary, file)
  }

  return {
    /** A new pairing code; any earlier one stops working. */
    newCode() {
      code = { value: String(randomInt(0, 1_000_000)).padStart(6, '0'), expiresAt: now() + CODE_TTL_MS }
      return { ...code }
    },
    /** The code still waiting to be used, if any. */
    currentCode() {
      if (code && code.expiresAt > now()) return { ...code }
      code = null
      return null
    },
    /**
     * Trades a code for a token. Resolves to { id, token }, or null when the code is wrong,
     * expired or used. A wrong code also ends the current one, so guessing gets one try.
     */
    pair(value, name) {
      const current = code
      code = null
      if (!current || current.expiresAt <= now() || typeof value !== 'string') return null
      const given = Buffer.from(value.trim())
      const expected = Buffer.from(current.value)
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
      const token = randomBytes(32).toString('base64url')
      const id = randomBytes(6).toString('hex')
      const label = String(name || 'Chrome').slice(0, 80)
      state.browsers = [{ id, name: label, tokenHash: hash(token), pairedAt: new Date(now()).toISOString() }, ...state.browsers].slice(0, MAX_BROWSERS)
      save()
      return { id, token }
    },
    /** The browser a token belongs to, or null. */
    browserFor(token) {
      if (typeof token !== 'string' || token === '') return null
      const digest = Buffer.from(hash(token), 'hex')
      return state.browsers.find((b) => {
        const stored = Buffer.from(b.tokenHash, 'hex')
        return stored.length === digest.length && timingSafeEqual(stored, digest)
      }) ?? null
    },
    revoke(id) {
      const before = state.browsers.length
      state.browsers = state.browsers.filter((b) => b.id !== id)
      if (state.browsers.length !== before) save()
      return state.browsers.length !== before
    },
    list: () => state.browsers.map(({ id, name, pairedAt }) => ({ id, name, pairedAt })),
  }
}
