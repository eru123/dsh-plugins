/**
 * @local/dsh-files: browser half.
 *
 * A "Files" row in the sidebar opens a main-area page listing every file the sessions touched:
 * uploads, files an agent generated, and files it edited. The list comes from the Host route
 * `/dsh-files/list`; bytes come from `/dsh-files/file` and `/dsh-files/zip`. Wide screens get the
 * list with a preview pane; screens up to 640px get a list, an action sheet, and a full-screen
 * preview. Styles use theme tokens only, and every visible string goes through the locale service.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-files',
  factory(require) {
    const React = require('react')
    const { useState, useEffect, useMemo, useCallback, useRef } = React
    const h = React.createElement

    const NS = 'dsh-files'
    const PANEL_ID = 'dsh-files'
    const ROUTES = { list: '/dsh-files/list', file: '/dsh-files/file', zip: '/dsh-files/zip' }
    const TEXT_PREVIEW_BYTES = 200 * 1024

    const en = {
      panel: 'Files', title: 'Files', refresh: 'Refresh', downloadAll: 'Download all', downloadShown: 'Download shown',
      all: 'All', uploaded: 'Uploaded', generated: 'Generated', edited: 'Edited',
      search: 'Search names and paths', type: 'Type', group: 'Group',
      'type.any': 'Any type', 'type.image': 'Images', 'type.document': 'Documents', 'type.code': 'Code', 'type.data': 'Data', 'type.archive': 'Archives', 'type.media': 'Audio and video', 'type.other': 'Other',
      'group.session': 'By session', 'group.day': 'By day', 'group.none': 'No grouping',
      today: 'Today', yesterday: 'Yesterday', untitled: 'Untitled session', subagent: 'subagent', archived: 'archived',
      uploadedInChat: 'Uploaded in chat', files: 'files', file: 'file', across: 'across', sessions: 'sessions', session: 'session',
      selected: 'selected', select: 'Select', unselect: 'Unselect', downloadZip: 'Download .zip', copyPaths: 'Copy paths', clear: 'Clear', copied: 'Copied',
      download: 'Download', openFull: 'Open full size', openSession: 'Open session', copyPath: 'Copy path', preview: 'Preview', close: 'Close', back: 'Back', more: 'More actions',
      source: 'Source', sessionLabel: 'Session', path: 'Path', size: 'Size', created: 'First seen', updated: 'Last change', status: 'Status', changes: 'Changes', note: 'Note',
      'status.ok': 'On disk, unchanged', 'status.changed': 'On disk, changed since', 'status.missing': 'No longer on disk', 'status.stored': 'Kept by DSH',
      byPresent: 'handed over by the agent', byTool: 'written by a file tool', inChat: 'attached to a message', edits: 'edits',
      noPreview: 'No preview for this type. Download it to open it.', previewFailed: 'The preview could not load.', truncated: 'Showing the first 200 KB.',
      loading: 'Loading files…', failed: 'Files could not load.', retry: 'Try again',
      empty: 'No files yet. Uploads, files an agent hands over, and files it edits show up here.', noMatch: 'No files match these filters.',
      selectFile: 'Select a file to preview it.', missingNote: 'This file was moved or deleted, so it cannot be downloaded.',
    }
    const zh = {
      panel: '文件', title: '文件', refresh: '刷新', downloadAll: '全部下载', downloadShown: '下载当前列表',
      all: '全部', uploaded: '已上传', generated: '已生成', edited: '已编辑',
      search: '搜索名称和路径', type: '类型', group: '分组',
      'type.any': '任意类型', 'type.image': '图片', 'type.document': '文档', 'type.code': '代码', 'type.data': '数据', 'type.archive': '压缩包', 'type.media': '音视频', 'type.other': '其他',
      'group.session': '按会话', 'group.day': '按日期', 'group.none': '不分组',
      today: '今天', yesterday: '昨天', untitled: '未命名会话', subagent: '子代理', archived: '已归档',
      uploadedInChat: '在聊天中上传', files: '个文件', file: '个文件', across: '，来自', sessions: '个会话', session: '个会话',
      selected: '已选', select: '选择', unselect: '取消选择', downloadZip: '下载 .zip', copyPaths: '复制路径', clear: '清除', copied: '已复制',
      download: '下载', openFull: '查看原图', openSession: '打开会话', copyPath: '复制路径', preview: '预览', close: '关闭', back: '返回', more: '更多操作',
      source: '来源', sessionLabel: '会话', path: '路径', size: '大小', created: '首次出现', updated: '最近变更', status: '状态', changes: '改动', note: '说明',
      'status.ok': '在磁盘上，未改动', 'status.changed': '在磁盘上，之后有改动', 'status.missing': '已不在磁盘上', 'status.stored': '由 DSH 保存',
      byPresent: '由代理交付', byTool: '由文件工具写入', inChat: '随消息附带', edits: '次编辑',
      noPreview: '此类型无法预览，请下载后打开。', previewFailed: '预览加载失败。', truncated: '仅显示前 200 KB。',
      loading: '正在加载文件…', failed: '文件加载失败。', retry: '重试',
      empty: '还没有文件。上传的文件、代理交付的文件和它编辑过的文件都会显示在这里。', noMatch: '没有符合筛选条件的文件。',
      selectFile: '选择一个文件以预览。', missingNote: '此文件已被移动或删除，无法下载。',
    }

    // ---- file kinds ----
    const EXT = (name) => { const i = name.lastIndexOf('.'); return i > 0 ? name.slice(i + 1).toLowerCase() : '' }
    const GROUPS = {
      image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp', 'ico'],
      document: ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'md', 'txt', 'rtf', 'odt', 'html', 'htm'],
      code: ['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'py', 'go', 'rs', 'java', 'kt', 'rb', 'php', 'c', 'h', 'cpp', 'cs', 'swift', 'sh', 'css', 'scss', 'vue', 'svelte', 'sql', 'yml', 'yaml', 'toml', 'lua'],
      data: ['csv', 'tsv', 'json', 'jsonl', 'xml', 'xls', 'xlsx', 'parquet', 'db', 'sqlite'],
      archive: ['zip', 'tar', 'gz', 'tgz', 'bz2', 'xz', '7z', 'rar'],
      media: ['mp4', 'webm', 'mov', 'mp3', 'wav', 'ogg', 'm4a'],
    }
    const kindOf = (name) => { const ext = EXT(name); for (const [kind, list] of Object.entries(GROUPS)) if (list.includes(ext)) return kind; return 'other' }
    const BADGE = { image: '--dshf-c-image', document: '--dshf-c-doc', code: '--dshf-c-code', data: '--dshf-c-data', archive: '--dshf-c-archive', media: '--dshf-c-media', other: '--dshf-c-other' }
    const PREVIEW_IMAGE = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico']
    const PREVIEW_TEXT = new Set([...GROUPS.code, 'md', 'txt', 'csv', 'tsv', 'json', 'jsonl', 'xml', 'html', 'htm', 'svg', 'log', 'env', 'ini', 'conf'])
    const previewKind = (file) => {
      const ext = EXT(file.name)
      if (PREVIEW_IMAGE.includes(ext)) return 'image'
      if (ext === 'pdf') return 'pdf'
      if (['mp4', 'webm'].includes(ext)) return 'video'
      if (['mp3', 'wav'].includes(ext)) return 'audio'
      if (PREVIEW_TEXT.has(ext) || ext === '') return 'text'
      return 'none'
    }

    const fileUrl = (file, inline) => `${ROUTES.file}?id=${encodeURIComponent(file.id)}${inline ? '&inline=1' : ''}`
    const zipUrl = (files) => `${ROUTES.zip}?ids=${files.map((f) => encodeURIComponent(f.id)).join(',')}`
    const available = (file) => file.status !== 'missing'

    function formatBytes(n) {
      if (typeof n !== 'number') return ''
      if (n < 1024) return `${n} B`
      const units = ['KB', 'MB', 'GB']
      let v = n / 1024, i = 0
      while (v >= 1024 && i < units.length - 1) { v /= 1024; i++ }
      return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`
    }
    const dayKey = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` }
    function dayLabel(ms, t) {
      const now = new Date(), d = new Date(ms)
      if (dayKey(ms) === dayKey(now.getTime())) return t('today')
      if (dayKey(ms) === dayKey(now.getTime() - 86400000)) return t('yesterday')
      return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
    }
    function shortTime(ms) {
      const d = new Date(ms)
      if (dayKey(ms) === dayKey(Date.now())) return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
      if (Date.now() - ms < 6 * 86400000) return d.toLocaleDateString(undefined, { weekday: 'short' })
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    }
    const fullTime = (ms) => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    const tildePath = (path) => path

    async function copyText(text) {
      try { await navigator.clipboard.writeText(text); return true } catch { return false }
    }
    function downloadUrl(url) {
      const a = document.createElement('a')
      a.href = url; a.download = ''; a.rel = 'noopener'
      document.body.appendChild(a); a.click(); a.remove()
    }

    // ---- styles ----
    const CSS = `
.dshf{--dshf-c-image:#7c5cff;--dshf-c-doc:#e5484d;--dshf-c-code:#3178c6;--dshf-c-data:#1f9d55;--dshf-c-archive:#8e4ec6;--dshf-c-media:#d9730d;--dshf-c-other:#6b7280;
  box-sizing:border-box;display:flex;flex-direction:column;height:100%;min-height:0;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;background:var(--dsw-alias-bg-layer-2,transparent)}
.dshf *{box-sizing:border-box}
.dshf-head{display:flex;align-items:center;gap:12px;padding:14px 20px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dshf-head h2{margin:0;font-size:16px;line-height:24px;font-weight:600}
.dshf-sub{color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.dshf-sp{flex:1}
.dshf-btn{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,6px);background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap;text-decoration:none}
.dshf-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dshf-btn:disabled{opacity:.5;cursor:not-allowed}
.dshf-btn[data-primary]{background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-label-primary));border-color:transparent;color:var(--dsw-alias-label-on-color,#fff)}
.dshf-btn[data-primary]:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-button-primary-fill))}
.dshf-icon{width:30px;padding:0;justify-content:center}
.dshf-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 20px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dshf-seg{display:inline-flex;padding:2px;border-radius:8px;background:var(--dsw-alias-interactive-bg-hover)}
.dshf-seg button{height:26px;padding:0 10px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.dshf-seg button[aria-pressed="true"]{background:var(--dsw-alias-bg-layer-2,#fff);color:var(--dsw-alias-label-primary);box-shadow:0 1px 2px rgba(0,0,0,.08)}
.dshf-seg b{margin-left:4px;font-weight:500;color:var(--dsw-alias-label-tertiary)}
.dshf-search{flex:1;min-width:160px;max-width:300px;height:30px;padding:0 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,6px);background:transparent;color:inherit;font:inherit;font-size:12px}
.dshf-select{height:30px;padding:0 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,6px);background:transparent;color:inherit;font:inherit;font-size:12px}
.dshf-body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,380px)}
.dshf-listwrap{position:relative;min-height:0;display:flex;flex-direction:column}
.dshf-list{flex:1;min-height:0;overflow:auto;padding:4px 12px 72px}
.dshf-grp{position:sticky;top:0;z-index:1;display:flex;align-items:center;gap:6px;padding:10px 8px 4px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base));font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--dsw-alias-label-tertiary)}
.dshf-grp button{padding:0;border:0;background:none;font:inherit;font-size:12px;letter-spacing:0;text-transform:none;font-weight:500;color:var(--dsw-alias-state-business-primary,var(--dsw-alias-link));cursor:pointer}
.dshf-grp button:hover{text-decoration:underline}
.dshf-row{display:grid;grid-template-columns:20px 36px minmax(0,1fr) auto 64px 56px;gap:10px;align-items:center;padding:6px 8px;border-radius:8px;cursor:pointer}
.dshf-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dshf-row[aria-selected="true"]{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#3b6cf6) 10%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-state-business-primary,#3b6cf6) 30%,transparent)}
.dshf-row[data-missing] .dshf-name b{color:var(--dsw-alias-label-tertiary);text-decoration:line-through}
.dshf-check{width:16px;height:16px;margin:0;accent-color:var(--dsw-alias-state-business-primary,#3b6cf6);cursor:pointer}
.dshf-thumb{width:36px;height:30px;border-radius:6px;display:grid;place-items:center;overflow:hidden;color:#fff;font-size:9.5px;font-weight:700;letter-spacing:.02em;background:var(--dshf-badge)}
.dshf-thumb img{width:100%;height:100%;object-fit:cover;display:block}
.dshf-name{min-width:0}
.dshf-name b{display:block;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dshf-name small{display:block;font-size:12px;line-height:16px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;direction:rtl;text-align:left}
.dshf-name small span{direction:ltr;unicode-bidi:plaintext}
.dshf-name .dshf-mline{display:none}
.dshf-pill{justify-self:start;padding:1px 8px;border-radius:99px;font-size:11px;line-height:18px;white-space:nowrap}
.dshf-pill[data-source="uploaded"]{background:color-mix(in srgb,#7c5cff 14%,transparent);color:color-mix(in srgb,#7c5cff 80%,var(--dsw-alias-label-primary))}
.dshf-pill[data-source="generated"]{background:color-mix(in srgb,#1f9d55 14%,transparent);color:color-mix(in srgb,#1f9d55 80%,var(--dsw-alias-label-primary))}
.dshf-pill[data-source="edited"]{background:color-mix(in srgb,#d9730d 16%,transparent);color:color-mix(in srgb,#d9730d 80%,var(--dsw-alias-label-primary))}
.dshf-num{text-align:right;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;white-space:nowrap}
.dshf-delta{font-variant-numeric:tabular-nums}.dshf-delta i{font-style:normal;color:var(--dsw-alias-state-success-primary,#1a7f37)}.dshf-delta u{text-decoration:none;color:var(--dsw-alias-state-error-primary,#cf222e)}
.dshf-selbar{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;padding:6px 6px 6px 14px;border-radius:10px;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-2,#fff);box-shadow:0 8px 24px rgba(0,0,0,.25);white-space:nowrap}
.dshf-selbar .dshf-btn{border-color:color-mix(in srgb,currentColor 25%,transparent);color:inherit}
.dshf-selbar .dshf-btn:hover:not(:disabled){background:color-mix(in srgb,currentColor 14%,transparent)}
.dshf-pv{min-height:0;overflow:auto;display:flex;flex-direction:column;border-left:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1,transparent)}
.dshf-pvbox{margin:16px;min-height:200px;max-height:46vh;display:grid;place-items:center;overflow:hidden;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:repeating-conic-gradient(color-mix(in srgb,var(--dsw-alias-label-primary) 5%,transparent) 0 25%,transparent 0 50%) 0 0/16px 16px}
.dshf-pvbox img,.dshf-pvbox video{max-width:100%;max-height:46vh;display:block}
.dshf-pvbox iframe{width:100%;height:46vh;border:0;background:#fff}
.dshf-pvbox audio{width:90%}
.dshf-pvbox pre{align-self:stretch;justify-self:stretch;margin:0;padding:12px;overflow:auto;max-height:46vh;font:12px/18px var(--dsw-font-mono,ui-monospace,monospace);white-space:pre-wrap;word-break:break-word;background:var(--dsw-alias-bg-layer-2,#fff)}
.dshf-pvnone{padding:24px;text-align:center;color:var(--dsw-alias-label-tertiary)}
.dshf-pvname{padding:0 18px 8px;font-size:14px;font-weight:600;word-break:break-all}
.dshf-meta{display:grid;grid-template-columns:96px minmax(0,1fr);gap:6px 10px;padding:0 18px 12px;color:var(--dsw-alias-label-secondary)}
.dshf-meta b{font-weight:500;color:var(--dsw-alias-label-primary);word-break:break-all}
.dshf-meta button{padding:0;border:0;background:none;font:inherit;font-weight:500;color:var(--dsw-alias-state-business-primary,var(--dsw-alias-link));cursor:pointer;text-align:left}
.dshf-dot{display:inline-block;width:7px;height:7px;margin-right:6px;border-radius:50%;vertical-align:1px;background:var(--dsw-alias-label-tertiary)}
.dshf-dot[data-status="ok"]{background:var(--dsw-alias-state-success-primary,#1a7f37)}.dshf-dot[data-status="changed"]{background:var(--dsw-alias-state-warn-label,#9a6700)}.dshf-dot[data-status="missing"]{background:var(--dsw-alias-state-error-primary,#cf222e)}
.dshf-acts{margin-top:auto;display:flex;flex-wrap:wrap;gap:8px;padding:14px 18px;border-top:1px solid var(--dsw-alias-border-l1)}
.dshf-note{margin:0 18px 12px;padding:8px 10px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#cf222e) 10%,transparent);color:var(--dsw-alias-label-secondary);font-size:12px}
.dshf-msg{padding:40px 24px;text-align:center;color:var(--dsw-alias-label-tertiary)}
.dshf-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:50;padding:6px 12px;border-radius:8px;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-2,#fff);font-size:12px}
.dshf-more{display:none}
.dshf-sheetbg{position:fixed;inset:0;z-index:40;background:rgba(0,0,0,.32)}
.dshf-sheet{position:fixed;left:0;right:0;bottom:0;z-index:41;padding:6px 0 calc(14px + env(safe-area-inset-bottom));border-radius:16px 16px 0 0;background:var(--dsw-alias-bg-layer-2,#fff);box-shadow:0 -10px 30px rgba(0,0,0,.18)}
.dshf-grab{width:38px;height:4px;margin:6px auto 8px;border-radius:2px;background:var(--dsw-alias-border-l2,#ccc)}
.dshf-sheethead{display:grid;grid-template-columns:44px minmax(0,1fr);gap:12px;align-items:center;padding:6px 20px 12px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dshf-sheet .dshf-thumb{width:44px;height:44px}
.dshf-sheet > button{display:flex;align-items:center;gap:12px;width:100%;padding:12px 20px;border:0;background:none;color:inherit;font:inherit;font-size:15px;text-align:left;cursor:pointer}
.dshf-sheet > button:disabled{opacity:.45}
.dshf-full{position:fixed;inset:0;z-index:45;display:flex;flex-direction:column;background:var(--dsw-alias-bg-layer-2,#fff)}
.dshf-full .dshf-pv{border:0;flex:1}
@media (max-width:640px){
  .dshf-head{padding:12px 14px}.dshf-sub{display:none}
  .dshf-head .dshf-btn:not(.dshf-icon){display:none}
  .dshf-bar{padding:8px 14px;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}
  .dshf-bar .dshf-search{min-width:140px}
  .dshf-body{grid-template-columns:1fr}
  .dshf-body > .dshf-pv{display:none}
  .dshf-list{padding:0 0 72px}
  .dshf-grp{padding:12px 14px 4px}
  .dshf-row{grid-template-columns:44px minmax(0,1fr) 32px;gap:12px;padding:10px 14px;border-radius:0;border-bottom:1px solid var(--dsw-alias-border-l1)}
  .dshf-row .dshf-check,.dshf-row > .dshf-pill,.dshf-row > .dshf-num{display:none}
  .dshf-row .dshf-thumb{width:44px;height:44px;font-size:10.5px}
  .dshf-row[data-checked] .dshf-thumb{box-shadow:0 0 0 2px var(--dsw-alias-state-business-primary,#3b6cf6)}
  .dshf-more{display:grid;place-items:center;width:32px;height:32px;padding:0;border:0;border-radius:8px;background:none;color:var(--dsw-alias-label-tertiary);font-size:18px;cursor:pointer}
  .dshf-name b{font-size:14px}
  .dshf-name .dshf-mline{display:flex;gap:6px;align-items:center;direction:ltr}
}
`
    const CSS_ID = '@local/dsh-files/styles'
    if (typeof document !== 'undefined' && document.querySelector(`style[data-plugin-css=${JSON.stringify(CSS_ID)}]`) === null) {
      const tag = document.createElement('style')
      tag.dataset.plugin = '@local/dsh-files'
      tag.dataset.pluginCss = CSS_ID
      tag.textContent = CSS
      document.head.appendChild(tag)
    }

    // ---- small pieces ----
    function svg(size, children) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, ...children)
    }
    function FilesIcon({ size = 16 }) {
      return svg(size, [h('path', { key: 1, d: 'M4 6.5A2.5 2.5 0 0 1 6.5 4H10l2 2.2h5.5A2.5 2.5 0 0 1 20 8.7v8.8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5z' }), h('path', { key: 2, d: 'M8 13h8M8 16.5h5' })])
    }
    const RefreshIcon = () => svg(15, [h('path', { key: 1, d: 'M20 11a8 8 0 1 0-2.3 5.7' }), h('path', { key: 2, d: 'M20 5v6h-6' })])

    function useNarrow() {
      const query = '(max-width: 640px)'
      const [narrow, setNarrow] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches)
      useEffect(() => {
        if (typeof matchMedia !== 'function') return undefined
        const list = matchMedia(query), on = () => setNarrow(list.matches)
        list.addEventListener('change', on)
        return () => list.removeEventListener('change', on)
      }, [])
      return narrow
    }

    function Thumb({ file }) {
      const [failed, setFailed] = useState(false)
      const kind = kindOf(file.name)
      const showImage = previewKind(file) === 'image' && available(file) && !failed
      return h('span', { className: 'dshf-thumb', style: { '--dshf-badge': `var(${BADGE[kind]})` } },
        showImage ? h('img', { src: fileUrl(file, true), alt: '', loading: 'lazy', onError: () => setFailed(true) }) : (EXT(file.name) || 'FILE').slice(0, 4).toUpperCase())
    }

    const Pill = ({ file, t }) => h('span', { className: 'dshf-pill', 'data-source': file.source }, t(file.source))
    const Delta = ({ file }) => (file.added || file.removed ? h('span', { className: 'dshf-delta' }, h('i', null, `+${file.added ?? 0}`), ' ', h('u', null, `−${file.removed ?? 0}`)) : null)

    function subline(file, t) {
      if (file.kind !== 'path') return t('uploadedInChat')
      return tildePath(file.path)
    }

    function Preview({ file, t }) {
      const kind = previewKind(file)
      const [text, setText] = useState(null)
      const [error, setError] = useState(false)
      useEffect(() => {
        setText(null); setError(false)
        if (kind !== 'text' || !available(file)) return undefined
        const controller = new AbortController()
        ;(async () => {
          try {
            const response = await fetch(fileUrl(file, true), { signal: controller.signal })
            if (!response.ok) throw new Error(String(response.status))
            const reader = response.body.getReader()
            const chunks = []
            let size = 0
            while (size < TEXT_PREVIEW_BYTES) {
              const { done, value } = await reader.read()
              if (done) break
              chunks.push(value); size += value.length
            }
            reader.cancel().catch(() => {})
            const bytes = new Uint8Array(Math.min(size, TEXT_PREVIEW_BYTES))
            let at = 0
            for (const chunk of chunks) { const part = chunk.subarray(0, bytes.length - at); bytes.set(part, at); at += part.length; if (at >= bytes.length) break }
            setText({ body: new TextDecoder().decode(bytes), truncated: size >= TEXT_PREVIEW_BYTES })
          } catch (e) { if (e?.name !== 'AbortError') setError(true) }
        })()
        return () => controller.abort()
      }, [file.id, kind])
      if (!available(file)) return h('div', { className: 'dshf-pvbox' }, h('div', { className: 'dshf-pvnone' }, t('missingNote')))
      let body
      if (error) body = h('div', { className: 'dshf-pvnone' }, t('previewFailed'))
      else if (kind === 'image') body = h('img', { src: fileUrl(file, true), alt: file.name, onError: () => setError(true) })
      else if (kind === 'pdf') body = h('iframe', { src: fileUrl(file, true), title: file.name })
      else if (kind === 'video') body = h('video', { src: fileUrl(file, true), controls: true })
      else if (kind === 'audio') body = h('audio', { src: fileUrl(file, true), controls: true })
      else if (kind === 'text') body = text === null ? h('div', { className: 'dshf-pvnone' }, t('loading')) : h('pre', null, text.body, text.truncated ? `\n\n… ${t('truncated')}` : '')
      else body = h('div', { className: 'dshf-pvnone' }, h(Thumb, { file }), h('p', null, t('noPreview')))
      return h('div', { className: 'dshf-pvbox' }, body)
    }

    function Details({ file, session, t, onOpenSession }) {
      const sourceNote = file.source === 'uploaded' ? t('inChat') : file.presented ? t('byPresent') : t('byTool')
      const rows = [
        [t('source'), h('span', null, h(Pill, { file, t }), ' ', sourceNote)],
        [t('sessionLabel'), onOpenSession ? h('button', { type: 'button', onClick: onOpenSession }, `#${session?.title || t('untitled')}`) : `#${session?.title || t('untitled')}`],
        file.kind === 'path' ? [t('path'), file.path] : null,
        file.description ? [t('note'), file.description] : null,
        [t('size'), [formatBytes(file.bytes), file.dimensions ? `${file.dimensions.width} × ${file.dimensions.height}` : null].filter(Boolean).join(' · ') || '—'],
        file.edits ? [t('changes'), h('span', null, h(Delta, { file }), ` · ${file.edits} ${t('edits')}`)] : null,
        [t('created'), fullTime(file.firstAt || file.at)],
        file.firstAt && file.at !== file.firstAt ? [t('updated'), fullTime(file.at)] : null,
        [t('status'), h('span', null, h('span', { className: 'dshf-dot', 'data-status': file.status }), t(`status.${file.status}`))],
      ].filter(Boolean)
      return h('div', { className: 'dshf-meta' }, ...rows.flatMap(([k, v], i) => [h('span', { key: `k${i}` }, k), h('b', { key: `v${i}` }, v)]))
    }

    function PreviewPane({ file, session, t, onOpenSession, onCopy, onClose }) {
      if (file === undefined) return h('aside', { className: 'dshf-pv' }, h('div', { className: 'dshf-msg' }, t('selectFile')))
      const ok = available(file)
      return h('aside', { className: 'dshf-pv', 'aria-label': t('preview') },
        h(Preview, { file, t }),
        h('div', { className: 'dshf-pvname' }, file.name),
        h(Details, { file, session, t, onOpenSession }),
        h('div', { className: 'dshf-acts' },
          onClose ? h('button', { type: 'button', className: 'dshf-btn', onClick: onClose }, t('back')) : null,
          ok
            ? h('a', { className: 'dshf-btn', 'data-primary': true, href: fileUrl(file, false), download: file.name }, `⬇ ${t('download')}`)
            : h('button', { type: 'button', className: 'dshf-btn', 'data-primary': true, disabled: true }, `⬇ ${t('download')}`),
          ok && previewKind(file) !== 'none' ? h('a', { className: 'dshf-btn', href: fileUrl(file, true), target: '_blank', rel: 'noopener noreferrer' }, `↗ ${t('openFull')}`) : null,
          onOpenSession ? h('button', { type: 'button', className: 'dshf-btn', onClick: onOpenSession }, `# ${t('openSession')}`) : null,
          file.kind === 'path' ? h('button', { type: 'button', className: 'dshf-btn', onClick: () => onCopy(file.path) }, t('copyPath')) : null))
    }

    // ---- page ----
    function FilesPage({ t, openSession }) {
      const narrow = useNarrow()
      const [data, setData] = useState(null) // { sessions, files } | 'error'
      const [loading, setLoading] = useState(false)
      const [source, setSource] = useState('all')
      const [type, setType] = useState('any')
      const [group, setGroup] = useState(() => { try { return localStorage.getItem('dsh-files:group') || 'session' } catch { return 'session' } })
      const [query, setQuery] = useState('')
      const [activeId, setActiveId] = useState(null)
      const [checked, setChecked] = useState(() => new Set())
      const [sheet, setSheet] = useState(null)
      const [full, setFull] = useState(null)
      const [toast, setToast] = useState(null)

      const load = useCallback(async (fresh) => {
        setLoading(true)
        try {
          const response = await fetch(`${ROUTES.list}${fresh ? '?fresh=1' : ''}`, { headers: { accept: 'application/json' } })
          const body = await response.json()
          if (!response.ok || !Array.isArray(body?.files)) throw new Error('bad')
          setData(body)
        } catch { setData((d) => (d && d !== 'error' ? d : 'error')) } finally { setLoading(false) }
      }, [])
      useEffect(() => { void load(false) }, [load])
      useEffect(() => { try { localStorage.setItem('dsh-files:group', group) } catch { /* storage may be unavailable */ } }, [group])
      useEffect(() => { if (toast === null) return undefined; const id = setTimeout(() => setToast(null), 1800); return () => clearTimeout(id) }, [toast])

      const files = data && data !== 'error' ? data.files : []
      const sessions = data && data !== 'error' ? data.sessions : {}
      const counts = useMemo(() => {
        const c = { all: files.length, uploaded: 0, generated: 0, edited: 0 }
        for (const f of files) c[f.source]++
        return c
      }, [files])
      const shown = useMemo(() => {
        const q = query.trim().toLowerCase()
        return files.filter((f) => (source === 'all' || f.source === source)
          && (type === 'any' || kindOf(f.name) === type)
          && (q === '' || f.name.toLowerCase().includes(q) || (f.path ?? '').toLowerCase().includes(q) || (sessions[f.sessionId]?.title ?? '').toLowerCase().includes(q)))
      }, [files, source, type, query, sessions])
      const groups = useMemo(() => {
        if (group === 'none') return [{ key: 'all', files: shown }]
        const map = new Map()
        for (const f of shown) {
          const key = group === 'day' ? dayKey(f.at) : f.sessionId
          if (!map.has(key)) map.set(key, { key, files: [], at: f.at, sessionId: f.sessionId })
          map.get(key).files.push(f)
        }
        return [...map.values()]
      }, [shown, group])
      const active = files.find((f) => f.id === activeId) ?? (narrow ? undefined : shown[0])
      const checkedFiles = files.filter((f) => checked.has(f.id))
      const totalBytes = files.reduce((n, f) => n + (f.bytes ?? 0), 0)
      const sessionCount = new Set(files.map((f) => f.sessionId)).size

      const toggle = (id) => setChecked((set) => { const next = new Set(set); if (next.has(id)) next.delete(id); else next.add(id); return next })
      const copy = async (text) => { if (await copyText(text)) setToast(t('copied')) }
      const openFor = (file) => (openSession ? () => openSession(file.sessionId) : undefined)
      const zip = (list) => { const ok = list.filter(available); if (ok.length) downloadUrl(zipUrl(ok)) }

      const header = h('header', { className: 'dshf-head' },
        h('h2', null, t('title')),
        files.length ? h('span', { className: 'dshf-sub' }, `${files.length} ${files.length === 1 ? t('file') : t('files')} · ${formatBytes(totalBytes)} ${t('across')} ${sessionCount} ${sessionCount === 1 ? t('session') : t('sessions')}`) : null,
        h('span', { className: 'dshf-sp' }),
        h('button', { type: 'button', className: 'dshf-btn', disabled: shown.filter(available).length === 0, onClick: () => zip(shown) }, `⬇ ${shown.length === files.length ? t('downloadAll') : t('downloadShown')}`),
        h('button', { type: 'button', className: 'dshf-btn dshf-icon', 'aria-label': t('refresh'), title: t('refresh'), disabled: loading, onClick: () => load(true) }, h(RefreshIcon)))

      const bar = h('div', { className: 'dshf-bar' },
        h('div', { className: 'dshf-seg', role: 'group' }, ...['all', 'uploaded', 'generated', 'edited'].map((key) =>
          h('button', { key, type: 'button', 'aria-pressed': source === key, onClick: () => setSource(key) }, t(key), h('b', null, counts[key])))),
        h('input', { className: 'dshf-search', type: 'search', placeholder: t('search'), 'aria-label': t('search'), value: query, onChange: (e) => setQuery(e.target.value) }),
        h('select', { className: 'dshf-select', 'aria-label': t('type'), value: type, onChange: (e) => setType(e.target.value) },
          ...['any', 'image', 'document', 'code', 'data', 'archive', 'media', 'other'].map((k) => h('option', { key: k, value: k }, t(`type.${k}`)))),
        h('select', { className: 'dshf-select', 'aria-label': t('group'), value: group, onChange: (e) => setGroup(e.target.value) },
          ...['session', 'day', 'none'].map((k) => h('option', { key: k, value: k }, t(`group.${k}`)))))

      let list
      if (data === null) list = h('div', { className: 'dshf-msg' }, t('loading'))
      else if (data === 'error') list = h('div', { className: 'dshf-msg' }, t('failed'), ' ', h('button', { type: 'button', className: 'dshf-btn', onClick: () => load(true) }, t('retry')))
      else if (files.length === 0) list = h('div', { className: 'dshf-msg' }, t('empty'))
      else if (shown.length === 0) list = h('div', { className: 'dshf-msg' }, t('noMatch'))
      else {
        list = groups.flatMap((g) => {
          const session = sessions[g.sessionId]
          const head = group === 'none' ? [] : [h('div', { key: `g:${g.key}`, className: 'dshf-grp' },
            group === 'session'
              ? [openSession ? h('button', { key: 'b', type: 'button', onClick: () => openSession(g.sessionId) }, `#${session?.title || t('untitled')}`) : h('span', { key: 'b' }, `#${session?.title || t('untitled')}`),
                session?.subagent ? h('span', { key: 's' }, `· ${t('subagent')}`) : null,
                session?.archived ? h('span', { key: 'a' }, `· ${t('archived')}`) : null,
                h('span', { key: 'd' }, `· ${dayLabel(g.at, t)}`)]
              : dayLabel(g.at, t))]
          return [...head, ...g.files.map((file) => h('div', {
            key: file.id, className: 'dshf-row', role: 'option', 'aria-selected': !narrow && active?.id === file.id,
            'data-missing': file.status === 'missing' ? '' : undefined, 'data-checked': checked.has(file.id) ? '' : undefined,
            onClick: () => (narrow ? setSheet(file) : setActiveId(file.id)),
          },
          h('input', { type: 'checkbox', className: 'dshf-check', checked: checked.has(file.id), 'aria-label': file.name, onClick: (e) => e.stopPropagation(), onChange: () => toggle(file.id) }),
          h(Thumb, { file }),
          h('span', { className: 'dshf-name' }, h('b', null, file.name),
            h('small', null, h('span', null, subline(file, t), file.edits ? ' · ' : '', file.edits ? h(Delta, { file }) : null)),
            h('small', { className: 'dshf-mline' }, h(Pill, { file, t }), h('span', null, [formatBytes(file.bytes), shortTime(file.at)].filter(Boolean).join(' · ')))),
          h(Pill, { file, t }),
          h('span', { className: 'dshf-num' }, formatBytes(file.bytes)),
          h('span', { className: 'dshf-num' }, shortTime(file.at)),
          h('button', { type: 'button', className: 'dshf-more', 'aria-label': t('more'), onClick: (e) => { e.stopPropagation(); setSheet(file) } }, '⋯')))]
        })
      }

      const selbar = checkedFiles.length === 0 ? null : h('div', { className: 'dshf-selbar', role: 'toolbar' },
        h('span', null, `${checkedFiles.length} ${t('selected')}`),
        h('button', { type: 'button', className: 'dshf-btn', disabled: !checkedFiles.some(available), onClick: () => zip(checkedFiles) }, `⬇ ${t('downloadZip')}`),
        h('button', { type: 'button', className: 'dshf-btn', onClick: () => copy(checkedFiles.map((f) => f.path ?? f.name).join('\n')) }, t('copyPaths')),
        h('button', { type: 'button', className: 'dshf-btn', onClick: () => setChecked(new Set()) }, t('clear')))

      const sheetView = sheet === null ? null : [
        h('div', { key: 'bg', className: 'dshf-sheetbg', onClick: () => setSheet(null) }),
        h('div', { key: 'sh', className: 'dshf-sheet', role: 'dialog', 'aria-label': sheet.name },
          h('div', { className: 'dshf-grab' }),
          h('div', { className: 'dshf-sheethead' }, h(Thumb, { file: sheet }), h('span', { className: 'dshf-name' }, h('b', null, sheet.name), h('small', null, h('span', null, [subline(sheet, t), formatBytes(sheet.bytes)].join(' · '))))),
          h('button', { type: 'button', onClick: () => { setFull(sheet); setSheet(null) } }, `👁  ${t('preview')}`),
          h('button', { type: 'button', disabled: !available(sheet), onClick: () => { downloadUrl(fileUrl(sheet, false)); setSheet(null) } }, `⬇  ${t('download')}`),
          openSession ? h('button', { type: 'button', onClick: () => { openSession(sheet.sessionId); setSheet(null) } }, `#  ${t('openSession')}`) : null,
          sheet.kind === 'path' ? h('button', { type: 'button', onClick: () => { void copy(sheet.path); setSheet(null) } }, `⧉  ${t('copyPath')}`) : null,
          h('button', { type: 'button', onClick: () => { toggle(sheet.id); setSheet(null) } }, `☑  ${checked.has(sheet.id) ? t('unselect') : t('select')}`))]

      const fullView = full === null ? null : h('div', { className: 'dshf-full' },
        h(PreviewPane, { file: full, session: sessions[full.sessionId], t, onOpenSession: openFor(full), onCopy: copy, onClose: () => setFull(null) }))

      return h('section', { className: 'dshf' }, header, bar,
        h('div', { className: 'dshf-body' },
          h('div', { className: 'dshf-listwrap' }, h('div', { className: 'dshf-list', role: 'listbox', 'aria-label': t('title') }, list), selbar),
          narrow ? null : h(PreviewPane, { file: active, session: active ? sessions[active.sessionId] : undefined, t, onOpenSession: active ? openFor(active) : undefined, onCopy: copy })),
        sheetView, fullView,
        toast === null ? null : h('div', { className: 'dshf-toast', role: 'status' }, toast))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'files: dictionaries')
        const t = ctx.locale.bind(NS)
        // The workspace UI service opens a session from a group heading or the preview. It is looked
        // up when used, so the page still works on a build without it.
        const openSession = (id) => {
          let service = null
          try { service = typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : null } catch { service = null }
          if (service && typeof service.openSession === 'function') service.openSession(id)
        }
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL_ID, order: 12, locale: NS, label: () => t('panel'),
        }, FilesIcon))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: PANEL_ID, locale: NS,
          inject: () => ({ t, openSession }),
        }, FilesPage))
      },
    }
  },
})
