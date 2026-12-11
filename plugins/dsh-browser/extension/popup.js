const $ = (id) => document.getElementById(id)
const send = (message) => chrome.runtime.sendMessage(message)

function row(left, right, onRemove) {
  const line = document.createElement('div')
  line.className = 'row'
  const name = document.createElement('span')
  name.textContent = left
  const note = document.createElement('span')
  note.className = 'muted'
  note.textContent = right
  line.append(name, note)
  if (onRemove) {
    const remove = document.createElement('button')
    remove.className = 'link'
    remove.textContent = 'Forget'
    remove.addEventListener('click', onRemove)
    line.append(remove)
  }
  return line
}

async function render() {
  const state = await send({ kind: 'state' })
  const paired = Boolean(state.config?.token)
  $('pair').hidden = paired
  $('paired').hidden = !paired
  if (!paired) {
    $('where').textContent = 'Not paired'
    $('dot').className = 'dot'
    const last = (await chrome.storage.local.get('lastServer')).lastServer
    if (last && !$('server').value) $('server').value = last
    return
  }
  const connection = state.connection
  const fresh = connection && Date.now() - connection.at < 60_000
  const online = fresh && connection.state === 'connected'
  $('where').textContent = `${new URL(state.config.server).host}${online ? '' : connection?.state === 'unpaired' ? ' · unpaired' : ' · connecting…'}`
  $('dot').className = `dot ${online ? 'on' : 'off'}`
  $('stopped-box').hidden = !state.stopped
  $('pause').textContent = state.paused ? 'Resume' : 'Pause'
  $('pause').disabled = state.stopped
  $('stop').disabled = state.stopped
  const tabs = $('tabs')
  tabs.replaceChildren(...(state.tabs.length ? state.tabs.map((t) => row(t.title || t.url, '')) : [Object.assign(document.createElement('span'), { textContent: 'None open.' })]))
  const sites = $('sites')
  const entries = [
    ...state.sessionSites.map((host) => row(host, 'until Chrome closes', async () => { await send({ kind: 'forget-site', host }); render() })),
    ...Object.entries(state.sites).map(([host, rule]) => row(host, rule === 'allow' ? 'always' : 'never', async () => { await send({ kind: 'forget-site', host }); render() })),
  ]
  sites.replaceChildren(...(entries.length ? entries : [row('Every site', 'asks first')]))
}

$('pair-button').addEventListener('click', async () => {
  const error = $('pair-error')
  error.hidden = true
  let server = $('server').value.trim().replace(/\/+$/, '')
  if (!/^https?:\/\//.test(server)) server = `https://${server}`
  try {
    const parsed = new URL(server)
    if (parsed.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) throw new Error('Use the https:// address of your Harness.')
    server = parsed.origin
    const hello = await fetch(`${server}/__browser/hello`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
    if (!hello?.ok) throw new Error('No Harness with browser support answered at that address.')
    const platform = navigator.userAgentData?.platform || navigator.platform || 'this computer'
    const name = `Chrome on ${platform}`
    const response = await fetch(`${server}/__browser/pair`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: $('code').value.trim(), name }) })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(body.error || 'Pairing failed.')
    await chrome.storage.local.set({ config: { server, token: body.token, browserId: body.id, name }, lastServer: server, stopped: false })
    await send({ kind: 'paired' })
    render()
  } catch (e) {
    error.textContent = e.message
    error.hidden = false
  }
})
$('stop').addEventListener('click', async () => { await send({ kind: 'stop' }); render() })
$('resume').addEventListener('click', async () => { await send({ kind: 'resume' }); render() })
$('pause').addEventListener('click', async () => { const state = await send({ kind: 'state' }); await send({ kind: 'pause', paused: !state.paused }); render() })
$('unpair').addEventListener('click', async () => { await send({ kind: 'unpair' }); render() })

render()
setInterval(render, 2000)
