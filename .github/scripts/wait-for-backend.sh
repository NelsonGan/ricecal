#!/usr/bin/env bash
# Waits until the backend this commit ships with has deployed, so an
# over-the-air update never reaches a phone before the code it calls exists.
# Deploy the schema first, then the code that reads it: D1, the Workers, the
# edge functions, then the app (README: Deploying).
#
#   wait-for-backend.sh        before an update: everything below
#   wait-for-backend.sh schema before reading the OTA server's D1: the schema only
#
# A store build took long enough that the order held by itself. An update is
# out in minutes, so the update job runs this first. It waits for:
#
# - "Supabase Preview" on this commit: the Supabase GitHub integration's check,
#   which it posts on every commit to main once it has applied the migrations
#   and redeployed the edge functions.
# - "Cloudflare · D1 schema" and one "Cloudflare · Deploy <worker>" per
#   directory under `apps/cloudflare/workers` (what `cloudflare.yml` runs) on
#   the newest commit at or before this one that changed `apps/cloudflare`.
#   Not only this push's own commits: a push whose release was cancelled by the
#   next one may have changed a Worker that this commit's app now calls, and
#   that Worker has to be live too.
#
# Every one of them has to pass. Failed, cancelled or skipped stops the update:
# the app would call a backend that is not there. A check that never appears
# times out the same way.
#
# Needs GH_TOKEN with `checks: read` and the history up to this commit (the
# jobs that run it check out with fetch-depth 0).
set -uo pipefail

mode=${1:-all}
timeout=${WAIT_TIMEOUT_SECONDS:-1800}
deadline=$(( $(date +%s) + timeout ))

# The newest commit at or before this one that changed these paths, or empty.
last_change() {
  git log -1 --format=%H "$GITHUB_SHA" -- "$@"
}

# "<sha>\t<check name>" lines, one per check to wait for.
wanted=()
if [ "$mode" = schema ]; then
  if ! d1=$(last_change apps/cloudflare/d1); then
    echo "::error::Could not read the history of apps/cloudflare/d1 at $GITHUB_SHA."
    exit 1
  fi
  [ -n "$d1" ] && wanted+=("$d1"$'\t'"Cloudflare · D1 schema")
else
  wanted+=("$GITHUB_SHA"$'\t'"Supabase Preview")
  if ! cf=$(last_change apps/cloudflare .github/workflows/cloudflare.yml); then
    echo "::error::Could not read the history of apps/cloudflare at $GITHUB_SHA."
    exit 1
  fi
  if [ -n "$cf" ]; then
    wanted+=("$cf"$'\t'"Cloudflare · D1 schema")
    # The Workers that existed at that commit, found the way cloudflare.yml
    # finds them, so a new Worker is waited for without an edit here.
    while IFS= read -r worker; do
      wanted+=("$cf"$'\t'"Cloudflare · Deploy $worker")
    done < <(git ls-tree -d --name-only "$cf" apps/cloudflare/workers/ | xargs -n1 basename | sort)
  fi
fi
if [ "${#wanted[@]}" -eq 0 ]; then
  echo "Nothing to wait for."
  exit 0
fi
printf 'Waiting for:\n'; printf '  %s\n' "${wanted[@]}" | sed 's/\t/  /'

# Each commit's checks are read once a round, into a file per commit (bash 3
# on a Mac has no associative arrays, and this runs there too).
cache=$(mktemp -d)
trap 'rm -rf "$cache"' EXIT
api_failures=0
while :; do
  rm -f "$cache"/*
  pending=()
  passed=()
  for entry in "${wanted[@]}"; do
    sha=${entry%%$'\t'*}
    name=${entry#*$'\t'}
    if [ ! -f "$cache/$sha" ]; then
      if gh api "repos/$GITHUB_REPOSITORY/commits/$sha/check-runs?per_page=100" \
        --jq '.check_runs[] | [.name, .status, (.conclusion // "")] | @tsv' > "$cache/$sha"; then
        api_failures=0
      else
        # One failed call is not a failed check; five in a row (about a
        # minute) is not going to recover.
        api_failures=$((api_failures + 1))
        if [ "$api_failures" -ge 5 ]; then
          echo "::error::Could not read the checks of $sha from the GitHub API five times in a row."
          exit 1
        fi
        : > "$cache/$sha"
      fi
    fi
    # The newest run of a name: GitHub lists them newest first.
    line=$(awk -F'\t' -v n="$name" '$1 == n' "$cache/$sha" | head -n 1)
    if [ -z "$line" ]; then
      pending+=("$name on ${sha:0:7} (not started)")
      continue
    fi
    IFS=$'\t' read -r _ status conclusion <<< "$line"
    if [ "$status" != completed ]; then
      pending+=("$name on ${sha:0:7}")
    elif [ "$conclusion" = success ]; then
      passed+=("$name on ${sha:0:7}")
    else
      echo "::error::$name on ${sha:0:7} did not pass ($conclusion), so nothing that needs it goes out."
      exit 1
    fi
  done

  if [ "${#pending[@]}" -eq 0 ]; then
    printf 'Deployed:\n'; printf '  %s\n' "${passed[@]}"
    exit 0
  fi
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "::error::Still waiting after $timeout seconds for: ${pending[*]}"
    exit 1
  fi
  echo "Waiting for ${pending[*]}..."
  sleep 15
done
