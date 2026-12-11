/**
 * @local/dsh-browser: browser half. A "Browser" row in the sidebar opens a page to install the
 * SKIDDPH Browser extension, pair it with a code, and see or revoke paired browsers.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-browser',
  factory(require) {
    const React = require('react')
    const { useState, useEffect, useCallback } = React
    const h = React.createElement
    const NS = 'dsh-browser'
    const ROUTE = '/api/local.dsh-browser'

    const en = {
      panel: 'Browser', title: 'Browser',
      lead: 'Let agents use tabs in your own Chrome, signed in as you. They work in their own tab group and window, ask before each new site, and stop when you press Stop.',
      unavailable: 'Browser control is not available on this Harness.',
      step1: 'Download the extension', step1b: 'Unzip it somewhere it can stay.',
      download: 'Download skiddph-browser.zip',
      step2: 'Load it in Chrome', step2b: 'Open chrome://extensions, switch on Developer mode, press Load unpacked and pick the unzipped skiddph-browser folder.',
      step3: 'Pair it', step3b: 'Open the extension, enter this address and the code.',
      pair: 'Pair a browser', newCode: 'New code', address: 'Address', code: 'Code', expires: 'Expires in', copy: 'Copy', copied: 'Copied',
      paired: 'Paired browsers', none: 'No browser is paired yet.', online: 'Connected', offline: 'Offline', lastSeen: 'last seen', never: 'not seen yet',
      inUse: 'used by agents', stopped: 'stopped by you', paused: 'paused', tabs: 'agent tabs', revoke: 'Revoke', revokeConfirm: 'Revoke this browser? It disconnects at once and must be paired again.',
      safety: 'What agents may do', s1: 'Only tabs in the orange SKIDDPH group, in a window of their own.', s2: 'Each new site waits for your approval in the browser. Password managers and payment sites are never allowed.', s3: 'Password, card and one-time-code fields are refused; you fill those in.', s4: 'Stop in the tab, the extension or Chrome\'s debugging bar ends control at once.',
      error: 'The Browser page could not load.',
    }
    const zh = {
      panel: '浏览器', title: '浏览器',
      lead: '让代理使用你自己的 Chrome 标签页（已登录你的账号）。它们只在自己的标签组和窗口中操作，访问新网站前会先征得你的同意，你按“停止”即可随时结束。',
      unavailable: '此 Harness 不支持浏览器控制。',
      step1: '下载扩展', step1b: '解压到一个固定位置。',
      download: '下载 skiddph-browser.zip',
      step2: '在 Chrome 中加载', step2b: '打开 chrome://extensions，开启开发者模式，点击“加载已解压的扩展程序”，选择解压后的 skiddph-browser 文件夹。',
      step3: '配对', step3b: '打开扩展，输入此地址和配对码。',
      pair: '配对浏览器', newCode: '新配对码', address: '地址', code: '配对码', expires: '剩余', copy: '复制', copied: '已复制',
      paired: '已配对的浏览器', none: '还没有配对的浏览器。', online: '已连接', offline: '离线', lastSeen: '最近在线', never: '尚未连接',
      inUse: '代理正在使用', stopped: '已被你停止', paused: '已暂停', tabs: '个代理标签页', revoke: '撤销', revokeConfirm: '撤销此浏览器？它会立即断开，需要重新配对。',
      safety: '代理可以做什么', s1: '只在橙色 SKIDDPH 标签组中操作，并使用单独的窗口。', s2: '每个新网站都需要你在浏览器中批准。密码管理器和支付网站始终禁止。', s3: '不会填写密码、银行卡和一次性验证码，需要你自己填写。', s4: '点击标签页中的“停止”、扩展或 Chrome 的调试提示栏即可立即结束控制。',
      error: '浏览器页面加载失败。',
    }

    const CSS = `
.dshb{box-sizing:border-box;height:100%;overflow:auto;color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.5}
.dshb *{box-sizing:border-box}
.dshb-in{max-width:820px;margin:0 auto;padding:28px 24px 60px}
.dshb h2{margin:0 0 6px;font-size:20px;font-weight:650}
.dshb .lead{margin:0 0 22px;color:var(--dsw-alias-label-secondary)}
.dshb-card{border:1px solid var(--dsw-alias-border-l1);border-radius:14px;margin-bottom:16px;overflow:hidden;background:var(--dsw-alias-bg-layer-1,transparent)}
.dshb-card h3{margin:0;padding:14px 18px;font-size:14.5px;font-weight:650;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dshb-steps{list-style:none;margin:0;padding:6px 18px}
.dshb-steps li{display:grid;grid-template-columns:28px 1fr;gap:12px;padding:12px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dshb-steps li:last-child{border:0}
.dshb-n{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-2,#fff);font-size:12px;font-weight:700}
.dshb-steps b{display:block}.dshb-steps p{margin:2px 0 8px;color:var(--dsw-alias-label-secondary);font-size:13px}
.dshb-btn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:inherit;font:inherit;font-size:13px;font-weight:600;cursor:pointer;text-decoration:none;white-space:nowrap}
.dshb-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dshb-btn[data-primary]{background:var(--dsw-alias-label-primary);border-color:transparent;color:var(--dsw-alias-bg-layer-2,#fff)}
.dshb-btn[data-danger]{color:var(--dsw-alias-state-error-primary,#d92d20)}
.dshb-code{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-end;margin-top:6px}
.dshb-code .digits{display:flex;gap:6px}
.dshb-code .digits span{width:38px;height:46px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1);display:grid;place-items:center;font:700 22px/1 var(--dsw-font-mono,ui-monospace,monospace);background:var(--dsw-alias-bg-layer-2,transparent)}
.dshb-k{font-size:11.5px;color:var(--dsw-alias-label-tertiary);text-transform:uppercase;letter-spacing:.06em;font-weight:600}
.dshb-addr{font:600 13px var(--dsw-font-mono,ui-monospace,monospace)}
.dshb-row{display:flex;align-items:center;gap:12px;padding:12px 18px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dshb-row:last-child{border:0}
.dshb-dot{width:9px;height:9px;border-radius:50%;flex:none;background:var(--dsw-alias-label-tertiary)}
.dshb-dot[data-on]{background:var(--dsw-alias-state-success-primary,#15803d)}
.dshb-row .grow{flex:1;min-width:0}.dshb-row small{display:block;color:var(--dsw-alias-label-tertiary);font-size:12.5px}
.dshb-msg{padding:14px 18px;color:var(--dsw-alias-label-secondary)}
.dshb-note{margin:0 0 16px;padding:10px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-interactive-bg-hover)}
.dshb ul.safe{margin:0;padding:12px 18px 12px 36px;color:var(--dsw-alias-label-secondary);font-size:13px}.dshb ul.safe li{margin:4px 0}
@media (max-width:640px){.dshb-in{padding:18px 14px 40px}.dshb-code .digits span{width:34px;height:42px;font-size:20px}}
`
    if (typeof document !== 'undefined' && !document.querySelector('style[data-plugin-css="@local/dsh-browser"]')) {
      const tag = document.createElement('style')
      tag.dataset.pluginCss = '@local/dsh-browser'
      tag.textContent = CSS
      document.head.appendChild(tag)
    }

    function BrowserIcon({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('rect', { x: 3, y: 4.5, width: 18, height: 15, rx: 2.5 }), h('path', { d: 'M3 9h18M6.5 6.8h.01M9 6.8h.01' }), h('path', { d: 'M10 13.5l2 4 1-2 2-1z' }))
    }

    const ago = (iso) => {
      if (!iso) return null
      const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000)
      if (s < 60) return 'just now'
      if (s < 3600) return `${Math.floor(s / 60)}m ago`
      if (s < 86400) return `${Math.floor(s / 3600)}h ago`
      return new Date(iso).toLocaleDateString()
    }

    async function post(body) {
      const response = await fetch(ROUTE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || String(response.status))
      return result
    }

    function BrowserPage({ t }) {
      const [state, setState] = useState(null)
      const [error, setError] = useState(null)
      const [copied, setCopied] = useState(false)
      const [tick, setTick] = useState(0)
      const load = useCallback(async () => {
        try {
          const response = await fetch(ROUTE, { cache: 'no-store' })
          if (!response.ok) throw new Error(String(response.status))
          setState(await response.json())
          setError(null)
        } catch (e) { setError(e.message) }
      }, [])
      useEffect(() => { void load(); const id = setInterval(load, 3000); return () => clearInterval(id) }, [load])
      useEffect(() => { const id = setInterval(() => setTick((n) => n + 1), 1000); return () => clearInterval(id) }, [])
      void tick

      if (error && !state) return h('div', { className: 'dshb' }, h('div', { className: 'dshb-in' }, h('h2', null, t('title')), h('p', { className: 'dshb-note' }, t('error'))))
      if (!state) return h('div', { className: 'dshb' })

      const origin = location.origin
      const left = state.code ? Math.max(0, Math.round((Date.parse(state.code.expiresAt) - Date.now()) / 1000)) : 0
      const code = state.code && left > 0 ? state.code.value : null
      const copy = async () => { try { await navigator.clipboard.writeText(origin); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* no clipboard */ } }

      const steps = h('ol', { className: 'dshb-steps' },
        h('li', null, h('span', { className: 'dshb-n' }, '1'), h('div', null, h('b', null, t('step1')), h('p', null, t('step1b')),
          h('a', { className: 'dshb-btn', href: `${ROUTE}?file=extension`, download: 'skiddph-browser.zip' }, `⬇ ${t('download')}`))),
        h('li', null, h('span', { className: 'dshb-n' }, '2'), h('div', null, h('b', null, t('step2')), h('p', null, t('step2b')))),
        h('li', null, h('span', { className: 'dshb-n' }, '3'), h('div', null, h('b', null, t('step3')), h('p', null, t('step3b')),
          code
            ? h('div', { className: 'dshb-code' },
                h('div', null, h('div', { className: 'dshb-k' }, t('address')), h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } }, h('span', { className: 'dshb-addr' }, origin), h('button', { type: 'button', className: 'dshb-btn', onClick: copy, style: { height: 26 } }, copied ? t('copied') : t('copy')))),
                h('div', null, h('div', { className: 'dshb-k' }, t('code')), h('div', { className: 'digits' }, ...code.split('').map((d, i) => h('span', { key: i }, d)))),
                h('div', null, h('div', { className: 'dshb-k' }, t('expires')), h('div', null, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`)),
                h('button', { type: 'button', className: 'dshb-btn', onClick: () => post({ action: 'code' }).then(setState, (e) => setError(e.message)) }, t('newCode')))
            : h('button', { type: 'button', className: 'dshb-btn', 'data-primary': true, onClick: () => post({ action: 'code' }).then(setState, (e) => setError(e.message)) }, t('pair')))))

      const list = state.browsers.length === 0
        ? h('div', { className: 'dshb-msg' }, t('none'))
        : state.browsers.map((b) => {
            const bits = [b.online ? t('online') : `${t('offline')} · ${b.lastSeen ? `${t('lastSeen')} ${ago(b.lastSeen)}` : t('never')}`]
            if (b.online && b.active) bits.push(t('inUse'))
            if (b.status?.stopped) bits.push(t('stopped'))
            else if (b.status?.paused) bits.push(t('paused'))
            if (b.status?.tabs?.length) bits.push(`${b.status.tabs.length} ${t('tabs')}`)
            return h('div', { key: b.id, className: 'dshb-row' },
              h('span', { className: 'dshb-dot', 'data-on': b.online ? '' : undefined }),
              h('div', { className: 'grow' }, h('b', null, b.name), h('small', null, bits.join(' · '))),
              h('button', { type: 'button', className: 'dshb-btn', 'data-danger': true, onClick: () => { if (confirm(t('revokeConfirm'))) post({ action: 'revoke', id: b.id }).then(setState, (e) => setError(e.message)) } }, t('revoke')))
          })

      return h('div', { className: 'dshb' }, h('div', { className: 'dshb-in' },
        h('h2', null, t('title')), h('p', { className: 'lead' }, t('lead')),
        !state.available ? h('p', { className: 'dshb-note' }, state.reason || t('unavailable')) : null,
        state.available ? h('section', { className: 'dshb-card' }, steps) : null,
        h('section', { className: 'dshb-card' }, h('h3', null, t('paired')), list),
        h('section', { className: 'dshb-card' }, h('h3', null, t('safety')), h('ul', { className: 'safe' }, h('li', null, t('s1')), h('li', null, t('s2')), h('li', null, t('s3')), h('li', null, t('s4'))))))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'browser: dictionaries')
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: 'dsh-browser', order: 13, locale: NS, label: () => t('panel') }, BrowserIcon))
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'dsh-browser', locale: NS, inject: () => ({ t }) }, BrowserPage))
      },
    }
  },
})
