# @local/dsh-session-mention

Reference a chat session from the composer with `#`, the way `$` references a skill.

| Surface | Behaviour |
|---|---|
| Composer | Type `#` → menu of your other sessions (title, folder, activity, running state). Self, blank, subagent and archived sessions are excluded. Pick → atomic `#Title` chip. Clicking the chip opens that session. |
| On send | The chip serializes to the canonical `@[title](dsh-session:<id>)` mention. The Host (`dsh-session-reference`) validates it and injects a bounded, read-only snapshot of that session as model context — so the Dispatcher (or any agent) can read the referenced conversation before deciding what to do. A hand-typed `#title` is never rewritten. |
| Transcript | The mention renders as an interactive `#Title` chip: hover for a card (folder, activity, running/idle); click opens the session. This also upgrades `@`-picked session mentions, which share the wire form. |

This is what makes the Dispatcher's "existing session" routing practical: reference a session with `#`
and the Dispatcher sees its context without opening it.

## Files

- `client.js` — browser half (hand-authored Client Modules format): the `#` trigger source, the sent-text rule and chip, the hover card.
- `index.js` — host half (no-op).
- `cordis.patch.yml` — inserts the root-level row.
- `node_modules` — symlink to the installation's `node_modules` (see the repo README).

## Core patch (required)

`#` must be an input-trigger character. The shared, idempotent script at the repo root covers
`/`, `@`, `$` and `#`, with `.orig` backups:

    node core-patches/input-triggers.mjs

Re-run it after a DSH upgrade, then refresh the page. Unpatched, `#` simply does not trigger.

## Mention codec

Mirrors `dsh-session-reference/uri.ts`: the id is `base64url(JSON.stringify(id))`; labels escape
`\` and `]`. The serialized mention is byte-identical to the Host's `formatSessionReferenceMention`.

## Test

1. Refresh. In any session type `#` → the Sessions menu; `#fix` filters by title.
2. Pick one → `#Title` chip. Send → the model receives the session snapshot; the transcript shows the chip.
3. Hover the transcript chip → card. Click it (or the composer chip) → that session opens.
4. In the Dispatcher: *"Read #<session> and dispatch a follow-up there"* — the Dispatcher can see the referenced context and route with `target="existing"`.
