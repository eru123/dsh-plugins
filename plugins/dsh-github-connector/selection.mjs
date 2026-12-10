import { homedir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, lstatSync, readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';

// Only the profile label is stored here. Session IDs never become path components.
function filename(session, namespace, create) {
  if (!session) throw new Error('Open a DSH session first.');
  const base = join(homedir(), '.dsh');
  const dir = join(base, 'github-selections');
  if (create) mkdirSync(base, { recursive: true, mode: 0o700 });
  for (const path of [base, dir]) {
    if (create && path === dir) mkdirSync(dir, { recursive: true, mode: 0o700 });
    const st = lstatSync(path);
    if (!st.isDirectory() || st.uid !== process.getuid() || (st.mode & (path === dir ? 0o077 : 0o022))) throw new Error('Check permissions on the DSH session selection directory.');
  }
  return join(dir, createHash('sha256').update(JSON.stringify([namespace, session])).digest('hex'));
}
export function selected(session, namespace) {
  try { return readFileSync(filename(session, namespace, false), 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}
export function select(session, namespace, name) {
  const path = filename(session, namespace, true);
  if (name === null) {
    try { unlinkSync(path); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  } else {
    const tmp = `${path}.${randomUUID()}`;
    writeFileSync(tmp, name, {mode: 0o600, flag: 'wx'});
    renameSync(tmp, path);
  }
}
