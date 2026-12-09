# @local/dsh-paths

Keeps the container's overlay-root paths usable across restarts.

## Why

The persistent volume is `/root/.dsh`. Everything else on the container root is lost on a restart.
That includes `/apps`, the shell rc files, the git identity, and the SSH key. Their real files now
live under `/root/.dsh/apps`, and this plugin recreates each root path as a symlink at every
composition, before any session resumes.

## Links it maintains

| Root path | Real file |
|---|---|
| `/apps` | `/root/.dsh/apps` |
| `/root/.bashrc` | `/root/.dsh/apps/dotfiles/.bashrc` |
| `/root/.profile` | `/root/.dsh/apps/dotfiles/.profile` |
| `/root/.gitconfig` | `/root/.dsh/apps/dotfiles/.gitconfig` |
| `/root/.ssh` | `/root/.dsh/apps/dotfiles/.ssh` |
| `/root/.cargo` | `/root/.dsh/apps/dotfiles/.cargo` |

## What it protects

- Session headers that name an `/apps` working directory. The logs are never rewritten.
- The profile's `node_modules` links. They are relative and resolve through `/apps`.
- The GitHub key and the `eru123` git identity, so the harness can still push after a restart.
- The shell aliases and the cargo PATH. `.profile` and `.bashrc` both source `.cargo/env`.

## Behaviour

- Path absent: create the link.
- Path a link that does not resolve: relink it.
- Path a real file or directory (something an image ships): leave it alone and log a warning.
- A real file missing under `/root/.dsh/apps`: log a warning and leave the root path as is.
- A second run is a quiet no-op.

## Permissions

SSH refuses a key that is too open. The real files keep `700` for the `.ssh` directory and `600` for
the private key, and a symlink preserves what ssh sees. Check with `stat -L -c %a /root/.ssh
/root/.ssh/id_ed25519_github`.

## Verify

```
ls -ld /apps /root/.ssh /root/.bashrc
ssh -T git@github.com            # "Hi eru123!"
git config user.name             # eru123
```
