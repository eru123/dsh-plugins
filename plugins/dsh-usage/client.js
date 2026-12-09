/**
 * @local/dsh-usage — browser half.
 *
 * Takes the sidebar's single `settings.launcher` seat with two rows (Settings,
 * Usage) and renders the Usage dialog as a body-portaled modal. The report comes
 * from the Host route `/dsh-usage/report`. Controls are written here on purpose:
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

    const DICTIONARIES = {
      en: {
        settings: 'Settings', usage: 'Usage', close: 'Close', refresh: 'Refresh', retry: 'Retry',
        loading: 'Loading usage…', refreshing: 'Refreshing…', loadFailed: 'Usage could not be loaded',
        empty: 'No model usage has been recorded yet.',
        description: 'Provider-reported token usage across every session stored on this Host, including archived and deleted sessions. Totals count prompt traffic (input and cache) plus output.',
        updated: 'Updated {time}', requests: 'Requests', input: 'Input', output: 'Output',
        cacheRead: 'Cache read', cacheWrite: 'Cache write', reasoning: 'Reasoning', total: 'Total',
        cache: 'Cache', byModel: 'By model', bySession: 'By session', model: 'Model', session: 'Session',
        status: 'Status', active: 'Active', archived: 'Archived', deleted: 'Deleted', subagent: 'Subagent',
        untitled: 'Untitled', unknownModel: 'Unknown model',
        sessionCount: '{sessions} sessions · {archived} archived · {deleted} deleted · {subagents} subagents',
        deletedNote: 'Deleted sessions keep the totals recorded before their logs disappeared. Sessions deleted before this plugin was installed cannot be recovered.',
        unreadable: '{count} sessions could not be read and keep their previous totals.',
        cacheSplit: 'read {read} · write {write}', cacheSplitShort: 'Cache read + cache write',
        totalHint: 'Input + output + cache read + cache write. Cache reads are prompt tokens the provider re-served.',
      },
      zh: {
        settings: '设置', usage: '用量', close: '关闭', refresh: '刷新', retry: '重试',
        loading: '正在加载用量…', refreshing: '正在刷新…', loadFailed: '无法加载用量',
        empty: '尚未记录任何模型用量。',
        description: '此 Host 上全部会话的模型上报 token 用量，包括已归档和已删除的会话。合计为提示词流量（输入与缓存）加输出。',
        updated: '更新于 {time}', requests: '请求数', input: '输入', output: '输出',
        cacheRead: '缓存读取', cacheWrite: '缓存写入', reasoning: '推理', total: '合计',
        cache: '缓存', byModel: '按模型', bySession: '按会话', model: '模型', session: '会话',
        status: '状态', active: '活跃', archived: '已归档', deleted: '已删除', subagent: '子代理',
        untitled: '未命名', unknownModel: '未知模型',
        sessionCount: '{sessions} 个会话 · {archived} 个已归档 · {deleted} 个已删除 · {subagents} 个子代理',
        deletedNote: '已删除的会话保留其日志消失前记录的用量。插件安装之前就已删除的会话无法恢复。',
        unreadable: '{count} 个会话无法读取，沿用此前的用量。',
        cacheSplit: '读取 {read} · 写入 {write}', cacheSplitShort: '缓存读取 + 缓存写入',
        totalHint: '输入 + 输出 + 缓存读取 + 缓存写入。缓存读取是服务商重复提供的提示词 token。',
      },
    };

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
.dshUsageDialog { box-sizing: border-box; position: relative; z-index: 1; display: flex; flex-direction: column; gap: 20px; width: min(780px, 100%); max-height: min(840px, 100%); padding: 0 0 24px; overflow: hidden; border: 0; border-radius: var(--dsw-radius-panel); background: var(--dsw-alias-bg-layer-2); box-shadow: var(--dsw-elevation-prominent); animation: dshUsageEnter var(--ds-transition-duration) var(--ds-ease-in-out); }
.dshUsageDialog:focus { outline: none; }
@keyframes dshUsageEnter { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .dshUsageMask::after, .dshUsageDialog { animation: none; } }
.dshUsageContent { display: flex; flex-direction: column; min-height: 0; width: 100%; }
.dshUsageHeader { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 22px 14px 12px 24px; }
.dshUsageTitle { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.dshUsageClose { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border: none; border-radius: var(--dsw-radius-sm); background: transparent; cursor: pointer; color: var(--dsw-alias-label-secondary); }
.dshUsageClose:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshUsageDescription { margin: 0; padding: 0 24px; font-size: 14px; line-height: 22px; font-weight: 400; color: var(--dsw-alias-label-primary); }
.dshUsageBody { display: flex; flex-direction: column; gap: 16px; min-height: 0; margin-top: 20px; padding: 0 24px; overflow: auto; }
.dshUsageFooter { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 24px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dshUsageButton { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; cursor: pointer; }
.dshUsageButton:hover { background-color: var(--dsw-alias-interactive-bg-hover); }
.dshUsageButton:disabled { cursor: default; opacity: 0.6; }
.dshUsageTiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(104px, 1fr)); gap: 8px; }
.dshUsageTile { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); }
.dshUsageTileLabel { font-size: 12px; line-height: 16px; color: var(--dsw-alias-label-secondary); }
.dshUsageTileValue { font-size: 18px; line-height: 24px; font-weight: 500; color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; }
.dshUsageCounts { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.dshUsageSectionTitle { margin: 4px 0 0; font-size: 13px; line-height: 20px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.dshUsageTableWrap { border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); overflow: auto; }
.dshUsageTable { width: 100%; border-collapse: collapse; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary); }
.dshUsageTable th, .dshUsageTable td { padding: 6px 10px; text-align: left; white-space: nowrap; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dshUsageTable th { position: sticky; top: 0; background: var(--dsw-alias-bg-layer-2); font-weight: 500; color: var(--dsw-alias-label-secondary); }
.dshUsageTable tbody tr:last-child td { border-bottom: none; }
.dshUsageTable .num { text-align: right; font-variant-numeric: tabular-nums; }
.dshUsageTable .name { max-width: 220px; overflow: hidden; text-overflow: ellipsis; }
.dshUsageSessionScroll { max-height: 260px; }
.dshUsageBadge { display: inline-flex; align-items: center; height: 17px; padding: 0 6px; border-radius: 999px; background: var(--dsw-alias-bg-skeleton); color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 500; line-height: 17px; }
.dshUsageBadge + .dshUsageBadge { margin-left: 4px; }
.dshUsageBadge[data-status='archived'] { color: var(--dsw-alias-label-tertiary); }
.dshUsageBadge[data-status='deleted'] { color: var(--dsw-alias-state-warn-label); }
.dshUsageNote { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.dshUsageState { padding: 24px 0; text-align: center; font-size: 14px; line-height: 22px; color: var(--dsw-alias-label-secondary); }
.dshUsageError { color: var(--dsw-alias-state-error-primary); }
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
    const IconRefresh = () => h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', 'aria-hidden': 'true' },
      h('g', stroke, h('path', { d: 'M20 12a8 8 0 1 1-2.4-5.7M20 3.5v4.3h-4.3' })));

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
    const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const fill = (text, params) => text.replace(/\{(\w+)\}/g, (_, key) => String(params[key] ?? `{${key}}`));
    const focus = (element) => { try { element.focus({ preventScroll: true }); } catch { element.focus(); } };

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

    // ── report pieces ────────────────────────────────────────────────────────
    const tile = (label, value) => h('div', { className: 'dshUsageTile', key: label },
      h('div', { className: 'dshUsageTileLabel' }, label),
      h('div', { className: 'dshUsageTileValue', title: fmt(value) }, compact(value)));

    const table = (head, rows, className) => h('div', { className: className ? `dshUsageTableWrap ${className}` : 'dshUsageTableWrap' },
      h('table', { className: 'dshUsageTable' },
        h('thead', null, h('tr', null, head.map(([label, numeric, title], index) => h('th', { key: index, className: numeric ? 'num' : undefined, title }, label)))),
        h('tbody', null, rows)));

    const ModelTable = ({ report, t }) => table(
      [[t('model')], [t('requests'), true], [t('input'), true], [t('output'), true], [t('cacheRead'), true], [t('cacheWrite'), true], [t('total'), true, t('totalHint')]],
      report.byModel.map((row) => h('tr', { key: row.route },
        h('td', { className: 'name', title: row.route }, row.route === 'unknown' ? t('unknownModel') : row.route),
        h('td', { className: 'num' }, fmt(row.requests)),
        num(row.inputTokens), num(row.outputTokens), num(row.cacheReadTokens), num(row.cacheWriteTokens), num(row.totalTokens))));

    const num = (value) => h('td', { className: 'num', title: fmt(value) }, compact(value));
    const badge = (status, label) => h('span', { className: 'dshUsageBadge', 'data-status': status, key: status }, label);

    const SessionTable = ({ report, t }) => table(
      [[t('session')], [t('status')], [t('requests'), true], [t('input'), true], [t('output'), true], [t('cache'), true, t('cacheSplitShort')], [t('total'), true, t('totalHint')]],
      report.sessions.map((row) => h('tr', { key: row.id },
        h('td', { className: 'name', title: `${row.title || t('untitled')} · ${row.id}` }, row.title || t('untitled')),
        h('td', null,
          [row.deleted ? badge('deleted', t('deleted')) : row.archived ? badge('archived', t('archived')) : badge('active', t('active'))]
            .concat(row.subagent ? [badge('subagent', t('subagent'))] : [])),
        h('td', { className: 'num' }, fmt(row.requests)),
        num(row.inputTokens), num(row.outputTokens),
        h('td', { className: 'num', title: fill(t('cacheSplit'), { read: fmt(row.cacheReadTokens), write: fmt(row.cacheWriteTokens) }) },
          compact(row.cacheReadTokens + row.cacheWriteTokens)),
        num(row.totalTokens))),
      'dshUsageSessionScroll');

    function ReportBody({ report, t }) {
      const { totals, counts } = report;
      const tiles = [tile(t('requests'), totals.requests), tile(t('input'), totals.inputTokens), tile(t('output'), totals.outputTokens),
        tile(t('cacheRead'), totals.cacheReadTokens), tile(t('cacheWrite'), totals.cacheWriteTokens)];
      if (totals.reasoningTokens > 0) tiles.push(tile(t('reasoning'), totals.reasoningTokens));
      return h(React.Fragment, null,
        h('div', { className: 'dshUsageTiles' }, tiles),
        h('p', { className: 'dshUsageCounts' }, fill(t('sessionCount'), counts)),
        report.unreadable.length > 0 && h('p', { className: 'dshUsageNote' }, fill(t('unreadable'), { count: report.unreadable.length })),
        report.byModel.length > 0 && h('h3', { className: 'dshUsageSectionTitle' }, t('byModel')),
        report.byModel.length > 0 && h(ModelTable, { report, t }),
        report.sessions.length > 0 && h('h3', { className: 'dshUsageSectionTitle' }, t('bySession')),
        report.sessions.length > 0 && h(SessionTable, { report, t }),
        counts.deleted > 0 && h('p', { className: 'dshUsageNote' }, t('deletedNote')));
    }

    function UsageDialog({ t, onClose }) {
      const dialog = useRef(null);
      const [state, setState] = useState({ status: 'loading', report: null, message: '' });
      const [nonce, setNonce] = useState(0);
      useModalLayer(dialog, onClose);
      // A control mounted after the loading state resolves (the error Retry
      // button) takes focus from whatever inside the dialog held it until then;
      // when that control unmounts after a successful retry, the dialog itself
      // takes focus back so Tab continues from the top.
      useEffect(() => {
        const element = dialog.current;
        if (element === null) return;
        if (!element.contains(document.activeElement)) { focus(element); return; }
        const target = element.querySelector('[data-modal-autofocus]');
        if (target !== null && target !== document.activeElement) focus(target);
      }, [state.status]);

      useEffect(() => {
        let cancelled = false;
        if (nonce > 0) setState((previous) => ({ ...previous, status: 'refreshing' }));
        const controller = new AbortController();
        fetch(REPORT_URL, { headers: { accept: 'application/json' }, signal: controller.signal })
          .then(async (response) => {
            const body = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : `HTTP ${response.status}`);
            return body;
          })
          .then((report) => { if (!cancelled) setState({ status: 'ready', report, message: '' }); })
          .catch((error) => {
            if (cancelled || error?.name === 'AbortError') return;
            setState((previous) => ({ status: 'error', report: previous.report, message: error?.message || String(error) }));
          });
        return () => { cancelled = true; controller.abort(); };
      }, [nonce]);

      const refreshing = state.status === 'refreshing';
      let body;
      if (state.report !== null && state.report.totals.requests > 0) {
        body = h(React.Fragment, null,
          state.status === 'error' && h('p', { className: 'dshUsageNote dshUsageError', role: 'alert' }, `${t('loadFailed')}: ${state.message}`),
          h(ReportBody, { report: state.report, t }));
      }
      else if (state.report !== null) body = h('div', { className: 'dshUsageState' }, t('empty'));
      else if (state.status === 'error') {
        body = h('div', { className: 'dshUsageState dshUsageError', role: 'alert' }, `${t('loadFailed')}: ${state.message}`, ' ',
          h('button', { type: 'button', className: 'dshUsageButton', 'data-modal-autofocus': '', onClick: () => setNonce((value) => value + 1) }, t('retry')));
      } else body = h('div', { className: 'dshUsageState' }, t('loading'));

      return createPortal(h('div', { className: 'dshUsageOverlay', role: 'presentation' },
        h('div', { className: 'dshUsageMask', 'aria-hidden': 'true', onClick: onClose }),
        h('div', { ref: dialog, tabIndex: -1, className: 'dshUsageDialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('usage') },
          h('div', { className: 'dshUsageContent' },
            h('div', { className: 'dshUsageHeader' },
              h('h2', { className: 'dshUsageTitle' }, t('usage')),
              h('button', { type: 'button', className: 'dshUsageClose', 'aria-label': t('close'), onClick: onClose }, h(IconClose))),
            h('p', { className: 'dshUsageDescription' }, t('description')),
            h('div', { className: 'dshUsageBody', 'aria-busy': refreshing ? 'true' : undefined }, body),
            h('div', { className: 'dshUsageFooter' },
              h('span', { role: 'status' }, refreshing ? t('refreshing') : state.report === null ? '' : fill(t('updated'), { time: clock(state.report.generatedAt) })),
              h('button', { type: 'button', className: 'dshUsageButton', 'aria-disabled': refreshing ? 'true' : undefined,
                onClick: () => { if (!refreshing) setNonce((value) => value + 1) } }, h(IconRefresh), refreshing ? t('refreshing') : t('refresh')))))),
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
