# @local/dsh-dispatcher

A **Dispatcher**: a dedicated, permanent chat session that plans with you and routes each task to
the right place — an **existing** session with reusable context, a **new** session you'll keep
working in, or a **ghost** session (sub-agent style: runs, reports back, disposed, never listed).

## What you get

| Surface | Behaviour |
|---|---|
| Sidebar | A **Dispatcher** row directly below *Automation tasks*. Clicking opens the Dispatcher conversation (created on first use). |
| Settings → Dispatcher | Planning model, task-mode → model routes (smart / fast / instant / coding / writing / analysis / research / review), *Open Dispatcher*, *Clear / start fresh*. |
| Dispatcher chat | Converses and plans; dispatches through `list_sessions`, `read_session`, `dispatch_task`. |
| Ghost tasks | Run as subagent children of the Dispatcher (`delivery: 'parent'`); the result arrives in the Dispatcher chat as a settlement notice; the child is disposed afterwards. It is hidden from the sidebar (`origin: 'subagent'`). |

Routing heuristics live in the preset persona (`cordis.patch.yml`). Model routing: an explicit
`provider`+`model` in the chat beats the configured `mode`, which beats the receiving session's
default — the persona instructs the model to follow explicit user instructions over both.

## Completion updates

When an existing or new session finishes its dispatched turn, the originating Dispatcher conversation wakes and gives you an update. The notice identifies the task and the target session (title and ID), and quotes a bounded excerpt from the last assistant reply. A turn ending does not guarantee success: the update can report partial work or a blocker. Later conversation in that target does not generate more updates unless you dispatch another task to it.

Each subscription tracks one prompt by its request ID and is consumed once its notice is queued. A busy target's earlier turn cannot complete the subscription. Each notice quotes at most 2,000 characters from the target's reply; open the target thread for the full text. If the Dispatcher is no longer live, the Host tries to resume it. A failed delivery is logged and retained for the next time that Dispatcher agent is created.

Subscriptions are held in Host memory. Restarting the Host or unloading the Dispatcher bundle drops pending notices. Ghost tasks use the built-in subagent settlement notice instead; they do not subscribe a second time.

## Files

- `index.js`   – Host: `ctx.dispatcher` service (settings schema, archive guard, planning-model sync). Default-exported `Service`.
- `relay.js` tracks accepted prompts and delivers their closing notices to the originating Dispatcher.
- `tools.js`   – Host: the three model-facing tools. Mounted inside the `dispatcher` preset.
- `client.js`  – Browser: sidebar row, redirect panel, Settings tab. Hand-authored Client Modules format.
- `cordis.patch.yml` – inserts the `dispatcher` Host row and the `preset-dispatcher` declaration (a copy of the shipped `standard` roster + persona + tools).
- `node_modules` – symlink to the DSH installation's `node_modules` so Host-side `@deepseek-ai/*` imports resolve to the **same** package instances (required; a second copy would break service identity).

## How the pieces fit

- **Session pointer**: the browser writes `currentSessionId` into the `dispatcher` settings namespace when it creates or rotates the session. The Host reads it live.
- **Non-deletable**: DSH has no session delete; the Host also refuses *archiving* the current Dispatcher session via the `workspace/session-activity` waterfall.
- **Clear / start fresh**: sessions are append-only, so "clear" mints a fresh Dispatcher session, repoints `currentSessionId` **first** (which releases the archive guard), archives the old conversation, and opens the new one.
- **Planning model**: applied to the Dispatcher agent on `agent/created` and whenever the settings document changes, via `agent.model.select()` — deliberately not `session.selectModel`, which would also rewrite the deployment default for every new session.
- **Ghost gap (known)**: ghost children are hidden from the sidebar but their JSONL logs persist on disk (DSH persistence has no delete) and they appear in the Dispatcher session's subagent lineage menu. Invisible in normal use; not zero-footprint.

## Reinstall / upgrade

Settings persist in the profile patch under the `dispatcher` namespace. If the DSH installation
moves, re-point the `node_modules` symlink.

**Two core patches** (both idempotent, with `.orig` backups; **a DSH upgrade overwrites them** —
re-run both, then refresh the page):

    node plugins/dsh-dispatcher/patch-sidebar-fixed-row.mjs
    node plugins/dsh-dispatcher/patch-sidebar-hidden-sessions.mjs

- `patch-sidebar-fixed-row.mjs` — the sidebar hard-codes a single fixed panel row (`plugins`); every
  other row can be unpinned into the More menu. Widened to a set that includes `dispatcher`, so the
  launcher is a standard, permanent button. Unpatched, the row still works but can be unpinned.
- `patch-sidebar-hidden-sessions.mjs` — the workspace list has no "hidden" flag for ordinary sessions
  (only subagent children, blank-not-current and archived are hidden). Adds a generic registry,
  `globalThis.__dshHiddenSessions`, that the list's visibility filter consults, and drops a workspace
  group whose every session is hidden this way. The Dispatcher registers its own conversation there so
  only the launcher shows; a dispatched task landing in the same workspace renders the group again.
  Unpatched, the conversation simply appears in the list like any other session.


## Test

From the repo root, run `node plugins/dsh-dispatcher/smoke-test.mjs` to exercise the relay with a mocked Host. To check the chat experience manually:

1. Hard-refresh the Web GUI. Sidebar: **Dispatcher** below *Automation tasks*.
2. Click it → the Dispatcher session is created and opened (title "Dispatcher").
3. Ask it to plan something and dispatch: e.g. *"Plan a login rate limiter for /apps/sphere and run a quick ghost review of the auth module first."*
   For a persistent target, ask it to open a new session and list a project's test commands. Check that the Dispatcher first names the session, then summarizes the result without another prompt. Open the target for the full reply.
4. Settings → Dispatcher: map **smart** and **fast** to models, set a planning model, Save. Dispatch again and watch the receiving session's model.
5. *Clear / start fresh*: the old conversation is archived, a fresh Dispatcher opens.

## Troubleshooting

- **Preset shows as broken / seat falls back to Standard mode.** Check the roster diagnostic:
  `tool-dispatch (...): runner.execute.call is not a function` means `ctx.effect` was called with
  the label first. Cordis's signature is `ctx.effect(execute, label?)`.
- **`set_bundle` reports `restart-required` (`unmanaged-plugin`).** A live Dispatcher agent composes
  the preset's child plugins outside the plugin list, so the bundle cannot be toggled while that
  agent is resident. Release the session (close the GUI tab or wait for eviction) and retry the toggle.
- **Composer inert with "Choose a workspace to start".** The hero only activates for a session that
  belongs to a workspace. The plugin registers the default working directory as a workspace and
  rotates a blank session that sits outside it; a blank session in another directory is rotated too.
