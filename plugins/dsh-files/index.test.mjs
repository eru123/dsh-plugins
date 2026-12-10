// Run: node --test plugins/dsh-files/index.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { apply, buildZip, foldSessionFiles, ROUTES, typeOf, zipNames } from './index.js'

const temp = (t) => { const dir = mkdtempSync(join(tmpdir(), 'dsh-files-')); t.after(() => rmSync(dir, { recursive: true, force: true })); return dir }
const user = (time, content, kind = 'user') => ({ type: 'user/message', time, data: { role: 'user', content, source: { kind } } })
const result = (time, diffs, operation, isError = false) => ({ type: 'tool/result', time, data: { message: { isError }, meta: { diffs, ...(operation ? { operation } : {}) } } })
const presented = (time, files) => ({ type: 'deliverables/presented', time, data: { files } })

test('fold: uploads, presented, created and edited files, one entry per path', () => {
  const events = [
    user(1, [{ type: 'text', text: 'here' }, { type: 'file', attachment: { attachmentId: 'abc123', name: 'ledger.xlsx', bytes: 86 } },
      { type: 'image', attachment: { attachmentId: 'img999', mediaType: 'image/png', bytes: 5, width: 40, height: 20 } }]),
    user(2, [{ type: 'file', attachment: { attachmentId: 'relay', name: 'x.txt', bytes: 1 } }], 'dispatcher-relay'),
    result(3, [{ path: '/w/report.md', oldText: null, newText: 'a\nb' }], 'create'),
    result(4, [{ path: '/w/report.md', oldText: 'a', newText: 'a\nc' }]),
    result(5, [{ path: '/w/src/Button.tsx', oldText: 'x\ny', newText: 'x\nz\nw' }], 'update'),
    result(6, [{ path: '/w/fail.txt', oldText: null, newText: 'no' }], 'create', true),
    presented(7, [{ path: 'out/chart.png', description: 'Q3 chart' }]),
    presented(8, [{ path: '/w/src/Button.tsx' }]),
  ]
  const files = foldSessionFiles(events, { sessionId: 's1', cwd: '/w' })
  const by = Object.fromEntries(files.map((f) => [f.name, f]))
  assert.deepEqual(Object.keys(by).sort(), ['Button.tsx', 'chart.png', 'image-img999.png', 'ledger.xlsx', 'report.md'])
  assert.equal(by['ledger.xlsx'].source, 'uploaded'); assert.equal(by['ledger.xlsx'].kind, 'file')
  assert.deepEqual(by['image-img999.png'].dimensions, { width: 40, height: 20 })
  assert.equal(by['report.md'].source, 'generated', 'created by the agent, then edited')
  assert.equal(by['report.md'].edits, 2); assert.equal(by['report.md'].at, 4); assert.equal(by['report.md'].firstAt, 3)
  assert.equal(by['Button.tsx'].source, 'generated', 'presented wins'); assert.equal(by['Button.tsx'].added, 2); assert.equal(by['Button.tsx'].removed, 1)
  assert.equal(by['chart.png'].path, '/w/out/chart.png'); assert.equal(by['chart.png'].description, 'Q3 chart')
  assert.equal(by['chart.png'].type, 'image/png')
  assert.equal(new Set(files.map((f) => f.id)).size, files.length)
  assert.notEqual(foldSessionFiles(events, { sessionId: 's2', cwd: '/w' })[0].id, files[0].id, 'ids are per session')
})

test('an edit to a file that existed before stays edited', () => {
  const [entry] = foldSessionFiles([result(1, [{ path: '/w/a.js', oldText: 'x', newText: 'y' }], 'update')], { sessionId: 's', cwd: '/w' })
  assert.equal(entry.source, 'edited')
})

test('zip archives are valid and names are made unique', (t) => {
  const dir = temp(t)
  const names = zipNames([{ name: 'a.txt' }, { name: 'A.txt' }, { name: 'b' }, { name: 'a.txt' }])
  assert.deepEqual(names, ['a.txt', 'A (2).txt', 'b', 'a (3).txt'])
  const zip = buildZip([{ name: 'hello.txt', data: Buffer.from('hello world\n') }, { name: 'dir é/data.bin', data: Buffer.from([0, 1, 2, 255]) }])
  writeFileSync(join(dir, 'x.zip'), zip)
  const out = execFileSync('python3', ['-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print("|".join(n+":"+str(len(z.read(n))) for n in z.namelist()))', join(dir, 'x.zip')], { encoding: 'utf8' })
  assert.equal(out.trim(), 'hello.txt:12|dir é/data.bin:4')
  assert.equal(typeOf('X.PNG'), 'image/png'); assert.equal(typeOf('noext'), 'application/octet-stream')
})

function host(dir, events) {
  const routes = new Map()
  const ctx = {
    logger: { warn() {} },
    effect: (fn) => fn(),
    get: (name) => (name === 'attachments' ? { fileHostPath: (ref) => (ref.attachmentId === 'up1' ? join(dir, 'upload.bin') : undefined), async *readFileStream() { yield Buffer.from('streamed') } } : undefined),
    webServer: { register: (route) => { routes.set(route.path, route.resource); return () => {} } },
    sessionQuery: {
      listSessions: async () => [{ header: { id: 's1', cwd: dir } }, { header: { id: 'empty', cwd: dir } }],
      readTitleSnapshots: async () => [{ status: 'fulfilled', value: { session: { id: 's1' }, title: { title: 'Q3 report' } } }],
      readSession: async (id) => ({ events: id === 's1' ? events : [] }),
    },
  }
  apply(ctx)
  const call = (path, headers = {}) => routes.get(path.split('?')[0])(new Request(`http://dsh${path}`, { headers: { host: 'dsh', ...headers } }))
  return { call }
}

test('routes: list with status, safe inline headers, zip, and nothing outside the index', async (t) => {
  const dir = temp(t)
  writeFileSync(join(dir, 'chart.png'), Buffer.from([137, 80, 78, 71]))
  writeFileSync(join(dir, 'page.html'), '<script>alert(1)</script>')
  writeFileSync(join(dir, 'upload.bin'), 'uploaded!')
  const old = Date.now() / 1000 - 3 * 3600 // before the presenting event
  utimesSync(join(dir, 'chart.png'), old, old)
  const events = [
    user(Date.now() - 7200_000, [{ type: 'file', attachment: { attachmentId: 'up1', name: 'data.csv', bytes: 9 } }, { type: 'file', attachment: { attachmentId: 'up2', name: 'notes.txt', bytes: 8 } }]),
    presented(Date.now() - 7200_000, [{ path: 'chart.png' }, { path: 'page.html' }, { path: 'gone.txt' }]),
  ]
  const { call } = host(dir, events)
  const list = await (await call(ROUTES.list)).json()
  assert.deepEqual(Object.keys(list.sessions), ['s1']); assert.equal(list.sessions.s1.title, 'Q3 report')
  const by = Object.fromEntries(list.files.map((f) => [f.name, f]))
  assert.equal(by['chart.png'].status, 'ok'); assert.equal(by['chart.png'].bytes, 4)
  assert.equal(by['page.html'].status, 'changed', 'written after it was presented')
  assert.equal(by['gone.txt'].status, 'missing'); assert.equal(by['notes.txt'].status, 'stored')
  assert.equal(by['data.csv'].attachment, undefined, 'attachment refs stay on the Host')

  const png = await call(`${ROUTES.file}?id=${by['chart.png'].id}&inline=1`)
  assert.equal(png.headers.get('content-type'), 'image/png'); assert.match(png.headers.get('content-disposition'), /^inline/)
  assert.match(png.headers.get('content-security-policy'), /sandbox/); assert.equal(png.headers.get('x-content-type-options'), 'nosniff')
  const html = await call(`${ROUTES.file}?id=${by['page.html'].id}&inline=1`)
  assert.equal(html.headers.get('content-type'), 'text/plain; charset=utf-8', 'HTML is never rendered')
  const download = await call(`${ROUTES.file}?id=${by['page.html'].id}`)
  assert.equal(download.headers.get('content-type'), 'application/octet-stream'); assert.match(download.headers.get('content-disposition'), /^attachment/)
  assert.equal(await (await call(`${ROUTES.file}?id=${by['data.csv'].id}`)).text(), 'uploaded!')
  assert.equal(await (await call(`${ROUTES.file}?id=${by['notes.txt'].id}`)).text(), 'streamed')
  assert.equal((await call(`${ROUTES.file}?id=${by['gone.txt'].id}`)).status, 410)
  assert.equal((await call(`${ROUTES.file}?id=../../etc/passwd`)).status, 404)
  assert.equal((await call(ROUTES.list, { origin: 'http://evil.example' })).status, 403)
  assert.equal((await call(ROUTES.list, { 'sec-fetch-site': 'cross-site' })).status, 403)

  const zip = await call(`${ROUTES.zip}?ids=${[by['chart.png'].id, by['data.csv'].id, by['gone.txt'].id].join(',')}`)
  assert.equal(zip.status, 200)
  const file = join(dir, 'out.zip'); writeFileSync(file, Buffer.from(await zip.arrayBuffer()))
  const names = execFileSync('python3', ['-c', 'import sys,zipfile;print(",".join(sorted(zipfile.ZipFile(sys.argv[1]).namelist())))', file], { encoding: 'utf8' }).trim()
  assert.equal(names, 'chart.png,data.csv', 'missing files are skipped')
  assert.equal((await call(`${ROUTES.zip}?ids=`)).status, 400)
})
