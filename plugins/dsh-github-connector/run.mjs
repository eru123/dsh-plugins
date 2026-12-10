import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listProfiles, profileEnv } from './auth.mjs';
import { selected } from './selection.mjs';

const usage = 'Use git ls-remote OWNER/REPO, git clone OWNER/REPO [DIRECTORY], git fetch OWNER/REPO, git push OWNER/REPO BRANCH, or gh whoami.';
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
  const name = selected(process.env.DSH_SESSION_ID, process.env.DSH_GITHUB_NAMESPACE);
  const profile = name && listProfiles().find(p => p.id === name);
  if (!profile) throw new Error('Select an existing GitHub profile in this DSH session first.');
  const p = plan(process.argv.slice(2), profile.method);
  const env = profileEnv(name, p.tool);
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
