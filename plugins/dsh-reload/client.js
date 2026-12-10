/**
 * @local/dsh-reload: browser half.
 *
 * A small bar at the top of the page while DSH waits to restart ("restarts once 2 sessions
 * finish", with Restart now and Cancel), and a full-page notice while it restarts. When DSH
 * answers again, the page reloads by itself, so new plugin code is in use without a manual
 * refresh. Plain DOM, theme tokens only, strings through the locale service.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-reload',
  factory() {
    const NS = 'dsh-reload'
    const ROUTE = '/api/local.dsh-reload'
    const IDLE_POLL_MS = 6000
    const WAIT_POLL_MS = 2000
    const BACK_POLL_MS = 1500

    const en = {
      waitingOne: 'DSH restarts to load plugin changes once 1 session finishes.',
      waitingMany: 'DSH restarts to load plugin changes once these sessions finish:',
      waitingNone: 'DSH is about to restart to load plugin changes.',
      now: 'Restart now', cancel: 'Cancel', restarting: 'Restarting DSH', back: 'Loading plugin changes. This page reloads by itself.',
      failed: 'The restart could not be requested:', untitled: 'Untitled session',
    }
    const zh = {
      waitingOne: '有 1 个会话结束后，DSH 将重启以加载插件改动。',
      waitingMany: '以下会话结束后，DSH 将重启以加载插件改动：',
      waitingNone: 'DSH 即将重启以加载插件改动。',
      now: '立即重启', cancel: '取消', restarting: '正在重启 DSH', back: '正在加载插件改动，页面会自动刷新。',
      failed: '无法发起重启：', untitled: '未命名会话',
    }

    const CSS = `
.dshr-bar{position:fixed;z-index:60;top:10px;left:50%;transform:translateX(-50%);max-width:min(640px,calc(100vw - 20px));
  display:flex;align-items:center;gap:10px;padding:8px 8px 8px 14px;border-radius:12px;
  border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2,#fff);color:var(--dsw-alias-label-primary);
  box-shadow:0 8px 28px rgba(0,0,0,.16);font-size:13px;line-height:18px}
.dshr-bar p{margin:0;flex:1;min-width:0}
.dshr-bar small{display:block;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dshr-dot{width:8px;height:8px;flex:none;border-radius:50%;background:var(--dsw-alias-state-warn-label,#d97706);animation:dshr-p 1.6s ease-in-out infinite}
@keyframes dshr-p{50%{opacity:.35}}
.dshr-btn{flex:none;height:28px;padding:0 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.dshr-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dshr-btn[data-primary]{background:var(--dsw-alias-label-primary);border-color:transparent;color:var(--dsw-alias-bg-layer-2,#fff)}
.dshr-full{position:fixed;inset:0;z-index:70;display:grid;place-items:center;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#fff) 88%,transparent);backdrop-filter:blur(3px);color:var(--dsw-alias-label-primary);text-align:center}
.dshr-full h2{margin:0 0 6px;font-size:17px;font-weight:600}
.dshr-full p{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px}
.dshr-spin{display:inline-block;width:16px;height:16px;margin-right:8px;vertical-align:-2px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:dshr-r .8s linear infinite}
@keyframes dshr-r{to{transform:rotate(1turn)}}
@media (max-width:640px){.dshr-bar{top:auto;bottom:calc(10px + env(safe-area-inset-bottom));left:10px;right:10px;transform:none;max-width:none;flex-wrap:wrap}.dshr-bar p{flex-basis:calc(100% - 20px)}}
@media (prefers-reduced-motion:reduce){.dshr-dot,.dshr-spin{animation:none}}
`

    function el(tag, props, ...children) {
      const node = document.createElement(tag)
      for (const [key, value] of Object.entries(props ?? {})) {
        if (key === 'onClick') node.addEventListener('click', value)
        else if (value !== undefined && value !== false) node.setAttribute(key, value === true ? '' : value)
      }
      for (const child of children.flat()) if (child != null) node.append(child)
      return node
    }

    return {
      inject: ['locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'dsh-reload: dictionaries')
        const t = ctx.locale.bind(NS)

        ctx.effect(() => {
          if (typeof document === 'undefined') return undefined
          const style = el('style', { 'data-plugin': '@local/dsh-reload' })
          style.textContent = CSS
          document.head.append(style)
          let bar = null, full = null, timer = null, stopped = false, seen = null, error = null

          const clear = () => { bar?.remove(); bar = null }
          function showFull() {
            clear()
            if (full) return
            full = el('div', { class: 'dshr-full', role: 'status', 'aria-live': 'polite' },
              el('div', null, el('h2', null, el('span', { class: 'dshr-spin' }), t('restarting')), el('p', null, t('back'))))
            document.body.append(full)
          }
          async function act(action) {
            try {
              const response = await fetch(ROUTE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action }) })
              const body = await response.json().catch(() => ({}))
              if (!response.ok) throw new Error(body.error || String(response.status))
              error = null
              if (action === 'now') { showFull(); schedule(waitForBack, BACK_POLL_MS) } else poll()
            } catch (e) { error = e.message; render(seen) }
          }
          function render(state) {
            if (state?.phase === 'restarting') return showFull()
            if (!state || state.phase !== 'waiting') return clear()
            const names = state.busy.map((s) => s.title || t('untitled'))
            const text = names.length === 0 ? t('waitingNone') : names.length === 1 ? t('waitingOne') : t('waitingMany')
            const next = el('div', { class: 'dshr-bar', role: 'status', 'aria-live': 'polite' },
              el('span', { class: 'dshr-dot' }),
              el('p', null, text, names.length > 1 ? el('small', null, names.join(' · ')) : null,
                error ? el('small', null, `${t('failed')} ${error}`) : null),
              el('button', { type: 'button', class: 'dshr-btn', 'data-primary': true, onClick: () => act('now') }, t('now')),
              el('button', { type: 'button', class: 'dshr-btn', onClick: () => act('cancel') }, t('cancel')))
            if (bar) bar.replaceWith(next); else document.body.append(next)
            bar = next
          }
          const schedule = (fn, ms) => { clearTimeout(timer); if (!stopped) timer = setTimeout(fn, ms) }

          // DSH is away. Ask the dshxd console when it is back; outside dshxd, ask DSH itself.
          async function waitForBack() {
            try {
              const response = await fetch('/__health', { cache: 'no-store' })
              if (response.ok) {
                const health = await response.json()
                if (health.dsh === 'ready') {
                  const route = await fetch(ROUTE, { cache: 'no-store' })
                  if (route.ok) return location.reload()
                }
              }
            } catch { /* Not back yet. */ }
            schedule(waitForBack, BACK_POLL_MS)
          }

          async function poll() {
            let state
            try {
              const response = await fetch(ROUTE, { cache: 'no-store' })
              if (response.status === 404) { stopped = true; return } // The plugin is not loaded on this Host.
              if (!response.ok) throw new Error(String(response.status))
              state = await response.json()
            } catch {
              // A page that knew of a restart waits for DSH to come back. Otherwise ask the dshxd
              // console: a restart started there, or a blip.
              if (seen && seen.phase !== 'idle') { showFull(); return schedule(waitForBack, BACK_POLL_MS) }
              try {
                const health = await (await fetch('/__health', { cache: 'no-store' })).json()
                if (health.dsh && health.dsh !== 'ready') { showFull(); return schedule(waitForBack, BACK_POLL_MS) }
              } catch { /* Not dshxd, or not reachable: try again later. */ }
              return schedule(poll, IDLE_POLL_MS)
            }
            seen = state
            render(state)
            if (state.phase === 'restarting') return schedule(waitForBack, BACK_POLL_MS)
            schedule(poll, state.phase === 'waiting' ? WAIT_POLL_MS : IDLE_POLL_MS)
          }
          poll()
          return () => { stopped = true; clearTimeout(timer); clear(); full?.remove(); style.remove() }
        }, 'dsh-reload: restart notice')
      },
    }
  },
})
