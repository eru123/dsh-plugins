// The connection to the Harness. This page stays open while the background worker sleeps: it
// long-polls for commands, hands each to the worker, and posts the result back. Offscreen pages
// get chrome.runtime alone, so settings and status go through the worker by message.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function config() {
  try {
    return (await chrome.runtime.sendMessage({ kind: 'config' }))?.config ?? null
  } catch {
    return null
  }
}

async function note(connection) {
  try {
    await chrome.runtime.sendMessage({ kind: 'connection', connection: { ...connection, at: Date.now() } })
  } catch {
    // The worker is starting; the next poll notes it again.
  }
}

async function run(command, server, token) {
  let answer
  try {
    answer = await chrome.runtime.sendMessage({ kind: 'command', command })
  } catch (error) {
    answer = { ok: false, error: `The extension could not run the command: ${error.message}`, code: 'error' }
  }
  const body = { id: command.id, ...(answer?.ok ? { ok: true, value: answer.value } : { ok: false, error: answer?.error ?? 'No answer.', code: answer?.code ?? 'error' }) }
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(`${server}/__browser/result`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) })
      if (response.ok) return
    } catch {
      // Retry below.
    }
    await sleep(1000 * (attempt + 1))
  }
}

async function loop() {
  let failures = 0
  for (;;) {
    const current = await config()
    if (!current?.token) return
    try {
      const response = await fetch(`${current.server}/__browser/poll`, { headers: { authorization: `Bearer ${current.token}` }, cache: 'no-store' })
      if (response.status === 401) {
        await note({ state: 'unpaired', error: 'The Harness no longer knows this browser. Pair it again.' })
        return
      }
      if (!response.ok) throw new Error(`The Harness answered ${response.status}.`)
      const { commands = [] } = await response.json()
      failures = 0
      await note({ state: 'connected' })
      // Commands run one after another, in order.
      for (const command of commands) await run(command, current.server, current.token)
    } catch (error) {
      failures += 1
      await note({ state: 'offline', error: error.message })
      await sleep(Math.min(30_000, 1000 * 2 ** Math.min(failures, 5)))
    }
  }
}

void loop()
