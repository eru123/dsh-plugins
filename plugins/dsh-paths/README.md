# @local/dsh-paths

Keeps `/apps` usable across container restarts.

## Why

The persistent volume is `/root/.dsh`. `/apps` is a directory on the container's overlay root, so a
restart loses it. The apps tree now lives at `/root/.dsh/apps`, and this plugin recreates the `/apps`
path as a symlink to it at every composition, before any session resumes.

## What it protects

- Session headers that name an `/apps` working directory (42 of them at the time of the move). The
  logs are never rewritten.
- Profile values, scripts, and docs that name `/apps`.
- The profile's `node_modules` links. They are relative and resolve through `/apps`.

## Behaviour

- `/apps` absent: create the link.
- `/apps` a link that does not resolve: relink it.
- `/apps` a real directory (an image that ships one): leave it alone and log a warning, so nothing on
  the image is ever overwritten.
- `/root/.dsh/apps` missing: log a warning and leave `/apps` as is.

## Verify

```
ls -ld /apps            # symlink -> /root/.dsh/apps
readlink -f /root/.dsh/profiles/web/node_modules/@local/dsh-dispatcher
```
