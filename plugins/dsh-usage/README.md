# Usage report for DSH

This plugin replaces the sidebar account menu (Feedback and Sign in) with two rows: **Settings** and **Usage**. Usage opens a report of provider-reported token usage. It covers every session stored on this Host: live, archived, subagent, and deleted sessions.

## Read the report

- **Total tokens** is input + output + cache read + cache write. Reasoning tokens are part of output, so they are shown but not added again.
- The bar under the total shows the token mix. The green badge shows how much of the prompt the provider served from its cache.
- Pick **Today**, **7 days**, **30 days**, or **All time**. The dialog remembers your choice in this browser.
- The **Sessions** and **Models** tabs share one set of columns. Select a column heading to sort by it.
- Select a row to see exact counts, the average per request, and the cache hit rate. From there you can open the session or copy the row as JSON.
- Rows with no usage are hidden. Select **Show** to list them.
- **Copy CSV** copies the rows of the current tab.
- Select the **ⓘ** button to see what the numbers include.

On screens up to 640 pixels wide, the dialog fills the screen. Rows become a list, and a menu next to the tabs sets the sort order. Press Escape to leave a row's detail view. Press it again to close the dialog.

## Host route

The Host serves the report at `GET /dsh-usage/report`. Add `?since=<epoch milliseconds>` to count only usage from the hour that contains that time. The route answers same-origin requests only.

The Host keeps a ledger at `$DSH_HOME/storages/dsh-usage-ledger.json`. When a session's log disappears, its last totals stay in the report as a deleted session. Sessions deleted before this plugin was installed cannot be recovered.

Ledger version 2 records usage per hour. The plugin still reads version 1 files. A row from a version 1 file counts in **All time** until a rescan refreshes it. A deleted session cannot be rescanned, so it stays in **All time** only, and the report notes how many such sessions it left out.

If the Host does not support periods, the dialog shows all-time totals and hides the period control.

## Test

```sh
npm test
```
