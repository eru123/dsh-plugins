# @local/dsh-skill-mention

`$` skill mentions for the DSH Web composer.

- Type `$` in the composer -> popup listing every user-invocable skill (project + global).
- Pick one -> atomic chip rendered as `$name` (marker `$`).
- On send, the chip serializes to `[name](/abs/path/SKILL.md)` for the model.
- A hand-typed `$name` is only highlighted and ships verbatim: no popup pick, no reformatting.
- Sent `[name](.../SKILL.md)` links render back as `$name` chips; clicking opens SKILL.md in the sidebar.

## Files

- `client.js` - browser half (hand-authored Client Modules lazy-CJS format; no build step)
- `index.js` - host half (no-op)
- `cordis.patch.yml` - inserts the root-level row
- core patch: **required**, and shared with `dsh-session-mention`. See `core-patches/input-triggers.mjs` at the repo root.

## Core patch (why it exists)

The shipped input-trigger pipeline only knows `/` and `@` as trigger chars. `core-patches/input-triggers.mjs`
surgically patches two built bundles in the DSH install so `$` is a third trigger:

- `dsh-client-ui-input-trigger/lib/client.js` - detector scans for `$` (same boundary rules as `/`;
  `$$` carved out; `$` stays live in the claimed tier like `@`); `TriggerChar` type widened.
- `dsh-client-ui-conversation/lib/client.js` - `$name` draft decoration + openable; chip marker
  derives from the ref's trigger char instead of a hardcoded `@`.

**A DSH upgrade overwrites these bundles.** Re-apply after upgrading:

    node core-patches/input-triggers.mjs

then hard-refresh the Web GUI. Unpatched, `$` simply does not trigger; nothing else breaks.

## Test

1. Hard-refresh http://127.0.0.1:3079
2. Type `$` in the composer -> "Skills" menu; `$gi` filters to `git`.
3. Enter/click -> `$git` chip. Send -> the model receives `[git](/root/.dsh/apps/skills/git/SKILL.md)`.
4. Hand-type `$git ` -> highlighted only, sent verbatim.
