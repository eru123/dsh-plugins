// SKIDDPH Browser: the background worker.
//
// It runs the agent's commands in the agent's own window and tab group, through the Chrome
// debugger, and checks every site against the user's approvals. The connection to the Harness
// (a long poll) lives in an offscreen page, which keeps running while this worker sleeps and
// hands each command here as a message.
import { look, unlabel, overlayVisible, pointOf, focusInfo, clearFocused, scrollPage, fingerprint, ripple, installOverlay, removeOverlay } from './page.js'

const GROUP_TITLE = 'SKIDDPH'
const APPROVAL_MS = 120_000
// Sites agents may never use, whatever the user allowed: password managers, payments, and the
// extension store. Rules match a host and its subdomains.
const BLOCKED = ['1password.com', 'bitwarden.com', 'lastpass.com', 'dashlane.com', 'keepersecurity.com', 'paypal.com', 'chromewebstore.google.com']

// ---- storage ----
const local = {
  get: async (key, fallback) => (await chrome.storage.local.get(key))[key] ?? fallback,
  set: (key, value) => chrome.storage.local.set({ [key]: value }),
}
const session = {
  get: async (key, fallback) => (await chrome.storage.session.get(key))[key] ?? fallback,
  set: (key, value) => chrome.storage.session.set({ [key]: value }),
}

// ---- connection ----
async function ensureOffscreen() {
  const config = await local.get('config', null)
  if (!config?.token) return
  if (await chrome.offscreen.hasDocument()) return
  try {
    await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['WORKERS'], justification: 'Keeps the connection to the SKIDDPH Harness open to receive the agent\'s commands.' })
  } catch (error) {
    if (!String(error?.message).includes('single offscreen')) throw error
  }
}
chrome.runtime.onStartup.addListener(() => { void ensureOffscreen() })
chrome.runtime.onInstalled.addListener(() => { void ensureOffscreen(); chrome.alarms.create('keepalive', { periodInMinutes: 1 }) })
chrome.alarms.onAlarm.addListener(() => { void ensureOffscreen() })

/** Sends the Harness what the popup and the Browser page show. */
async function postStatus() {
  const config = await local.get('config', null)
  if (!config?.token) return
  const tabs = await agentTabs()
  const body = {
    stopped: await local.get('stopped', false),
    paused: await session.get('paused', false),
    tabs: tabs.map((t) => ({ id: t.id, title: t.title, url: t.url })),
  }
  try {
    await fetch(`${config.server}/__browser/status`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${config.token}` }, body: JSON.stringify(body) })
  } catch {
    // The next poll carries on; the Harness reads stale status meanwhile.
  }
}

// ---- sites ----
const siteKey = (host) => host.replace(/^www\./, '').toLowerCase()
const matches = (host, rule) => host === rule || host.endsWith(`.${rule}`)

async function siteDecision(url) {
  let parsed
  try { parsed = new URL(url) } catch { return 'blocked' }
  if (!['http:', 'https:'].includes(parsed.protocol)) return 'blocked'
  const host = siteKey(parsed.hostname)
  if (BLOCKED.some((rule) => matches(host, rule))) return 'blocked'
  const rules = await local.get('sites', {})
  for (const [rule, value] of Object.entries(rules)) if (value === 'deny' && matches(host, rule)) return 'deny'
  for (const [rule, value] of Object.entries(rules)) if (value === 'allow' && matches(host, rule)) return 'allow'
  const allowed = await session.get('sessionSites', [])
  if (allowed.some((rule) => matches(host, rule))) return 'allow'
  return 'ask'
}

const approvals = new Map()
/** Shows the approval page in the agent's tab and waits for the user's answer. */
async function askForSite(tabId, url) {
  const host = siteKey(new URL(url).hostname)
  const id = crypto.randomUUID()
  const page = chrome.runtime.getURL(`approve.html?${new URLSearchParams({ id, host, url })}`)
  await chrome.tabs.update(tabId, { url: page, active: true })
  const tab = await chrome.tabs.get(tabId)
  await chrome.windows.update(tab.windowId, { focused: true, drawAttention: true })
  const decision = await new Promise((resolve) => {
    const timer = setTimeout(() => { approvals.delete(id); resolve('timeout') }, APPROVAL_MS)
    approvals.set(id, (answer) => { clearTimeout(timer); approvals.delete(id); resolve(answer) })
  })
  if (decision === 'always') {
    const rules = await local.get('sites', {})
    await local.set('sites', { ...rules, [host]: 'allow' })
  } else if (decision === 'session') {
    await session.set('sessionSites', [...new Set([...(await session.get('sessionSites', [])), host])])
  } else if (decision === 'never') {
    const rules = await local.get('sites', {})
    await local.set('sites', { ...rules, [host]: 'deny' })
  }
  return { decision, host }
}

// ---- the agent's window and tabs ----
async function agentTabs() {
  const ids = await session.get('tabs', [])
  const tabs = []
  for (const id of ids) {
    try { tabs.push(await chrome.tabs.get(id)) } catch { /* closed */ }
  }
  if (tabs.length !== ids.length) await session.set('tabs', tabs.map((t) => t.id))
  return tabs
}

async function groupTab(tab) {
  let groupId = await session.get('groupId', null)
  try {
    if (groupId !== null) await chrome.tabGroups.get(groupId)
  } catch {
    groupId = null
  }
  // A group lives in one window; a tab elsewhere starts its own group.
  if (groupId !== null && (await chrome.tabGroups.get(groupId)).windowId !== tab.windowId) groupId = null
  groupId = await chrome.tabs.group({ tabIds: [tab.id], ...(groupId !== null ? { groupId } : {}) })
  await chrome.tabGroups.update(groupId, { title: GROUP_TITLE, color: 'orange', collapsed: false })
  await session.set('groupId', groupId)
}

/**
 * A new tab for the agent. Its tabs open in a window of their own, so the user's window,
 * where the Harness page is, stays as it is.
 */
async function newAgentTab() {
  const existing = await agentTabs()
  let tab
  if (existing.length > 0) {
    tab = await chrome.tabs.create({ windowId: existing[0].windowId, url: 'about:blank', active: true })
  } else {
    const window = await chrome.windows.create({ url: 'about:blank', focused: false, width: 1280, height: 860 })
    tab = window.tabs[0]
  }
  await groupTab(tab)
  await session.set('tabs', [...(await session.get('tabs', [])), tab.id])
  await session.set('lastTab', tab.id)
  return tab
}

/** The tab a command acts in: the one named, else the last one used. */
async function targetTab(requested) {
  const tabs = await agentTabs()
  if (requested !== undefined && requested !== null) {
    const tab = tabs.find((t) => t.id === requested)
    if (!tab) throw codeError(`Tab ${requested} is not one of your tabs. Call browser_tabs.`, 'invalid')
    await session.set('lastTab', tab.id)
    return tab
  }
  const last = await session.get('lastTab', null)
  const tab = tabs.find((t) => t.id === last) ?? tabs.at(-1)
  if (!tab) throw codeError('You have no tab open yet. Call browser_open first.', 'invalid')
  return tab
}

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const ids = await session.get('tabs', [])
  if (ids.includes(tabId)) {
    await session.set('tabs', ids.filter((id) => id !== tabId))
    attached.delete(tabId)
    void postStatus()
  }
})

// Keep the overlay on agent tabs across page loads.
chrome.tabs.onUpdated.addListener(async (tabId, change) => {
  if (change.status !== 'complete') return
  const ids = await session.get('tabs', [])
  if (!ids.includes(tabId) || await local.get('stopped', false)) return
  void overlay(tabId)
})

async function overlay(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, func: installOverlay, args: [{ paused: await session.get('paused', false) }] })
  } catch {
    // Pages the extension may not script (the approval page, error pages) go without.
  }
}

// ---- the debugger ----
const attached = new Set()
async function attach(tabId) {
  if (attached.has(tabId)) return
  try {
    await chrome.debugger.attach({ tabId }, '1.3')
  } catch (error) {
    if (!String(error?.message).includes('Already attached')) throw error
  }
  attached.add(tabId)
  await cdp(tabId, 'Page.enable')
}

chrome.debugger.onDetach.addListener(async (source, reason) => {
  attached.delete(source.tabId)
  // Cancel on Chrome's "is debugging this browser" bar is the user saying stop.
  if (reason === 'canceled_by_user') await stopAll()
})

const cdp = (tabId, method, params = {}) => chrome.debugger.sendCommand({ tabId }, method, params)

/** Runs one of page.js's functions in the page and returns its value. */
async function run(tabId, fn, arg) {
  const result = await cdp(tabId, 'Runtime.evaluate', {
    expression: `(${fn.toString()})(${JSON.stringify(arg ?? null)})`,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true,
  })
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description?.split('\n')[0] || 'The page script failed.')
  return result.result.value
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Waits for a tab to finish loading, up to a limit. */
async function settled(tabId, limitMs = 15_000) {
  const end = Date.now() + limitMs
  await sleep(150)
  while (Date.now() < end) {
    const tab = await chrome.tabs.get(tabId)
    if (tab.status === 'complete') return tab
    await sleep(150)
  }
  return chrome.tabs.get(tabId)
}

/** Brings the agent's tab to the front of its window, so Chrome renders it for screenshots. */
async function front(tabId) {
  const tab = await chrome.tabs.get(tabId)
  if (!tab.active) await chrome.tabs.update(tabId, { active: true })
  const window = await chrome.windows.get(tab.windowId)
  if (window.state === 'minimized') await chrome.windows.update(tab.windowId, { state: 'normal' })
}

async function capture(tabId, { format = 'jpeg', fullPage = false, maxWidth = 1280 } = {}) {
  await front(tabId)
  await run(tabId, overlayVisible, false)
  try {
    if (fullPage) {
      const metrics = await cdp(tabId, 'Page.getLayoutMetrics')
      const size = metrics.cssContentSize ?? metrics.contentSize
      const shot = await cdp(tabId, 'Page.captureScreenshot', {
        format: 'png', captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: Math.ceil(size.width), height: Math.min(Math.ceil(size.height), 16_000), scale: 1 },
      })
      return { data: shot.data, width: Math.ceil(size.width), height: Math.min(Math.ceil(size.height), 16_000) }
    }
    const view = await run(tabId, () => ({ w: window.innerWidth, h: window.innerHeight }))
    const scale = Math.min(1, maxWidth / view.w)
    const shot = await cdp(tabId, 'Page.captureScreenshot', {
      format, ...(format === 'jpeg' ? { quality: 72 } : {}),
      clip: { x: 0, y: 0, width: view.w, height: view.h, scale },
    })
    return { data: shot.data, width: Math.round(view.w * scale), height: Math.round(view.h * scale) }
  } finally {
    await run(tabId, overlayVisible, true).catch(() => {})
  }
}

// ---- input ----
const KEYS = {
  Enter: { code: 'Enter', keyCode: 13, text: '\r' }, Tab: { code: 'Tab', keyCode: 9 }, Escape: { code: 'Escape', keyCode: 27 },
  Backspace: { code: 'Backspace', keyCode: 8 }, Delete: { code: 'Delete', keyCode: 46 },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 }, ArrowDown: { code: 'ArrowDown', keyCode: 40 }, ArrowLeft: { code: 'ArrowLeft', keyCode: 37 }, ArrowRight: { code: 'ArrowRight', keyCode: 39 },
  PageUp: { code: 'PageUp', keyCode: 33 }, PageDown: { code: 'PageDown', keyCode: 34 }, Home: { code: 'Home', keyCode: 36 }, End: { code: 'End', keyCode: 35 }, Space: { code: 'Space', keyCode: 32, text: ' ' },
}

async function press(tabId, key) {
  const spec = KEYS[key]
  if (!spec) throw codeError(`"${key}" is not a key this tool presses. Use one of: ${Object.keys(KEYS).join(', ')}.`, 'invalid')
  const base = { key: key === 'Space' ? ' ' : key, code: spec.code, windowsVirtualKeyCode: spec.keyCode, nativeVirtualKeyCode: spec.keyCode }
  await cdp(tabId, 'Input.dispatchKeyEvent', { type: spec.text ? 'keyDown' : 'rawKeyDown', ...base, ...(spec.text ? { text: spec.text, unmodifiedText: spec.text } : {}) })
  await cdp(tabId, 'Input.dispatchKeyEvent', { type: 'keyUp', ...base })
}

async function clickAt(tabId, x, y) {
  await cdp(tabId, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await cdp(tabId, 'Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
  await cdp(tabId, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
  void run(tabId, ripple, { x, y }).catch(() => {})
}

// ---- commands ----
function codeError(message, code) {
  return Object.assign(new Error(message), { code })
}

/** Refuses to act on a page whose site the user has not allowed. */
async function checkSite(tab) {
  const url = tab.pendingUrl || tab.url || ''
  if (url === '' || url === 'about:blank' || url.startsWith(chrome.runtime.getURL(''))) return
  const decision = await siteDecision(url)
  if (decision === 'allow') return
  const host = (() => { try { return new URL(url).hostname } catch { return url } })()
  if (decision === 'blocked') throw codeError(`${host} is a site agents may never use. Ask the user to do this part.`, 'blocked')
  if (decision === 'deny') throw codeError(`The user does not allow agents on ${host}.`, 'denied')
  throw codeError(`This tab is now on ${host}, which the user has not allowed. Call browser_open with that URL to ask.`, 'denied')
}

/** After an action: when the page left for a site that is not allowed, go back and refuse. */
async function guardNavigation(tabId) {
  const tab = await settled(tabId, 8_000)
  try {
    await checkSite(tab)
  } catch (error) {
    await chrome.tabs.goBack(tabId).catch(() => {})
    throw error
  }
  return tab
}

async function prepared(args) {
  const tab = await targetTab(args.tab)
  await checkSite(tab)
  await attach(tab.id)
  await overlay(tab.id)
  return tab
}

const handlers = {
  async tabs() {
    const last = await session.get('lastTab', null)
    return { tabs: (await agentTabs()).map((t) => ({ id: t.id, title: t.title, url: t.url, active: t.id === last })) }
  },

  async open(args) {
    const decision = await siteDecision(args.url)
    if (decision === 'blocked') throw codeError(`${new URL(args.url).hostname} is a site agents may never use. Ask the user to do this part.`, 'blocked')
    if (decision === 'deny') throw codeError(`The user does not allow agents on ${new URL(args.url).hostname}.`, 'denied')
    let tab = null
    if (!args.newTab) {
      const last = await session.get('lastTab', null)
      tab = (await agentTabs()).find((t) => t.id === last) ?? null
    }
    if (!tab) tab = await newAgentTab()
    await session.set('lastTab', tab.id)
    if (decision === 'ask') {
      const answer = await askForSite(tab.id, args.url)
      if (answer.decision === 'timeout') throw codeError(`The user did not answer the request to use ${answer.host} within two minutes.`, 'denied')
      if (answer.decision === 'deny' || answer.decision === 'never') throw codeError(`The user did not allow agents on ${answer.host}.`, 'denied')
    }
    await attach(tab.id)
    await cdp(tab.id, 'Page.navigate', { url: args.url })
    const loaded = await settled(tab.id)
    await overlay(tab.id)
    void postStatus()
    return { tabId: tab.id, url: loaded.url, title: loaded.title }
  },

  async look(args) {
    const tab = await prepared(args)
    const page = await run(tab.id, look, { labels: true, text: args.text !== false })
    let shot
    try {
      shot = await capture(tab.id, { format: 'jpeg' })
    } finally {
      await run(tab.id, unlabel).catch(() => {})
    }
    return { ...page, image64: shot.data, mediaType: 'image/jpeg', width: shot.width, height: shot.height }
  },

  async click(args) {
    const tab = await prepared(args)
    let point
    if (args.element !== undefined && args.element !== null) {
      point = await run(tab.id, pointOf, args.element)
      if (!point) throw codeError(`There is no element ${args.element} on the page now. Call browser_look again.`, 'invalid')
    } else {
      point = { x: args.x, y: args.y, name: `the point ${args.x},${args.y}` }
    }
    const before = await run(tab.id, fingerprint)
    await clickAt(tab.id, point.x, point.y)
    await sleep(500)
    const after = await guardNavigation(tab.id)
    const now = await run(tab.id, fingerprint).catch(() => '')
    return { clicked: point.name ? `"${point.name}"` : 'the element', changed: before !== now, url: after.url, title: after.title }
  },

  async type(args) {
    const tab = await prepared(args)
    if (args.element !== undefined && args.element !== null) {
      const point = await run(tab.id, pointOf, args.element)
      if (!point) throw codeError(`There is no element ${args.element} on the page now. Call browser_look again.`, 'invalid')
      await clickAt(tab.id, point.x, point.y)
      await sleep(150)
    }
    const focus = await run(tab.id, focusInfo)
    if (focus.secret) throw codeError('That field takes a password, a card number or a one-time code. Ask the user to fill it in.', 'blocked')
    if (args.text && !focus.editable) throw codeError('No text field has focus. Give element to focus one first.', 'invalid')
    const before = await run(tab.id, fingerprint)
    if (args.clear) await run(tab.id, clearFocused)
    if (args.text) await cdp(tab.id, 'Input.insertText', { text: args.text })
    if (args.key) await press(tab.id, args.key)
    await sleep(args.key ? 500 : 100)
    const after = await guardNavigation(tab.id)
    const now = await run(tab.id, fingerprint).catch(() => '')
    return { changed: before !== now, url: after.url, title: after.title }
  },

  async scroll(args) {
    const tab = await prepared(args)
    return run(tab.id, scrollPage, { direction: args.direction, element: args.element })
  },

  async screenshot(args) {
    const tab = await prepared(args)
    const shot = await capture(tab.id, { format: 'png', fullPage: Boolean(args.fullPage), maxWidth: 4096 })
    const current = await chrome.tabs.get(tab.id)
    return { image64: shot.data, mediaType: 'image/png', width: shot.width, height: shot.height, url: current.url, title: current.title }
  },
}

/** Waits while the user has paused control. */
async function whilePaused() {
  while (await session.get('paused', false)) {
    if (await local.get('stopped', false)) return
    await sleep(500)
  }
}

async function execute(command) {
  if (await local.get('stopped', false)) throw codeError('The user stopped browser control. Do not use the browser again unless the user asks.', 'stopped')
  await whilePaused()
  if (await local.get('stopped', false)) throw codeError('The user stopped browser control. Do not use the browser again unless the user asks.', 'stopped')
  const handler = handlers[command.type]
  if (!handler) throw codeError(`Unknown command ${command.type}.`, 'invalid')
  return handler(command.args ?? {})
}

async function stopAll() {
  await local.set('stopped', true)
  await session.set('paused', false)
  for (const tab of await agentTabs()) {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: removeOverlay }).catch(() => {})
    if (attached.has(tab.id)) await chrome.debugger.detach({ tabId: tab.id }).catch(() => {})
  }
  attached.clear()
  for (const [, resolve] of approvals) resolve('deny')
  await postStatus()
}

async function setPaused(paused) {
  await session.set('paused', paused)
  for (const tab of await agentTabs()) void overlay(tab.id)
  await postStatus()
}

// ---- messages from the offscreen page, the overlay, the popup and the approval page ----
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  ;(async () => {
    switch (message?.kind) {
      case 'command':
        try {
          return { ok: true, value: await execute(message.command) }
        } catch (error) {
          return { ok: false, error: error.message, code: error.code ?? 'error' }
        }
      case 'overlay':
        if (message.action === 'stop') await stopAll()
        if (message.action === 'pause') await setPaused(!(await session.get('paused', false)))
        return { ok: true }
      case 'approval': {
        const resolve = approvals.get(message.id)
        if (resolve) resolve(message.decision)
        return { ok: Boolean(resolve) }
      }
      case 'stop': await stopAll(); return { ok: true }
      case 'resume': await local.set('stopped', false); await postStatus(); return { ok: true }
      case 'pause': await setPaused(Boolean(message.paused)); return { ok: true }
      case 'paired': await ensureOffscreen(); await postStatus(); return { ok: true }
      case 'unpair':
        await stopAll()
        await local.set('config', null)
        await local.set('stopped', false)
        if (await chrome.offscreen.hasDocument()) await chrome.offscreen.closeDocument()
        return { ok: true }
      case 'status': await postStatus(); return { ok: true }
      case 'config': return { ok: true, config: await local.get('config', null) }
      case 'connection': await session.set('connection', message.connection); return { ok: true }
      case 'state': return {
        ok: true,
        config: await local.get('config', null),
        stopped: await local.get('stopped', false),
        paused: await session.get('paused', false),
        sites: await local.get('sites', {}),
        sessionSites: await session.get('sessionSites', []),
        tabs: (await agentTabs()).map((t) => ({ id: t.id, title: t.title, url: t.url })),
        connection: await session.get('connection', null),
      }
      case 'forget-site': {
        const rules = await local.get('sites', {})
        delete rules[message.host]
        await local.set('sites', rules)
        await session.set('sessionSites', (await session.get('sessionSites', [])).filter((h) => h !== message.host))
        return { ok: true }
      }
      default:
        return { ok: false, error: 'unknown message' }
    }
  })().then(sendResponse, (error) => sendResponse({ ok: false, error: error.message }))
  return true
})
