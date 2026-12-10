/**
 * @local/dsh-files: Host half.
 *
 * Builds one index of every file a session touched, from the durable session logs:
 *   - uploaded:  image and file attachments in the user's own messages,
 *   - generated: files an agent declared with the present tool, and files a file tool created,
 *   - edited:    existing files a file tool changed (write, edit, apply_patch, str_replace_editor).
 * Routes (same-origin only, like dsh-usage):
 *   GET /dsh-files/list              the index, with on-disk status for each path
 *   GET /dsh-files/file?id=ID        one file; &inline=1 to view it in the browser
 *   GET /dsh-files/zip?ids=ID,ID     the chosen files as one .zip
 * Only files in the index are ever served, so the routes cannot read arbitrary paths.
 */
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { open, stat } from 'node:fs/promises'
import { basename, extname, isAbsolute, resolve } from 'node:path'
import { Readable } from 'node:stream'

export const name = 'dsh-files'
export const inject = ['webServer', 'sessionQuery']

export const ROUTES = { list: '/dsh-files/list', file: '/dsh-files/file', zip: '/dsh-files/zip' }
const CACHE_MS = 15_000
const ZIP_LIMIT = 512 * 1024 * 1024
const ZIP_MAX_FILES = 500

const TYPES = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.avif': 'image/avif', '.bmp': 'image/bmp', '.ico': 'image/x-icon', '.pdf': 'application/pdf',
  '.json': 'application/json', '.csv': 'text/csv', '.md': 'text/markdown', '.txt': 'text/plain', '.html': 'text/html',
  '.zip': 'application/zip', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
}
// Shown in place only when the browser cannot run anything from them. SVG and HTML are text here.
const INLINE_SAFE = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/bmp', 'image/x-icon', 'application/pdf', 'video/mp4', 'video/webm', 'audio/mpeg', 'audio/wav'])
export const typeOf = (fileName) => TYPES[extname(fileName).toLowerCase()] ?? 'application/octet-stream'

const idOf = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('base64url').slice(0, 16)

/** Rough added and removed line counts for one file diff. */
function lineDelta(diff) {
  const before = diff.oldText === null ? [] : diff.oldText.split('\n')
  const after = diff.newText.split('\n')
  const pool = new Map()
  for (const line of before) pool.set(line, (pool.get(line) ?? 0) + 1)
  let kept = 0
  for (const line of after) {
    const n = pool.get(line) ?? 0
    if (n > 0) { kept++; pool.set(line, n - 1) }
  }
  return { added: after.length - kept, removed: before.length - kept }
}

const isDiff = (d) => d !== null && typeof d === 'object' && typeof d.path === 'string' && typeof d.newText === 'string' && (d.oldText === null || typeof d.oldText === 'string')

/**
 * Fold one session's events into its files. Later events update earlier entries for the same path:
 * a file the agent created stays "generated" through later edits, and a presented file is "generated".
 * @returns entries without disk status.
 */
export function foldSessionFiles(events, { sessionId, cwd }) {
  const byKey = new Map()
  const abs = (path) => (isAbsolute(path) || !cwd ? path : resolve(cwd, path))
  const touch = (key, base, time) => {
    const entry = byKey.get(key) ?? { ...base, firstAt: time }
    entry.at = Math.max(entry.at ?? 0, time)
    byKey.set(key, entry)
    return entry
  }
  for (const event of events) {
    const time = typeof event.time === 'number' ? event.time : 0
    if (event.type === 'user/message' && (event.data?.source?.kind ?? 'user') === 'user') {
      for (const block of event.data.content ?? []) {
        if ((block.type !== 'image' && block.type !== 'file') || typeof block.attachment?.attachmentId !== 'string') continue
        const ref = block.attachment
        const fileName = ref.name || `${block.type}-${ref.attachmentId.slice(0, 8)}${block.type === 'image' ? `.${(ref.mediaType ?? 'image/png').split('/')[1]}` : ''}`
        const entry = touch(`a:${ref.attachmentId}`, { source: 'uploaded', kind: block.type, name: fileName, attachment: ref, bytes: ref.bytes }, time)
        if (block.type === 'image' && ref.width) entry.dimensions = { width: ref.width, height: ref.height }
      }
    } else if (event.type === 'deliverables/presented') {
      for (const file of event.data?.files ?? []) {
        if (typeof file?.path !== 'string' || file.path === '') continue
        const path = abs(file.path)
        const entry = touch(`p:${path}`, { kind: 'path', path, name: basename(path) }, time)
        entry.source = 'generated'
        entry.presented = true
        if (file.description) entry.description = String(file.description).slice(0, 300)
      }
    } else if (event.type === 'tool/result' && event.data?.message?.isError !== true && Array.isArray(event.data?.meta?.diffs)) {
      const created = event.data.meta.operation === 'create'
      for (const diff of event.data.meta.diffs.filter(isDiff)) {
        const path = abs(diff.path)
        const existed = byKey.has(`p:${path}`)
        const entry = touch(`p:${path}`, { kind: 'path', path, name: basename(path), source: 'edited' }, time)
        if (!existed && (created || diff.oldText === null)) entry.source = 'generated'
        const { added, removed } = lineDelta(diff)
        entry.added = (entry.added ?? 0) + added
        entry.removed = (entry.removed ?? 0) + removed
        entry.edits = (entry.edits ?? 0) + 1
      }
    }
  }
  return [...byKey.entries()].map(([key, entry]) => ({ id: idOf(sessionId, key), sessionId, type: typeOf(entry.name), ...entry }))
}

/** Same-origin check from dsh-usage: the routes carry file contents and have no auth of their own. */
function crossOrigin(request) {
  const site = request.headers.get('sec-fetch-site')
  const origin = request.headers.get('origin')
  const host = request.headers.get('host')
  if (site === 'cross-site') return true
  if (origin === null) return false
  try { return host === null || new URL(origin).host !== host } catch { return true }
}

const jsonResponse = (status, value) => new Response(JSON.stringify(value), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
})

/** Response headers for file bytes: never sniffed, never scripted, and inline only for passive types. */
function fileHeaders(entry, size, inline) {
  const safe = inline && INLINE_SAFE.has(entry.type)
  const textual = inline && !safe && (entry.type.startsWith('text/') || entry.type === 'application/json' || entry.type === 'image/svg+xml')
  const encoded = encodeURIComponent(entry.name)
  return {
    'content-type': safe ? entry.type : textual ? 'text/plain; charset=utf-8' : 'application/octet-stream',
    'content-disposition': `${safe || textual ? 'inline' : 'attachment'}; filename="${entry.name.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encoded}`,
    'x-content-type-options': 'nosniff',
    // A sandboxed page cannot run the browser's PDF viewer, so PDFs get the policy without sandbox.
    'content-security-policy': `${safe && entry.type === 'application/pdf' ? '' : 'sandbox; '}default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'`,
    'cache-control': 'no-store',
    ...(size === undefined ? {} : { 'content-length': String(size) }),
  }
}

// ---- zip (stored, no compression; files are often already compressed) ----
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()
export function crc32(buffer, crc = 0) {
  let c = ~crc >>> 0
  for (let i = 0; i < buffer.length; i++) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8)
  return ~c >>> 0
}
function dosTime(date) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2)
  const day = ((Math.max(date.getFullYear(), 1980) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  return { time, day }
}
/** @param files - [{ name, data: Buffer, date }] @returns the .zip bytes */
export function buildZip(files) {
  const locals = [], centrals = []
  let offset = 0
  for (const file of files) {
    const nameBytes = Buffer.from(file.name, 'utf8')
    const crc = crc32(file.data)
    const { time, day } = dosTime(file.date ?? new Date())
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(0, 8)
    local.writeUInt16LE(time, 10); local.writeUInt16LE(day, 12); local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(file.data.length, 18); local.writeUInt32LE(file.data.length, 22); local.writeUInt16LE(nameBytes.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(0, 10); central.writeUInt16LE(time, 12); central.writeUInt16LE(day, 14); central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(file.data.length, 20); central.writeUInt32LE(file.data.length, 24); central.writeUInt16LE(nameBytes.length, 28)
    central.writeUInt32LE(offset, 42)
    locals.push(local, nameBytes, file.data)
    centrals.push(central, nameBytes)
    offset += 30 + nameBytes.length + file.data.length
  }
  const size = centrals.reduce((n, b) => n + b.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(size, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, ...centrals, end])
}

/** Unique names inside a .zip: same-named files get " (2)", " (3)"... */
export function zipNames(entries) {
  const seen = new Map()
  return entries.map((entry) => {
    const ext = extname(entry.name), stem = entry.name.slice(0, entry.name.length - ext.length)
    const n = (seen.get(entry.name.toLowerCase()) ?? 0) + 1
    seen.set(entry.name.toLowerCase(), n)
    return n === 1 ? entry.name : `${stem} (${n})${ext}`
  })
}

export function apply(ctx) {
  // Per-session fold cache: a session is refolded only when its event count changes.
  const folds = new Map()
  let cached = null, inflight = null

  async function scan() {
    const records = await ctx.sessionQuery.listSessions()
    const archived = new Set(ctx.get('workspaceRegistry')?.archivedSessionIds ?? [])
    const titles = new Map()
    try {
      const observed = records.length === 0 ? [] : await ctx.sessionQuery.readTitleSnapshots(records.map((r) => r.header.id))
      for (const o of observed) if (o.status === 'fulfilled' && o.value.title !== undefined) titles.set(o.value.session.id, o.value.title.title)
    } catch (error) { ctx.logger.warn('dsh-files: title read failed', error) }
    const sessions = {}, files = []
    for (const { header } of records) {
      let snapshot
      try { snapshot = await ctx.sessionQuery.readSession(header.id) } catch (error) {
        ctx.logger.warn(`dsh-files: session ${header.id} is unreadable`, error)
        continue
      }
      const events = snapshot.events ?? []
      // A forked session inherits its parent's events; count only its own.
      const ownedFrom = typeof snapshot.inheritedEventCount === 'number' ? snapshot.inheritedEventCount : 0
      const previous = folds.get(header.id)
      let found
      if (previous !== undefined && previous.count === events.length) found = previous.files
      else {
        found = foldSessionFiles(events.slice(ownedFrom), { sessionId: header.id, cwd: header.cwd })
        folds.set(header.id, { count: events.length, files: found })
      }
      if (found.length === 0) continue
      sessions[header.id] = {
        title: titles.get(header.id) ?? '',
        cwd: header.cwd ?? null,
        subagent: header.origin === 'subagent',
        parentId: header.parentSession ?? null,
        archived: archived.has(header.id),
      }
      files.push(...found)
    }
    return { sessions, files }
  }

  const refresh = (force = false) => {
    if (!force && cached !== null && Date.now() - cached.at < CACHE_MS) return Promise.resolve(cached)
    if (inflight !== null) return inflight
    inflight = scan().then((index) => (cached = { at: Date.now(), ...index, byId: new Map(index.files.map((f) => [f.id, f])) }))
    inflight.catch(() => {}).finally(() => { inflight = null })
    return inflight
  }

  /** Host path and size for an entry, or undefined when the bytes are gone. */
  async function locate(entry) {
    const attachments = ctx.get('attachments')
    let path = entry.path
    if (entry.kind !== 'path') {
      try { path = entry.kind === 'image' ? attachments?.imageHostPath?.(entry.attachment) : attachments?.fileHostPath?.(entry.attachment) } catch { path = undefined }
    }
    if (path === undefined) return undefined
    try {
      const info = await stat(path)
      return info.isFile() ? { path, size: info.size, mtime: info.mtimeMs } : undefined
    } catch { return undefined }
  }

  async function withStatus(entry) {
    const found = await locate(entry)
    const status = found === undefined
      ? (entry.kind === 'path' ? 'missing' : 'stored')
      : entry.kind === 'path' && found.mtime > entry.at + 2000 ? 'changed' : 'ok'
    const { attachment, ...rest } = entry
    return { ...rest, ...(found === undefined ? {} : { bytes: found.size, modifiedAt: found.mtime }), status }
  }

  /** Bytes for an attachment with no host path: the store streams it instead. */
  async function* storedBytes(entry) {
    const attachments = ctx.get('attachments')
    if (entry.kind === 'image') {
      const image = await attachments.readImage(entry.attachment)
      yield Buffer.from(image.data ?? image.bytes ?? [])
      return
    }
    yield* attachments.readFileStream(entry.attachment)
  }

  async function readAll(entry) {
    const found = await locate(entry)
    if (found !== undefined) {
      const handle = await open(found.path, 'r')
      try { return await handle.readFile() } finally { await handle.close() }
    }
    if (entry.kind === 'path') return undefined
    const chunks = []
    for await (const chunk of storedBytes(entry)) chunks.push(Buffer.from(chunk))
    return Buffer.concat(chunks)
  }

  const guard = (handler) => async (request) => {
    if (crossOrigin(request)) return jsonResponse(403, { error: 'Forbidden' })
    try { return await handler(request, new URL(request.url)) } catch (error) {
      ctx.logger.warn('dsh-files: request failed', error)
      return jsonResponse(500, { error: error instanceof Error ? error.message : String(error) })
    }
  }

  async function lookup(id) {
    let index = await refresh()
    if (!index.byId.has(id)) index = await refresh(true)
    return index.byId.get(id)
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact', path: ROUTES.list,
    resource: guard(async (_request, url) => {
      const index = await refresh(url.searchParams.get('fresh') === '1')
      const files = await Promise.all(index.files.map(withStatus))
      files.sort((a, b) => b.at - a.at)
      return jsonResponse(200, { generatedAt: Date.now(), sessions: index.sessions, files })
    }),
  }))

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact', path: ROUTES.file,
    resource: guard(async (_request, url) => {
      const entry = await lookup(url.searchParams.get('id') ?? '')
      if (entry === undefined) return jsonResponse(404, { error: 'not-found' })
      const inline = url.searchParams.get('inline') === '1'
      const found = await locate(entry)
      if (found !== undefined) {
        return new Response(Readable.toWeb(createReadStream(found.path)), { status: 200, headers: fileHeaders(entry, found.size, inline) })
      }
      if (entry.kind === 'path') return jsonResponse(410, { error: 'missing' })
      return new Response(Readable.toWeb(Readable.from(storedBytes(entry))), { status: 200, headers: fileHeaders(entry, entry.bytes, inline) })
    }),
  }))

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact', path: ROUTES.zip,
    resource: guard(async (_request, url) => {
      const ids = [...new Set((url.searchParams.get('ids') ?? '').split(',').filter(Boolean))]
      if (ids.length === 0 || ids.length > ZIP_MAX_FILES) return jsonResponse(400, { error: 'bad-request' })
      const entries = []
      for (const id of ids) {
        const entry = await lookup(id)
        if (entry === undefined) return jsonResponse(404, { error: 'not-found' })
        entries.push(entry)
      }
      const names = zipNames(entries)
      const parts = []
      let total = 0
      for (const [i, entry] of entries.entries()) {
        const data = await readAll(entry)
        if (data === undefined) continue // A missing file is left out rather than failing the whole archive.
        total += data.length
        if (total > ZIP_LIMIT) return jsonResponse(413, { error: 'too-large' })
        parts.push({ name: names[i], data, date: new Date(entry.at || Date.now()) })
      }
      if (parts.length === 0) return jsonResponse(410, { error: 'missing' })
      const zip = buildZip(parts)
      const stamp = new Date().toISOString().slice(0, 10)
      return new Response(zip, { status: 200, headers: {
        'content-type': 'application/zip', 'content-length': String(zip.length), 'x-content-type-options': 'nosniff',
        'content-disposition': `attachment; filename="dsh-files-${stamp}.zip"`, 'cache-control': 'no-store',
      } })
    }),
  }))

  refresh().catch((error) => ctx.logger.warn('dsh-files: initial scan failed', error))
}
