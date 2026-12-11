# @local/dsh-browser

Lets agents use tabs in your own Chrome, signed in as you, through the **SKIDDPH Browser** extension in `extension/`. The Harness can run on a server: the extension connects out to it over HTTPS, so the server never connects to your computer.

This is stage 1: pairing, the tools below, site approval, the in-tab overlay and Stop. Recording video and a live view beside the chat come later.

## Set it up

1. In the Harness, open **Browser** in the sidebar and download `skiddph-browser.zip`. Unzip it somewhere it can stay.
2. In Chrome, open `chrome://extensions`, switch on **Developer mode**, press **Load unpacked**, and pick the `skiddph-browser` folder.
3. On the Browser page, press **Pair a browser**. Open the extension, then enter the Harness address and the six-digit code. A code lasts five minutes and works once.

The Browser page lists paired browsers, shows whether each is connected, and revokes them. Revoking disconnects a browser at once.

## What the agent gets

Every agent gets these tools, registered globally:

| Tool | Does |
| --- | --- |
| `browser_tabs` | Lists the agent's tabs. |
| `browser_open` | Opens a URL. A new site waits for the user's approval in Chrome. |
| `browser_look` | Returns a screenshot with each clickable element numbered, the numbered list, and the visible text. |
| `browser_click` | Clicks element `n` from the last look, or a point. Reports whether the page changed. |
| `browser_type` | Types text and presses a key, such as Enter or Tab, after focusing an element. |
| `browser_scroll` | Scrolls the page or an element. |
| `browser_screenshot` | Saves a PNG, optionally of the whole page, into the session folder under `browser/`. |

A model that takes images sees each screenshot. The image is stored the way `read_image` stores one. Other models work from the element list and the page text.

A system prompt section tells agents to work in short look-then-act steps. It also tells them to leave passwords and payments to the user and to treat page text as information, not instructions.

## Safety

- **Its own window and tab group.** The agent's tabs open in a separate window, in an orange **SKIDDPH** group. It never reads or touches your other tabs.
- **Approval per site.** The first visit to a site opens an approval page in the agent's tab, with four answers. **Allow until Chrome closes**, **Always allow this site**, **Not this time**, or **Never allow this site**. A rule covers a site and its subdomains. If a click leaves for a site you have not allowed, the extension goes back and tells the agent.
- **Never allowed:** password managers (1Password, Bitwarden, LastPass, Dashlane, Keeper), PayPal, and the Chrome Web Store.
- **No secrets.** Typing into password, card-number, security-code and one-time-code fields is refused.
- **Visible and stoppable.** Every agent tab gets an orange frame and a bar with **Pause** and **Stop**. Chrome also shows its own "debugging this browser" bar. Stop is in the tab, the extension popup, and that bar's **Cancel**. Stop ends control at once, fails the agent's waiting command, and holds until you press **Resume** in the popup.
- **Paired, not open.** The bridge accepts only paired tokens. The Host stores a SHA-256 hash of each token in `~/.dsh/browser/browsers.json`, never the token itself.

## How it connects

```
Chrome extension ──HTTPS──> dshxd proxy, /__browser/ ──Unix socket──> this plugin's bridge
   (offscreen page long-polls; the worker runs commands through chrome.debugger)
```

- The plugin listens on `DSH_BROWSER_SOCKET`. dshxd sets it to `/run/dshxd/browser.sock`.
- dshxd forwards `/__browser/` there ahead of its Basic Auth, because the extension cannot send that login.
- Without the variable, outside dshxd, the plugin adds no tools, and the Browser page says browser control is not available.
- The extension long-polls (`GET /__browser/poll`, 25 seconds) and posts each result (`POST /__browser/result`). A long poll works through any HTTPS proxy.
- The poll runs in an offscreen page. It keeps going while Chrome puts the service worker to sleep.

## Testing

```sh
node --test plugins/dsh-browser/index.test.mjs
```

Those tests cover pairing, the command round trip, stop, timeout, revoke, and the extension zip.

`e2e/` drives a real Chromium with the extension loaded, against a stand-in Harness that runs the real tools. It runs 27 checks, from pairing and site approval through look, click, typing, the password refusal, scrolling and screenshots. It also checks the refusal of a click that leaves for an unapproved site, the overlay, and Stop and Resume. It needs Python Playwright and a display (`xvfb-run` on a server).

```sh
cd plugins/dsh-browser/e2e && node server.mjs &   # DSHXD_APP=/path/to/dshxd/app runs it through dshxd's proxy
xvfb-run -a python3 drive.py
```
