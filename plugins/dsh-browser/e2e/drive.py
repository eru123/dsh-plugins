# Drives a real Chromium with the extension against e2e/server.mjs. See the README, Testing.
import json, re, threading, time, urllib.request, os
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:4890'
HARNESS = os.environ.get('HARNESS', BASE)
EXT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'extension')

def get(path):
    return json.load(urllib.request.urlopen(BASE + path))

def agent(tool, args=None):
    req = urllib.request.Request(f'{BASE}/agent/{tool}', data=json.dumps(args or {}).encode(), headers={'content-type': 'application/json'})
    return json.load(urllib.request.urlopen(req, timeout=200))

def num(summary, name):
    m = re.search(r'\[(\d+)\] [a-z]+ "' + re.escape(name), summary)
    assert m, f'{name} not in {summary}'
    return int(m.group(1))

results = []
def check(label, cond, detail=''):
    results.append((label, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + label + ('' if cond else f'  -> {detail}'))

with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context('/tmp/dsh-browser-e2e-profile', headless=False,
        args=[f'--disable-extensions-except={EXT}', f'--load-extension={EXT}', '--no-first-run'], viewport={'width': 1200, 'height': 800})
    sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker', timeout=15000)
    ext_id = sw.url.split('/')[2]
    errors = []
    sw.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)

    # The user's own tab with "the Harness" open.
    harness = ctx.pages[0]
    harness.goto(BASE + '/state')

    # Pair from the popup.
    popup = ctx.new_page()
    popup.goto(f'chrome-extension://{ext_id}/popup.html')
    code = get('/code')['value']
    popup.fill('#server', HARNESS)
    popup.fill('#code', code)
    popup.click('#pair-button')
    popup.wait_for_selector('#paired:not([hidden])', timeout=10000)
    online = False
    for _ in range(40):
        if any(b['online'] for b in get('/state')['browsers']): online = True; break
        time.sleep(0.25)
    check('pairs and connects', online, get('/state'))
    popup.close()

    # Open: the first visit asks for approval in the agent's tab.
    box = {}
    t = threading.Thread(target=lambda: box.update(r=agent('browser_open', {'url': BASE + '/one.html'})))
    t.start()
    approve_url = None
    for _ in range(60):
        approve_url = sw.evaluate("chrome.tabs.query({}).then(ts=>(ts.find(t=>(t.url||t.pendingUrl||'').includes('approve.html'))||{}).url||null)")
        if approve_url: break
        time.sleep(0.25)
    check('asks for approval of a new site', approve_url is not None, box)
    if not approve_url: raise SystemExit(1)
    # Playwright does not list the agent's own tab, so the same approval page opens in one it does.
    approve = ctx.new_page()
    approve.goto(approve_url)
    approve.wait_for_selector('#session')
    host = approve.inner_text('#host')
    approve.click('#session')
    approve.wait_for_selector('#done:not([hidden])')
    check('the approval page confirms', 'Allowed' in approve.inner_text('#done'), approve.inner_text('#done'))
    t.join(60)
    r = box.get('r', {})
    check('opens the page after approval', r.get('ok') and 'Page one' in r.get('summary', ''), r)
    check('approval names the host', host == '127.0.0.1', host)
    check('agent window is separate from the user\'s', harness.url.startswith(BASE + '/state'), harness.url)

    r = agent('browser_look')
    check('look lists numbered elements', r['ok'] and '"Open build log"' in r['summary'], r)
    check('look returns an image', r.get('image'), r)
    check('look includes visible text', 'Nothing clicked yet.' in r['summary'])
    print(r['summary'][:900])

    r2 = agent('browser_click', {'element': num(r['summary'], 'Open build log')})
    check('click reports a change', r2['ok'] and 'page changed' in r2['summary'], r2)
    r3 = agent('browser_look')
    check('the click took effect', 'Build log opened' in r3['summary'], r3['summary'][:400])

    r4 = agent('browser_type', {'element': num(r3['summary'], 'Search runs'), 'text': 'flaky', 'key': 'Enter'})
    check('types and presses Enter', r4['ok'], r4)
    r5 = agent('browser_look')
    check('the form saw the text', 'Searched for flaky' in r5['summary'], r5['summary'])

    r6 = agent('browser_type', {'element': num(r5['summary'], 'Password'), 'text': 'secret'})
    check('refuses password fields', not r6['ok'] and r6.get('code') == 'blocked', r6)

    r7 = agent('browser_scroll', {'direction': 'down'})
    check('scrolls', r7['ok'] and re.search(r'now ([1-9]\d*)% down', r7['summary']), r7)

    r8 = agent('browser_screenshot', {'full_page': True, 'name': 'one'})
    ok8 = r8['ok'] and r8['path'] and open(r8['path'], 'rb').read(8) == b'\x89PNG\r\n\x1a\n'
    check('saves a full-page PNG', ok8, r8)

    agent('browser_scroll', {'direction': 'top'})
    r9 = agent('browser_look')
    agent('browser_click', {'element': num(r9['summary'], 'Go to page two')})
    r10 = agent('browser_look')
    check('follows a link on an allowed site', 'Second page' in r10['summary'], r10['summary'][:300])
    r11 = agent('browser_click', {'element': num(r10['summary'], 'Leave for another site')})
    check('refuses a click that leaves for an unapproved site', not r11['ok'] and r11.get('code') == 'denied', r11)
    r12 = agent('browser_look')
    check('and goes back', 'Second page' in r12['summary'], r12['summary'][:200])

    r13 = agent('browser_tabs')
    check('lists the agent tabs', r13['ok'] and 'Page two' in r13['summary'], r13)

    # The overlay in the agent's tab, read through the extension (Playwright cannot see that tab).
    has_overlay = "chrome.storage.session.get('lastTab').then(s=>chrome.scripting.executeScript({target:{tabId:s.lastTab},func:()=>[!!document.getElementById('__dshb_overlay'), document.getElementById('__dshb_overlay')?.shadowRoot?.querySelector('.label')?.textContent]})).then(r=>r[0].result)"
    present, label = sw.evaluate(has_overlay)
    check('the agent tab shows the overlay', present and 'controlling this tab' in (label or ''), (present, label))
    # Stop, as the overlay's button sends it.
    ext_page = ctx.new_page()
    ext_page.goto(f'chrome-extension://{ext_id}/popup.html')
    ext_page.evaluate("chrome.runtime.sendMessage({kind:'overlay', action:'stop'})")
    ext_page.wait_for_timeout(2500)
    r14 = agent('browser_look')
    check('Stop ends control', not r14['ok'] and r14.get('code') == 'stopped', r14)
    state = get('/state')
    check('the Harness sees the stop', any(b['status'] and b['status']['stopped'] for b in state['browsers']), state)
    present, _ = sw.evaluate(has_overlay)
    check('the overlay is gone after Stop', not present)
    check('the popup shows the stop', ext_page.locator('#stopped-box').is_visible())
    ext_page.screenshot(path='popup-stopped.png')
    ext_page.close()

    popup = ctx.new_page()
    popup.goto(f'chrome-extension://{ext_id}/popup.html')
    popup.click('#resume')
    popup.wait_for_timeout(500)
    r15 = agent('browser_look')
    check('Resume restores control', r15['ok'], r15)
    popup.screenshot(path='popup.png')
    check('no extension errors', not errors, errors)
    ctx.close()

print(f"\n{sum(ok for _, ok in results)}/{len(results)} passed")
