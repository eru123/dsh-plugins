// Run: node --test plugins/dsh-dispatcher/rules.test.mjs
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { checkRule, createRuleStore, planRepo, ruleFor } from './rules.js'

const temp = t => { const dir = mkdtempSync(join(tmpdir(), 'dsh-rules-')); t.after(() => rmSync(dir, { recursive: true, force: true })); return dir }

test('default: {root}/{owner}/{repo}, and the repository folder is its own workspace', t => {
  const root = temp(t)
  const plan = planRepo('eru123/prui', { rules: [], root })
  assert.equal(plan.clone_path, join(root, 'eru123/prui'))
  assert.equal(plan.workspace_path, plan.clone_path)
  assert.equal(plan.workspace_mode, 'repo'); assert.equal(plan.rule, 'default')
  assert.equal(plan.cloned, false)
  mkdirSync(join(plan.clone_path, '.git'), { recursive: true })
  assert.equal(planRepo('eru123/prui.git', { rules: [], root }).cloned, true)
})

test('an org rule shares one workspace and clones each repository inside it', t => {
  const root = temp(t)
  const rules = [checkRule({ match: 'payshield', path: `${root}/workspace/payshield/{repo}`, workspace: 'shared' })]
  const plan = planRepo('Payshield/api', { rules, root })
  assert.equal(plan.clone_path, `${root}/workspace/payshield/api`)
  assert.equal(plan.workspace_path, `${root}/workspace/payshield`)
  assert.equal(plan.workspace_mode, 'shared')
  assert.equal(planRepo('eru123/prui', { rules, root }).rule, 'default')
})

test('the most specific rule wins and chat overrides beat rules', t => {
  const root = temp(t)
  const rules = ['*', 'pay*', 'payshield', 'payshield/web-*', 'payshield/web-admin']
    .map((match, i) => checkRule({ id: `r${i}`, match, path: `{root}/${i}/{repo}` }))
  assert.equal(ruleFor('payshield/web-admin', rules).id, 'r4')
  assert.equal(ruleFor('payshield/web-shop', rules).id, 'r3')
  assert.equal(ruleFor('payshield/api', rules).id, 'r2')
  assert.equal(ruleFor('paypal/sdk', rules).id, 'r1')
  assert.equal(ruleFor('acme/x', rules).id, 'r0')
  const override = planRepo('payshield/api', { rules, root, path: '/tmp/scratch/{repo}', workspace: '/tmp/scratch' })
  assert.equal(override.clone_path, '/tmp/scratch/api'); assert.equal(override.workspace_path, '/tmp/scratch')
  assert.throws(() => planRepo('payshield/api', { rules, root, workspace: '/elsewhere' }), /contains it/)
})

test('rules are validated', () => {
  for (const rule of [{ match: '', path: '/x/{repo}' }, { match: 'a/b/c', path: '/x/{repo}' }, { match: 'a', path: '/x' },
    { match: 'a', path: 'relative/{repo}' }, { match: 'a', path: '/x/../{repo}' }, { match: 'a', path: '/x/{repo}', workspace: 'org' }]) {
    assert.throws(() => checkRule(rule))
  }
  assert.throws(() => planRepo('not a repo', { rules: [], root: '/r' }))
})

test('the store keeps one rule per match and survives a bad file', t => {
  const store = createRuleStore(join(temp(t), 'nested', 'repo-rules.json'))
  assert.deepEqual(store.list(), [])
  const first = store.upsert({ match: 'payshield', path: '/w/payshield/{repo}', workspace: 'shared' })
  store.upsert({ match: 'payshield', path: '/w2/{repo}' })
  assert.deepEqual(store.list().map(r => r.path), ['/w2/{repo}'])
  assert.equal(store.remove(first.id), false)
  assert.equal(store.remove(store.list()[0].id), true)
  assert.throws(() => store.replaceAll([{ match: 'a', path: '/a/{repo}' }, { match: 'a', path: '/b/{repo}' }]), /Two rules/)
})
