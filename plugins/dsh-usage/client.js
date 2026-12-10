/**
 * @local/dsh-usage: browser half.
 *
 * Takes the sidebar's single `settings.launcher` seat with two rows (Settings,
 * Usage) and renders the Usage dialog as a body-portaled modal. The report comes
 * from the Host route `/dsh-usage/report`, with `?since=<epoch ms>` for a period.
 * Wide screens get a sortable table; screens up to 640px get a full-screen list
 * with a drill-in view per row. Controls are written here on purpose:
 * Harness Client packages are not imported as modules, styles use only theme
 * tokens, and every visible string goes through the Client locale service.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-usage',
  factory(require) {
    const React = require('react');
    const { createPortal } = require('react-dom');
    const { useState, useEffect, useLayoutEffect, useRef } = React;
    const h = React.createElement;

    const NS = 'dsh-usage';
    const REPORT_URL = '/dsh-usage/report';
    const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]';
    const MODAL_SELECTOR = '[role="dialog"][aria-modal="true"], [role="menu"]';
    const CSS_ESCAPE = (value) => (window.CSS && typeof window.CSS.escape === 'function' ? window.CSS.escape(value) : value.replace(/["\\]/g, '\\$&'));
    // The workspace UI service opens a session from the drill-in view. It is
    // optional: without it the Open session button is not shown.
    // It is looked up when the dialog renders, since it may start after this plugin.
    let pluginCtx = null;
    const getWorkspace = () => {
      try {
        const service = pluginCtx !== null && typeof pluginCtx.get === 'function' ? pluginCtx.get('uiWorkspace') : null;
        return service && typeof service.openSession === 'function' ? service : null;
      } catch { return null; }
    };

    const DICTIONARIES = {
      en: {
        settings: 'Settings', usage: 'Usage', close: 'Close', refresh: 'Refresh', retry: 'Retry', back: 'Back',
        loading: 'Loading usage…', refreshing: 'Refreshing…', loadFailed: 'Usage could not be loaded',
        empty: 'No model usage has been recorded yet.', emptyRange: 'No model usage in this period.',
        about: 'About these numbers',
        description: 'Provider-reported token usage across every session stored on this Host, including archived and deleted sessions.',
        totalHint: 'Total = input + output + cache read + cache write. Cache reads are prompt tokens the provider served again from its cache.',
        deletedNote: 'Deleted sessions keep the totals recorded before their logs disappeared. Sessions deleted before this plugin was installed cannot be recovered.',
        rangeHint: 'Periods start at the hour that contains the start time.',
        rangeLabel: 'Period', today: 'Today', days7: '7 days', days30: '30 days', allTime: 'All time',
        updated: 'Updated {time}', copied: 'Copied', copyFailed: 'Copy failed',
        totalTokens: 'Total tokens', requests: 'Requests', input: 'Input', output: 'Output',
        cacheRead: 'Cache read', cacheWrite: 'Cache write', reasoning: 'Reasoning', reasoningOf: 'Reasoning (part of output)',
        total: 'Total', avgPerRequest: 'Avg per request', cacheHitRate: 'Cache hit rate', lastActivity: 'Last activity',
        cacheHit: '{pct}% of prompt tokens served from cache',
        nRequests: '{n} request|{n} requests', nSessions: '{n} session|{n} sessions', nModels: '{n} model|{n} models',
        includes: 'Includes {list}', nArchived: '{n} archived', nDeleted: '{n} deleted', nSubagents: '{n} subagent|{n} subagents',
        sessions: 'Sessions', models: 'Models', session: 'Session', model: 'Model', name: 'Name', sortBy: 'Sort by',
        archived: 'Archived', deleted: 'Deleted', subagent: 'Subagent',
        untitled: 'Untitled', unknownModel: 'Unknown model',
        hiddenEmpty: '{n} with no usage hidden', show: 'Show', hide: 'Hide',
        unreadable: '{n} session could not be read and keeps its previous totals.|{n} sessions could not be read and keep their previous totals.',
        untracked: '{n} session was recorded before hourly tracking and counts only in All time.|{n} sessions were recorded before hourly tracking and count only in All time.',
        openSession: 'Open session', copyJson: 'Copy as JSON', copyCsv: 'Copy CSV',
        share: '{pct} of total', shareOfTotal: 'Share of total', mix: 'Token mix: {parts}',
      },
      zh: {
        settings: '设置', usage: '用量', close: '关闭', refresh: '刷新', retry: '重试', back: '返回',
        loading: '正在加载用量…', refreshing: '正在刷新…', loadFailed: '无法加载用量',
        empty: '尚未记录任何模型用量。', emptyRange: '此时间段内没有模型用量。',
        about: '关于这些数字',
        description: '此 Host 上全部会话的模型上报 token 用量，包括已归档和已删除的会话。',
        totalHint: '合计 = 输入 + 输出 + 缓存读取 + 缓存写入。缓存读取是服务商从缓存中再次提供的提示词 token。',
        deletedNote: '已删除的会话保留其日志消失前记录的用量。插件安装之前就已删除的会话无法恢复。',
        rangeHint: '时间段从包含起始时间的整点开始计算。',
        rangeLabel: '时间段', today: '今天', days7: '7 天', days30: '30 天', allTime: '全部',
        updated: '更新于 {time}', copied: '已复制', copyFailed: '复制失败',
        totalTokens: '总 token', requests: '请求数', input: '输入', output: '输出',
        cacheRead: '缓存读取', cacheWrite: '缓存写入', reasoning: '推理', reasoningOf: '推理（含于输出）',
        total: '合计', avgPerRequest: '平均每次请求', cacheHitRate: '缓存命中率', lastActivity: '最近活动',
        cacheHit: '{pct}% 的提示词 token 来自缓存',
        nRequests: '{n} 次请求', nSessions: '{n} 个会话', nModels: '{n} 个模型',
        includes: '包含 {list}', nArchived: '{n} 个已归档', nDeleted: '{n} 个已删除', nSubagents: '{n} 个子代理',
        sessions: '会话', models: '模型', session: '会话', model: '模型', name: '名称', sortBy: '排序',
        archived: '已归档', deleted: '已删除', subagent: '子代理',
        untitled: '未命名', unknownModel: '未知模型',
        hiddenEmpty: '已隐藏 {n} 个无用量的条目', show: '显示', hide: '隐藏',
        unreadable: '{n} 个会话无法读取，沿用此前的用量。',
        untracked: '{n} 个会话记录于按小时统计之前，仅计入“全部”。',
        openSession: '打开会话', copyJson: '复制为 JSON', copyCsv: '复制 CSV',
        share: '占合计 {pct}', shareOfTotal: '占合计比例', mix: 'Token 构成：{parts}',
      },
    };

    // Every color is a theme token. The four mix colors are set once on the dialog.
    const CSS = `
.dshUsageRoot { position: relative; flex: 1; min-width: 0; display: flex; flex-direction: column; }
.dshUsageTrigger { user-select: none; display: flex; align-items: center; width: 100%; height: 32px; gap: var(--dsh-sidebar-label-gap); padding: 6px calc(var(--dsh-sidebar-row-padding) - var(--dsh-sidebar-paint-inset)); border: 0; border-inline: var(--dsh-sidebar-paint-inset) solid transparent; box-sizing: border-box; border-radius: var(--dsw-radius-md); background: transparent; background-clip: padding-box; color: var(--dsw-alias-label-primary); font: inherit; font-size: 14px; line-height: 20px; cursor: pointer; }
.dshUsageRoot[data-wide='false'] { flex: none; width: 36px; gap: 8px; }
.dshUsageRoot[data-wide='false'] .dshUsageTrigger { width: 36px; height: 36px; justify-content: center; gap: 0; padding: 0; border-inline: 0; background-clip: border-box; }
@media (hover: hover) { .dshUsageTrigger:hover { background-color: var(--dsw-alias-interactive-bg-hover); } }
.dshUsageLabel { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshUsageRoot .dshUsageIcon { flex: none; width: 16px; height: 16px; }
.dshUsageRoot[data-wide='false'] .dshUsageIcon { width: 18px; height: 18px; }
.dshUsageShortcut { flex: none; margin-left: auto; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }

.dshUsageOverlay { pointer-events: auto; position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: max(24px, var(--dsh-frame-overlay-top, 24px)) 24px; }
.dshUsageMask { position: absolute; inset: var(--dsh-frame-chrome-top, 0px) 0 0; backdrop-filter: var(--dsw-mask-blur); }
.dshUsageMask::after { content: ''; position: absolute; inset: 0; background: var(--dsw-alias-bg-mask-1); animation: dshUsageEnter var(--ds-transition-duration) var(--ds-ease-in-out); }
.dshUsageDialog { --dshu-cache-read: var(--dsw-alias-label-tertiary); --dshu-input: var(--dsw-alias-brand-primary); --dshu-output: var(--dsw-alias-state-success-primary); --dshu-cache-write: var(--dsw-alias-state-warn-label);
  box-sizing: border-box; position: relative; z-index: 1; display: flex; flex-direction: column; width: min(860px, 100%); max-height: min(860px, 100%); overflow: hidden; border: 0; border-radius: var(--dsw-radius-panel); background: var(--dsw-alias-bg-layer-2); box-shadow: var(--dsw-elevation-prominent); color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; animation: dshUsageEnter var(--ds-transition-duration) var(--ds-ease-in-out); }
.dshUsageDialog:focus { outline: none; }
@keyframes dshUsageEnter { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .dshUsageMask::after, .dshUsageDialog { animation: none; } }

.dshUsageHeader { display: flex; align-items: center; gap: 8px; padding: 18px 14px 12px 24px; }
.dshUsageTitle { margin: 0; flex: 1; min-width: 0; font-size: 16px; line-height: 24px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshUsageIconButton { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; border: none; border-radius: var(--dsw-radius-sm); background: transparent; cursor: pointer; color: var(--dsw-alias-label-secondary); font: inherit; }
.dshUsageIconButton:hover, .dshUsageIconButton[aria-expanded='true'] { background: var(--dsw-alias-interactive-bg-hover); }
.dshUsageBackButton { display: inline-flex; align-items: center; gap: 4px; height: 30px; margin-left: -8px; padding: 0 8px; border: none; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-link); font: inherit; font-size: 14px; cursor: pointer; }
.dshUsageBackButton:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshUsageAbout { margin: 0 24px 12px; padding: 12px 14px; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); display: flex; flex-direction: column; gap: 6px; }
.dshUsageAbout p { margin: 0; }

.dshUsageSeg { display: inline-flex; padding: 3px; gap: 2px; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); }
.dshUsageSeg button { height: 28px; padding: 0 12px; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; cursor: pointer; white-space: nowrap; }
.dshUsageSeg button[aria-checked='true'] { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-weight: 600; box-shadow: 0 0 0 1px var(--dsw-alias-border-l1); }

.dshUsageScroll { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; }
.dshUsageTop { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 28px; padding: 4px 24px 18px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dshUsageHeroLabel { font-size: 13px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dshUsageHeroValue { margin: 2px 0; font-size: 34px; line-height: 42px; font-weight: 700; letter-spacing: -0.01em; }
.dshUsageMeta { font-size: 13px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dshUsageMeta + .dshUsageMeta { color: var(--dsw-alias-label-tertiary); }
.dshUsageBar { display: flex; gap: 2px; height: 10px; margin: 14px 0 10px; overflow: hidden; border-radius: 5px; background: var(--dsw-alias-bg-layer-1); }
.dshUsageBar.small { height: 4px; gap: 1px; margin: 6px 0 0; border-radius: 2px; }
.dshUsageBar span { min-width: 2px; flex-basis: 0; }
[data-mix='cacheReadTokens'] { background: var(--dshu-cache-read); }
[data-mix='inputTokens'] { background: var(--dshu-input); }
[data-mix='outputTokens'] { background: var(--dshu-output); }
[data-mix='cacheWriteTokens'] { background: var(--dshu-cache-write); }
.dshUsageLegend { display: grid; grid-template-columns: 1fr; gap: 10px; align-content: center; margin: 0; }
.dshUsageLegend > div { display: flex; align-items: center; gap: 8px; font-size: 13px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dshUsageLegend dt { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; }
.dshUsageLegend dd { margin: 0; color: var(--dsw-alias-label-primary); font-weight: 600; }
.dshUsageSwatch { flex: none; width: 9px; height: 9px; border-radius: 3px; }
.dshUsageSub { grid-column: 1 / -1; padding-left: 17px; font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.dshUsagePill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 999px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-state-success-primary); font-size: 12px; line-height: 18px; font-weight: 600; }
.dshUsagePill::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }

.dshUsageNotes { display: flex; flex-direction: column; gap: 4px; padding: 10px 24px 0; }
.dshUsageNote { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.dshUsageError { color: var(--dsw-alias-state-error-primary); }

.dshUsageBar2 { display: flex; align-items: center; gap: 16px; padding: 0 24px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dshUsageTabs { display: flex; gap: 18px; flex: 1; }
.dshUsageTab { height: 42px; padding: 0; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 14px; cursor: pointer; box-shadow: inset 0 -2px 0 transparent; }
.dshUsageTab[aria-selected='true'] { color: var(--dsw-alias-label-primary); font-weight: 600; box-shadow: inset 0 -2px 0 var(--dsw-alias-label-primary); }
.dshUsageTab .count { color: var(--dsw-alias-label-tertiary); font-weight: 400; }
.dshUsageSelect { height: 30px; padding: 0 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; }

.dshUsageTableWrap { overflow-x: auto; }
.dshUsageTable { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 13px; line-height: 20px; }
.dshUsageTable th, .dshUsageTable td { padding: 9px 12px; text-align: right; white-space: nowrap; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dshUsageTable th { position: sticky; top: 0; z-index: 1; padding: 0 4px; background: var(--dsw-alias-bg-layer-2); font-weight: 500; }
.dshUsageTable th:first-child, .dshUsageTable td:first-child { position: sticky; left: 0; z-index: 1; text-align: left; padding-left: 24px; background: var(--dsw-alias-bg-layer-2); }
.dshUsageTable th:first-child { z-index: 2; padding-left: 16px; }
.dshUsageTable th:last-child, .dshUsageTable td:last-child { padding-right: 24px; }
.dshUsageTable th:last-child { padding-right: 16px; }
.dshUsageSort { display: inline-flex; align-items: center; justify-content: flex-end; gap: 3px; width: 100%; height: 36px; padding: 0 8px; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12.5px; cursor: pointer; }
th:first-child .dshUsageSort { justify-content: flex-start; }
.dshUsageSort:hover { background: var(--dsw-alias-interactive-bg-hover); }
th[aria-sort] .dshUsageSort { color: var(--dsw-alias-label-primary); font-weight: 600; }
.dshUsageTable td.total { font-weight: 600; }
.dshUsageTable tr[data-empty='true'] td { color: var(--dsw-alias-label-tertiary); }
.dshUsageNameCell { display: flex; align-items: center; gap: 8px; max-width: 300px; }
.dshUsageNameButton { min-width: 0; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; font-weight: 600; text-align: left; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
.dshUsageNameButton:hover { text-decoration: underline; }
tr[data-empty='true'] .dshUsageNameButton { font-weight: 400; }
.dshUsageNameCell .dshUsageBar { flex: none; width: 48px; margin: 0; }
.dshUsageBadge { display: inline-flex; align-items: center; height: 18px; padding: 0 6px; border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 500; line-height: 18px; white-space: nowrap; }
.dshUsageBadge[data-status='deleted'] { color: var(--dsw-alias-state-warn-label); }

.dshUsageList { list-style: none; margin: 0; padding: 0 16px; }
.dshUsageRow { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 64px; padding: 10px 0; border: 0; border-bottom: 1px solid var(--dsw-alias-border-l1); background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.dshUsageRow[data-empty='true'] { color: var(--dsw-alias-label-tertiary); }
.dshUsageAvatar { flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 13px; font-weight: 600; }
.dshUsageRowMain { flex: 1; min-width: 0; }
.dshUsageRowTitle { display: flex; align-items: center; gap: 6px; font-size: 14.5px; line-height: 20px; font-weight: 600; }
.dshUsageRowTitle > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshUsageRowSub { font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshUsageRowValue { flex: none; text-align: right; }
.dshUsageRowValue b { display: block; font-size: 14.5px; line-height: 20px; }
.dshUsageRowValue small { font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.dshUsageChevron { flex: none; color: var(--dsw-alias-label-tertiary); }

.dshUsageMore { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 24px; font-size: 12.5px; color: var(--dsw-alias-label-tertiary); }
.dshUsageLink { padding: 4px 6px; margin-right: -6px; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-link); font: inherit; font-weight: 500; cursor: pointer; }
.dshUsageLink:hover { background: var(--dsw-alias-interactive-bg-hover); }

.dshUsageDetail { width: 100%; max-width: 620px; box-sizing: border-box; padding: 0 24px 20px; }
.dshUsageDetailTitle { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 0; font-size: 20px; line-height: 28px; font-weight: 650; word-break: break-word; }
.dshUsageFacts { margin: 6px 0 0; }
.dshUsageFacts > div { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); font-size: 14px; }
.dshUsageFacts dt { display: flex; align-items: center; gap: 8px; color: var(--dsw-alias-label-secondary); }
.dshUsageFacts dd { margin: 0; font-weight: 600; }
.dshUsageActions { display: flex; gap: 8px; margin-top: 18px; }
.dshUsageActions .dshUsageButton { flex: 1; justify-content: center; height: 36px; }

.dshUsageState { padding: 40px 24px; text-align: center; font-size: 14px; line-height: 22px; color: var(--dsw-alias-label-secondary); }
.dshUsageFooter { display: flex; align-items: center; gap: 8px; padding: 12px 24px 16px; border-top: 1px solid var(--dsw-alias-border-l1); font-size: 12.5px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dshUsageFooter [role='status'] { flex: 1; min-width: 0; }
.dshUsageButton { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 11px; border: 1px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; cursor: pointer; }
.dshUsageButton:hover { background-color: var(--dsw-alias-interactive-bg-hover); }
.dshUsageButton[aria-disabled='true'] { cursor: default; opacity: 0.6; }
.dshUsageSpin { animation: dshUsageSpin 0.9s linear infinite; }
@keyframes dshUsageSpin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .dshUsageSpin { animation: none; } }

.dshUsageDialog[data-narrow='true'] .dshUsageTop { grid-template-columns: 1fr; gap: 0; padding: 4px 16px 16px; }
.dshUsageDialog[data-narrow='true'] .dshUsageLegend { grid-template-columns: 1fr 1fr; gap: 8px 16px; }
.dshUsageDialog[data-narrow='true'] .dshUsagePill { margin-top: 12px; }
@media (max-width: 640px) {
  .dshUsageOverlay { padding: 0; align-items: stretch; }
  .dshUsageDialog { width: 100vw; max-width: 100vw; height: 100dvh; max-height: 100dvh; border-radius: 0; padding-top: env(safe-area-inset-top); }
  .dshUsageHeader { padding: 10px 10px 10px 16px; }
  .dshUsageHeader .dshUsageIconButton { width: 40px; height: 40px; }
  .dshUsageAbout { margin: 0 16px 12px; }
  .dshUsageRange { padding: 0 16px 6px; }
  .dshUsageSeg { display: flex; }
  .dshUsageSeg button { flex: 1; height: 34px; padding: 0 4px; }
  .dshUsageNotes, .dshUsageMore { padding-left: 16px; padding-right: 16px; }
  .dshUsageBar2 { padding: 0 16px; }
  .dshUsageDetail { padding: 0 16px 20px; }
  .dshUsageFooter { padding: 10px 16px calc(12px + env(safe-area-inset-bottom)); }
  .dshUsageFooter .dshUsageButton { height: 36px; }
}
`;

    // ── icons (original, stroke = currentColor) ──────────────────────────────
    const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' };
    // The cog is the host shell's own `settings-outline` artwork (copied markup,
    // no primitives import) so the row reads as the Settings control users know.
    const COG_INNER = 'M8 9.75012C8.9665 9.75012 9.75 8.96662 9.75 8.00012C9.75 7.03362 8.9665 6.25012 8 6.25012C7.0335 6.25012 6.25 7.03362 6.25 8.00012C6.25 8.96662 7.0335 9.75012 8 9.75012Z';
    const COG_OUTER = 'M13.0107 7.79377C12.9505 7.89401 12.9205 7.94413 12.9205 7.99951C12.9205 8.0549 12.9505 8.10502 13.0106 8.20528L13.9849 9.83006C14.045 9.93029 14.0751 9.9804 14.0751 10.0358C14.0751 10.0911 14.045 10.1413 13.9849 10.2415L13.0037 11.8777C12.9468 11.9726 12.9184 12.0201 12.8725 12.0461C12.8267 12.072 12.7713 12.072 12.6607 12.072H10.6704C10.5598 12.072 10.5045 12.072 10.4586 12.098C10.4128 12.1239 10.3843 12.1714 10.3274 12.2662L9.33825 13.9142C9.28133 14.009 9.25287 14.0564 9.20703 14.0823C9.16118 14.1083 9.10588 14.1083 8.99529 14.1083H7.00486C6.89426 14.1083 6.83896 14.1083 6.79312 14.0823C6.74727 14.0564 6.71881 14.009 6.6619 13.9142L5.67273 12.2662C5.61581 12.1714 5.58735 12.1239 5.54151 12.098C5.49566 12.072 5.44036 12.072 5.32977 12.072H3.33945C3.2288 12.072 3.17347 12.072 3.12761 12.0461C3.08176 12.0201 3.0533 11.9726 2.9964 11.8777L2.0152 10.2415C1.9551 10.1413 1.92505 10.0911 1.92505 10.0358C1.92505 9.9804 1.9551 9.93029 2.0152 9.83006L2.98951 8.20528C3.04963 8.10502 3.07969 8.0549 3.07969 7.99951C3.07968 7.94413 3.04961 7.89401 2.98946 7.79377L2.01529 6.17011C1.95514 6.06987 1.92507 6.01975 1.92507 5.96437C1.92506 5.90899 1.95512 5.85886 2.01524 5.7586L2.9964 4.1224C3.0533 4.0275 3.08176 3.98005 3.12761 3.95408C3.17347 3.92811 3.2288 3.92811 3.33945 3.92811H5.32977C5.44036 3.92811 5.49566 3.92811 5.54151 3.90216C5.58735 3.87621 5.61581 3.82879 5.67273 3.73397L6.6619 2.08599C6.71881 1.99116 6.74727 1.94375 6.79312 1.9178C6.83896 1.89185 6.89426 1.89185 7.00486 1.89185H8.99529C9.10588 1.89185 9.16118 1.89185 9.20703 1.9178C9.25287 1.94375 9.28133 1.99116 9.33825 2.08599L10.3274 3.73397C10.3843 3.82879 10.4128 3.87621 10.4586 3.90216C10.5045 3.92811 10.5598 3.92811 10.6704 3.92811H12.6607C12.7713 3.92811 12.8267 3.92811 12.8725 3.95408C12.9184 3.98005 12.9468 4.0275 13.0037 4.1224L13.9849 5.7586C14.045 5.85886 14.0751 5.90899 14.0751 5.96437C14.0751 6.01975 14.045 6.06987 13.9849 6.17011L13.0107 7.79377Z';
    // Both icons carry explicit width/height: a viewBox-only SVG has no intrinsic size, so in the
    // wide sidebar (no CSS override) it would otherwise expand to its container and wreck the footer.
    const IconSettings = () => h('svg', { className: 'dshUsageIcon', width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
      h('path', { d: COG_INNER, stroke: 'currentColor', strokeWidth: 1.3 }),
      h('path', { d: COG_OUTER, stroke: 'currentColor', strokeWidth: 1.3, strokeMiterlimit: 10, strokeLinejoin: 'round' }));
    const IconUsage = () => h('svg', { className: 'dshUsageIcon', width: 16, height: 16, viewBox: '0 0 24 24', 'aria-hidden': 'true' },
      h('g', stroke, h('path', { d: 'M5 19.5v-6.5M12 19.5v-15M19 19.5v-10.5' })));
    const IconClose = () => h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', 'aria-hidden': 'true' },
      h('g', stroke, h('path', { d: 'M6 6l12 12M18 6L6 18' })));
    const IconRefresh = ({ spinning } = {}) => h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', 'aria-hidden': 'true', className: spinning ? 'dshUsageSpin' : undefined },
      h('g', stroke, h('path', { d: 'M20 12a8 8 0 1 1-2.4-5.7M20 3.5v4.3h-4.3' })));
    const IconInfo = () => h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', 'aria-hidden': 'true' },
      h('g', stroke, h('circle', { cx: 12, cy: 12, r: 8.5 }), h('path', { d: 'M12 11v5.5M12 7.6v.1' })));
    const IconBack = () => h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', 'aria-hidden': 'true' },
      h('g', stroke, h('path', { d: 'M14.5 6l-6 6 6 6' })));
    const IconChevron = () => h('svg', { className: 'dshUsageChevron', width: 14, height: 14, viewBox: '0 0 24 24', 'aria-hidden': 'true' },
      h('g', stroke, h('path', { d: 'M9.5 6l6 6-6 6' })));
    const IconCopy = () => h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', 'aria-hidden': 'true' },
      h('g', stroke, h('rect', { x: 8.5, y: 8.5, width: 11, height: 11, rx: 2 }), h('path', { d: 'M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5' })));

    // ── formatting ───────────────────────────────────────────────────────────
    const integer = new Intl.NumberFormat();
    const fmt = (value) => integer.format(Math.max(0, Math.round(Number(value) || 0)));
    const compact = (value) => {
      const n = Math.max(0, Number(value) || 0);
      const trim = (x) => x.toFixed(1).replace(/\.0$/, '');
      if (n >= 1e9) return `${trim(n / 1e9)}B`;
      if (n >= 1e6) return `${trim(n / 1e6)}M`;
      if (n >= 1e4) return `${trim(n / 1e3)}K`;
      return fmt(n);
    };
    const percent = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
    const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const when = (ms) => new Date(ms).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const fill = (text, params) => text.replace(/\{(\w+)\}/g, (_, key) => String(params[key] ?? `{${key}}`));
    // 'one|other' strings pick by count; languages without plurals use one form.
    const plural = (text, n) => { const forms = text.split('|'); return fill(forms[n === 1 || forms.length === 1 ? 0 : 1], { n: fmt(n) }); };
    const focus = (element) => { try { element.focus({ preventScroll: true }); } catch { element.focus(); } };
    const modelName = (route, t) => (route === 'unknown' ? t('unknownModel') : route.slice(route.indexOf('/') + 1));
    const providerName = (route) => (route.includes('/') ? route.slice(0, route.indexOf('/')) : '');

    // ── modal layer: Escape, Tab containment, focus restore (host Modal behavior) ──
    function useModalLayer(dialog, onClose) {
      const close = useRef(onClose);
      close.current = onClose;
      useLayoutEffect(() => {
        const element = dialog.current;
        if (element === null) return undefined;
        const document = element.ownerDocument;
        const previous = document.activeElement;
        const initial = element.querySelector('[data-modal-autofocus]') ?? element.querySelector(FOCUSABLE) ?? element;
        if (!element.contains(document.activeElement)) focus(initial);
        const onKeydown = (event) => {
          if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
          const top = document.querySelectorAll(MODAL_SELECTOR);
          if (top[top.length - 1] !== element) return;
          if (event.key === 'Escape' && !event.shiftKey) {
            event.preventDefault();
            if (!event.repeat) close.current();
            return;
          }
          if (event.key !== 'Tab') return;
          const items = [...element.querySelectorAll(FOCUSABLE)].filter((item) => !item.closest('[inert], [hidden]'));
          const first = items[0] ?? element;
          const last = items[items.length - 1] ?? element;
          const atEdge = event.shiftKey ? document.activeElement === first : document.activeElement === last;
          if (document.activeElement === element || !element.contains(document.activeElement) || atEdge) {
            event.preventDefault();
            focus(event.shiftKey ? last : first);
          }
        };
        document.addEventListener('keydown', onKeydown);
        return () => {
          document.removeEventListener('keydown', onKeydown);
          if (previous !== null && previous !== element && previous.isConnected) focus(previous);
        };
      }, [dialog]);
    }

    // ── phone breakpoint ─────────────────────────────────────────────────────
    const NARROW_QUERY = '(max-width: 640px)';
    const isNarrow = () => typeof window.matchMedia === 'function' && window.matchMedia(NARROW_QUERY).matches;
    function useNarrow() {
      const [narrow, setNarrow] = useState(isNarrow);
      useEffect(() => {
        if (typeof window.matchMedia !== 'function') return undefined;
        const query = window.matchMedia(NARROW_QUERY);
        const update = () => setNarrow(query.matches);
        update();
        query.addEventListener?.('change', update);
        return () => query.removeEventListener?.('change', update);
      }, []);
      return narrow;
    }

    // ── periods ──────────────────────────────────────────────────────────────
    const DAY_MS = 86_400_000;
    const RANGES = [
      { id: 'today', label: 'today', since: () => { const start = new Date(); start.setHours(0, 0, 0, 0); return start.getTime(); } },
      { id: '7d', label: 'days7', since: () => Date.now() - 7 * DAY_MS },
      { id: '30d', label: 'days30', since: () => Date.now() - 30 * DAY_MS },
      { id: 'all', label: 'allTime', since: () => null },
    ];
    const RANGE_KEY = 'dsh-usage:range';
    // Browser storage can be missing or throw; the period is only a convenience.
    const loadRange = () => { try { const id = window.localStorage.getItem(RANGE_KEY); return RANGES.some((r) => r.id === id) ? id : 'all'; } catch { return 'all'; } };
    const saveRange = (id) => { try { window.localStorage.setItem(RANGE_KEY, id); } catch { /* ignore */ } };

    // ── one column set shared by both tables, the list sort and CSV ─────────
    const MIX = ['cacheReadTokens', 'inputTokens', 'outputTokens', 'cacheWriteTokens'];
    const MIX_LABEL = { cacheReadTokens: 'cacheRead', inputTokens: 'input', outputTokens: 'output', cacheWriteTokens: 'cacheWrite' };
    const COLUMNS = [
      { key: 'requests', label: 'requests' },
      { key: 'inputTokens', label: 'input' },
      { key: 'outputTokens', label: 'output' },
      { key: 'cacheReadTokens', label: 'cacheRead' },
      { key: 'cacheWriteTokens', label: 'cacheWrite' },
      { key: 'totalTokens', label: 'total', title: 'totalHint' },
    ];
    const isEmptyRow = (row) => (row.requests ?? 0) === 0 && (row.totalTokens ?? 0) === 0;
    const cacheShare = (row) => {
      const prompt = (row.inputTokens ?? 0) + (row.cacheReadTokens ?? 0) + (row.cacheWriteTokens ?? 0);
      return prompt > 0 ? percent(row.cacheReadTokens ?? 0, prompt) : null;
    };

    /** Rows of one tab with a common shape: { key, kind, name, sub, status[], data }. */
    function rowsOf(report, tab, t) {
      if (tab === 'models') {
        return report.byModel.map((row) => ({
          key: `m:${row.route}`, kind: 'model', id: row.route, name: modelName(row.route, t), title: row.route,
          sub: [providerName(row.route), plural(t('nRequests'), row.requests)].filter(Boolean).join(' · '), status: [], data: row,
        }));
      }
      return report.sessions.map((row) => {
        const status = [];
        if (row.deleted) status.push(['deleted', t('deleted')]);
        else if (row.archived) status.push(['archived', t('archived')]);
        if (row.subagent) status.push(['subagent', t('subagent')]);
        const models = (row.models ?? []).map((route) => modelName(route, t));
        return {
          key: `s:${row.id}`, kind: 'session', id: row.id, name: row.title || t('untitled'), title: `${row.title || t('untitled')} · ${row.id}`,
          sub: [plural(t('nRequests'), row.requests), models.join(', ')].filter(Boolean).join(' · '), status, data: row,
        };
      });
    }

    function sortRows(rows, sort) {
      const sign = sort.dir === 'asc' ? 1 : -1;
      return [...rows].sort((left, right) => {
        if (sort.key === 'name') return sign * left.name.localeCompare(right.name);
        return sign * ((left.data[sort.key] ?? 0) - (right.data[sort.key] ?? 0)) || left.name.localeCompare(right.name);
      });
    }

    const csvCell = (value) => { const text = String(value ?? ''); return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text; };
    function toCsv(rows) {
      const head = ['kind', 'name', 'id', 'status', 'requests', 'input', 'output', 'cache_read', 'cache_write', 'reasoning', 'total'];
      const lines = rows.map((row) => [row.kind, row.name, row.id, row.status.map(([status]) => status).join(' '), row.data.requests,
        row.data.inputTokens, row.data.outputTokens, row.data.cacheReadTokens, row.data.cacheWriteTokens, row.data.reasoningTokens ?? 0, row.data.totalTokens].map(csvCell).join(','));
      return [head.join(','), ...lines].join('\n');
    }

    // ── report pieces ────────────────────────────────────────────────────────
    function MixBar({ data, small, t }) {
      const parts = MIX.filter((key) => (data[key] ?? 0) > 0);
      const label = fill(t('mix'), { parts: MIX.map((key) => `${t(MIX_LABEL[key])} ${compact(data[key])}`).join(', ') });
      return h('div', small ? { className: 'dshUsageBar small', 'aria-hidden': 'true' } : { className: 'dshUsageBar', role: 'img', 'aria-label': label },
        parts.map((key) => h('span', { key, 'data-mix': key, style: { flexGrow: data[key] } })));
    }

    function Legend({ totals, t }) {
      return h('dl', { className: 'dshUsageLegend' },
        MIX.map((key) => h('div', { key },
          h('dt', null, h('span', { className: 'dshUsageSwatch', 'data-mix': key, 'aria-hidden': 'true' }), t(MIX_LABEL[key])),
          h('dd', { title: fmt(totals[key]) }, compact(totals[key])))),
        (totals.reasoningTokens ?? 0) > 0 && h('div', { className: 'dshUsageSub' },
          h('dt', null, t('reasoningOf')), h('dd', { title: fmt(totals.reasoningTokens) }, compact(totals.reasoningTokens))));
    }

    const Badge = ([status, label]) => h('span', { className: 'dshUsageBadge', 'data-status': status, key: status }, label);

    function Overview({ report, narrow, t }) {
      const { totals, counts } = report;
      const share = cacheShare(totals);
      const includes = [
        counts.archived > 0 && fill(t('nArchived'), { n: fmt(counts.archived) }),
        counts.deleted > 0 && fill(t('nDeleted'), { n: fmt(counts.deleted) }),
        counts.subagents > 0 && plural(t('nSubagents'), counts.subagents),
      ].filter(Boolean);
      const hero = h('div', null,
        h('div', { className: 'dshUsageHeroLabel' }, t('totalTokens')),
        h('div', { className: 'dshUsageHeroValue', title: fmt(totals.totalTokens) }, compact(totals.totalTokens)),
        h('div', { className: 'dshUsageMeta' }, [plural(t('nRequests'), totals.requests), plural(t('nSessions'), counts.sessions),
          plural(t('nModels'), report.byModel.length)].join(' · ')),
        includes.length > 0 && h('div', { className: 'dshUsageMeta' }, fill(t('includes'), { list: includes.join(' · ') })),
        h(MixBar, { data: totals, t }),
        !narrow && share !== null && h('span', { className: 'dshUsagePill' }, fill(t('cacheHit'), { pct: share })));
      return h('div', { className: 'dshUsageTop' }, hero,
        h('div', null, h(Legend, { totals, t }),
          narrow && share !== null && h('span', { className: 'dshUsagePill' }, fill(t('cacheHit'), { pct: share }))));
    }

    function UsageTable({ rows, sort, onSort, onOpen, total, tab, t }) {
      const header = (key, label, title) => {
        const active = sort.key === key;
        return h('th', { key, scope: 'col', 'aria-sort': active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined },
          h('button', { type: 'button', className: 'dshUsageSort', title, onClick: () => onSort(key) },
            label, active && h('span', { 'aria-hidden': 'true' }, sort.dir === 'asc' ? '▴' : '▾')));
      };
      return h('div', { className: 'dshUsageTableWrap' },
        h('table', { className: 'dshUsageTable' },
          h('thead', null, h('tr', null,
            header('name', tab === 'models' ? t('model') : t('session')),
            COLUMNS.map((column) => header(column.key, t(column.label), column.title ? t(column.title) : undefined)))),
          h('tbody', null, rows.map((row) => {
            const empty = isEmptyRow(row.data);
            return h('tr', { key: row.key, 'data-empty': empty ? 'true' : undefined },
              h('td', null,
                h('div', { className: 'dshUsageNameCell' },
                  h(MixBar, { data: row.data, small: true, t }),
                  h('button', { type: 'button', className: 'dshUsageNameButton', 'data-row-key': row.key, title: row.title,
                    'aria-label': `${row.name}, ${compact(row.data.totalTokens)}`, onClick: () => onOpen(row) }, row.name),
                  row.status.map(Badge))),
              COLUMNS.map((column) => h('td', { key: column.key, className: column.key === 'totalTokens' ? 'total' : undefined,
                title: empty ? undefined : fmt(row.data[column.key]) },
                empty ? '—' : column.key === 'requests' ? fmt(row.data.requests)
                  : column.key === 'totalTokens' ? compact(row.data.totalTokens) : compact(row.data[column.key]))));
          }))));
    }

    function UsageList({ rows, onOpen, total, t }) {
      return h('ul', { className: 'dshUsageList' }, rows.map((row) => {
        const empty = isEmptyRow(row.data);
        return h('li', { key: row.key },
          h('button', { type: 'button', className: 'dshUsageRow', 'data-row-key': row.key, 'data-empty': empty ? 'true' : undefined, onClick: () => onOpen(row) },
            h('span', { className: 'dshUsageAvatar', 'aria-hidden': 'true' }, row.kind === 'model' ? '◆' : (row.name.trim()[0] ?? '?').toUpperCase()),
            h('span', { className: 'dshUsageRowMain' },
              h('span', { className: 'dshUsageRowTitle' }, h('span', null, row.name), row.status.map(Badge)),
              h('span', { className: 'dshUsageRowSub', style: { display: 'block' } }, row.sub),
              !empty && h(MixBar, { data: row.data, small: true, t })),
            h('span', { className: 'dshUsageRowValue' },
              h('b', { title: fmt(row.data.totalTokens) }, empty ? '—' : compact(row.data.totalTokens)),
              !empty && h('small', null, fill(t('share'), { pct: `${percent(row.data.totalTokens, total)}%` }))),
            h(IconChevron)));
      }));
    }

    function Detail({ row, report, onOpenSession, onCopy, t }) {
      const { data } = row;
      const share = cacheShare(data);
      const facts = [
        [null, t('requests'), fmt(data.requests)],
        ...MIX.map((key) => [key, t(MIX_LABEL[key]), fmt(data[key])]),
        (data.reasoningTokens ?? 0) > 0 && [null, t('reasoningOf'), fmt(data.reasoningTokens)],
        [null, t('total'), fmt(data.totalTokens)],
        data.requests > 0 && [null, t('avgPerRequest'), compact(data.totalTokens / data.requests)],
        share !== null && [null, t('cacheHitRate'), `${share}%`],
        row.kind === 'model' && report.totals.totalTokens > 0 && [null, t('shareOfTotal'), `${percent(data.totalTokens, report.totals.totalTokens)}%`],
        row.kind === 'session' && data.lastEventTime > 0 && [null, t('lastActivity'), when(data.lastEventTime)],
      ].filter(Boolean);
      return h('div', { className: 'dshUsageDetail' },
        h('h3', { className: 'dshUsageDetailTitle', title: row.title }, row.name, row.status.map(Badge)),
        h('div', { className: 'dshUsageMeta', style: { marginTop: 4 } }, row.sub),
        h('div', { className: 'dshUsageHeroLabel', style: { marginTop: 16 } }, t('totalTokens')),
        h('div', { className: 'dshUsageHeroValue', title: fmt(data.totalTokens) }, compact(data.totalTokens)),
        h(MixBar, { data, t }),
        h('dl', { className: 'dshUsageFacts' }, facts.map(([key, label, value]) => h('div', { key: label },
          h('dt', null, key && h('span', { className: 'dshUsageSwatch', 'data-mix': key, 'aria-hidden': 'true' }), label),
          h('dd', null, value)))),
        h('div', { className: 'dshUsageActions' },
          onOpenSession && h('button', { type: 'button', className: 'dshUsageButton', onClick: onOpenSession }, t('openSession')),
          h('button', { type: 'button', className: 'dshUsageButton', onClick: onCopy }, h(IconCopy), t('copyJson'))));
    }

    function UsageDialog({ t, onClose }) {
      const dialog = useRef(null);
      const narrow = useNarrow();
      const [range, setRange] = useState(loadRange);
      const [rangeSupported, setRangeSupported] = useState(true);
      const [state, setState] = useState({ status: 'loading', report: null, message: '' });
      const [nonce, setNonce] = useState(0);
      const [tab, setTab] = useState('sessions');
      const [sort, setSort] = useState({ key: 'totalTokens', dir: 'desc' });
      const [showEmpty, setShowEmpty] = useState(false);
      const [about, setAbout] = useState(false);
      const [detail, setDetail] = useState(null);
      const [notice, setNotice] = useState('');
      const pendingFocus = useRef(null);
      const detailRef = useRef(null);
      detailRef.current = detail;
      // Escape steps back out of a drill-in before it closes the dialog.
      useModalLayer(dialog, () => { if (detailRef.current !== null) back(); else onClose(); });

      // The error Retry button takes focus when it appears; once a retry
      // succeeds the dialog itself takes focus back.
      useEffect(() => {
        const element = dialog.current;
        if (element === null) return;
        if (!element.contains(document.activeElement)) { focus(element); return; }
        const target = element.querySelector('[data-modal-autofocus]');
        if (target !== null && target !== document.activeElement) focus(target);
      }, [state.status]);

      useLayoutEffect(() => {
        const selector = pendingFocus.current;
        if (selector === null || dialog.current === null) return;
        pendingFocus.current = null;
        const target = dialog.current.querySelector(selector);
        if (target !== null) focus(target);
      });

      useEffect(() => {
        let cancelled = false;
        setState((previous) => ({ ...previous, status: previous.report === null ? 'loading' : 'refreshing' }));
        const controller = new AbortController();
        const since = rangeSupported ? RANGES.find((item) => item.id === range).since() : null;
        const url = since === null ? REPORT_URL : `${REPORT_URL}?since=${Math.floor(since)}`;
        fetch(url, { headers: { accept: 'application/json' }, signal: controller.signal })
          .then(async (response) => {
            // An older Host without period support may not route the query string.
            if (response.status === 404 && since !== null) return { unsupported: true };
            const body = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : `HTTP ${response.status}`);
            if (since !== null && (body.range === undefined || body.range.since === null)) return { unsupported: true };
            return body;
          })
          .then((report) => {
            if (cancelled) return;
            if (report.unsupported) { setRangeSupported(false); return; }
            setState({ status: 'ready', report, message: '' });
          })
          .catch((error) => {
            if (cancelled || error?.name === 'AbortError') return;
            setState((previous) => ({ status: 'error', report: previous.report, message: error?.message || String(error) }));
          });
        return () => { cancelled = true; controller.abort(); };
      }, [nonce, range, rangeSupported]);

      useEffect(() => {
        if (notice === '') return undefined;
        const timer = setTimeout(() => setNotice(''), 2000);
        return () => clearTimeout(timer);
      }, [notice]);

      const copy = (text) => {
        const clipboard = navigator.clipboard;
        if (clipboard === undefined || typeof clipboard.writeText !== 'function') { setNotice(t('copyFailed')); return; }
        clipboard.writeText(text).then(() => setNotice(t('copied')), () => setNotice(t('copyFailed')));
      };
      const chooseRange = (id) => { if (id === range) return; setRange(id); saveRange(id); setDetail(null); };
      const chooseSort = (key) => setSort((previous) => (previous.key === key
        ? { key, dir: previous.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'name' ? 'asc' : 'desc' }));
      const open = (row) => { setDetail({ key: row.key, tab }); pendingFocus.current = '[data-back]'; };
      function back() {
        const current = detailRef.current;
        setDetail(null);
        if (current !== null) pendingFocus.current = `[data-row-key="${CSS_ESCAPE(current.key)}"]`;
      }

      const refreshing = state.status === 'refreshing' || (state.status === 'loading' && state.report !== null);
      const report = state.report;
      const allRows = report === null ? [] : sortRows(rowsOf(report, tab, t), sort);
      const emptyRows = allRows.filter((row) => isEmptyRow(row.data));
      const rows = showEmpty ? allRows : allRows.filter((row) => !isEmptyRow(row.data));
      const detailRow = detail === null || report === null ? null : rowsOf(report, detail.tab, t).find((row) => row.key === detail.key) ?? null;
      const workspace = getWorkspace();

      const rangeControl = rangeSupported && h('div', { className: 'dshUsageSeg', role: 'radiogroup', 'aria-label': t('rangeLabel') },
        RANGES.map((item) => h('button', { key: item.id, type: 'button', role: 'radio', 'aria-checked': range === item.id ? 'true' : 'false',
          tabIndex: range === item.id ? 0 : -1,
          onClick: () => chooseRange(item.id),
          onKeyDown: (event) => {
            const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
            if (step === 0) return;
            event.preventDefault();
            const index = (RANGES.findIndex((r) => r.id === range) + step + RANGES.length) % RANGES.length;
            chooseRange(RANGES[index].id);
            pendingFocus.current = `[role="radio"][data-range="${RANGES[index].id}"]`;
          },
          'data-range': item.id }, t(item.label))));

      let body;
      if (detailRow !== null) {
        const canOpen = detailRow.kind === 'session' && !detailRow.data.deleted && workspace !== null;
        body = h(Detail, { row: detailRow, report, t,
          onOpenSession: canOpen ? () => { try { workspace.openSession(detailRow.id); onClose(); } catch (error) { console.error('[dsh-usage] openSession failed', error); } } : null,
          onCopy: () => copy(JSON.stringify(detailRow.data, null, 2)) });
      } else if (report !== null && report.totals.requests > 0) {
        const tabs = [['sessions', t('sessions'), report.sessions.length], ['models', t('models'), report.byModel.length]];
        body = h(React.Fragment, null,
          h(Overview, { report, narrow, t }),
          (state.status === 'error' || report.unreadable.length > 0 || (report.range?.untracked ?? 0) > 0) && h('div', { className: 'dshUsageNotes' },
            state.status === 'error' && h('p', { className: 'dshUsageNote dshUsageError', role: 'alert' }, `${t('loadFailed')}: ${state.message}`),
            report.unreadable.length > 0 && h('p', { className: 'dshUsageNote' }, plural(t('unreadable'), report.unreadable.length)),
            (report.range?.untracked ?? 0) > 0 && h('p', { className: 'dshUsageNote' }, plural(t('untracked'), report.range.untracked))),
          h('div', { className: 'dshUsageBar2' },
            h('div', { className: 'dshUsageTabs', role: 'tablist' }, tabs.map(([id, label, count]) => h('button', {
              key: id, type: 'button', role: 'tab', className: 'dshUsageTab', id: `dshUsageTab-${id}`, 'aria-selected': tab === id ? 'true' : 'false',
              'aria-controls': 'dshUsagePanel', onClick: () => setTab(id) }, label, ' ', h('span', { className: 'count' }, `· ${fmt(count)}`)))),
            narrow && h('select', { className: 'dshUsageSelect', 'aria-label': t('sortBy'), value: sort.key,
              onChange: (event) => setSort({ key: event.target.value, dir: event.target.value === 'name' ? 'asc' : 'desc' }) },
              h('option', { value: 'totalTokens' }, t('total')), h('option', { value: 'requests' }, t('requests')),
              h('option', { value: 'inputTokens' }, t('input')), h('option', { value: 'outputTokens' }, t('output')),
              h('option', { value: 'cacheReadTokens' }, t('cacheRead')), h('option', { value: 'name' }, t('name')))),
          h('div', { role: 'tabpanel', id: 'dshUsagePanel', 'aria-labelledby': `dshUsageTab-${tab}` },
            narrow
              ? h(UsageList, { rows, onOpen: open, total: report.totals.totalTokens, t })
              : h(UsageTable, { rows, sort, onSort: chooseSort, onOpen: open, total: report.totals.totalTokens, tab, t }),
            emptyRows.length > 0 && h('div', { className: 'dshUsageMore' },
              h('span', null, showEmpty ? '' : fill(t('hiddenEmpty'), { n: fmt(emptyRows.length) })),
              h('button', { type: 'button', className: 'dshUsageLink', onClick: () => setShowEmpty((value) => !value) }, showEmpty ? t('hide') : t('show')))));
      } else if (report !== null) {
        body = h('div', { className: 'dshUsageState' }, report.range?.since != null ? t('emptyRange') : t('empty'));
      } else if (state.status === 'error') {
        body = h('div', { className: 'dshUsageState dshUsageError', role: 'alert' }, `${t('loadFailed')}: ${state.message}`, ' ',
          h('button', { type: 'button', className: 'dshUsageButton', 'data-modal-autofocus': '', onClick: () => setNonce((value) => value + 1) }, t('retry')));
      } else body = h('div', { className: 'dshUsageState' }, t('loading'));

      const status = notice !== '' ? notice : refreshing ? t('refreshing') : report === null ? '' : fill(t('updated'), { time: clock(report.generatedAt) });
      const header = detailRow !== null
        ? h('div', { className: 'dshUsageHeader' },
            h('div', { style: { flex: 1 } }, h('button', { type: 'button', className: 'dshUsageBackButton', 'data-back': '', onClick: back }, h(IconBack), t('usage'))),
            h('button', { type: 'button', className: 'dshUsageIconButton', 'aria-label': t('close'), onClick: onClose }, h(IconClose)))
        : h('div', { className: 'dshUsageHeader' },
            h('h2', { className: 'dshUsageTitle', id: 'dshUsageTitle' }, t('usage')),
            !narrow && rangeControl,
            h('button', { type: 'button', className: 'dshUsageIconButton', 'aria-label': t('about'), title: t('about'),
              'aria-expanded': about ? 'true' : 'false', 'aria-controls': 'dshUsageAbout', onClick: () => setAbout((value) => !value) }, h(IconInfo)),
            h('button', { type: 'button', className: 'dshUsageIconButton', 'aria-label': t('close'), onClick: onClose }, h(IconClose)));

      return createPortal(h('div', { className: 'dshUsageOverlay', role: 'presentation' },
        h('div', { className: 'dshUsageMask', 'aria-hidden': 'true', onClick: onClose }),
        h('div', { ref: dialog, tabIndex: -1, className: 'dshUsageDialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('usage'),
          'data-narrow': narrow ? 'true' : 'false' },
          header,
          detailRow === null && about && h('div', { className: 'dshUsageAbout', id: 'dshUsageAbout' },
            h('p', null, t('description')), h('p', null, t('totalHint')),
            rangeSupported && h('p', null, t('rangeHint')),
            (report?.counts.deleted ?? 0) > 0 && h('p', null, t('deletedNote'))),
          detailRow === null && narrow && rangeControl && h('div', { className: 'dshUsageRange' }, rangeControl),
          h('div', { className: 'dshUsageScroll', 'aria-busy': refreshing ? 'true' : undefined }, body),
          h('div', { className: 'dshUsageFooter' },
            h('span', { role: 'status' }, status),
            !narrow && detailRow === null && rows.length > 0 && h('button', { type: 'button', className: 'dshUsageButton', onClick: () => copy(toCsv(rows)) }, h(IconCopy), t('copyCsv')),
            h('button', { type: 'button', className: 'dshUsageButton', 'aria-disabled': refreshing ? 'true' : undefined,
              onClick: () => { if (!refreshing) setNonce((value) => value + 1); } }, h(IconRefresh, { spinning: refreshing }), refreshing ? t('refreshing') : t('refresh'))))),
      document.body);
    }

    // ── sidebar launcher: Settings row + Usage row ───────────────────────────
    function Launcher({ wide, settingsOpen, openSettings, settingsShortcut, t }) {
      const [usageOpen, setUsageOpen] = useState(false);
      return h('div', { className: 'dshUsageRoot', 'data-wide': wide ? 'true' : 'false' },
        h('style', null, CSS),
        h('button', { type: 'button', className: 'dshUsageTrigger', 'data-usage-trigger': '', 'aria-label': t('usage'),
          'aria-haspopup': 'dialog', 'aria-expanded': usageOpen, title: wide ? undefined : t('usage'),
          onClick: () => setUsageOpen(true) },
          h(IconUsage), wide && h('span', { className: 'dshUsageLabel' }, t('usage'))),
        // Settings stays the sidebar's bottom-most control, as in the host shell.
        h('button', { type: 'button', className: 'dshUsageTrigger', 'aria-label': t('settings'), 'aria-haspopup': 'dialog',
          'aria-expanded': settingsOpen === true, 'aria-keyshortcuts': settingsShortcut?.aria, title: wide ? undefined : t('settings'), onClick: () => openSettings() },
          h(IconSettings), wide && h('span', { className: 'dshUsageLabel' }, t('settings')),
          // The shell's `keys` interleaves literal '+' separator entries on Windows/web (each renders as
          // its own key badge in the official Tooltip); `aria` is the clean chord string, so prefer it.
          wide && settingsShortcut?.keys?.length > 0 && h('span', { className: 'dshUsageShortcut', 'aria-hidden': 'true' }, settingsShortcut.aria ?? settingsShortcut.keys.filter(key => key !== '+').join('+'))),
        usageOpen && h(UsageDialog, { t, onClose: () => setUsageOpen(false) }));
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        pluginCtx = ctx;
        ctx.effect(() => ctx.locale.register(NS, DICTIONARIES), 'dsh-usage: dictionaries');
        // `settings.launcher` is a single slot. The account launcher this bundle
        // disables may still be evicting when this row first activates, so a
        // busy seat is retried briefly instead of crashing the slot entry.
        ctx.slots.inject('settings.launcher', () => {
          let timer = null;
          let dispose = null;
          let attempts = 0;
          const attempt = () => {
            try {
              dispose = ctx.slots.register({ name: 'settings.launcher', id: 'dsh-usage', locale: NS }, Launcher);
            } catch (error) {
              attempts += 1;
              if (attempts >= 24) { console.error('[dsh-usage] settings.launcher stayed occupied', error); return; }
              timer = setTimeout(attempt, 250);
            }
          };
          attempt();
          return () => { if (timer !== null) clearTimeout(timer); if (dispose !== null) dispose(); };
        });
      },
    };
  },
});
