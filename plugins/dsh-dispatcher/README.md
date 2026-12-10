# @local/dsh-dispatcher

A **Dispatcher** is a dedicated, permanent chat session. It plans with you and routes each task to
the right place: an **existing** session with reusable context, a **new** session you will keep
working in, or a **ghost** session. A ghost runs like a sub-agent: it runs, reports back, is disposed,
and never appears in the session list.

## What you get

| Surface | Behaviour |
|---|---|
| Sidebar | A **Dispatcher** row directly below *Automation tasks*. Clicking opens the Dispatcher conversation (created on first use). |
| Settings, Dispatcher tab | Planning model, a model per task mode (smart, fast, instant, coding, writing, analysis, research, review), *Open Dispatcher*, *Clear / start fresh*. |
| Dispatcher chat | Converses and plans; dispatches through `list_sessions`, `read_session`, `dispatch_task`. When it names a session, it writes that session's ready-made mention, so the reply shows an interactive chip. |
| Light tasks | Cloning or fetching a repository, making a folder, and reading status or a README happen in the Dispatcher itself. Project edits, builds and tests still go to a session. |
| Settings, repository rules | Where each GitHub repository is cloned, and the workspace its sessions join. Rules can also be saved from chat. |
| Ghost tasks | Run as subagent children of the Dispatcher (`delivery: 'parent'`); the result arrives in the Dispatcher chat as a settlement notice; the child is disposed afterwards. It is hidden from the sidebar (`origin: 'subagent'`). |

Routing heuristics live in the preset persona (`cordis.patch.yml`). Model routing has three levels.
An explicit `provider` and `model` in the chat beats the configured `mode`. The mode beats the
receiving session's default. The persona tells the model to follow explicit user instructions over
both.

## Completion updates

When an existing or new session finishes its dispatched turn, the Dispatcher conversation wakes and
gives you an update. The notice names the task and the target session (title and ID). It also carries
the target's mention, so the update names the session with a `#` chip, not a quoted title. It quotes a
bounded excerpt from the last assistant reply. A turn that ends does not guarantee success: the
update can report partial work or a blocker. Later conversation in that target does not generate
more updates. Dispatch another task to it to subscribe again.

Each subscription tracks one prompt by its request ID. It is consumed once its notice is queued. A
busy target's earlier turn cannot complete the subscription. Each notice quotes at most 2,000
characters from the target's reply. Open the target thread for the full text. If the Dispatcher is no
longer live, the Host tries to resume it. A failed delivery is logged. It is retained until that
Dispatcher agent is created again.

Subscriptions live in Host memory. Restarting the Host or unloading the Dispatcher bundle drops
pending notices. Ghost tasks use the built-in subagent settlement notice. They do not subscribe a
second time.

## Repositories and workspaces

Ask for work on a repository, for example: "Clone eru123/prui and start a session to refactor the button". The Dispatcher then:

1. Calls `plan_repo`. It returns the clone folder and the workspace from your rules. It also says whether the repository is already cloned.
2. Runs the GitHub runner's `resolve`. A profile whose login matches the owner is used without asking. Otherwise the only profile that can read the repository is used. When that's still unclear, it asks you with `ask_user_question`.
3. Clones with `--profile`, or reuses an existing clone.
4. Calls `dispatch_task` with `repo`. The new session starts in the clone and joins the workspace. The workspace is created on first use and reused after.
5. Runs `assign` so the new session fetches and pushes with the same profile.

Rules are matched by owner (`payshield`), `OWNER/REPO`, or a pattern with `*` (`payshield/*`, `eru123/dsh-*`). The most specific match wins. Each rule sets a clone folder template (`{root}`, `{owner}`, `{repo}`, `~/`) and a workspace mode:

| Mode | Workspace | Session starts in |
| --- | --- | --- |
| Each repository (default) | The clone folder | The clone folder |
| Shared folder | The folder that holds the clone, for example `/workspace/payshield` | The clone folder, filed under the shared workspace |

Without a matching rule, a repository goes to `{root}/{owner}/{repo}` and is its own workspace. `{root}` is the default working directory. Instructions in the chat beat rules for that task. A standing instruction becomes a rule after one confirming question (`save_repo_rule`).

Rules live in `~/.dsh/dispatcher/repo-rules.json`, because the Host cannot write the settings document. The Settings tab edits the same file through the `/api/local.dispatcher-rules` route.

## Mentions in briefs

A `#` mention inside a brief makes the receiving session load a snapshot of that session. The Host
fails the receiving step on a mention of the receiver itself, an unknown or malformed mention, or
more than 3 sessions. So `dispatch_task` sends each such mention as its plain label. It lists them
under `brief_changes` in the tool result. A `$` skill link (`[name](…/SKILL.md)`) passes through
unchanged, and the persona asks the Dispatcher to keep it when the task needs that skill.

## Files

- `index.js`: Host. The `ctx.dispatcher` service: settings schema, archive guard, planning-model sync, repository rules and their route. It is a default-exported `Service`.
- `rules.js`: repository rule matching, clone and workspace planning, and the rule file store.
- `relay.js` tracks accepted prompts and delivers their closing notices to the originating Dispatcher.
- `tools.js`: Host. The model-facing tools (`list_sessions`, `read_session`, `dispatch_task`, `plan_repo`, `save_repo_rule`, `remove_repo_rule`), mounted inside the `dispatcher` preset.
- `client.js`: Browser. Sidebar row, redirect panel, Settings tab. Hand-authored Client Modules format.
- `cordis.patch.yml`: inserts the `dispatcher` Host row and the `preset-dispatcher` declaration. The preset is a copy of the shipped `standard` roster with the persona and tools.
- `node_modules`: a symlink to the DSH installation's `node_modules`. Host-side `@deepseek-ai/*` imports resolve to the **same** package instances. This is required: a second copy would break service identity.

## How the pieces fit

- **Session pointer**: the browser writes `currentSessionId` into the `dispatcher` settings namespace when it creates or rotates the session. The Host reads it live.
- **Non-deletable**: DSH has no session delete. The Host also refuses *archiving* of the current Dispatcher session. It does so through the `workspace/session-activity` waterfall.
- **Clear / start fresh**: sessions are append-only. "Clear" mints a fresh Dispatcher session and
  repoints `currentSessionId` **first**. That releases the archive guard. It then archives the old
  conversation and opens the new one.
- **Planning model**: applied to the Dispatcher agent on `agent/created` and whenever the settings
  document changes. It uses `agent.model.select()` and deliberately not `session.selectModel`, because
  the latter would also rewrite the deployment default for every new session.
- **Ghost gap (known)**: ghost children are hidden from the sidebar. Their JSONL logs persist on disk
  because DSH persistence has no delete. They also appear in the Dispatcher session's subagent lineage
  menu. They are invisible in normal use, but the footprint is not zero.

## Reinstall / upgrade

Settings persist in the profile patch under the `dispatcher` namespace. If the DSH installation
moves, re-point the `node_modules` symlink.

**Two core patches.** Both are idempotent and keep `.orig` backups. **A DSH upgrade overwrites
them**, so re-run both and then refresh the page:

    node plugins/dsh-dispatcher/patch-sidebar-fixed-row.mjs
    node plugins/dsh-dispatcher/patch-sidebar-hidden-sessions.mjs

- `patch-sidebar-fixed-row.mjs`: the sidebar hard-codes a single fixed panel row (`plugins`). Every
  other row can be unpinned into the More menu. The patch widens the fixed set to `plugins`,
  `dispatcher`, `schedules` (Automation tasks), and `dsh-files` (Files), so those rows are permanent buttons
  with no unpin control. The set is the `FIXED` constant at the top of the script: edit it and re-run
  to change it, and an older patched set is widened in place. Unpatched, the rows still work but can
  be unpinned. Pin choices are in memory only, so there is no saved unpin state to reset.
- `patch-sidebar-hidden-sessions.mjs`: the workspace list has no "hidden" flag for ordinary sessions.
  Only subagent children, blank-not-current sessions and archived sessions are hidden. The patch adds
  a generic registry, `globalThis.__dshHiddenSessions`. The list's visibility filter consults it, and
  a workspace group whose every session is in it is dropped. The Dispatcher registers its own
  conversation there, so only the launcher shows. A dispatched task in the same workspace renders the
  group again. Unpatched, the conversation appears in the list like any other session.


## Test

From the repo root, run `node plugins/dsh-dispatcher/smoke-test.mjs` to exercise the relay with a mocked Host. To check the chat experience manually:

1. Hard-refresh the Web GUI. Sidebar: **Dispatcher** below *Automation tasks*.
2. Click it. The Dispatcher session is created and opened (title "Dispatcher").
3. Ask it to plan something and dispatch: e.g. *"Plan a login rate limiter for /apps/sphere and run a quick ghost review of the auth module first."*
   For a persistent target, ask it to open a new session and list a project's test commands. Check that the Dispatcher first names the session, then summarizes the result without another prompt. Open the target for the full reply.
4. Open Settings, then the Dispatcher tab. Map **smart** and **fast** to models, set a planning model,
   and Save. Dispatch again and watch the receiving session's model.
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
