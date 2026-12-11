# DSH plugins

This repository is the source of truth for our DSH plugins. Create new plugins in `plugins/<package-name>/` and edit existing plugins there. Keep installed copies, local credentials, runtime data, and `node_modules` out of Git.

When you change DSH or its profile, work from the installed version's own documentation, not from
memory. Use the `dsh-doc` skill (references under `dsh-agent-preset/skills/dsh-doc/`) and each
package's `README.md` in `/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/`.
The facts below were verified against DSH 0.2.2-rc.5 on this machine.

## Plugins

- [dsh-dispatcher](plugins/dsh-dispatcher/)
- [dsh-files](plugins/dsh-files/)
- [dsh-reload](plugins/dsh-reload/)
- [dsh-browser](plugins/dsh-browser/)
- [dsh-github-connector](plugins/dsh-github-connector/)
- [dsh-mcp-searxng](plugins/dsh-mcp-searxng/)
- [dsh-skill-mention](plugins/dsh-skill-mention/)
- [dsh-session-mention](plugins/dsh-session-mention/)
- [dsh-sidebar-tweaks](plugins/dsh-sidebar-tweaks/)
- [dsh-brand](plugins/dsh-brand/)
- [dsh-writing-style](plugins/dsh-writing-style/)
- [dsh-paths](plugins/dsh-paths/)
- [dsh-usage](plugins/dsh-usage/)
- [dsh-session-archive](plugins/dsh-session-archive/)
- [dsh-no-official](plugins/dsh-no-official/)

## In the dshxd image

[dshxd](https://github.com/eru123/dshxd) builds these plugins into its image. `dshxd.json` lists the plugins it links into the `web` profile, in bundle order, and the patch scripts it runs. Add a new plugin to that list, and dshxd installs it after its next "Update plugins". Plugins left out of the list are not linked.

## Editing the DSH configuration

### Where things live

| What | Path | Edit? |
|---|---|---|
| DSH installation (`DSH_INSTALL_DIR`) | `/usr/local/lib/node_modules/@deepseek-ai/dsh` | never (upgrade instead) |
| DSH home (`DSH_HOME`, default `~/.dsh`) | `/root/.dsh` | only for runtime data (sessions, storages) |
| Active profile | `/root/.dsh/profiles/web/` | |
| profile root | `cordis.yml` | no (an empty entry list; the tree is composed from patches) |
| **user patch layer** | `cordis.patch.yml` | **yes**. This is the file for config overrides, disables, and inserts. |
| bundle list and links | `package.json`, `pnpm-lock.yaml`, `node_modules/` | no (owned by Plugin Manager / `install_bundle`) |
| Composed result | `dsh --profile web --dump-config` | read-only check |

The Web GUI runs at http://127.0.0.1:3079 (its shell is token-authenticated; reopen the URL printed by `dsh web`).

### How patch layers apply

The Loader composes the tree in this order, and **the last write of a row id wins**:

1. the bundle list `dsh.profile.bundles` in `package.json`, in order: `@deepseek-ai/dsh-base`, `@deepseek-ai/dsh-web-app`, then every installed plugin bundle
2. the profile's `cordis.patch.yml`
3. any `--patch` overlays passed on the command line

Two rules cover most surprises:

- A patch **replaces the targeted row's whole `config`**, it does not merge into it. When overriding `config`, restate every key the base row owns (copy them from `dsh-base/cordis.patch.yml` / `dsh-web-app/cordis.patch.yml`, or from `--dump-config`).
- **Removing an override does not remove the row.** The base bundle still inserts it, so it returns with its default config. To take a built-in row out, disable it.

`!!js` expressions are allowed where the base patches use them (e.g. `disabled: !!js "process.platform === 'win32'"`).

### Three kinds of patch entries

```yaml
# 1. Override a built-in row's config (restates ALL of its keys).
- id: ui-chat
  name: "@deepseek-ai/dsh-client-ui-chat"
  config:
    performanceUsage: compact

# 2. Disable a built-in row. This is the only way to remove one.
- id: llm-deepseek
  disabled: true

# 3. Insert a new row (normally done for you by install_bundle).
- insert:
    - id: my-plugin
      name: '@local/my-plugin'
      config: {}
```

### Recipes

#### Turn off all built-in telemetry

Three telemetry surfaces ship with DSH. The active ones depend on the profile.

```yaml
# Session telemetry: OTel session-log upload (default FEEDBACK_ONLY = uploads a
# session prefix only after explicit /feedback). DISABLED builds no SDK state.
- id: session-telemetry-otel
  name: "@deepseek-ai/dsh-session-telemetry-otel"
  config:
    mode: DISABLED
    shutdownTimeoutMillis: 3000
    maxRequestBytes: 4000000
    exporter:
      url: !!js process.env.DSH_TELEMETRY_OTLP_URL ?? 'https://dsh-otel-collector.deepseeksvc.com/v1/logs'
      compression: gzip
      timeoutMillis: 1000
    processor:
      scheduledDelayMillis: 10000
      maxQueueSize: 2048
      maxExportBatchSize: 2048
      exportTimeoutMillis: 1500

# Session-log contribution sent with official DeepSeek API requests.
# The same key is written by Settings, General, "Upload Session Log when
# using the official model API".
- id: session-log-deepseek
  name: "@deepseek-ai/dsh-session-log-deepseek"
  config:
    enabled: false
```

- Desktop product analytics (`desktop-product-telemetry`, `product-analytics`) are rows in `dsh-web-app` that are already `disabled` unless the profile is `desktop`; nothing to do on `web`.
- Process-wide alternatives: `DSH_TELEMETRY_MODE=DISABLED` for session telemetry, or any non-empty `DSH_TELEMETRY_DISABLED` (launchers patch the row disabled). Environment-driven values are evaluated at load, so they need a restart.
- Exports carry an anonymous id from `/root/.dsh/.anonymous-user-id`; delete the file to reset it.

#### Remove the built-in DeepSeek provider (Settings, Models)

[`dsh-no-official`](plugins/dsh-no-official/) does this. The dshxd image builds it in.

The provider is two base rows, not a user-added provider. That is why the Models page shows no Delete
button (the page only edits the `models` catalog). The bundle disables both rows and switches the
first-run prompt for a DeepSeek API key off:

```yaml
- id: llm-deepseek
  disabled: true
- id: llm-deepseek-account
  disabled: true
- id: ui-settings-models
  config:
    credentialOnboarding: false
```

To bring the provider back, switch the bundle off on the Plugins page. The default model
(`agent-default-model`) still names `deepseek-official`, so pick a model from your own provider
before the first message.

#### Find any other row to change

```sh
dsh --profile web --dump-config | grep -n -B2 -A12 "id: <row-id>"
```

Then read the owning package's `README.md` for its `Config` keys before overriding them.

### Applying and verifying changes

- Save `cordis.patch.yml`; the profile hot-reloads (HMR is enabled for profile configuration) and the GUI follows Host row changes live. Refresh the page if a client row seems stale.
- Always confirm with `dsh --profile web --dump-config` that the composed row looks as intended; the Loader reports a malformed patch there too.
- To undo an override, delete that entry from `cordis.patch.yml`; to undo a disable, delete the entry (or set `disabled: false`).
- Back the file up before large edits: `cp cordis.patch.yml cordis.patch.yml.bak`.

### What needs a restart

- Any value read from the environment through `!!js process.env…` (telemetry env opt-outs, `DSH_PERMISSION_MODE`, …).
- A package that gains a `./typert` export after it was already mounted.
- Replacing an installed package's files *without* a recomposition (see the plugin workflow below for the no-restart path).

## Plugin workflow

### Source and install locations

- Author and edit plugins **only** under `plugins/<package-name>/` in this checkout. Do not start plugin source trees under `/root`.
- Install with Plugin Manager: `install_bundle` with the absolute directory, or **Plugins, Add plugin**
  in the GUI. Never hand-edit the profile's `package.json` or run pnpm in the profile directory.
  The profile then links the package (`"@local/<name>": "link:/root/.dsh/apps/dsh-plugins/plugins/<name>"`) and appends it to the bundle list.
- Package names follow `@local/<name>` and need not equal the directory name (`plugins/dsh-mcp-searxng` is `@local/mcp-searxng`); check each `package.json`. Bundle metadata (`meta.title`, `meta.description`, icon) lives in each package's `locale/*.json` and `icon.svg`.

### Update an installed plugin

Because installs are links, edits to the source are live at the **next recomposition**:

- toggle the bundle off and on in **Plugins**, or call `set_bundle` twice (`enabled: false`, then `true`); a fresh `install_bundle` of the same path is rejected as already installed.
- Node caches loaded modules by path. A plain row reload does *not* see a change to the same files.
  Only a recomposition or a restart re-imports it.
- `install_bundle` reports `application: applied` (live), `failed` (with the activation diagnostic;
  fix and recompose), or `restart-required`.

### Core patches

Some features need a surgical edit to a shipped bundle (trigger characters, fixed sidebar rows, hidden
sessions, product wording). They live in `core-patches/` as idempotent scripts with `.orig` backups and must be re-run
after a DSH upgrade, then the page refreshed:

    node core-patches/input-triggers.mjs            # / @ $ # composer triggers
    node plugins/dsh-dispatcher/patch-sidebar-fixed-row.mjs
    node plugins/dsh-dispatcher/patch-sidebar-hidden-sessions.mjs
    node core-patches/brand-wording.mjs                  # 'DeepSeek Harness' -> 'SKIDDPH Harness' in client bundles
    node core-patches/chat-loader-phrase.mjs              # lets @local/dsh-brand supply the loading phrase
    node plugins/dsh-brand/patch-frontend.mjs            # favicons, installed-app icons, <title>, manifest name

### Where things live

The persistent volume is `/root/.dsh`. The apps tree lives at `/root/.dsh/apps` (plugins, skills,
`AGENTS.md`, and `dotfiles`: `.bashrc`, `.profile`, `.gitconfig`, `.ssh`, `.cargo`). `/apps` is a symlink to it, recreated at every boot by `@local/dsh-paths`, so sessions
and configs that name `/apps` keep working. The profile links each plugin with a `link:` path under
`/root/.dsh/apps/dsh-plugins/plugins/`.

## Writing style

The `user-writing-style` skill governs every file in this repo: docs, comments, commit messages, and
locale text. The rules and the editable text live in `plugins/dsh-writing-style/style.md`. Two tools
enforce them:

- `node plugins/dsh-writing-style/scripts/audit-style.mjs [files...]` checks tracked files. It exits 1
  on hits: dashes and arrows, vague words, non-restrictive `which`, and sentences over 25 words.
- A pre-commit hook runs the same audit on the staged files and blocks the commit on hits. Install it
  once per clone with `sh scripts/install-hooks.sh`. Bypass once with `git commit --no-verify`.

A block that is copied verbatim from upstream (the plan-mode prompt in the dispatcher preset) carries a
`style-audit-ignore-next-block` comment, so the audit skips it.

## Verify

- Host half: `dsh --profile web --dump-config` for the rows; `curl -i http://127.0.0.1:3079/<route>` for any HTTP route the plugin serves. The shell itself is authenticated, so do not expect to fetch the SPA or `/plugins` bundles with curl.
- Client half: check the browser console for `slot entry crashed in '<slot>'`; render tests under jsdom (React 19) are a cheap way to exercise a `client.js` before opening the GUI.
- A `kind: 'single'` slot accepts one registrant; registering over an occupant throws.

### Current install links

| Bundle | Installed from | State |
|---|---|---|
| `@local/dsh-usage` | `/root/.dsh/apps/dsh-plugins/plugins/dsh-usage` | repo (canonical) |
| `@local/dsh-dispatcher` | `/root/.dsh/apps/dsh-plugins/plugins/dsh-dispatcher` | repo (canonical) |
| `@local/dsh-skill-mention` | `/root/.dsh/apps/dsh-plugins/plugins/dsh-skill-mention` | repo (canonical) |
| `@local/dsh-session-mention` | `/root/.dsh/apps/dsh-plugins/plugins/dsh-session-mention` | repo (canonical) |
| `@local/dsh-sidebar-tweaks` | `/root/.dsh/apps/dsh-plugins/plugins/dsh-sidebar-tweaks` | repo (canonical) |
| `@local/dsh-brand` | `/root/.dsh/apps/dsh-plugins/plugins/dsh-brand` | repo (canonical) |
| `@local/dsh-writing-style` | `/root/.dsh/apps/dsh-plugins/plugins/dsh-writing-style` | repo (canonical) |
| `@local/dsh-mcp-searxng` | `/root/.dsh/apps/dsh-plugins/plugins/dsh-mcp-searxng` | repo (canonical) |
| `@local/dsh-session-archive` | `/root/.dsh/apps/dsh-plugins/plugins/dsh-session-archive` | repo (canonical) |
| `@local/dsh-paths` | `/root/.dsh/apps/dsh-plugins/plugins/dsh-paths` | repo (canonical) |

Every profile link now resolves into this checkout. Nothing is installed from `/root`. Host-side
plugin code (`index.js`, `tools.js`) imports `@deepseek-ai/*` with Node's own resolver. That resolver
does not see the installation from the profile link. So each such plugin directory carries a
gitignored `node_modules` symlink to the installation's `node_modules`. That keeps the same package
instances the Host runs:

```sh
ln -sfn "$DSH_INSTALL_DIR/node_modules" plugins/<package-name>/node_modules
```

To migrate a link to this checkout without a restart:

1. Run `remove_bundle <name>`.
2. Run `install_bundle /root/.dsh/apps/dsh-plugins/plugins/<package-name>`.
3. Delete the `/root` copy, but only after `diff -rq` shows the repo copy is the one you want.
