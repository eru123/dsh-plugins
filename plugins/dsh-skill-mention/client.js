/**
 * @local/dsh-skill-mention: browser half.
 *
 * Registers the `$` trigger source into the input-trigger pipeline:
 *   - typing `$` under the caret opens the menu of user-invocable skills
 *     (project + global; the same `skills/list` catalog the `/` menu uses),
 *   - a pick inserts an atomic `$name` chip (visible: `$name`, marker `$`),
 *   - on submit the chip serializes to `[name](/abs/path/SKILL.md)` for the model,
 *   - a hand-typed `$name` is only decorated (highlighted) and ships verbatim:
 *     without a popup pick there is no reformatting.
 *
 * Also renders sent `[name](…/SKILL.md)` links back as `$name` chips.
 *
 * Hand-authored in the Client Modules lazy-CJS format (see DSH docs/subsystems/
 * client-modules.md): platform packages arrive through `require`, everything else
 * is inline. No build step.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-skill-mention',
  factory(require) {
    const { jsx } = require('react/jsx-runtime')
    const { rankByName, ReferenceChip, ReferenceIconRegular } = require('@deepseek-ai/dsh-client-ui-primitives')

    const NS = 'skill-mention'
    const TRIGGER = '$'
    const SOURCE = 'skill-mention'

    const en = {
      section: 'Skills',
      'menu.userOnly': 'User only',
    }
    const zh = {
      section: '技能',
      'menu.userOnly': '仅用户',
    }

    // ---- ref codec: `$<name> <abs-path>` (skill names are kebab-case: no spaces) ----
    const parseRef = (ref) => {
      const cut = ref.indexOf(' ')
      if (cut < 0) return { name: ref.slice(1), path: undefined }
      return { name: ref.slice(1, cut), path: ref.slice(cut + 1) }
    }
    const makeRef = (name, path) => (path === undefined ? `${TRIGGER}${name}` : `${TRIGGER}${name} ${path}`)

    // ---- `dsh-resource://file/…` address (inlined from dsh-util-workspace-path) ----
    const encodeSegment = (s) => encodeURIComponent(s).replace(/%3A/gi, ':')
    const encodePath = (p) => p.split('/').map(encodeSegment).join('/')
    const sessionFileAddress = (sessionId, path) =>
      `dsh-resource://file/session/${encodeSegment(sessionId)}/${encodePath(path.replace(/\\/g, '/').replace(/^(?:\.\/)+/, ''))}`
    const fileAddressFor = (sessionId, cwd, path) => {
      const normalized = path.replace(/\\/g, '/')
      const root = cwd === undefined ? '' : cwd.replace(/\\/g, '/').replace(/\/+$/, '')
      if (root !== '' && normalized.startsWith(`${root}/`)) return sessionFileAddress(sessionId, normalized.slice(root.length + 1))
      return sessionFileAddress(sessionId, normalized)
    }

    // Sent-text rule: a `[Name](.../SKILL.md)` link becomes a `$name` node.
    const LINK_RE = /\[([^\]\n]+)\]\(([^)\s]+[/\\]SKILL\.md)\)/g
    const skillMentionRule = {
      id: SOURCE,
      order: 21,
      match(text, from) {
        LINK_RE.lastIndex = from
        const m = LINK_RE.exec(text)
        if (m === null) return undefined
        return { id: SOURCE, start: m.index, end: m.index + m[0].length, data: { name: m[1], path: m[2] } }
      },
    }

    /** Sent-message chip; activation opens SKILL.md in the right sidebar. */
    function SkillMentionReference({ node, raw, interactive, openSkill }) {
      return jsx(ReferenceChip, {
        appearance: 'skill',
        label: `${TRIGGER}${node.data.name}`,
        title: raw,
        ...(interactive ? { onActivate: () => { openSkill(node.data.path) } } : {}),
      })
    }

    /** Menu-row glyph. */
    function SkillIcon({ size }) {
      return jsx(ReferenceIconRegular, { kind: 'skill', size })
    }

    return {
      inject: ['inputTriggers', 'sessions', 'slots', 'locale', 'remote', 'remote.skills', 'sidebarRight', 'uiConversation'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'skill-mention: dictionaries')
        const t = ctx.locale.bind(NS)

        const skills = ctx.remote.skills
        const sessions = ctx.sessions

        // Session-keyed catalog cache, single-flight per key (mirrors ui-skill).
        const fetches = new Map()
        const lexiconListeners = new Map()
        const notifyLexicon = (sessionId) => {
          for (const listener of [...(lexiconListeners.get(sessionId) ?? [])]) {
            try { listener() } catch (error) { console.error('[skill-mention] lexicon listener failed:', error) }
          }
        }
        const fetchCatalog = (sessionId) => {
          const existing = fetches.get(sessionId)
          if (existing !== undefined) return existing
          const abort = new AbortController()
          const promise = (async () => {
            if (sessions.binding(sessionId) === undefined) {
              throw new Error(`skill catalog requires a retained session "${sessionId}"`)
            }
            return sessions.using(sessionId, { source: 'skillMention', signal: abort.signal }, async (reference) => {
              abort.signal.throwIfAborted()
              const state = reference.binding.session.getSnapshot()
              if (state.openState !== 'open') throw state.openError ?? new Error(`session "${sessionId}" is not open`)
              const result = await skills.list({ sessionId }, abort.signal)
              abort.signal.throwIfAborted()
              if (!result.ok) throw new Error(`skills/list failed: ${result.error.code}: ${result.error.message}`)
              return result.value.skills
            })
          })()
          const entry = { promise, abort, settled: undefined }
          fetches.set(sessionId, entry)
          promise.then(
            (catalog) => { entry.settled = catalog; notifyLexicon(sessionId) },
            () => { if (fetches.get(sessionId) === entry) fetches.delete(sessionId) },
          )
          return entry
        }
        const invalidate = (key) => {
          const entry = fetches.get(key)
          if (entry === undefined) return
          fetches.delete(key)
          entry.abort.abort()
          notifyLexicon(key)
        }
        const clearAll = () => { for (const key of [...fetches.keys()]) invalidate(key) }

        const subagent = (sessionId) => sessions.subagentAddress(sessionId) !== undefined
        const cwdOf = (sessionId) => sessions.list.getSnapshot().byId[sessionId]?.cwd
        const openPath = (sessionId, path) => {
          if (path === undefined) return false
          ctx.sidebarRight.openResource(fileAddressFor(sessionId, cwdOf(sessionId), path))
          return true
        }

        const source = {
          trigger: TRIGGER,
          name: SOURCE,
          order: 3,
          showGroupTitle: false,
          async candidates(session, { query, signal }) {
            if (subagent(session.sessionId)) return []
            const catalog = await fetchCatalog(session.sessionId).promise
            if (signal.aborted) return []
            return rankByName(catalog, query).map((skill) => ({
              name: skill.name,
              description: skill.modelInvocable ? skill.description : `${t('menu.userOnly')} · ${skill.description}`,
              icon: SkillIcon,
              section: t('section'),
              // Pick payload: the SKILL.md path, so onPick needs no second lookup.
              value: skill.path,
            }))
          },
          warm(session) {
            if (subagent(session.sessionId)) return
            fetchCatalog(session.sessionId).promise.catch(() => {})
          },
          lexicon(session) {
            return fetches.get(session.sessionId)?.settled?.map((skill) => skill.name)
          },
          subscribeLexicon(session, listener) {
            const key = session.sessionId
            const listeners = lexiconListeners.get(key) ?? new Set()
            listeners.add(listener)
            lexiconListeners.set(key, listeners)
            return () => {
              listeners.delete(listener)
              if (listeners.size === 0) lexiconListeners.delete(key)
            }
          },
          openReference(session, { ref }) {
            if (subagent(session.sessionId)) return false
            const id = session.sessionId
            const { name, path } = parseRef(ref)
            if (path !== undefined) return openPath(id, path)
            // Hand-typed `$name` text reference: resolve through the catalog.
            const open = (catalog) => openPath(id, catalog.find((skill) => skill.name === name)?.path)
            const settled = fetches.get(id)?.settled
            if (settled !== undefined) return open(settled)
            const entry = fetchCatalog(id)
            void entry.promise.then((catalog) => { if (!entry.abort.signal.aborted) open(catalog) })
              .catch((error) => { if (!entry.abort.signal.aborted) console.error('[skill-mention] preview failed:', error) })
            return true
          },
          onPick({ candidate }) {
            const path = candidate.value
            // A skill without a file path cannot become a link: land literal text.
            if (path === undefined || path === '') return { text: `${TRIGGER}${candidate.name} ` }
            const ref = makeRef(candidate.name, path)
            // The composer chip renders `marker + label`; the `$` marker derives from the
            // ref's leading char, so the visible label is the bare name (clipboard stays `$name`).
            return { insert: { source: SOURCE, ref, label: candidate.name, clipboardText: `${TRIGGER}${candidate.name}` } }
          },
          codec: {
            clipboardText(ref) {
              const cut = ref.indexOf(' ')
              return cut < 0 ? ref : ref.slice(0, cut)
            },
            async serialize(ref) {
              const { name, path } = parseRef(ref)
              return path === undefined ? `${TRIGGER}${name}` : `[${name}](${path})`
            },
          },
        }

        ctx.uiConversation.userText.register(skillMentionRule)
        ctx.slots.inject('conversation.user.text.node', () => ctx.slots.register({
          name: 'conversation.user.text.node',
          key: SOURCE,
          priority: 100,
          inject: (sessionId) => ({
            openSkill: (path) => {
              if (sessions.scope(sessionId) === undefined) return
              openPath(sessionId, path)
            },
          }),
        }, SkillMentionReference))

        const inputTriggers = ctx.get('inputTriggers')
        ctx.remote.$on('agent-preset/selected', invalidate)
        ctx.remote.$on('plugin-manager/changed', clearAll)
        ctx.on('connection/reset', clearAll)
        ctx.effect(() => {
          const unregister = inputTriggers.registerSource(source)
          return () => { unregister(); clearAll() }
        }, 'skill-mention: source')
      },
    }
  },
})
;
