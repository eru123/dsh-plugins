/**
 * @local/dsh-session-mention: browser half (hand-authored Client Modules lazy-CJS format).
 *
 *   composer: typing `#` opens the session menu (other, non-blank, non-archived sessions); a pick
 *               inserts an atomic `#Title` chip. Clicking the chip opens that session.
 *   on send: the chip serializes to the canonical `@[title](dsh-session:<id>)` mention, which the
 *               Host validates and turns into a bounded snapshot of the referenced session as model
 *               context (dsh-session-reference). A hand-typed `#title` is never rewritten.
 *   transcript: the mention renders as an interactive `#Title` chip with a hover card (folder,
 *               activity, status); click opens the session.
 *
 * Requires the shared core patch core-patches/input-triggers.mjs so `#` is a trigger character.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-session-mention',
  factory(require) {
    const React = require('react')
    const { createPortal } = require('react-dom')
    const { createRoot } = require('react-dom/client')
    const { jsx, jsxs } = require('react/jsx-runtime')
    const { useState, useRef } = React
    const { rankByName } = require('@deepseek-ai/dsh-client-ui-primitives')

    const NS = 'session-mention'
    const SOURCE = 'session-mention'
    const TRIGGER = '#'
    const SCHEME = 'dsh-session:'

    const en = { section: 'Sessions', untitled: 'Untitled session', running: 'Running', idle: 'Idle', folder: 'Folder', activity: 'Activity', hint: 'Click to open', unknown: 'This session is no longer listed.' }
    const zh = { section: '会话', untitled: '未命名会话', running: '运行中', idle: '空闲', folder: '目录', activity: '活动', hint: '点击打开', unknown: '该会话已不在列表中。' }

    // ---- styles ----
    const CSS = `
.dshsm-chip{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:1px 8px 1px 6px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer;vertical-align:baseline;line-height:20px}
.dshsm-chip:hover{border-color:var(--dsw-alias-border-l2)}
.dshsm-mark{color:var(--dsw-alias-label-tertiary);font-weight:600}
.dshsm-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:28ch}
.dshsm-card{position:fixed;z-index:1000;box-sizing:border-box;width:280px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#fff));box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.18));color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px}
.dshsm-cardTitle{display:flex;align-items:center;gap:6px;margin:0 0 8px;font-size:13px;font-weight:600;line-height:18px}
.dshsm-cardRow{display:grid;grid-template-columns:64px 1fr;gap:8px;padding:2px 0}
.dshsm-cardKey{color:var(--dsw-alias-label-tertiary)}
.dshsm-cardVal{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshsm-dot{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:6px;background:var(--dsw-alias-label-tertiary)}
.dshsm-dotOn{background:var(--dsw-alias-label-success,#3fb950)}
/* Markdown-rendered session mentions (assistant replies, context rows). The renderer emits a plain
   anchor with the globe link icon and no click handler. The rules below turn it into the same # chip
   as user messages: the metrics and color of the composer ReferenceChip, a # marker in place of the
   globe, and the hover affordance. The parser leaves the "@" of "@[label](uri)" as text before the
   anchor; the client strips that one character. Keys on the href scheme, so a class rename in an
   upgrade cannot break it. */
a[href^="dsh-session:"]{display:inline-flex;align-items:baseline;gap:1px;max-width:240px;padding:0 4px;border-radius:var(--dsw-radius-sm);vertical-align:baseline;box-decoration-break:clone;-webkit-box-decoration-break:clone;color:var(--dsw-alias-state-business-primary);background:transparent;font:inherit;text-decoration:none;cursor:pointer;user-select:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
a[href^="dsh-session:"]::before{content:'#';flex:none}
a[href^="dsh-session:"]:hover{background:var(--dsw-alias-interactive-bg-hover)}
a[href^="dsh-session:"] > svg{display:none}
.dshsm-hint{margin:8px 0 0;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-tertiary)}
`
    const CSS_ID = '@local/dsh-session-mention/styles'
    if (typeof document !== 'undefined' && document.querySelector(`style[data-plugin-css=${JSON.stringify(CSS_ID)}]`) === null) {
      const tag = document.createElement('style')
      tag.dataset.plugin = '@local/dsh-session-mention'
      tag.dataset.pluginCss = CSS_ID
      tag.textContent = CSS
      document.head.appendChild(tag)
    }

    // ---- dsh-session codec (mirrors the Host's dsh-session-reference/uri.ts) ----
    const bytesToB64url = (bytes) => {
      let binary = ''
      for (const byte of bytes) binary += String.fromCharCode(byte)
      return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    }
    const b64urlToText = (text) => {
      const base64 = text.replace(/-/g, '+').replace(/_/g, '/')
      const binary = atob(base64 + '='.repeat((4 - base64.length % 4) % 4))
      return new TextDecoder().decode(Uint8Array.from(binary, ch => ch.charCodeAt(0)))
    }
    const encodeId = (id) => bytesToB64url(new TextEncoder().encode(JSON.stringify(id)))
    const decodeId = (uri) => JSON.parse(b64urlToText(uri.slice(SCHEME.length)))
    const escapeLabel = (label) => label.replace(/[\\\]]/gu, match => `\\${match}`)
    const unescapeLabel = (label) => label.replace(/\\(.)/gu, '$1')

    // ---- helpers ----
    // Mount one chip in its own React root inside a plain span. The span replaces a shipped anchor in
    // assistant text, so the chip lives beside ui-chat's renderer without sharing that tree.
    const mountChip = (element) => {
      const host = document.createElement('span')
      host.className = 'dshsm-assistantMention'
      const root = createRoot(host)
      root.render(element)
      return { host, dispose: () => root.unmount() }
    }
    const folderOf = (cwd) => {
      if (!cwd) return ''
      const parts = String(cwd).replace(/[\\/]+$/, '').split(/[\\/]/)
      return parts.at(-1) || cwd
    }
    const ago = (ms, t) => {
      if (!ms) return ''
      const minutes = Math.max(0, Math.round((Date.now() - ms) / 60000))
      if (minutes < 1) return t('now')
      if (minutes < 60) return `${minutes}m`
      const hours = Math.round(minutes / 60)
      if (hours < 24) return `${hours}h`
      return `${Math.round(hours / 24)}d`
    }

    // ---- sent-text rule (claims before the stock `session` rule at order 10) ----
    // The Host rewrites the wire mention into readable `@label` text in the durable message, so two
    // forms must match: the wire mention (exact id), and `@label` where the label is one of the
    // message's session references (the `sessionLabels` fact). Ids come from the send-time map, with a
    // title lookup as the durable fallback for history that was sent from another client.
    const WIRE_RE = /@\[([^\]\n]+)\]\(dsh-session:[^)\s]+\)/uy
    const mentionIds = new Map()
    // Title fallback, wired in apply(): covers mentions sent from another client or before a reload,
    // whose wire form never passed through this page.
    const titleLookup = { resolve: () => null }
    const resolveId = (label) => mentionIds.get(label) ?? titleLookup.resolve(label)
    const sessionMentionRule = {
      id: SOURCE,
      order: 5,
      match(text, from, context) {
        let labels
        let readLabels = false
        for (let start = text.indexOf('@', from); start >= 0; start = text.indexOf('@', start + 1)) {
          WIRE_RE.lastIndex = start
          const wire = WIRE_RE.exec(text)
          if (wire !== null) {
            const label = unescapeLabel(wire[1])
            const uri = wire[0].slice(wire[0].indexOf('(') + 1, -1)
            let sessionId = null
            try { sessionId = decodeId(uri) } catch { sessionId = null }
            // A well-formed wire mention is exact; learn its mapping and claim it. A malformed one
            // falls through to the readable-label path.
            if (sessionId !== null) {
              mentionIds.set(label, sessionId)
              return { id: SOURCE, start, end: start + wire[0].length, data: { label, sessionId } }
            }
          }
          if (!readLabels) { labels = context.read('sessionLabels') ?? []; readLabels = true }
          let best
          for (const label of labels) {
            if (label.length === 0 || !text.startsWith(label, start + 1)) continue
            const end = start + label.length + 1
            if (best === undefined || end > best.end) best = { id: SOURCE, start, end, data: { label, sessionId: resolveId(label) } }
          }
          if (best !== undefined) return best
        }
        return undefined
      },
    }

    /** Hover card for a referenced session, portalled to the body so scroll containers cannot clip it. */
    function SessionCard({ rect, summary, label, t, marker = TRIGGER }) {
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - 296))
      const top = rect.bottom + 6 + 220 > window.innerHeight ? rect.top - 6 - 160 : rect.bottom + 6
      return createPortal(
        jsxs('div', { className: 'dshsm-card', role: 'dialog', style: { left, top }, children: [
          jsxs('h4', { className: 'dshsm-cardTitle', children: [jsx('span', { className: 'dshsm-mark', children: marker }), jsx('span', { className: 'dshsm-cardVal', children: label || t('untitled') })] }),
          summary && jsxs(React.Fragment, { children: [
            jsxs('div', { className: 'dshsm-cardRow', children: [jsx('span', { className: 'dshsm-cardKey', children: t('folder') }), jsx('span', { className: 'dshsm-cardVal', title: summary.cwd, children: folderOf(summary.cwd) || '—' })] }),
            jsxs('div', { className: 'dshsm-cardRow', children: [jsx('span', { className: 'dshsm-cardKey', children: t('activity') }), jsx('span', { className: 'dshsm-cardVal', children: ago(summary.updatedAt, t) })] }),
            jsxs('div', { className: 'dshsm-cardRow', children: [jsx('span', { className: 'dshsm-cardKey' }), jsxs('span', { className: 'dshsm-cardVal', children: [jsx('span', { className: summary.running ? 'dshsm-dot dshsm-dotOn' : 'dshsm-dot' }), summary.running ? t('running') : t('idle')] })] }),
          ] }),
          !summary && jsx('p', { className: 'dshsm-cardVal', children: t('unknown') }),
          jsx('p', { className: 'dshsm-hint', children: t('hint') }),
        ] }),
        document.body,
      )
    }

    /** Interactive `#Title` chip for sent messages. */
    function SessionMentionChip({ node, raw, openSession, list, t }) {
      const { sessionId, label } = node.data
      const snapshot = React.useSyncExternalStore(fn => list.subscribe(fn), () => list.getSnapshot())
      const summary = sessionId === null ? undefined : snapshot.byId[sessionId]
      const [rect, setRect] = useState(null)
      const timer = useRef(null)
      const show = (element) => {
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setRect(element.getBoundingClientRect()), 350)
      }
      const hide = () => { clearTimeout(timer.current); setRect(null) }
      return jsxs(React.Fragment, { children: [
        jsx('button', {
          type: 'button', className: 'dshsm-chip', title: raw,
          onClick: () => openSession(sessionId),
          onMouseEnter: e => show(e.currentTarget), onMouseLeave: hide, onFocus: e => show(e.currentTarget), onBlur: hide,
          children: [jsx('span', { className: 'dshsm-mark', 'aria-hidden': true, children: TRIGGER }), jsx('span', { className: 'dshsm-label', children: label || t('untitled') })],
        }),
        rect === null ? null : jsx(SessionCard, { rect, summary, label, t }),
      ] })
    }

    return {
      inject: ['inputTriggers', 'sessions', 'workspaces', 'uiWorkspace', 'slots', 'locale', 'uiConversation'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'session-mention: dictionaries')
        const t = ctx.locale.bind(NS)
        const list = ctx.sessions.list
        const openSession = (id) => { if (id) ctx.uiWorkspace.openSession(id) }

        const titleOf = (summary) => summary.title ?? summary.displayTitle ?? summary.id
        const mentionFor = (id) => {
          const summary = list.getSnapshot().byId[id]
          const label = summary ? titleOf(summary) : id
          mentionIds.set(label, id)
          return `@[${escapeLabel(label)}](${SCHEME}${encodeId(id)})`
        }

        titleLookup.resolve = (label) => {
          const snapshot = list.getSnapshot()
          let best
          for (const id of snapshot.ids) {
            const summary = snapshot.byId[id]
            if (!summary || titleOf(summary) !== label) continue
            if (best === undefined || (summary.updatedAt ?? 0) > (best.updatedAt ?? 0)) best = summary
          }
          return best?.id ?? null
        }

        const source = {
          trigger: TRIGGER,
          name: SOURCE,
          order: 3,
          showGroupTitle: false,
          async candidates(session, { query, signal }) {
            const snapshot = list.getSnapshot()
            const archived = new Set(ctx.workspaces.list.getSnapshot().archivedSessionIds ?? [])
            const items = []
            for (const id of snapshot.ids) {
              const summary = snapshot.byId[id]
              if (!summary || id === session.sessionId || summary.origin === 'subagent' || summary.blank || archived.has(id)) continue
              items.push({ summary, name: titleOf(summary) })
            }
            const ranked = rankByName(items, query)
            if (signal.aborted) return []
            return ranked.map(({ summary, name }) => ({
              name,
              value: summary.id,
              description: [folderOf(summary.cwd), ago(summary.updatedAt, t), summary.running ? t('running') : null].filter(Boolean).join(' · '),
              icon: 'session',
              section: t('section'),
            }))
          },
          onPick({ candidate }) {
            const ref = `${TRIGGER}${candidate.value}`
            return { insert: { source: SOURCE, ref, label: candidate.name, clipboardText: ref } }
          },
          openReference(_session, { ref }) {
            const id = ref.slice(1)
            if (id === '') return false
            openSession(id)
            return true
          },
          codec: {
            clipboardText: (ref) => ref,
            serialize: (ref) => Promise.resolve(mentionFor(ref.slice(1))),
          },
        }

        ctx.uiConversation.userText.register(sessionMentionRule)
        ctx.slots.inject('conversation.user.text.node', () => ctx.slots.register({
          name: 'conversation.user.text.node',
          key: SOURCE,
          priority: 5,
          inject: () => ({ openSession, list, t }),
        }, SessionMentionChip))

        // ---- markdown-rendered mentions (assistant replies, context rows, briefs) ----
        // The markdown renderer emits the wire mention as a plain <a href="dsh-session:..."> with a
        // globe link icon and no click handler. Those anchors belong to a React tree this plugin does
        // not own, so replacing the node would be undone on the next render. Instead the anchor itself
        // becomes the chip: CSS on the href scheme supplies the pill, hides the globe, and adds the `#`
        // marker; a hover card and the click are attached by delegation. Keys on the href scheme, so a
        // class rename in an upgrade cannot break it.
        if (typeof document !== 'undefined') {
          const SELECTOR = 'a[href^="dsh-session:"]'
          // The markdown renderer normalizes the URL, and that can corrupt a base64url payload (a
          // sequence like "2f" is read as a percent escape). So the href is only a hint: use it when it
          // decodes to a session the list knows, and otherwise resolve the visible title instead.
          const resolveAnchor = (anchor) => {
            const snapshot = list.getSnapshot()
            let fromHref = null
            try { fromHref = decodeId(anchor.getAttribute('href')) } catch { fromHref = null }
            if (fromHref !== null && snapshot.byId[fromHref] !== undefined) return fromHref
            return titleLookup.resolve(unescapeLabel(anchor.textContent || ''))
          }
          // Drop the "@" the parser left in the text just before each anchor. Only that one character
          // of the existing text node changes, so React keeps owning the node; when a streamed render
          // rewrites the text, the observer strips it again on the next frame.
          const stripAt = (root) => {
            const anchors = root.matches?.(SELECTOR) ? [root] : root.querySelectorAll?.(SELECTOR) ?? []
            for (const anchor of anchors) {
              const prev = anchor.previousSibling
              if (prev?.nodeType === 3 && prev.nodeValue.endsWith('@')) prev.nodeValue = prev.nodeValue.slice(0, -1)
            }
          }
          let pending = null
          const observer = new MutationObserver((records) => {
            if (pending !== null) return
            pending = requestAnimationFrame(() => {
              pending = null
              stripAt(document.body)
            })
            void records
          })
          stripAt(document.body)
          observer.observe(document.body, { childList: true, subtree: true, characterData: true })
          const card = { host: null, dispose: null, timer: null }
          const hideCard = () => {
            clearTimeout(card.timer)
            card.dispose?.()
            card.dispose = null
            card.host = null
          }
          const showCard = (anchor) => {
            const sessionId = resolveAnchor(anchor)
            const label = unescapeLabel(anchor.textContent || '')
            hideCard()
            const entry = mountChip(jsx(SessionCard, { rect: anchor.getBoundingClientRect(), summary: sessionId === null ? undefined : list.getSnapshot().byId[sessionId], label, t }))
            card.dispose = entry.dispose
            card.host = entry.host
          }
          const onOver = (event) => {
            const anchor = event.target.closest?.(SELECTOR)
            if (anchor === undefined || anchor === null) return
            clearTimeout(card.timer)
            card.timer = setTimeout(() => showCard(anchor), 350)
          }
          const onOut = (event) => {
            const anchor = event.target.closest?.(SELECTOR)
            if (anchor === undefined || anchor === null) return
            // Keep the card when the pointer moves onto it; hide it otherwise.
            card.timer = setTimeout(() => { if (!card.host?.matches(':hover')) hideCard() }, 120)
          }
          const onClick = (event) => {
            const anchor = event.target.closest?.(SELECTOR)
            if (anchor === undefined || anchor === null) return
            const sessionId = resolveAnchor(anchor)
            if (sessionId === null) return
            event.preventDefault()
            hideCard()
            openSession(sessionId)
          }
          document.addEventListener('mouseover', onOver)
          document.addEventListener('mouseout', onOut)
          document.addEventListener('click', onClick)
          ctx.effect(() => () => {
            document.removeEventListener('mouseover', onOver)
            document.removeEventListener('mouseout', onOut)
            document.removeEventListener('click', onClick)
            observer.disconnect()
            if (pending !== null) cancelAnimationFrame(pending)
            hideCard()
          }, 'session-mention: markdown anchors')
        }

        const inputTriggers = ctx.get('inputTriggers')
        ctx.effect(() => inputTriggers.registerSource(source), 'session-mention: source')
      },
    }
  },
})
