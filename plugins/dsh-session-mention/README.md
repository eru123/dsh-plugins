# @local/dsh-session-mention

Reference a chat session from the composer with `#`, the way `$` references a skill.

| Surface | Behaviour |
|---|---|
| Composer | Type `#` to open a menu of your other sessions (title, folder, activity, running state). Self, blank, subagent and archived sessions are excluded. Pick one to get an atomic `#Title` chip. Click the chip to open that session. |
| On send | The chip serializes to the canonical `@[title](dsh-session:<id>)` mention. The Host (`dsh-session-reference`) validates it. It injects a bounded, read-only snapshot of that session as model context. So the Dispatcher (or any agent) can read the referenced conversation before it decides what to do. A hand-typed `#title` is never rewritten. |
| Transcript | The mention renders as an interactive `#Title` chip. Hover for a card (folder, activity, running or idle). Click to open the session. `@`-picked session mentions share the wire form, so they get the same chip. |
| Assistant replies | A model-authored mention (the Dispatcher names its target) renders as the same `#Title` chip. The markdown renderer emits a plain `a[href^="dsh-session:"]` with a globe icon and no click handler. The plugin restyles that anchor in place: it hides the globe and adds the `#` marker. It also removes the `@` the parser leaves just before the anchor, editing only that text node's last character. It attaches the hover card and the click by delegation on `document`. It keys on the href scheme, not on a class name, and never replaces React's node. |

This is what makes the Dispatcher's "existing session" routing practical: reference a session with `#`
and the Dispatcher sees its context without opening it.

## Files

- `client.js`: browser half (hand-authored Client Modules format). It holds the `#` trigger source, the sent-text rule and chip, and the hover card.
- `index.js`: host half (no-op).
- `cordis.patch.yml`: inserts the root-level row.
- `node_modules`: a symlink to the installation's `node_modules` (see the repo README).

## Core patch (required)

`#` must be an input-trigger character. The shared, idempotent script at the repo root covers
`/`, `@`, `$` and `#`, with `.orig` backups:

    node core-patches/input-triggers.mjs

Re-run it after a DSH upgrade, then refresh the page. Unpatched, `#` simply does not trigger.

## Mention codec

Mirrors `dsh-session-reference/uri.ts`: the id is `base64url(JSON.stringify(id))`; labels escape
`\` and `]`. The serialized mention is byte-identical to the Host's `formatSessionReferenceMention`.

## Test

1. Refresh. In any session, type `#` to open the Sessions menu. `#fix` filters by title.
2. Pick one to get a `#Title` chip. Send it. The model receives the session snapshot, and the transcript shows the chip.
3. Hover the transcript chip to see a card. Click it, or the composer chip, to open that session.
4. In the Dispatcher: *"Read #<session> and dispatch a follow-up there"*. The Dispatcher sees the referenced context and can route with `target="existing"`.
