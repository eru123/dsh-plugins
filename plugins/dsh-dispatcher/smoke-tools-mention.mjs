// Verifies that the mention string the tools return is what the Host parser expects: it parses back
// to the same session id and title. Uses the real formatter and parser; nothing is mocked. The
// client chip decodes the same wire form with its own copy of the codec.
// Run: node plugins/dsh-dispatcher/smoke-tools-mention.mjs
import assert from 'node:assert/strict'
import { formatSessionReferenceMention, parseSessionReferenceText } from '@deepseek-ai/dsh-session-reference'

const sessionId = 'session-abc_123'
const title = 'Create GitHub SSH Keys'
const mention = formatSessionReferenceMention({ sessionId, label: title })

// 1) the Host parser round-trips id and label
const parsed = parseSessionReferenceText(`Queued into ${mention}.`)
assert.equal(parsed.references.length, 1)
assert.equal(parsed.references[0].sessionId, sessionId)
assert.equal(parsed.references[0].label, title)

// 2) the wire form the transcript chip's WIRE_RE matches
assert.match(mention, /^@\[[^\]\n]+\]\(dsh-session:[A-Za-z0-9_-]+\)$/)

// 3) a title with a bracket or backslash is escaped, still parses, and yields the same id
const tricky = 'Fix [login] and \\logout'
const trickyParsed = parseSessionReferenceText(formatSessionReferenceMention({ sessionId, label: tricky }))
assert.equal(trickyParsed.references.length, 1)
assert.equal(trickyParsed.references[0].sessionId, sessionId)

// 4) the client's decoder logic (a copy of the plugin's b64url decode) agrees with the Host
const b64urlToText = (text) => { const b = text.replace(/-/g, '+').replace(/_/g, '/'); return Buffer.from(b + '='.repeat((4 - b.length % 4) % 4), 'base64').toString('utf8') }
const payload = mention.slice(mention.indexOf('dsh-session:') + 'dsh-session:'.length, -1)
assert.equal(JSON.parse(b64urlToText(payload)), sessionId)

// 5) tools.js imports and resolves the real formatter at module load
await import('./tools.js')
console.log('TOOLS MENTION SMOKE PASSED:', JSON.stringify({ mention }))
