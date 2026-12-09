# @local/dsh-writing-style

Makes the SKIDDPH writing style the default for every agent. No skill needs to be named.

## How it works

The Host half registers one **global system-prompt section** (`ctx.systemPrompt.section` on the root
context, order 450: after the persona prefix, before tool guidance). The prompt assembly merges the
global layer into every agent's scope. Every preset therefore receives the rules: standard, ptc,
minimal, cordis, dispatcher, and any future one. A preset could remove the section only by
registering a same-named one, and none does. This is an ordinary root plugin row: no core patch,
nothing to re-run after an upgrade.

The section text is read from `style.md` at each assembly (cached by mtime). Edit `style.md` and the
next model step uses the new rules. No recomposition is needed.

## Cost

About 430 words, roughly 600 tokens, added to every request. The text sits in the cached prompt prefix.

## Files

- `style.md`: the always-on rules, derived from the user's `user-writing-style` skill. It covers
  voice, replies, documentation, code and comments, ASD-STE100 grammar, and phrases to avoid.
- `scripts/audit-style.mjs`: the mechanical checks for existing files. It flags dashes and arrows,
  vague words, non-restrictive relative clauses, and sentences over 25 words (code, tables and
  headings stripped first). It exits 1 on hits. Run it from a repo root:
  `node plugins/dsh-writing-style/scripts/audit-style.mjs`.
- `index.js`: the section registration.

The full skill, with the audit procedure, is also installed as a global skill at
`/root/.dsh/apps/skills/user-writing-style/SKILL.md`. So `$user-writing-style` references work, and the audit
steps can be loaded on demand.

## Enforcement

The repo installs a pre-commit hook (`sh scripts/install-hooks.sh` at the repo root) that runs this
audit on the staged files. The `git` skill runs it on prose before a commit. The audit skips numeric
ranges such as "52–55%", quoted string literals, and a block that follows a
`style-audit-ignore-next-block` marker (used for prompt text copied verbatim from upstream).

## Caveats

Adherence is probabilistic: the rules steer the model but cannot guarantee every sentence. They add
tokens to every request.
