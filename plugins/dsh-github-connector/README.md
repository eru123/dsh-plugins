# GitHub profiles for DSH

Use one GitHub account in a work session and another in a personal session. Each session starts without a selection. The connector does not change ordinary `git`, `gh`, commit authors, or global Git settings.

## Install

Install from this checkout with Plugin Manager: `install_bundle` with the absolute path to this directory, or **Plugins, Add plugin** in the GUI. Keep the checkout in place, because the profile links to it.

Then open a session. The **GitHub profile** chip sits beside the message box.

Target: DSH Web `0.2.2-rc.5` through 0.2.x, Linux, Node.js 22 or later, and Git. SSH profiles also need OpenSSH. The DSH host must reach `github.com` and `api.github.com`. For containers, mount a private persistent volume at `~/.dsh` before setup.

## Create profiles

Choose the **GitHub profile** chip beside the message box, then **Manage profiles…**. The dialog lists your profiles as one choice: the filled radio button marks the profile this session uses. Each row shows the profile name, the GitHub login when known, and the method. Choose a row to use it, or **No profile** to clear the selection. Changes apply immediately.

The **⋯** button on a row holds the rarer actions. **Copy public key** serves SSH profiles. **View on GitHub** appears when the login is known. **Remove…** deletes the profile.

To add a profile, choose **Add profile** at the bottom of the dialog. Type a profile name first, then choose how to connect: **Browser** (recommended), **Token**, or **SSH key**. Names may contain lowercase letters, digits, hyphens, and underscores. Start with a letter or digit. The limit is 48 characters.

| Method | What you do | What DSH does |
| --- | --- | --- |
| **Browser** (recommended) | Choose **Start sign-in**. Choose **Copy code**, then **Open github.com/login/device**, paste the code, and approve. | Runs GitHub's device sign-in, the same flow as `gh auth login --web`. The dialog shows how long the code stays valid and updates when GitHub answers. No GitHub CLI install is needed. |
| **Token** | [Create a fine-grained PAT](https://github.com/settings/personal-access-tokens/new) with the repositories and permissions you need. Paste it and choose **Save token**. | Checks the token with GitHub, then stores it encrypted. The GitHub login appears beside the profile. |
| **SSH key** | Choose **Generate key**. Copy the public key. Open [Add new SSH key](https://github.com/settings/ssh/new) in the intended account, choose **Authentication Key**, and paste it. | Creates an Ed25519 key pair under `~/.dsh/github-connector`. The private key never leaves the host. |

The method is locked while a sign-in waits or after an SSH key exists. After a profile is added, choose **Use in this session** or go back to the list. **Remove…** asks for confirmation under the row before it deletes the saved credential, and clears the session selection if that profile was in use. Closing the dialog or choosing **Cancel sign-in** ends a sign-in that is still waiting.

Sign-in requests access to your repositories. GitHub lists the token under the GitHub CLI application. To remove access later, revoke that application or key in your GitHub settings.

A command line tool is still available for scripts and recovery. Run it from the package directory in a private terminal, as the Linux user that runs DSH:

```sh
node auth.mjs pat work              # hidden prompt, or add --from-env to import GH_PAT
node auth.mjs ssh personal          # prints the public key
node auth.mjs gh browser            # needs the GitHub CLI
node auth.mjs list
```

Do not put a token in command arguments or a chat message. `node auth.mjs list` shows profile names, methods, and SSH public keys, not secrets.

## Use the session selection

Choose the **GitHub profile** chip beside the message box, then pick a profile. **No profile** clears the selection. A short notice confirms the switch and offers **Undo**. The list refreshes when you return to the browser window. Without any profile, the chip reads **Set up GitHub** and opens the dialog. You can also use `/github-profile select work`, `/github-profile list`, or `/github-profile clear`.

On screens up to 640 pixels wide, the chip shows only the avatar and a status dot. The list opens as a bottom sheet; swipe it down, tap outside, or press **Close** to dismiss it. The dialog fills the screen, and each profile's **⋯** button opens an action sheet.

The chip and dialog talk to the DSH host through a connector route. They add no row to the chat. The slash commands do add a command row.

Ask the agent to use the connector. For example: “Use this session’s GitHub profile to list branches in `acme/widgets`.” The runner accepts these commands from a DSH agent shell:

```sh
node "$DSH_GITHUB_RUNNER" git ls-remote acme/widgets
node "$DSH_GITHUB_RUNNER" git clone acme/widgets ./widgets
node "$DSH_GITHUB_RUNNER" gh whoami
# Run inside the target checkout:
node "$DSH_GITHUB_RUNNER" git fetch acme/widgets
node "$DSH_GITHUB_RUNNER" git push acme/widgets feature/docs
```

### Let the agent pick the profile

The agent can choose a profile itself, so you only answer when it can't tell:

```sh
node "$DSH_GITHUB_RUNNER" profiles                      # names, types and logins; no secrets
node "$DSH_GITHUB_RUNNER" resolve payshield/api         # the profile that fits this repository
node "$DSH_GITHUB_RUNNER" --profile work git clone payshield/api /workspace/payshield/api
node "$DSH_GITHUB_RUNNER" assign SESSION_ID work        # give a session it created that profile
```

`resolve` prints JSON with `profile`, `reason` and `candidates`. It decides in this order:

| Case | Result |
| --- | --- |
| One profile's GitHub login, or its name, equals the owner | That profile, without a network check. |
| The repository is public | The session's selected profile, else ask among all profiles. |
| Exactly one profile can read the repository (`git ls-remote`) | That profile. |
| More than one profile can read it | The session's selection when it is one of them, else ask among them. |
| No profile can read it, or none exist | Ask among all profiles, or set one up. |

When `profile` is `null`, the agent asks you with `candidates` as the choices. `--profile` must come first. The runner prints the profile it uses on standard error.

`whoami` reports the GitHub login for token and sign-in profiles. SSH profiles support Git only. Fetch writes `FETCH_HEAD`; it does not merge. Push sends the named local branch to the same remote branch, without force. The runner does not accept arbitrary GitHub CLI commands, remote URLs, or other hosts. GitHub Enterprise is not supported.

## Security and lifecycle

- Credentials live under `~/.dsh/github-connector` (`/root/.dsh/github-connector` for root). Directories have mode `0700`. Private files have mode `0600`.
- Tokens use AES-256-GCM. The local wrapping key is under the same protected directory. Anyone with the directory and key can decrypt the tokens. This is not a hardware vault.
- The SSH private key has no passphrase, so the session can use it without a prompt. GitHub's published Ed25519 host key is pinned. If it changes, verify the [official fingerprint](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints) before updating. Do not disable host verification.
- Rows with a known login show that account's GitHub avatar, loaded by the browser from `github.com`. Without network access to GitHub, the row shows the profile's first letter instead.
- Tokens you paste in the dialog travel only to the DSH host over its authenticated local connection. They are never written to the session log and never shown again.
- **Remove…** in the dialog deletes the saved credential on the host. Revoke the token, application, or key on GitHub as well.
- A session selection is a convenience, not an access boundary. Anyone with access to this DSH host account can use its profiles. Do not share it between mutually untrusted users. Use only trusted checkouts, package directories, and host binaries.
- The runner uses the existing shell tool. It does not grant network access or bypass DSH file restrictions. If a sandbox cannot access a credential, do not copy it into the workspace.
- Removing the plugin does not revoke access on GitHub or erase stored credentials. Protect backups of this directory like the credentials themselves.

## Verify the package

Run `npm test` from this directory. The offline tests use temporary profiles, test credentials, and a simulated GitHub. They do not authenticate to GitHub. After setup, confirm the actual identity with `gh whoami` or perform a read-only Git operation before the first push.
