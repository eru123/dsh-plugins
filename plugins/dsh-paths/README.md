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

## Self-healing on a recreate

The DSH image ships no dev tools, and its DSH install is unpatched. Both live on the container, so a
recreate loses them. At boot this plugin runs `/root/.dsh/apps/dotfiles/provision.sh` when its
`--check` report shows something missing. The script is idempotent and installs only what is absent:

- apt: `git`, `openssh-client`, `ca-certificates`, `make`, `gcc`, `g++`, `python3`, `jq`.
- The Rust toolchain, into `/root/.dsh/apps/dotfiles/.rustup` (`RUSTUP_HOME`), so it downloads once.
- The six core patch scripts in this repo, so the branding, the `# @local/dsh-paths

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

 and `#` triggers, the loader
  phrase, and the fixed sidebar rows come back.

A provisioning failure is logged and never blocks startup.

## Rust in agent shells

A harness shell inherits the Host's own environment, and a non-login shell reads no rc file. So an rc
file alone never makes `cargo` work for an agent. At composition this plugin also sets `RUSTUP_HOME`,
`CARGO_HOME`, and the cargo bin on the Host's `process.env`; every later shell call inherits them.
Verified from a bare environment: after `apply()`, a non-login `bash -c` runs `cargo 1.100.1`.
`.bashrc` and `.profile` export the same variables for interactive shells.

## Verify

```
ls -ld /apps /root/.ssh /root/.bashrc
ssh -T git@github.com            # "Hi eru123!"
git config user.name             # eru123
```
