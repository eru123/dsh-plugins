/**
 * @local/dsh-dispatcher: Host service half (default-exported Service class).
 *
 * Owns the `dispatcher` settings namespace (the Loader row id) and exposes `ctx.dispatcher`:
 *   - which session is the Dispatcher (pointer written by the browser when it creates/rotates it),
 *   - the configured planning model (provider/model/effort) for the Dispatcher session,
 *   - the configured task modes -> model routes the dispatch tool resolves against.
 *
 * Also installs two guards:
 *   - the Dispatcher session cannot be archived (workspace/session-activity reports activity),
 *   - the Dispatcher session runs on the configured planning model: applied when its agent is
 *     created and whenever the setting changes (never through `session.selectModel`, which would
 *     also rewrite the deployment default for new sessions).
 */
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { Service } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { createTaskRelay } from './relay.js'
import { createRuleStore, planRepo, DEFAULT_RULE } from './rules.js'

/** Host route the Settings tab uses to read and edit repository rules. */
export const RULES_ROUTE = '/api/local.dispatcher-rules'
const json = (status, value) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export const SETTINGS_NS = 'dispatcher'

// Default working directory for dispatched tasks: the persistent apps tree (/root/.dsh/apps), else
// /apps when present, else the home directory.
const APPS = '/root/.dsh/apps'
export const DEFAULT_CWD = existsSync(APPS) ? APPS : existsSync('/apps') ? '/apps' : homedir()

/** Canonical task modes. The settings page maps each to a provider/model; the dispatch tool names them. */
export const MODES = ['smart', 'fast', 'instant', 'coding', 'writing', 'analysis', 'research', 'review']

const Route = z.object({
  id: z.string().required(),
  provider: z.string().required(),
  model: z.string().required(),
  reasoningEffort: z.string(),
})

function sameSelection(a, b) {
  if (a === undefined || b === undefined) return a === b
  return a.provider === b.provider && a.model === b.model && (a.reasoningEffort ?? '') === (b.reasoningEffort ?? '')
}

export default class Dispatcher extends Service {
  static inject = ['agents', 'workspaceRegistry', 'sessionController', 'sessionQuery', 'sessions']

  static Config = z.object({
    /** Session id of the live Dispatcher conversation; empty until the browser creates it. */
    currentSessionId: z.string().default('').volatile(),
    /** Planning model for the Dispatcher session itself; empty = session default. */
    planningProvider: z.string().default('').volatile(),
    planningModel: z.string().default('').volatile(),
    planningEffort: z.string().default('').volatile(),
    /** Task modes -> model routes used when dispatching. */
    modes: z.array(Route).default([]).volatile(),
    /** Working directory dispatched tasks default to when no cwd is given; the Dispatcher session itself is created here. */
    defaultWorkingDir: z.string().default(DEFAULT_CWD).volatile(),
  })

  constructor(ctx, config) {
    super(ctx, 'dispatcher')
    this.config = config
    this.relay = createTaskRelay(ctx)
    this.rules = createRuleStore()

    // Settings reads and replaces the rule list here; chat edits go through the tools.
    ctx.inject(['connection'], scoped => {
      scoped.effect(() => scoped.connection.fetch.register({
        path: RULES_ROUTE, methods: ['GET', 'POST'], requestBody: 'buffered',
        fetch: request => this.handleRules(request),
      }), 'dispatcher: repository rules route')
    })

    // The Dispatcher session is permanent: refuse plain archive while it is the current one.
    // (Rotating on "clear" repoints this pointer first, so the old conversation archives fine.)
    ctx.on('workspace/session-activity', async (request, next) => {
      const activity = await next()
      return request.sessionId === this.currentSessionId ? [...activity, { kind: 'dispatcher' }] : activity
    })

    // Apply the planning model when the Dispatcher agent comes alive (creation or cold resume) ...
    ctx.on('agent/created', ({ agent }) => {
      if (agent.id === this.currentSessionId) this.applyPlanning(agent)
    })
    // ... and again whenever this plugin's settings document changes.
    ctx.on('settings/document-updated', (ns) => {
      if (ns === SETTINGS_NS) this.applyPlanningLive()
    })
  }

  /** Queue a task and relay the result of that exact request back to its Dispatcher. */
  promptTask(dispatcherId, promptRequest, signal) {
    return this.relay.promptTask(dispatcherId, promptRequest, signal)
  }

  /** Session id of the current Dispatcher conversation ('' until created). */
  get currentSessionId() {
    return this.config.currentSessionId.get()
  }

  /** Whether `id` is the Dispatcher session. */
  isDispatcher(id) {
    return id !== '' && id === this.currentSessionId
  }

  /** Configured planning selection, or undefined when not configured. */
  planningSelection() {
    const provider = this.config.planningProvider.get()
    const model = this.config.planningModel.get()
    if (provider === '' || model === '') return undefined
    const reasoningEffort = this.config.planningEffort.get()
    return { provider, model, ...(reasoningEffort === '' ? {} : { reasoningEffort }) }
  }

  /** Configured route for a task mode id, or undefined when the mode is unknown or unmapped. */
  modeRoute(id) {
    const route = this.config.modes.get().find(m => m.id === id)
    if (route === undefined || route.provider === '' || route.model === '') return undefined
    return { provider: route.provider, model: route.model, ...(route.reasoningEffort ? { reasoningEffort: route.reasoningEffort } : {}) }
  }

  /** Rule list plus the defaults the Settings tab shows. */
  rulesState() {
    return { rules: this.rules.list(), root: this.defaultCwd(), defaultRule: DEFAULT_RULE, file: this.rules.file }
  }

  async handleRules(request) {
    try {
      if (request.method === 'GET') return json(200, this.rulesState())
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json(415, { error: 'Send JSON.' })
      const body = await request.json()
      if (!Array.isArray(body?.rules)) return json(400, { error: 'Send { rules: [...] }.' })
      this.rules.replaceAll(body.rules)
      return json(200, this.rulesState())
    } catch (error) {
      return json(400, { error: error instanceof Error ? error.message : 'Invalid rules.' })
    }
  }

  /** Clone and workspace folders for a repository, by rule and by any explicit override. */
  planRepo(repo, overrides = {}) {
    return planRepo(repo, { rules: this.rules.list(), root: this.defaultCwd(), ...overrides })
  }

  /** Configured default working directory for dispatched tasks (always set; schema default). */
  defaultCwd() {
    return this.config.defaultWorkingDir.get()
  }

  /** All configured mode routes (for diagnostics/prompt context). */
  routes() {
    return this.config.modes.get()
      .filter(m => m.provider !== '' && m.model !== '')
      .map(m => ({ id: m.id, provider: m.provider, model: m.model, ...(m.reasoningEffort ? { reasoningEffort: m.reasoningEffort } : {}) }))
  }

  /** Record the planning selection on a live Dispatcher agent (no-op when unset or already equal). */
  applyPlanning(agent) {
    const selection = this.planningSelection()
    if (selection === undefined) return false
    if (sameSelection(agent.model.current(), selection)) return false
    agent.model.select(selection)
    return true
  }

  /** Re-apply the planning model to the live Dispatcher agent, if it is live. */
  applyPlanningLive() {
    const id = this.currentSessionId
    if (id === '') return false
    const agent = this.ctx.agents.get(id)
    return agent === undefined ? false : this.applyPlanning(agent)
  }
}
