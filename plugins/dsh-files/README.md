# @local/dsh-files

A **Files** row in the sidebar opens a page that lists every file your sessions touched. You can filter, search, preview, and download them.

| Source | What counts | Where it comes from |
| --- | --- | --- |
| Uploaded | Images and files you attached to your own messages | `image` and `file` blocks in user messages; bytes from the DSH attachment store |
| Generated | Files an agent handed over with the present tool, and new files a file tool created | `deliverables/presented` events, and file-tool results with `operation: 'create'` |
| Edited | Existing files a file tool changed (`write`, `edit`, `apply_patch`, `str_replace_editor`) | The diff that `dsh-tool-fs` stores on each `tool/result` |

A file the agent created stays *Generated* after later edits. Each path appears once per session, with its first and last change and rough +/− line counts.

The Files row is a fixed row, like Plugins and Dispatcher, with no pin control. That needs the sidebar patch that ships with Dispatcher. Re-run it after installing or upgrading DSH:

```sh
node plugins/dsh-dispatcher/patch-sidebar-fixed-row.mjs
```

Without the patch, the row still works but shows a pin and can be moved into the More menu.

## The page

- **Filters**: All, Uploaded, Generated, or Edited, with counts. Search matches names, paths, and session titles. Filter by type (images, documents, code, data, archives, audio and video).
- **Grouping**: by session (the heading opens the session), by day, or none. The choice is kept in this browser.
- **Preview pane**: images, PDFs, audio, and video play in place. Text and code show the first 200 KB. Details list the source, session, path, size, changes, and whether the file is still on disk.
- **Many files at once**: tick rows to download them as one `.zip` or copy their paths. *Download all* zips the files the current filters show.
- **Phones** (up to 640 pixels wide): a compact list. **⋯** opens an action sheet, and *Preview* opens full screen.

Status shows what happened on disk since the session recorded the file. *Unchanged*, *changed since*, *no longer on disk*, or *kept by DSH* (an upload stored inside DSH). Missing files can't be downloaded and are left out of a `.zip`.

## Host routes

All three are same-origin only, like `dsh-usage`.

| Route | Returns |
| --- | --- |
| `GET /dsh-files/list` (`?fresh=1` skips the 15-second cache) | `{ sessions, files }`. Attachment references stay on the Host. |
| `GET /dsh-files/file?id=ID` (`&inline=1` to view) | One file's bytes. |
| `GET /dsh-files/zip?ids=ID,ID` | A `.zip` (stored, not compressed) of up to 500 files and 512 MB. |

Only files in the index are served, so an ID can't reach an arbitrary path. Every file response has `nosniff` and a content security policy that sandboxes it. Images, PDFs, audio, and video open in place. Text, code, SVG, and HTML are shown as plain text, so nothing from a file runs in the DSH origin. Every other type downloads.

The index rebuilds from the session logs. A session is folded again only when its event count changes.

## Test

```sh
node --test plugins/dsh-files/index.test.mjs
```

The tests cover the event fold, the route headers and refusals, and `.zip` output checked with Python's `zipfile`.
