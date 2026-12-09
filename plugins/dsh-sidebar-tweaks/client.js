/**
 * @local/dsh-sidebar-tweaks — browser half.
 *
 * New Session as a plain row. The shell renders it as a prominent outlined, glass-filled,
 * centered 500-weight button; the navigation rows below it are 32px, transparent, left-aligned,
 * regular weight with a hover fill. These rules mirror the row rules onto the button.
 *
 * Scoped to the wide sidebar through :has(): the label carries the shell's `wide` class only in
 * the wide layout, and CSS-module class names keep their local name as a suffix (`_newSession`),
 * so the selectors survive the per-build hash prefix. No core patch; upgrade-safe.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-sidebar-tweaks',
  factory() {
    const WIDE = ':has([class*="_newSessionLabel"][class*="_wide"])'
    const CSS = `
/* New Session: a plain navigation row in the wide sidebar (mirrors the panel-row rules). */
[class*="_newSessionRow"]${WIDE}{flex-direction:row;align-items:center;gap:0;margin:0;padding:0}
button[class*="_newSession"]${WIDE}{box-sizing:border-box;border:none;border-inline:var(--dsh-sidebar-paint-inset) solid transparent;border-radius:var(--dsw-radius-md);background:padding-box padding-box transparent;min-width:0;width:auto;height:auto;min-height:32px;color:var(--dsw-alias-label-primary);cursor:pointer;flex:1 1 auto;justify-content:flex-start;align-items:center;gap:var(--dsh-sidebar-label-gap);margin:0;margin-inline:var(--dsh-sidebar-paint-inset);padding:5px calc(var(--dsh-sidebar-row-padding) - var(--dsh-sidebar-paint-inset));font:inherit;font-weight:400;text-align:left;line-height:22px;display:flex;position:relative;overflow:hidden}
@media (hover:hover){button[class*="_newSession"]${WIDE}:hover{background-color:var(--dsw-alias-interactive-bg-hover)}}
/* The shell also pads the inner spans; reset them so the button's own row padding is the only one. */
[class*="_newSessionLabelMask"]${WIDE}{padding:0;min-height:0;height:auto}
[class*="_newSessionContent"]${WIDE}{justify-content:flex-start;align-items:center;gap:var(--dsh-sidebar-label-gap);width:auto;min-width:0;min-height:0;height:auto;padding:0}
[class*="_newSessionContent"]${WIDE} > svg{width:16px;height:16px;flex:none}
[class*="_newSessionLabel"]:not([class*="_newSessionLabelMask"])${WIDE}{font-weight:400;max-width:200px}
`
    const CSS_ID = '@local/dsh-sidebar-tweaks/styles'
    if (typeof document !== 'undefined' && document.querySelector(`style[data-plugin-css=${JSON.stringify(CSS_ID)}]`) === null) {
      const tag = document.createElement('style')
      tag.dataset.plugin = '@local/dsh-sidebar-tweaks'
      tag.dataset.pluginCss = CSS_ID
      tag.textContent = CSS
      document.head.appendChild(tag)
    }
    return { inject: [], apply() {} }
  },
})
