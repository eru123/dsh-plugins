# @local/dsh-no-official

A bundle with no code. Its patch takes the official DeepSeek provider out of the Web GUI.

With the two provider rows on, a fresh profile shows a "DeepSeek" card without a key on
Settings, Models. The first visit then opens "Add an API key to get started" for it. The
patch disables both rows and switches the prompt off, so neither appears. Add your own
providers under "Add model provider".

| Row | Change |
|---|---|
| `llm-deepseek` | Disabled. The provider for the official API key. |
| `llm-deepseek-account` | Disabled. The provider for the official account. |
| `ui-settings-models` | `credentialOnboarding: false`. Switches the first-run prompt off. |

To bring the provider back, switch this bundle off on the Plugins page.

No core patch is involved, so a dsh upgrade cannot undo it. After an upgrade, check the three
rows in `dsh --profile web --dump-config`.
