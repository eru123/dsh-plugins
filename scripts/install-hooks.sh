#!/usr/bin/env sh
# Install this repo's git hooks. Run once per clone: sh scripts/install-hooks.sh
set -eu
root=$(git rev-parse --show-toplevel)
hooks=$(git rev-parse --git-path hooks)
mkdir -p "$hooks"
for hook in pre-commit; do
  printf '#!/usr/bin/env sh\nexec sh "%s/scripts/hooks/%s.sh" "$@"\n' "$root" "$hook" > "$hooks/$hook"
  chmod +x "$hooks/$hook"
  echo "installed $hooks/$hook"
done
