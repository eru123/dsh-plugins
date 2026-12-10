/**
 * @local/dsh-dispatcher: browser half (hand-authored Client Modules lazy-CJS format).
 *
 *   sidebar.panellist: a "Dispatcher" row directly below "Automation tasks" (order 11 vs 10).
 *   main: a `dispatcher` panel that immediately opens the Dispatcher session
 *                        (creating it on first use), so the row behaves like a chat launcher.
 *   settings.section: a "Dispatcher" tab: planning model, task-mode -> model routes,
 *                        plus "Open Dispatcher" and "Clear / start fresh".
 *
 * Persistence: the Host plugin's `dispatcher` settings namespace (ctx.configForms). The browser
 * writes `currentSessionId` when it creates or rotates the Dispatcher session; the Host reads it
 * for the archive guard and the planning model.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-dispatcher',
  factory(require) {
    const React = require('react')
    const { jsx, jsxs } = require('react/jsx-runtime')
    const { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } = React
    // Shared icon glyph (same source every shipped sidebar row uses), so sizing and stroke match the row.
    const { IconBranchOutlineRegular } = require('@deepseek-ai/dsh-client-ui-primitives')

    const NS = 'settings.dispatcher'
    const SETTINGS_NS = 'dispatcher'
    const PANEL_ID = 'dispatcher'
    const PRESET_ID = 'dispatcher'
    const DEFAULT_SESSION_ID = 'session-dispatcher'

    /** Task modes the user maps to models. Ids match the Host plugin's MODES; labels live in the locale dicts. */
    const MODES = ['smart', 'fast', 'instant', 'coding', 'writing', 'analysis', 'research', 'review']

    const en = {
      panel: 'Dispatcher',
      nav: 'Dispatcher',
      title: 'Dispatcher',
      description: 'A dedicated conversation that plans with you and hands tasks to existing sessions, new sessions, or disposable ghost sessions.',
      session: 'Dispatcher session',
      sessionHint: 'The Dispatcher conversation is permanent. Clearing starts a fresh one and archives the previous.',
      notCreated: 'Not created yet. It is created the first time you open it.',
      open: 'Open Dispatcher',
      clear: 'Clear / start fresh',
      clearConfirm: 'Click again to confirm',
      clearing: 'Starting a fresh Dispatcher…',
      planning: 'Planning model',
      planningHint: 'The model the Dispatcher itself uses to plan and converse. Unset keeps the session default.',
      modes: 'Task modes',
      modesHint: 'When the Dispatcher dispatches a task it picks one of these modes for the receiving session. Leave a mode unset to use that session\'s default. Explicit instructions in the chat always win.',
      provider: 'Provider',
      model: 'Model',
      effort: 'Reasoning effort',
      effortDefault: 'Default',
      unset: 'Not set',
      retry: 'Try again',
      retryHint: 'If this keeps failing, toggle the Dispatcher bundle off and on in Plugins, then retry.',
      save: 'Save',
      saved: 'Saved',
      saveFailed: 'Saving failed',
      dirty: 'Unsaved changes',
      loading: 'Loading…',
      unavailable: 'The Dispatcher could not open.',
      rules: 'Repository rules',
      rulesHint: 'Where the Dispatcher clones a GitHub repository, and which workspace its sessions join. The most specific match wins. Instructions in the chat win for that task. The Dispatcher can also save a rule when you give it a standing instruction.',
      rulesDefault: 'Without a match, each repository is cloned here and is its own workspace. The root is the default working folder above:',
      ruleMatch: 'Match',
      ruleMatchPh: 'payshield or payshield/*',
      rulePath: 'Clone folder',
      ruleWorkspace: 'Workspace',
      wsRepo: 'Each repository',
      wsShared: 'Shared folder',
      ruleAdd: 'Add rule',
      ruleRemove: 'Remove',
      rulesSave: 'Save rules',
      rulesEmpty: 'No rules yet.',
      rulesBad: 'Could not save:',
      noModels: 'No models are available.',
      workdir: 'Default working directory',
      workdirHint: 'Where dispatched tasks run when the Dispatcher does not name a directory for them, and where the Dispatcher session itself lives. It picks a project per task; you set the fallback here.',
      'mode.smart': 'Smart',
      'mode.fast': 'Fast',
      'mode.instant': 'Instant',
      'mode.coding': 'Coding',
      'mode.writing': 'Writing',
      'mode.analysis': 'Analysis',
      'mode.research': 'Research',
      'mode.review': 'Review',
      'hint.smart': 'Deep reasoning for architecture, tricky debugging, or ambiguous requirements.',
      'hint.fast': 'Everyday coding where speed matters more than depth.',
      'hint.instant': 'Trivial one-liners: renames, small edits, quick answers.',
      'hint.coding': 'Feature work and refactors inside an existing codebase.',
      'hint.writing': 'Docs, commit messages, PR descriptions, prose.',
      'hint.analysis': 'Code review, audits, investigation, research reports.',
      'hint.research': 'Open-ended exploration and documentation or web lookups.',
      'hint.review': 'Reviewing diffs and PRs with a careful, critical eye.',
    }

    const zh = {
      panel: '调度器',
      nav: '调度器',
      title: '调度器',
      description: '一个专用对话：与你一起规划，并把任务分派到已有会话、新会话或一次性的幽灵会话。',
      session: '调度器会话',
      sessionHint: '调度器对话是永久保留的。清空会开启一个新对话并归档旧的。',
      notCreated: '尚未创建，首次打开时自动创建。',
      open: '打开调度器',
      clear: '清空 / 重新开始',
      clearConfirm: '再次点击以确认',
      clearing: '正在开启新的调度器…',
      planning: '规划模型',
      planningHint: '调度器自身用于规划和对话的模型。留空则使用会话默认模型。',
      modes: '任务模式',
      modesHint: '调度器分派任务时为接收会话选择一种模式。留空则使用该会话的默认模型。聊天中的明确指令始终优先。',
      provider: '提供方',
      model: '模型',
      effort: '推理强度',
      effortDefault: '默认',
      unset: '未设置',
      retry: '重试',
      retryHint: '如果持续失败，请在插件页将 Dispatcher 捆绑包关闭再开启，然后重试。',
      save: '保存',
      saved: '已保存',
      saveFailed: '保存失败',
      dirty: '有未保存的更改',
      loading: '加载中…',
      unavailable: '无法打开调度器。',
      rules: '仓库规则',
      rulesHint: '调度器把 GitHub 仓库克隆到哪里，以及其会话加入哪个工作区。最具体的匹配优先。聊天中的指令对当次任务优先。你给出长期指令时，调度器也可以保存为规则。',
      rulesDefault: '无匹配时，每个仓库克隆到这里，并各自是一个工作区。root 指上方的默认工作目录：',
      ruleMatch: '匹配',
      ruleMatchPh: 'payshield 或 payshield/*',
      rulePath: '克隆目录',
      ruleWorkspace: '工作区',
      wsRepo: '每个仓库',
      wsShared: '共享目录',
      ruleAdd: '添加规则',
      ruleRemove: '删除',
      rulesSave: '保存规则',
      rulesEmpty: '还没有规则。',
      rulesBad: '无法保存：',
      noModels: '没有可用的模型。',
      workdir: '默认工作目录',
      workdirHint: '调度器分派任务但未指定目录时的运行位置，也是调度器会话本身所在的目录。它会为每个任务选择项目；这里设置的是兜底值。',
      'mode.smart': '智能',
      'mode.fast': '快速',
      'mode.instant': '即时',
      'mode.coding': '编码',
      'mode.writing': '写作',
      'mode.analysis': '分析',
      'mode.research': '研究',
      'mode.review': '审查',
      'hint.smart': '架构设计、棘手调试或需求模糊时的深度推理。',
      'hint.fast': '日常编码，速度优先于深度。',
      'hint.instant': '琐碎的一行任务：重命名、小改动、快速问答。',
      'hint.coding': '在现有代码库中实现功能与重构。',
      'hint.writing': '文档、提交信息、PR 描述、文字内容。',
      'hint.analysis': '代码审查、审计、调研、研究报告。',
      'hint.research': '开放式探索以及文档或网络检索。',
      'hint.review': '以严谨批判的眼光审查差异与 PR。',
    }

    // ---- styles (injected once; class names are prefixed to avoid collisions) ----
    const CSS = `
.dshdp-section{box-sizing:border-box;display:flex;flex-direction:column;gap:18px;padding:4px 2px 24px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px}
.dshdp-section h3{margin:0;font-size:15px;line-height:22px;font-weight:600}
.dshdp-lead{margin:0;color:var(--dsw-alias-label-secondary);max-width:70ch}
.dshdp-block{display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,10px)}
.dshdp-blockHead{display:flex;flex-direction:column;gap:2px}
.dshdp-blockHead strong{font-weight:600}
.dshdp-hint{margin:0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
.dshdp-row{display:grid;grid-template-columns:minmax(120px,1fr) minmax(140px,1fr) minmax(160px,1.4fr) minmax(110px,.8fr);gap:8px;align-items:center}
.dshdp-rowHead{display:flex;flex-direction:column;gap:1px;min-width:0}
.dshdp-rowHead strong{font-weight:600}
.dshdp-rowHead span{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:16px}
.dshdp-select{box-sizing:border-box;width:100%;min-width:0;height:30px;padding:0 28px 0 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-bg-base,var(--dsw-alias-bg-input,transparent));color:inherit;font:inherit;font-size:12px;appearance:auto}
.dshdp-select:disabled{opacity:.55;cursor:not-allowed}
.dshdp-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.dshdp-btn{height:30px;padding:0 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,6px);background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer}
.dshdp-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dshdp-btn:disabled{opacity:.5;cursor:not-allowed}
.dshdp-btn[data-primary]{background:var(--dsw-alias-interactive-bg-primary,var(--dsw-alias-interactive-bg-hover));border-color:transparent}
.dshdp-btn[data-danger]{color:var(--dsw-alias-label-critical,var(--dsw-alias-label-primary))}
.dshdp-status{margin:0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;word-break:break-all}
.dshdp-flash{font-size:12px;color:var(--dsw-alias-label-secondary)}
.dshdp-message{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px}
.dshdp-panelHint{padding:24px;color:var(--dsw-alias-label-tertiary);font-size:13px}
.dshdp-input{box-sizing:border-box;width:100%;min-width:0;height:30px;padding:0 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,6px);background:transparent;color:inherit;font:inherit;font-size:12px}
.dshdp-input:disabled{opacity:.55}
.dshdp-rule{display:grid;grid-template-columns:minmax(110px,.8fr) minmax(180px,1.6fr) minmax(130px,.8fr) 76px;gap:8px;align-items:center}
.dshdp-rule small{grid-column:1/-1;margin-top:-4px;color:var(--dsw-alias-label-tertiary);font-size:12px}
.dshdp-ruleHead{color:var(--dsw-alias-label-tertiary);font-size:12px}
.dshdp-code{font-family:var(--dsw-font-mono,ui-monospace,monospace);font-size:12px}
@media (max-width:640px){.dshdp-rule{grid-template-columns:1fr 1fr}.dshdp-rule .dshdp-btn{justify-self:start}.dshdp-rule .dshdp-input[data-path]{grid-column:1/-1;order:-1}.dshdp-ruleHead{display:none}}
/* The Dispatcher has no workspace of its own and must keep its preset: hide both pickers while it is the current session. */
[data-dsh-dispatcher] [data-slot="conversation.hero.agentPreset"],
[data-dsh-dispatcher] [data-slot="conversation.composer"] button[aria-haspopup="menu"][class*="_workspace"],
[data-dsh-dispatcher] [class*="heroWorkspaceRow"]{display:none !important}
`
    const CSS_ID = '@local/dsh-dispatcher/styles'
    if (typeof document !== 'undefined' && document.querySelector(`style[data-plugin-css=${JSON.stringify(CSS_ID)}]`) === null) {
      const tag = document.createElement('style')
      tag.dataset.plugin = '@local/dsh-dispatcher'
      tag.dataset.pluginCss = CSS_ID
      tag.textContent = CSS
      document.head.appendChild(tag)
    }

    /** Dispatcher glyph for the sidebar row and the Settings nav row; the host owns size and active state. */
    function DispatcherIcon({ size = 16 }) {
      return jsx(IconBranchOutlineRegular, { size })
    }

    /** `main` panel occupant: opens the Dispatcher conversation as soon as it mounts. */
    function DispatcherRedirect({ open, t }) {
      const [error, setError] = useState(null)
      const [retrying, setRetrying] = useState(0)
      useLayoutEffect(() => {
        let alive = true
        setError(null)
        open().catch((err) => {
          console.error('[dispatcher] open failed:', err)
          if (alive) setError(err instanceof Error ? err.message : String(err))
        })
        return () => { alive = false }
      }, [open, retrying])
      if (error === null) return null
      return jsxs('div', { className: 'dshdp-panelHint', role: 'alert', children: [
        jsx('p', { children: t('unavailable') }),
        jsx('pre', { className: 'dshdp-status', children: error }),
        jsxs('div', { className: 'dshdp-actions', children: [
          jsx('button', { type: 'button', className: 'dshdp-btn', 'data-primary': true, onClick: () => setRetrying(value => value + 1), children: t('retry') }),
          jsx('span', { className: 'dshdp-hint', children: t('retryHint') }),
        ] }),
      ] })
    }

    /** Marks the document while the Dispatcher is the current session so scoped CSS can hide its pickers. Renders nothing. */
    function DispatcherComposerGuard({ sessionId, form, isDispatcher }) {
      // Re-render when settings load or change: the pointer may name the Dispatcher only after the mirror settles.
      React.useSyncExternalStore(fn => form.subscribe(fn), () => form.getSnapshot())
      const dispatcher = isDispatcher(sessionId)
      useEffect(() => {
        if (!dispatcher || sessionId === undefined) return
        const root = document.documentElement
        root.setAttribute('data-dsh-dispatcher', sessionId)
        return () => { if (root.getAttribute('data-dsh-dispatcher') === sessionId) root.removeAttribute('data-dsh-dispatcher') }
      }, [sessionId, dispatcher, isDispatcher])
      return null
    }

    /** Provider + model (+ effort) selects for one route; `value` is {provider, model, reasoningEffort?} | null. */
    function RouteSelect({ id, catalog, value, disabled, onChange, t }) {
      const groups = catalog.groups
      const provider = value?.provider ?? ''
      const model = value?.model ?? ''
      const group = groups.find(g => g.id === provider)
      const efforts = group?.models.find(m => m.id === model)?.reasoning?.efforts ?? []
      const setProvider = (next) => {
        const g = groups.find(x => x.id === next)
        const first = g?.models[0]
        onChange(next === '' || !g || !first ? null : { provider: next, model: first.id })
      }
      const setModel = (next) => {
        if (next === '') { onChange(provider === '' ? null : { provider, model: '' }); return }
        onChange({ provider, model: next })
      }
      const setEffort = (next) => {
        const base = { provider, model }
        onChange(next === '' ? base : { ...base, reasoningEffort: next })
      }
      return jsxs(React.Fragment, { children: [
        jsxs('select', { className: 'dshdp-select', 'aria-label': t('provider'), value: provider, disabled, onChange: e => setProvider(e.target.value), children: [
          jsx('option', { value: '', children: t('unset') }),
          ...groups.map(g => jsx('option', { key: g.id, value: g.id, children: g.name })),
        ] }),
        jsxs('select', { className: 'dshdp-select', 'aria-label': t('model'), value: model, disabled: disabled || group === undefined, onChange: e => setModel(e.target.value), children: [
          jsx('option', { value: '', children: group === undefined ? '—' : t('unset') }),
          ...(group?.models ?? []).map(m => jsx('option', { key: m.id, value: m.id, children: m.name })),
        ] }),
        jsxs('select', { className: 'dshdp-select', 'aria-label': t('effort'), value: value?.reasoningEffort ?? '', disabled: disabled || model === '' || efforts.length === 0, onChange: e => setEffort(e.target.value), children: [
          jsx('option', { value: '', children: t('effortDefault') }),
          ...efforts.map(e => jsx('option', { key: e.id, value: e.id, children: e.name })),
        ] }),
      ] })
    }

    /** Settings > Dispatcher. */
    const RULES_ROUTE = 'api/local.dispatcher-rules'
    /** Repository rules live in a Host file, not the settings document, so this block loads and saves on its own. */
    function RulesBlock({ t, writable }) {
      const [state, setState] = useState(null) // { rules, root, defaultRule } | 'error'
      const [draft, setDraft] = useState([])
      const [busy, setBusy] = useState(false)
      const [message, setMessage] = useState(null)
      const load = useCallback(async () => {
        try {
          const response = await fetch(RULES_ROUTE, { headers: { accept: 'application/json' } })
          const data = await response.json()
          if (!response.ok || !Array.isArray(data?.rules)) throw new Error(data?.error ?? 'unavailable')
          setState(data); setDraft(data.rules.map(rule => ({ ...rule })))
        } catch { setState('error') }
      }, [])
      useEffect(() => { void load() }, [load])
      useEffect(() => {
        if (message === null) return
        const timer = setTimeout(() => setMessage(null), 4000)
        return () => clearTimeout(timer)
      }, [message])
      if (state === null) return jsx('p', { className: 'dshdp-message', children: t('loading') })
      if (state === 'error') return jsxs('div', { className: 'dshdp-actions', children: [jsx('p', { className: 'dshdp-message', children: t('unavailable') }), jsx('button', { type: 'button', className: 'dshdp-btn', onClick: () => { setState(null); void load() }, children: t('retry') })] })
      const dirty = JSON.stringify(draft) !== JSON.stringify(state.rules)
      const edit = (index, patch) => setDraft(rules => rules.map((rule, i) => (i === index ? { ...rule, ...patch } : rule)))
      const save = async () => {
        setBusy(true)
        try {
          const response = await fetch(RULES_ROUTE, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ rules: draft }) })
          const data = await response.json()
          if (!response.ok) { setMessage(`${t('rulesBad')} ${data?.error ?? response.status}`); return }
          setState(data); setDraft(data.rules.map(rule => ({ ...rule }))); setMessage(t('saved'))
        } catch { setMessage(t('saveFailed')) } finally { setBusy(false) }
      }
      const disabled = !writable || busy
      return jsxs('div', { className: 'dshdp-block', children: [
        jsxs('div', { className: 'dshdp-blockHead', children: [
          jsx('strong', { children: t('rules') }),
          jsx('p', { className: 'dshdp-hint', children: t('rulesHint') }),
          jsxs('p', { className: 'dshdp-hint', children: [t('rulesDefault'), ' ', jsx('span', { className: 'dshdp-code', children: state.defaultRule.path.replace('{root}', state.root) })] }),
        ] }),
        draft.length === 0 ? jsx('p', { className: 'dshdp-message', children: t('rulesEmpty') }) : jsxs('div', { className: 'dshdp-rule dshdp-ruleHead', children: [jsx('span', { children: t('ruleMatch') }), jsx('span', { children: t('rulePath') }), jsx('span', { children: t('ruleWorkspace') }), jsx('span', {})] }),
        ...draft.map((rule, index) => jsxs('div', { className: 'dshdp-rule', key: rule.id ?? index, children: [
          jsx('input', { className: 'dshdp-input dshdp-code', 'aria-label': t('ruleMatch'), placeholder: t('ruleMatchPh'), value: rule.match, spellCheck: false, disabled, onChange: e => edit(index, { match: e.target.value }) }),
          jsx('input', { className: 'dshdp-input dshdp-code', 'data-path': true, 'aria-label': t('rulePath'), placeholder: '/workspace/{owner}/{repo}', value: rule.path, spellCheck: false, disabled, onChange: e => edit(index, { path: e.target.value }) }),
          jsxs('select', { className: 'dshdp-select', 'aria-label': t('ruleWorkspace'), value: rule.workspace, disabled, onChange: e => edit(index, { workspace: e.target.value }), children: [
            jsx('option', { value: 'repo', children: t('wsRepo') }), jsx('option', { value: 'shared', children: t('wsShared') }),
          ] }),
          jsx('button', { type: 'button', className: 'dshdp-btn', disabled, onClick: () => setDraft(rules => rules.filter((_, i) => i !== index)), children: t('ruleRemove') }),
          rule.note ? jsx('small', { children: rule.note }) : null,
        ] })),
        jsxs('div', { className: 'dshdp-actions', children: [
          jsx('button', { type: 'button', className: 'dshdp-btn', disabled, onClick: () => setDraft(rules => [...rules, { match: '', path: '{root}/{owner}/{repo}', workspace: 'repo' }]), children: t('ruleAdd') }),
          jsx('button', { type: 'button', className: 'dshdp-btn', 'data-primary': true, disabled: disabled || !dirty, onClick: save, children: busy ? t('loading') : t('rulesSave') }),
          dirty && !busy ? jsx('span', { className: 'dshdp-flash', children: t('dirty') }) : null,
          message === null ? null : jsx('span', { className: 'dshdp-flash', role: 'status', children: message }),
        ] }),
      ] })
    }

    function DispatcherSection({ t, close, form, catalog, actions }) {
      const snapshot = React.useSyncExternalStore(fn => form.subscribe(fn), () => form.getSnapshot())
      const ready = snapshot.status === 'ready' && snapshot.value !== undefined
      const value = snapshot.value ?? {}

      // Draft: seeded from the document once ready; edited locally until saved.
      const [draft, setDraft] = useState(null)
      const [seededRev, setSeededRev] = useState(null)
      useEffect(() => {
        if (!ready) return
        if (draft !== null && seededRev === snapshot.revision) return
        setDraft({
          workdir: value.defaultWorkingDir ?? '',
          planning: value.planningProvider && value.planningModel
            ? { provider: value.planningProvider, model: value.planningModel, ...(value.planningEffort ? { reasoningEffort: value.planningEffort } : {}) }
            : null,
          modes: Object.fromEntries((value.modes ?? []).filter(m => m.provider && m.model).map(m => [m.id, { provider: m.provider, model: m.model, ...(m.reasoningEffort ? { reasoningEffort: m.reasoningEffort } : {}) }])),
        })
        setSeededRev(snapshot.revision)
      }, [ready, snapshot.revision])
      useEffect(() => { if (!ready) { setDraft(null); setSeededRev(null) } }, [ready])

      const [busy, setBusy] = useState(null) // null | 'open' | 'clear' | 'save'
      const [flash, setFlash] = useState(null)
      const [confirmClear, setConfirmClear] = useState(false)
      useEffect(() => {
        if (flash === null) return
        const timer = setTimeout(() => setFlash(null), 2500)
        return () => clearTimeout(timer)
      }, [flash])

      const dirty = useMemo(() => {
        if (!ready || draft === null) return false
        const current = {
          workdir: value.defaultWorkingDir ?? '',
          planning: value.planningProvider && value.planningModel
            ? { provider: value.planningProvider, model: value.planningModel, reasoningEffort: value.planningEffort || undefined }
            : null,
          modes: Object.fromEntries((value.modes ?? []).filter(m => m.provider && m.model).map(m => [m.id, { provider: m.provider, model: m.model, reasoningEffort: m.reasoningEffort || undefined }])),
        }
        return JSON.stringify(normalize(draft)) !== JSON.stringify(normalize(current))
      }, [ready, draft, value])

      const save = useCallback(async () => {
        if (draft === null) return
        setBusy('save')
        try {
          const planning = draft.planning
          const modes = Object.entries(draft.modes).map(([id, route]) => ({ id, provider: route.provider, model: route.model, ...(route.reasoningEffort ? { reasoningEffort: route.reasoningEffort } : {}) }))
          const ok = await form.mutate([
            { op: 'set', path: ['defaultWorkingDir'], value: draft.workdir.trim() },
            { op: 'set', path: ['planningProvider'], value: planning?.provider ?? '' },
            { op: 'set', path: ['planningModel'], value: planning?.model ?? '' },
            { op: 'set', path: ['planningEffort'], value: planning?.reasoningEffort ?? '' },
            { op: 'set', path: ['modes'], value: modes },
          ], snapshot.revision)
          setFlash(ok ? 'saved' : 'saveFailed')
        } catch (error) {
          console.error('[dispatcher] save failed:', error)
          setFlash('saveFailed')
        } finally {
          setBusy(null)
        }
      }, [draft, form, snapshot.revision])

      if (snapshot.status === 'loading') return jsx('p', { className: 'dshdp-message', children: t('loading') })
      if (!ready) return jsx('p', { className: 'dshdp-message', children: t('unavailable') })

      const currentSession = value.currentSessionId || ''
      const writable = snapshot.writable !== false

      return jsxs('section', { className: 'dshdp-section', children: [
        jsx('h3', { children: t('title') }),
        jsx('p', { className: 'dshdp-lead', children: t('description') }),

        jsxs('div', { className: 'dshdp-block', children: [
          jsxs('div', { className: 'dshdp-blockHead', children: [
            jsx('strong', { children: t('session') }),
            jsx('p', { className: 'dshdp-hint', children: t('sessionHint') }),
          ] }),
          jsx('p', { className: 'dshdp-status', children: currentSession === '' ? t('notCreated') : `${t('session')}: ${currentSession}` }),
          jsxs('div', { className: 'dshdp-actions', children: [
            jsx('button', {
              type: 'button', className: 'dshdp-btn', 'data-primary': true, disabled: busy !== null,
              onClick: () => {
                setBusy('open')
                actions.open().catch(e => console.error('[dispatcher] open failed:', e)).finally(() => setBusy(null))
              },
              children: busy === 'open' ? t('loading') : t('open'),
            }),
            jsx('button', {
              type: 'button', className: 'dshdp-btn', 'data-danger': confirmClear ? 'true' : undefined, disabled: busy !== null,
              onClick: async () => {
                if (!confirmClear) { setConfirmClear(true); setTimeout(() => setConfirmClear(false), 4000); return }
                setConfirmClear(false); setBusy('clear')
                try { await actions.clear(); setFlash('saved') } catch (error) { console.error('[dispatcher] clear failed:', error); setFlash('saveFailed') } finally { setBusy(null) }
              },
              children: busy === 'clear' ? t('clearing') : confirmClear ? t('clearConfirm') : t('clear'),
            }),
          ] }),
        ] }),

        jsxs('div', { className: 'dshdp-block', children: [
          jsxs('div', { className: 'dshdp-blockHead', children: [
            jsx('strong', { children: t('workdir') }),
            jsx('p', { className: 'dshdp-hint', children: t('workdirHint') }),
          ] }),
          draft === null
            ? jsx('p', { className: 'dshdp-message', children: t('loading') })
            : jsx('input', { className: 'dshdp-input', 'aria-label': t('workdir'), value: draft.workdir, spellCheck: false, disabled: !writable || busy !== null, onChange: e => setDraft(d => ({ ...d, workdir: e.target.value })) }),
        ] }),

        jsxs('div', { className: 'dshdp-block', children: [
          jsxs('div', { className: 'dshdp-blockHead', children: [
            jsx('strong', { children: t('planning') }),
            jsx('p', { className: 'dshdp-hint', children: t('planningHint') }),
          ] }),
          draft === null
            ? jsx('p', { className: 'dshdp-message', children: t('loading') })
            : jsx(RouteSelect, { id: 'planning', catalog, value: draft.planning, disabled: !writable || busy !== null, onChange: next => setDraft(d => ({ ...d, planning: next })), t }),
        ] }),

        jsxs('div', { className: 'dshdp-block', children: [
          jsxs('div', { className: 'dshdp-blockHead', children: [
            jsx('strong', { children: t('modes') }),
            jsx('p', { className: 'dshdp-hint', children: t('modesHint') }),
          ] }),
          catalog.loaded && catalog.groups.length === 0 ? jsx('p', { className: 'dshdp-message', children: t('noModels') }) : null,
          ...MODES.map(mode => jsxs('div', { className: 'dshdp-row', key: mode, children: [
            jsxs('div', { className: 'dshdp-rowHead', children: [
              jsx('strong', { children: t(`mode.${mode}`) }),
              jsx('span', { children: t(`hint.${mode}`) }),
            ] }),
            draft === null ? null : jsx(RouteSelect, { id: `mode-${mode}`, catalog, value: draft.modes[mode] ?? null, disabled: !writable || busy !== null, onChange: next => setDraft(d => ({ ...d, modes: { ...d.modes, [mode]: next } })), t }),
          ] })),
        ] }),

        jsxs('div', { className: 'dshdp-actions', children: [
          jsx('button', { type: 'button', className: 'dshdp-btn', 'data-primary': true, disabled: busy !== null || !dirty || !writable, onClick: save, children: t('save') }),
          dirty && busy === null ? jsx('span', { className: 'dshdp-flash', children: t('dirty') }) : null,
          flash === 'saved' ? jsx('span', { className: 'dshdp-flash', role: 'status', children: t('saved') }) : null,
          flash === 'saveFailed' ? jsx('span', { className: 'dshdp-flash', role: 'alert', children: t('saveFailed') }) : null,
        ] }),

        jsx(RulesBlock, { t, writable }),
      ] })
    }

    function normalize(draft) {
      const modes = {}
      for (const [id, route] of Object.entries(draft.modes)) {
        if (route && route.provider && route.model) modes[id] = { provider: route.provider, model: route.model, ...(route.reasoningEffort ? { reasoningEffort: route.reasoningEffort } : {}) }
      }
      return {
        workdir: draft.workdir,
        planning: draft.planning && draft.planning.provider && draft.planning.model
          ? { provider: draft.planning.provider, model: draft.planning.model, ...(draft.planning.reasoningEffort ? { reasoningEffort: draft.planning.reasoningEffort } : {}) }
          : null,
        modes,
      }
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.session', 'sessions', 'workspaces', 'uiWorkspace', 'configForms'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'dispatcher: dictionaries')
        const t = ctx.locale.bind(NS)
        const form = ctx.configForms.get(SETTINGS_NS)

        // ---- Dispatcher session lifecycle (browser-owned pointer in settings) ----
        // Fail-safe order: create -> open the conversation -> bookkeeping (title, pointer).
        // Bookkeeping never blocks or breaks the open; failures are surfaced in the console.
        const settingsValue = () => form.getSnapshot().value
        const listById = () => ctx.sessions.list.getSnapshot().byId
        // The Dispatcher is whichever session the pointer names; before the pointer is written (or if
        // that write is refused) the fixed-id session stands in, so it still gets its pickers hidden.
        // The live id is set synchronously when the Dispatcher is created or opened, so the composer guard can
        // recognise the session before the (asynchronous) settings pointer write lands.
        let liveDispatcherId
        const knownDispatcherId = () => liveDispatcherId || settingsValue()?.currentSessionId || listById()[DEFAULT_SESSION_ID]?.id
        const isDispatcherSession = (id) => id !== undefined && id === (knownDispatcherId() ?? DEFAULT_SESSION_ID)
        // Hide the Dispatcher's own conversation from the sidebar list so only the launcher shows. The
        // patched ui-workspace filter consults this registry; the Set is replaced wholesale so a rotation
        // never leaves a stale id behind.
        const HIDDEN_KEY = '__dshHiddenSessions'
        const syncHiddenSessions = () => {
          const id = knownDispatcherId()
          if (id === undefined) { if (HIDDEN_KEY in globalThis) delete globalThis[HIDDEN_KEY]; return }
          globalThis[HIDDEN_KEY] = new Set([id])
        }
        const archiveQuietly = async (id) => {
          try { await ctx.uiWorkspace.archiveSession(id) } catch (error) { console.warn('[dispatcher] could not archive the previous conversation:', error) }
        }
        // The blank-session hero keeps its composer inert until the session belongs to a workspace, so the
        // Dispatcher's default directory is registered as one (reusing a workspace with the same path).
        const normalizePath = (path) => path.replace(/\\/g, '/').replace(/\/+$/, '')
        const ensureWorkspace = async (path) => {
          const items = ctx.workspaces.list.getSnapshot().items ?? []
          const existing = items.find(workspace => normalizePath(workspace.path) === normalizePath(path))
          if (existing !== undefined) return existing.workspaceId
          try { return (await ctx.workspaces.create({ path })).workspaceId } catch (error) { console.warn('[dispatcher] could not register the working directory as a workspace:', error); return undefined }
        }
        const createDispatcherSession = async (id) => {
          const cwd = settingsValue()?.defaultWorkingDir
          const workspaceId = cwd ? await ensureWorkspace(cwd) : undefined
          const sessionId = await ctx.sessions.create({
            sessionId: id, agentPreset: PRESET_ID,
            ...(workspaceId !== undefined ? { workspaceId } : cwd ? { cwd } : {}),
          })
          liveDispatcherId = sessionId
          syncHiddenSessions()
          void ctx.remote.session.rename({ sessionId, title: t('title') }).then((result) => {
            if (!result.ok) console.warn('[dispatcher] could not title the session:', result.error.code, result.error.message)
          }).catch((error) => console.warn('[dispatcher] could not title the session:', error))
          return sessionId
        }
        const writePointer = sessionId => form.set('currentSessionId', sessionId)
          .then((ok) => { if (!ok) console.warn('[dispatcher] currentSessionId write was refused'); return ok })
          .catch((error) => { console.warn('[dispatcher] currentSessionId write failed:', error); return false })
        const openDispatcher = async () => {
          // Fail-safe order: create -> open the conversation -> bookkeeping (title, pointer).
          const pointer = settingsValue()?.currentSessionId
          const wantCwd = settingsValue()?.defaultWorkingDir
          // The hero composer only activates for a session that belongs to a workspace, so make sure
          // the default directory is one before judging the current session.
          if (wantCwd) await ensureWorkspace(wantCwd)
          const fixed = listById()[DEFAULT_SESSION_ID]
          const items = ctx.workspaces.list.getSnapshot().items ?? []
          // A blank session with no history is replaced when it sits in another directory, or when it is
          // outside the default directory's workspace (which would leave the composer inert). Only when
          // that workspace exists: a failed registration must not start a rotation loop.
          const isStale = (summary) => summary !== undefined && summary.blank === true && wantCwd !== undefined && (
            (summary.cwd !== undefined && summary.cwd !== wantCwd)
            || (items.some(workspace => normalizePath(workspace.path) === normalizePath(wantCwd)) && !items.some(workspace => workspace.sessionIds.includes(summary.id))))
          const current = pointer ? listById()[pointer] : fixed
          if (current !== undefined && !isStale(current)) { liveDispatcherId = current.id; syncHiddenSessions(); ctx.uiWorkspace.openSession(current.id); return current.id }
          if (current === undefined && pointer) { liveDispatcherId = pointer; syncHiddenSessions(); ctx.uiWorkspace.openSession(pointer); return pointer }
          const sessionId = await createDispatcherSession(current === undefined && fixed === undefined ? DEFAULT_SESSION_ID : `${DEFAULT_SESSION_ID}-${Date.now().toString(36)}`)
          ctx.uiWorkspace.openSession(sessionId)
          // Repoint before archiving: the Host's archive guard protects only the current Dispatcher session.
          await writePointer(sessionId)
          if (current !== undefined) await archiveQuietly(current.id)
          return sessionId
        }
        const clearDispatcher = async () => {
          const previous = knownDispatcherId()
          const sessionId = await createDispatcherSession(`${DEFAULT_SESSION_ID}-${Date.now().toString(36)}`)
          ctx.uiWorkspace.openSession(sessionId)
          await writePointer(sessionId)
          if (previous !== undefined && previous !== sessionId) await archiveQuietly(previous)
          return sessionId
        }

        // ---- model catalog (own fetch; refreshed on the forwarded LLM/settings events) ----
        const loadCatalog = async () => {
          const response = await ctx.remote.session.modelCatalog()
          if (!response.ok) throw new Error(`modelCatalog failed: ${response.error.code}`)
          return { groups: response.value.groups ?? [], loaded: true }
        }

        syncHiddenSessions()
        ctx.effect(() => form.subscribe(() => syncHiddenSessions()), 'dispatcher: hidden sessions (settings)')
        ctx.effect(() => ctx.sessions.list.subscribe(() => syncHiddenSessions()), 'dispatcher: hidden sessions (list)')

        // ---- while the Dispatcher is the current session, hide its workspace picker and preset seat ----
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left', id: 'dispatcher-guard', order: -100, locale: NS,
          inject: (sessionId) => ({ sessionId, form, isDispatcher: isDispatcherSession }),
        }, DispatcherComposerGuard))

        // ---- sidebar row (directly below Automation tasks: order 10 -> 11) + redirect panel ----
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL_ID, order: 11, locale: NS, label: () => t('panel'),
        }, DispatcherIcon))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: PANEL_ID, locale: NS,
          inject: () => ({ open: openDispatcher, t }),
        }, DispatcherRedirect))

        // ---- settings tab ----
        ctx.effect(() => ctx.configForms.whileServed([SETTINGS_NS], () => {
          let catalog = { groups: [], loaded: false, rev: 0 }
          const listeners = new Set()
          const refresh = () => {
            loadCatalog().then((next) => { catalog = { ...next, rev: catalog.rev + 1 }; for (const l of listeners) l() }).catch((error) => console.warn('[dispatcher] model catalog:', error))
          }
          refresh()
          const offs = [
            ctx.remote.$on && ctx.remote.$on('llm/adapters-updated', refresh),
            ctx.remote.$on && ctx.remote.$on('llm/models-updated', refresh),
            ctx.remote.$on && ctx.remote.$on('settings/document-updated', refresh),
          ]
          ctx.slots.inject('settings.section', () => ctx.slots.register({
            name: 'settings.section', id: 'dispatcher', order: 12, locale: NS, label: () => t('nav'),
            inject: () => ({
              form,
              catalog: {
                get groups() { return catalog.groups },
                get loaded() { return catalog.loaded },
                subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
                getRevision: () => catalog.rev,
              },
              actions: { open: openDispatcher, clear: clearDispatcher },
            }),
          }, function DispatcherSectionProxy(props) {
            // Re-render whenever the catalog refreshes.
            React.useSyncExternalStore(fn => props.catalog.subscribe(fn), props.catalog.getRevision)
            return jsx(DispatcherSection, { ...props, catalog: { groups: props.catalog.groups, loaded: props.catalog.loaded } })
          }))
          // Nav-row glyph (otherwise the shell draws its generic settings gear for unknown section ids).
          ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
            name: 'settings.section.icon', id: 'dispatcher',
          }, DispatcherIcon))
          return () => { for (const off of offs) { if (typeof off === 'function') off() } }
        }), 'dispatcher: settings page')
      },
    }
  },
})

