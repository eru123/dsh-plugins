// Functions that run inside the controlled page. The background worker sends each one through the
// debugger as source text (Runtime.evaluate), so each must be self-contained: no closures, no
// imports. They mark elements with data-dshb="n" and draw into nodes whose ids start with __dshb.

/** Numbers the visible clickable elements, optionally draws their labels, and reads the page. */
export function look(options) {
  const MAX = 150
  for (const el of document.querySelectorAll('[data-dshb]')) el.removeAttribute('data-dshb')
  document.getElementById('__dshb_labels')?.remove()
  const W = window.innerWidth
  const H = window.innerHeight
  const selector = [
    'a[href]', 'button', 'input:not([type=hidden])', 'textarea', 'select', 'summary', 'label[for]',
    '[role=button]', '[role=link]', '[role=tab]', '[role=menuitem]', '[role=checkbox]', '[role=radio]', '[role=switch]',
    '[role=option]', '[role=combobox]', '[role=textbox]', '[role=treeitem]', '[contenteditable=""]', '[contenteditable=true]',
    '[onclick]', '[tabindex]:not([tabindex="-1"])',
  ].join(',')
  const clean = (text, max = 80) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
  const roleOf = (el) => {
    const role = el.getAttribute('role')
    if (role) return role
    const tag = el.tagName.toLowerCase()
    if (tag === 'a') return 'link'
    if (tag === 'select') return 'combobox'
    if (tag === 'textarea') return 'textbox'
    if (tag === 'summary') return 'button'
    if (tag === 'input') {
      const type = (el.getAttribute('type') || 'text').toLowerCase()
      return ({ checkbox: 'checkbox', radio: 'radio', submit: 'button', button: 'button', reset: 'button', image: 'button', range: 'slider', file: 'file' })[type] || 'textbox'
    }
    if (el.isContentEditable) return 'textbox'
    return tag === 'button' ? 'button' : 'clickable'
  }
  const nameOf = (el) => {
    const labelled = el.getAttribute('aria-labelledby')
    if (labelled) {
      const text = labelled.split(/\s+/).map((id) => document.getElementById(id)?.innerText ?? '').join(' ')
      if (clean(text)) return clean(text)
    }
    const direct = el.getAttribute('aria-label') || el.getAttribute('title')
    if (direct) return clean(direct)
    if (el.labels?.length) return clean([...el.labels].map((l) => l.innerText).join(' '))
    const text = clean(el.innerText || el.textContent)
    if (text) return text
    return clean(el.getAttribute('placeholder') || el.getAttribute('alt') || el.querySelector?.('img[alt]')?.getAttribute('alt') || el.getAttribute('name') || (el.tagName === 'INPUT' && ['submit', 'button'].includes(el.type) ? el.value : ''))
  }
  const valueOf = (el) => {
    if (el.tagName === 'INPUT') {
      if (el.type === 'password') return el.value ? '••••' : ''
      if (['checkbox', 'radio', 'submit', 'button', 'file'].includes(el.type)) return ''
      return clean(el.value, 60)
    }
    if (el.tagName === 'TEXTAREA') return clean(el.value, 60)
    if (el.tagName === 'SELECT') return clean(el.selectedOptions?.[0]?.text, 60)
    return ''
  }
  const stateOf = (el) => {
    const states = []
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') states.push('disabled')
    if (el.checked || el.getAttribute('aria-checked') === 'true') states.push('checked')
    if (el.getAttribute('aria-selected') === 'true') states.push('selected')
    const expanded = el.getAttribute('aria-expanded')
    if (expanded) states.push(expanded === 'true' ? 'expanded' : 'collapsed')
    if (document.activeElement === el) states.push('focused')
    return states.join(', ')
  }
  const chosen = new Set()
  const elements = []
  for (const el of document.querySelectorAll(selector)) {
    if (elements.length >= MAX) break
    if (el.closest('#__dshb_overlay')) continue
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.right <= 0 || r.top >= H || r.left >= W) continue
    const style = getComputedStyle(el)
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) continue
    const cx = Math.min(Math.max(r.left + r.width / 2, 1), W - 1)
    const cy = Math.min(Math.max(r.top + r.height / 2, 1), H - 1)
    const hit = document.elementFromPoint(cx, cy)
    if (hit && !(hit === el || el.contains(hit) || hit.contains(el) || hit.closest('label')?.control === el)) continue
    // A link wrapping a button is one target, not two.
    let parent = el.parentElement
    let nested = false
    while (parent) {
      if (chosen.has(parent) && !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) { nested = true; break }
      parent = parent.parentElement
    }
    if (nested) continue
    chosen.add(el)
    const n = elements.length + 1
    el.setAttribute('data-dshb', String(n))
    elements.push({ n, role: roleOf(el), name: nameOf(el), value: valueOf(el), state: stateOf(el), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) })
  }
  if (options?.labels) {
    const layer = document.createElement('div')
    layer.id = '__dshb_labels'
    layer.style.cssText = 'position:fixed;inset:0;z-index:2147483646;pointer-events:none;'
    for (const e of elements) {
      const box = document.createElement('div')
      box.style.cssText = `position:fixed;left:${e.x}px;top:${e.y}px;width:${e.w}px;height:${e.h}px;outline:1.5px solid rgba(240,124,51,.9);border-radius:3px;`
      const tag = document.createElement('div')
      tag.textContent = String(e.n)
      tag.style.cssText = `position:fixed;left:${Math.max(0, Math.min(e.x - 2, W - 26))}px;top:${Math.max(0, e.y - 14)}px;padding:0 3px;font:700 11px/14px system-ui,sans-serif;color:#fff;background:#f07c33;border-radius:3px;`
      layer.append(box, tag)
    }
    document.documentElement.append(layer)
  }
  const max = document.documentElement.scrollHeight - H
  let text = ''
  if (options?.text) {
    text = (document.body?.innerText ?? '').split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n').slice(0, 4000)
  }
  return {
    url: location.href,
    title: document.title,
    width: W,
    height: H,
    dpr: window.devicePixelRatio || 1,
    scroll: max > 0 ? Math.round((window.scrollY / max) * 100) : 0,
    elements,
    text,
  }
}

/** Removes the labels look drew. */
export function unlabel() {
  document.getElementById('__dshb_labels')?.remove()
  return true
}

/** Shows or hides the control overlay, so screenshots show the page alone. */
export function overlayVisible(visible) {
  const host = document.getElementById('__dshb_overlay')
  if (host) host.style.display = visible ? '' : 'none'
  return true
}

/** The centre of a numbered element, scrolled into view first when it is off screen. */
export function pointOf(n) {
  const el = document.querySelector(`[data-dshb="${n}"]`)
  if (!el) return null
  let r = el.getBoundingClientRect()
  if (r.top < 0 || r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth) {
    el.scrollIntoView({ block: 'center', inline: 'center' })
    r = el.getBoundingClientRect()
  }
  const name = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.getAttribute('title') || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 60)
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, name }
}

/** What has focus, so typing can refuse secrets. */
export function focusInfo() {
  let el = document.activeElement
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
  if (!el || el === document.body) return { editable: false }
  const autocomplete = (el.getAttribute('autocomplete') || '').toLowerCase()
  const type = (el.getAttribute('type') || '').toLowerCase()
  const name = `${el.getAttribute('name') || ''} ${el.id || ''}`.toLowerCase()
  const secret = type === 'password'
    || /^(cc-|current-password|new-password|one-time-code)/.test(autocomplete)
    || /(card.?number|cardnum|cvc|cvv|security.?code|\bpin\b|otp)/.test(name)
  const editable = el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'submit', 'button', 'file'].includes(type))
  return { editable, secret }
}

/** Empties the focused field the way typing would, so the page hears an input event. */
export function clearFocused() {
  const el = document.activeElement
  if (!el) return false
  if ('value' in el) {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set
    setter ? setter.call(el, '') : (el.value = '')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  }
  if (el.isContentEditable) {
    document.execCommand('selectAll')
    document.execCommand('delete')
    return true
  }
  return false
}

/** Scrolls the page or an element. Resolves to how far down the page is, in percent. */
export function scrollPage(options) {
  const target = options.element ? document.querySelector(`[data-dshb="${options.element}"]`) : null
  const box = target ?? document.scrollingElement ?? document.documentElement
  const step = (target ? target.clientHeight : window.innerHeight) * 0.85
  if (options.direction === 'down') box.scrollBy({ top: step, behavior: 'instant' })
  if (options.direction === 'up') box.scrollBy({ top: -step, behavior: 'instant' })
  if (options.direction === 'top') box.scrollTo({ top: 0, behavior: 'instant' })
  if (options.direction === 'bottom') box.scrollTo({ top: box.scrollHeight, behavior: 'instant' })
  const max = document.documentElement.scrollHeight - window.innerHeight
  return { scroll: max > 0 ? Math.round((window.scrollY / max) * 100) : 0 }
}

/** A cheap fingerprint of the page, to tell whether an action changed it. */
export function fingerprint() {
  const body = document.body?.innerText ?? ''
  return `${location.href}|${document.title}|${body.length}|${document.querySelectorAll('*').length}`
}

/** A ring where the agent clicked, fading out. */
export function ripple(point) {
  const ring = document.createElement('div')
  ring.id = '__dshb_ripple'
  ring.style.cssText = `position:fixed;left:${point.x - 14}px;top:${point.y - 14}px;width:28px;height:28px;border-radius:50%;border:3px solid #f07c33;background:rgba(240,124,51,.18);z-index:2147483647;pointer-events:none;transition:transform .6s ease,opacity .6s ease;`
  document.documentElement.append(ring)
  requestAnimationFrame(() => { ring.style.transform = 'scale(1.8)'; ring.style.opacity = '0' })
  setTimeout(() => ring.remove(), 700)
  return true
}

/**
 * The control overlay, run in the extension's isolated world through chrome.scripting so its
 * buttons can message the worker: an orange frame and a bar with Pause and Stop.
 */
export function installOverlay(state) {
  let host = document.getElementById('__dshb_overlay')
  if (!host) {
    host = document.createElement('div')
    host.id = '__dshb_overlay'
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;'
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = `<style>
      .frame{position:fixed;inset:0;border:3px solid #f07c33;pointer-events:none}
      .bar{position:fixed;left:14px;bottom:14px;display:flex;align-items:center;gap:8px;padding:6px 6px 6px 12px;border-radius:999px;background:#18202b;color:#fff;font:600 12.5px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:0 8px 22px rgba(0,0,0,.28);pointer-events:auto;user-select:none}
      .dot{width:8px;height:8px;border-radius:50%;background:#f07c33}
      .dim{color:#98a2b3;font-weight:500}
      button{all:unset;cursor:pointer;padding:4px 11px;border-radius:999px;font:inherit;font-size:12px}
      .pause{background:#344054;color:#fff}.stop{background:#fff;color:#18202b}
      .hide{all:unset;cursor:pointer;color:#98a2b3;padding:0 4px;font-size:14px}
    </style><div class="frame"></div><div class="bar"><span class="dot"></span><span class="label">SKIDDPH Harness is controlling this tab</span><span class="dim state"></span><button class="pause"></button><button class="stop">Stop</button><button class="hide" title="Move">⇵</button></div>`
    root.querySelector('.stop').addEventListener('click', () => chrome.runtime.sendMessage({ kind: 'overlay', action: 'stop' }))
    root.querySelector('.pause').addEventListener('click', () => chrome.runtime.sendMessage({ kind: 'overlay', action: 'pause' }))
    root.querySelector('.hide').addEventListener('click', () => {
      const bar = root.querySelector('.bar')
      const top = bar.style.top === '14px'
      bar.style.top = top ? '' : '14px'
      bar.style.bottom = top ? '14px' : 'auto'
    })
    document.documentElement.append(host)
  }
  const root = host.shadowRoot
  root.querySelector('.pause').textContent = state.paused ? 'Resume' : 'Pause'
  root.querySelector('.state').textContent = state.paused ? '· paused' : ''
  return true
}

/** Takes the overlay away when control ends. */
export function removeOverlay() {
  document.getElementById('__dshb_overlay')?.remove()
  document.getElementById('__dshb_labels')?.remove()
  for (const el of document.querySelectorAll('[data-dshb]')) el.removeAttribute('data-dshb')
  return true
}
