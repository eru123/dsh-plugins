const params = new URLSearchParams(location.search)
document.getElementById('host').textContent = params.get('host')
document.getElementById('url').textContent = params.get('url')
for (const decision of ['session', 'always', 'deny', 'never']) {
  document.getElementById(decision).addEventListener('click', async () => {
    const answer = await chrome.runtime.sendMessage({ kind: 'approval', id: params.get('id'), decision })
    for (const button of document.querySelectorAll('button')) button.disabled = true
    const done = document.getElementById('done')
    done.hidden = false
    done.textContent = !answer?.ok ? 'This request already ended.'
      : decision === 'session' || decision === 'always' ? 'Allowed. The page opens now.' : 'Refused. The agent was told.'
  })
}
