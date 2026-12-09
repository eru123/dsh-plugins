#!/usr/bin/env sh
# Run from the repo root by the installed hook. Audits staged prose and source files against the
# writing style; exits non-zero to stop the commit. Bypass once with `git commit --no-verify`.
set -eu
root=$(git rev-parse --show-toplevel)
cd "$root"
audit=plugins/dsh-writing-style/scripts/audit-style.mjs
[ -f "$audit" ] || { echo "pre-commit: style audit script missing; skipping"; exit 0; }
staged=$(git diff --cached --name-only --diff-filter=ACMR | grep -Ev '(^|/)(pnpm-lock\.yaml|package-lock\.json|\.orig)$' || true)
[ -n "$staged" ] || exit 0
# shellcheck disable=SC2086
node "$audit" $staged || {
  echo
  echo "pre-commit: writing-style violations above. Fix them, or bypass once with: git commit --no-verify"
  exit 1
}
