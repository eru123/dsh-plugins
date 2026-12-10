/**
 * Repository rules: where a repository is cloned and which workspace its sessions join.
 *
 * Rules live in one JSON file the Host owns (`~/.dsh/dispatcher/repo-rules.json`), because the
 * Host cannot write the settings document. The Settings tab edits the same file through the
 * Dispatcher route, and the save_repo_rule tool writes it when the user gives a standing
 * instruction in chat. No rule matching means the default: `{root}/{owner}/{repo}`, and the
 * repository folder is its own workspace.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, normalize } from 'node:path'
import { randomUUID } from 'node:crypto'

export const REPO_RE = /^([a-z\d][a-z\d-]{0,38})\/([a-z\d_.-]{1,100})$/i
export const WORKSPACE_MODES = ['repo', 'shared']
export const DEFAULT_RULE = Object.freeze({ id: 'default', match: '*', path: '{root}/{owner}/{repo}', workspace: 'repo' })
const MATCH_RE = /^(\*|[a-z\d*][a-z\d*-]{0,38}(\/[a-z\d_.*-]{1,100})?)$/i

/** Validate and normalize one rule; throws with a user-facing message. */
export function checkRule(input) {
  const match = String(input?.match ?? '').trim().toLowerCase()
  const path = String(input?.path ?? '').trim()
  const workspace = input?.workspace ?? 'repo'
  if (!MATCH_RE.test(match)) throw new Error('match must be an owner ("payshield"), owner/repo, or a pattern with * ("payshield/*").')
  if (!path.includes('{repo}')) throw new Error('path must contain {repo}, for example /workspace/{owner}/{repo}.')
  if (!path.startsWith('{root}') && !path.startsWith('~/') && !isAbsolute(path)) throw new Error('path must be absolute, or start with {root} or ~/.')
  if (/(^|\/)\.\.(\/|$)/.test(path)) throw new Error('path must not contain "..".')
  if (!WORKSPACE_MODES.includes(workspace)) throw new Error('workspace must be "repo" (the repository folder) or "shared" (the folder that holds it).')
  return { id: typeof input?.id === 'string' && input.id !== '' ? input.id : randomUUID(), match, path, workspace, ...(input?.note ? { note: String(input.note).slice(0, 200) } : {}) }
}

const glob = pattern => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 'i')

/** How specific a match is: exact repo > repo pattern > owner > owner pattern > anything. */
function specificity(match) {
  if (match === '*') return 0
  const [owner, repo] = match.split('/')
  const exact = s => !s.includes('*')
  if (repo === undefined) return exact(owner) ? 2 : 1
  return exact(owner) && exact(repo) ? 4 : 3
}

export function ruleFor(repo, rules) {
  const [owner, name] = repo.toLowerCase().split('/')
  const hits = rules.filter(rule => {
    const [o, r] = rule.match.split('/')
    if (rule.match === '*') return true
    return glob(o).test(owner) && (r === undefined || glob(r).test(name))
  })
  // Later rules win ties, so a rule saved from chat overrides an older one of the same shape.
  return hits.reduce((best, rule) => (best === undefined || specificity(rule.match) >= specificity(best.match) ? rule : best), undefined) ?? DEFAULT_RULE
}

const expand = (template, vars) => normalize(template
  .replace(/^~(?=\/)/, homedir())
  .replace(/\{(root|owner|repo)\}/g, (_, key) => vars[key]))

/**
 * Where a repository goes, by the matching rule and any explicit overrides from chat.
 * @returns clone path, workspace path, and what already exists on disk.
 */
export function planRepo(repo, { rules, root, path, workspace }) {
  const parsed = REPO_RE.exec(repo ?? '')
  if (parsed === null) throw new Error('repo must look like OWNER/REPO.')
  const [, owner, rawName] = parsed
  const name = rawName.replace(/\.git$/i, '')
  const rule = ruleFor(`${owner}/${name}`, rules)
  const vars = { root, owner, repo: name }
  const clonePath = path !== undefined ? expand(path, vars) : expand(rule.path, vars)
  if (!isAbsolute(clonePath)) throw new Error('The clone path must be absolute.')
  let workspacePath
  if (workspace === undefined || workspace === 'repo' || workspace === 'shared') {
    const mode = workspace ?? rule.workspace
    workspacePath = mode === 'shared' ? dirname(clonePath) : clonePath
  } else workspacePath = expand(workspace, vars)
  if (clonePath !== workspacePath && !clonePath.startsWith(`${workspacePath}/`)) {
    throw new Error('The workspace folder must be the clone folder or a folder that contains it.')
  }
  return {
    repo: `${owner}/${name}`,
    clone_path: clonePath,
    cloned: isDir(join(clonePath, '.git')),
    exists: existsSync(clonePath),
    workspace_path: workspacePath,
    workspace_mode: workspacePath === clonePath ? 'repo' : 'shared',
    rule: rule.id === DEFAULT_RULE.id ? 'default' : { id: rule.id, match: rule.match },
  }
}

function isDir(path) {
  try { return statSync(path).isDirectory() } catch { return false }
}

/** File-backed rule store. Writes are atomic; a missing or unreadable file means no rules. */
export function createRuleStore(file = join(homedir(), '.dsh', 'dispatcher', 'repo-rules.json')) {
  const listeners = new Set()
  function list() {
    try {
      const data = JSON.parse(readFileSync(file, 'utf8'))
      return Array.isArray(data?.rules) ? data.rules.flatMap(rule => { try { return [checkRule(rule)] } catch { return [] } }) : []
    } catch { return [] }
  }
  function write(rules) {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    const tmp = `${file}.${randomUUID()}`
    writeFileSync(tmp, `${JSON.stringify({ version: 1, rules }, null, 2)}\n`, { mode: 0o600 })
    renameSync(tmp, file)
    for (const fn of listeners) fn(rules)
    return rules
  }
  return {
    file,
    list,
    /** Add a rule, or replace the one with the same id or the same match. */
    upsert(input) {
      const rule = checkRule(input)
      const rules = list().filter(r => r.id !== rule.id && r.match !== rule.match)
      write([...rules, rule])
      return rule
    },
    remove(id) {
      const rules = list()
      const next = rules.filter(r => r.id !== id)
      if (next.length === rules.length) return false
      write(next)
      return true
    },
    replaceAll(inputs) {
      const rules = inputs.map(checkRule)
      const seen = new Set()
      for (const rule of rules) {
        if (seen.has(rule.match)) throw new Error(`Two rules match "${rule.match}". Keep one.`)
        seen.add(rule.match)
      }
      return write(rules)
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
  }
}
