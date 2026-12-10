import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listProfiles, profileEnv } from './auth.mjs';
import { selected, select } from './selection.mjs';

const usage = 'Use [--profile NAME] git ls-remote OWNER/REPO, git clone OWNER/REPO [DIRECTORY], git fetch OWNER/REPO, git push OWNER/REPO BRANCH, gh whoami, or: profiles, resolve OWNER/REPO, assign SESSION_ID NAME.';
const repoPattern = /^([a-z\d][a-z\d-]{0,38})\/([a-z\d_.-]{1,100})$/i;
const sessionPattern = /^[\x21-\x7e]{1,200}$/;
const brief = p => ({ name: p.id, type: p.method, ...(p.login ? { login: p.login } : {}) });

/** Probe read access with one profile (or anonymously when env is a plain base). */
function reachable(repo, method, env) {
  const p = plan(['git', 'ls-remote', repo], method);
  const cwd = mkdtempSync(join(tmpdir(), 'dsh-github-probe-'));
  try {
    // plan() ends with ['ls-remote', '--', url]; ask only for HEAD and fail on an empty answer.
    const args = [...p.args.slice(0, -2), '--exit-code', '--', p.args.at(-1), 'HEAD'];
    const child = spawnSync('git', args, { env, cwd, stdio: 'ignore', timeout: 20000 });
    return child.status === 0;
  } finally { rmdirSync(cwd); }
}
const anonymousEnv = () => ({ PATH: '/usr/local/bin:/usr/bin:/bin', HOME: tmpdir(), LANG: 'C.UTF-8', GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '/bin/false', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_SSH_COMMAND: '/bin/false' });

/**
 * Pick the profile for a repository without asking when the answer is clear:
 * a profile whose login (or name) is the owner, else the only profile that can read it.
 * A public repository is readable by all, so only the session's own selection settles it.
 * @returns {{repo, profile: string|null, reason: string, candidates: object[]}}
 */
export function resolveProfile(repo, { profiles = listProfiles(), current = null, probe = reachable, isPublic, envFor = id => profileEnv(id, 'git') } = {}) {
  const match = repoPattern.exec(repo || '');
  if (!match) throw new Error(usage);
  const owner = match[1].toLowerCase();
  const pick = (p, reason) => ({ repo, profile: p.id, reason, candidates: [] });
  const ask = (list, reason) => ({ repo, profile: null, reason, candidates: list.map(brief) });
  if (profiles.length === 0) return ask([], 'no-profiles');
  const owned = profiles.filter(p => p.login?.toLowerCase() === owner || p.id === owner);
  if (owned.length === 1) return pick(owned[0], owned[0].login?.toLowerCase() === owner ? 'login-matches-owner' : 'name-matches-owner');
  const selectedProfile = profiles.find(p => p.id === current);
  if (owned.length > 1) return selectedProfile && owned.includes(selectedProfile) ? pick(selectedProfile, 'session-selection') : ask(owned, 'many-match-owner');
  if ((isPublic ?? (() => probe(repo, 'pat', anonymousEnv())))()) {
    return selectedProfile ? pick(selectedProfile, 'public-session-selection') : ask(profiles, 'public-repository');
  }
  const open = profiles.filter(p => { try { return probe(repo, p.method, envFor(p.id)); } catch { return false; } });
  if (open.length === 1) return pick(open[0], 'only-profile-with-access');
  if (open.length > 1) return selectedProfile && open.includes(selectedProfile) ? pick(selectedProfile, 'session-selection') : ask(open, 'many-with-access');
  return ask(profiles, 'no-profile-with-access');
}
export function plan(args, method) {
  const [tool, op, repo, extra] = args;
  if (tool === 'gh' && op === 'whoami' && args.length === 2) {
    if (method === 'ssh') throw new Error('SSH profiles support Git, not the GitHub API.');
    return {tool, args:['api', '--hostname', 'github.com', 'user', '--jq', '.login'], isolated:true};
  }
  if (tool !== 'git' || !/^[a-z\d][a-z\d-]{0,38}\/[a-z\d_.-]{1,100}$/i.test(repo || '') || ['', '.', '..'].includes(repo.split('/')[1].replace(/\.git$/, ''))) throw new Error(usage);
  const url = `${method === 'ssh' ? 'git@github.com:' : 'https://github.com/'}${repo.replace(/\.git$/, '')}.git`;
  const prefix = ['-c', 'core.hooksPath=/dev/null', '-c', 'http.followRedirects=false', '-c', 'fetch.recurseSubmodules=false', '-c', 'push.recurseSubmodules=no', '-c', 'protocol.allow=never', '-c', `protocol.${method === 'ssh' ? 'ssh' : 'https'}.allow=always`];
  const cmd = (...items) => ({tool, args:[...prefix,...items], isolated:['clone','ls-remote'].includes(op)});
  if (op === 'ls-remote' && args.length === 3) return cmd(op,'--',url);
  if (op === 'clone' && (args.length === 3 || (args.length === 4 && extra))) return cmd(op,'--template=', '--no-recurse-submodules','--',url,resolve(extra || repo.split('/')[1].replace(/\.git$/, '')));
  if (op === 'fetch' && args.length === 3) return cmd(op,'--no-recurse-submodules','--',url);
  if (op === 'push' && args.length === 4 && /^[a-z\d][a-z\d._/-]{0,180}$/i.test(extra) && !extra.includes('..') && !extra.includes('//') && !extra.endsWith('.lock')) return cmd(op,'--',url,`refs/heads/${extra}:refs/heads/${extra}`);
  throw new Error(usage);
}
function run() {
  let argv = process.argv.slice(2);
  const namespace = process.env.DSH_GITHUB_NAMESPACE;
  const current = () => { try { return selected(process.env.DSH_SESSION_ID, namespace); } catch { return null; } };
  if (argv[0] === 'profiles' && argv.length === 1) {
    console.log(JSON.stringify({ selected: current(), profiles: listProfiles().map(brief) }, null, 2));
    return 0;
  }
  if (argv[0] === 'resolve' && argv.length === 2) {
    console.log(JSON.stringify(resolveProfile(argv[1], { current: current() }), null, 2));
    return 0;
  }
  if (argv[0] === 'assign' && argv.length === 3) {
    // Lets the agent hand a session it created the profile it cloned with, for later fetch and push.
    if (!sessionPattern.test(argv[1])) throw new Error(usage);
    if (!listProfiles().some(p => p.id === argv[2])) throw new Error('No GitHub profile has that name. Run profiles to list them.');
    select(argv[1], namespace, argv[2]);
    console.log(`Session ${argv[1]} now uses GitHub profile ${argv[2]}.`);
    return 0;
  }
  let name, explicit = false;
  if (argv[0] === '--profile') {
    explicit = true;
    name = argv[1];
    argv = argv.slice(2);
  } else name = current();
  const profile = name && listProfiles().find(p => p.id === name);
  if (!profile) throw new Error(!explicit ? 'Select an existing GitHub profile in this DSH session first, or pass --profile NAME.' : 'No GitHub profile has that name. Run profiles to list them.');
  const p = plan(argv, profile.method);
  const env = profileEnv(name, p.tool);
  console.error(`Using GitHub profile ${name}.`);
  const cwd = p.isolated ? mkdtempSync(join(tmpdir(), 'dsh-github-run-')) : process.cwd();
  try {
    if (!p.isolated) {
      // Refuse includes, URL rewrites, helpers, filters and custom transports before using credentials.
      const config = spawnSync('git',['config','--local','--no-includes','--null','--name-only','--list'], {env, cwd, encoding:'utf8'});
      if (config.status !== 0) throw new Error('Run fetch or push inside a trusted Git repository.');
      const safe = /^(core\.(repositoryformatversion|filemode|bare|logallrefupdates|ignorecase|precomposeunicode)|remote\.[a-z0-9_-]+\.(url|fetch|pushurl)|branch\.[a-z0-9_./-]+\.(remote|merge)|user\.(name|email))$/i;
      if (config.stdout.split('\0').some(k => k && !safe.test(k))) throw new Error('This repository has custom Git settings. Use a fresh clone made with the connector.');
    }
    const child = spawnSync(p.tool, p.args, {env, cwd, stdio:'inherit'});
    if (child.error) throw new Error(`Could not start ${p.tool}. Check the host installation.`);
    return child.status ?? 1;
  } finally { if (p.isolated) rmdirSync(cwd); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = run(); } catch (e) { console.error(e.message); process.exitCode = 1; }
}
