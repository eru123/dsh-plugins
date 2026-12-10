# @local/dsh-reload

Restarts DSH by itself to load plugin changes, in the [dshxd](https://github.com/eru123/dshxd) container. Nobody has to press Restart or refresh the page.

## How a restart goes

1. Something asks dshxd for a restart "when idle". Usually an agent runs `dshxd restart --reason "..."` after it changed a plugin, or "Update plugins" moved the plugins checkout.
2. This plugin keeps a watch open on the dshxd console's control socket, so it hears of the request.
3. It waits until no session is running, then 2 more seconds, and checks again. A turn that starts in that time holds the restart until it ends.
4. It asks dshxd to restart now. dshxd stops DSH, links any missing built-in plugins, re-runs the patch scripts, and starts DSH.
5. Open pages show *Restarting DSH*, and reload by themselves once DSH answers again.

While a restart waits, a bar names the busy sessions, with **Restart now** and **Cancel**. It sits at the top of the page, or at the bottom on phones.

The agent that asks for the restart is busy itself, so the restart comes after its reply ends. Agents learn the command from a system prompt section. DSH adds it only inside dshxd.

## For agents

```sh
dshxd restart --reason "load the Files plugin"   # once every session is idle
dshxd restart cancel
dshxd plugins update                             # newest commit of the saved branch, then restart
dsh plugin --profile web add link:/path/to/new-plugin   # link a new plugin, then restart
```

`dshxd restart --now` ends every turn in progress. The prompt tells agents to use it only when the user asks.

## Outside dshxd

Without the `DSHXD_SOCKET` variable, the plugin does nothing. Its route answers that restarts are not available, and the page shows no bar.

## Route

`/api/local.dsh-reload`, behind DSH's own sign-in.

| Request | Does |
| --- | --- |
| `GET` | `{ available, phase, pending, busy, error }`. `phase` is `idle`, `waiting` or `restarting`. |
| `POST {"action":"now"}` | Restart right away. |
| `POST {"action":"cancel"}` | Drop the waiting restart. |
| `POST {"action":"idle","reason":"..."}` | Ask for a restart once every session is idle. |

A `POST` must be JSON, so a plain form on another site cannot send one.

## Test

```sh
node --test plugins/dsh-reload/index.test.mjs
```
