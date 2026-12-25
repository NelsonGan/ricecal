#!/usr/bin/env bash
# Whether a push to main can change the app: `app=true` or `app=false` in
# $GITHUB_OUTPUT. deploy.yml's `store_plan` builds for the stores, and `plan`
# sends an update, only when it can.
#
#   push-changes-app.sh <the commit main was at before the push>
#
# Needs NON_APP_PATHS (deploy.yml): the paths that cannot reach the app. The
# push's own range counts, since it may hold several commits. Anything that
# cannot be read counts as an app change: a build too many costs a build, one
# too few is a release nobody notices is missing.
set -uo pipefail

before=${1:-}
work=$(mktemp -d)
answer() {
  echo "app=$1" >> "$GITHUB_OUTPUT"
  exit 0
}

if [ -z "${NON_APP_PATHS:-}" ] || [ -z "$before" ] || [ "$before" = 0000000000000000000000000000000000000000 ]; then
  echo "The push names no range to compare; treating it as an app change."
  answer true
fi
# `store_plan` checks out one commit, so the other end may have to be fetched.
# Its file list is enough.
git cat-file -e "$before^{commit}" 2> /dev/null \
  || git fetch --quiet --no-tags --depth=1 --filter=blob:none origin "$before" \
  || true
# core.quotePath=false, or git quotes a non-ASCII path and no prefix matches it.
if ! git -c core.quotePath=false diff --name-only --no-renames "$before" HEAD > "$work/changed"; then
  echo "The push's changes could not be read; treating it as an app change."
  answer true
fi

# To a file rather than a pipe: under pipefail a reader that stops early hands
# its writer's SIGPIPE to the `if` on a big diff, which reads as "no app
# change" (Money2Time lost a release to that once). grep exits 1 when nothing
# is left and 2 when the pattern itself is broken.
status=0
grep -vE "$NON_APP_PATHS" "$work/changed" > "$work/app" || status=$?
if [ "$status" -gt 1 ]; then
  echo "NON_APP_PATHS could not be matched; treating the push as an app change."
  answer true
fi
if [ -s "$work/app" ]; then
  echo "App changes:"
  sed 's/^/  /' "$work/app"
  answer true
fi
echo "Nothing in this push reaches the app, so no store build and no update:"
sed 's/^/  /' "$work/changed"
answer false
