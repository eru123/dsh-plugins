# @local/dsh-sidebar-tweaks

Small left-sidebar appearance tweaks for the DSH Web GUI, as a stylesheet injected by a
client-only plugin. No core patch; survives upgrades as long as the shell's CSS-module class
names keep their local suffix (`_newSession…`), which the build preserves.

| Tweak | Behaviour |
|---|---|
| **New Session as a plain row** | In the wide sidebar the New Session control renders like the rows beneath it (Plugins, Automation tasks): 32px, transparent, left-aligned, regular weight, same hover fill and 16px glyph. The narrow rail keeps its own compact button. |

Scoping uses `:has()` on the shell's `wide` label class, so the rules apply only in the wide layout.
