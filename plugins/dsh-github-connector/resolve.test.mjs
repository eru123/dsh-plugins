import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveProfile } from './run.mjs';

// Profiles and access are synthetic: probe() stands in for `git ls-remote`, so no network is used.
const pat = (id, login) => ({ id, method: 'pat', ...(login ? { login } : {}) });
const ssh = id => ({ id, method: 'ssh' });
const profiles = [pat('personal', 'eru123'), pat('work', 'jericho-ps'), ssh('deploy')];
const opts = (extra = {}) => ({ profiles, envFor: () => ({}), probe: () => assert.fail('probe should not run'), isPublic: () => false, ...extra });

test('a profile whose login is the owner wins without probing', () => {
  assert.deepEqual(resolveProfile('Eru123/prui', opts()), { repo: 'Eru123/prui', profile: 'personal', reason: 'login-matches-owner', candidates: [] });
  assert.equal(resolveProfile('deploy/infra', opts()).reason, 'name-matches-owner');
});

test('an org repo picks the only profile that can read it', () => {
  // The probe sees each profile's method; only the PAT profile can read this repo.
  const probe = (repo, method) => method === 'pat' && repo === 'payshield/api';
  const result = resolveProfile('payshield/api', { profiles: [pat('work', 'jericho-ps'), ssh('deploy')], probe, isPublic: () => false, envFor: () => ({}) });
  assert.equal(result.profile, 'work');
  assert.equal(result.reason, 'only-profile-with-access');
});

test('ambiguity asks with only the relevant choices', () => {
  const both = resolveProfile('payshield/api', opts({ profiles: [pat('a', 'x'), pat('b', 'y')], probe: () => true }));
  assert.equal(both.profile, null); assert.equal(both.reason, 'many-with-access');
  assert.deepEqual(both.candidates.map(c => c.name), ['a', 'b']);
  const none = resolveProfile('payshield/api', opts({ probe: () => false }));
  assert.equal(none.reason, 'no-profile-with-access'); assert.equal(none.candidates.length, 3);
  assert.equal(resolveProfile('acme/x', opts({ profiles: [] })).reason, 'no-profiles');
});

test('public repositories ask unless the session already chose a profile', () => {
  const pub = resolveProfile('facebook/react', opts({ isPublic: () => true }));
  assert.equal(pub.reason, 'public-repository'); assert.equal(pub.profile, null);
  assert.equal(resolveProfile('facebook/react', opts({ isPublic: () => true, current: 'work' })).profile, 'work');
});

test('owner name shared by two profiles defers to the session selection', () => {
  const twins = [pat('eru123', 'someone'), pat('other', 'eru123')];
  assert.equal(resolveProfile('eru123/prui', opts({ profiles: twins })).reason, 'many-match-owner');
  assert.equal(resolveProfile('eru123/prui', opts({ profiles: twins, current: 'other' })).profile, 'other');
});

test('malformed repositories are refused', () => {
  for (const repo of ['', 'owner', 'https://github.com/a/b', 'a/b/c']) assert.throws(() => resolveProfile(repo, opts()));
});
