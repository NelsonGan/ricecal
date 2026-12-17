#!/usr/bin/env bash
# Waits until the backend this commit ships has deployed, so an over-the-air
# update never reaches a phone before the code it calls exists. Deploy the
# schema first, then the code that reads it: D1, the Workers, the edge
# functions, then the app (README: Deploying).
#
# A store build took long enough that the order held by itself. An update is
# out in minutes, so the update job runs this first. It waits for:
#
# - "Supabase Preview", the Supabase GitHub integration's check, which it
#   posts on every commit to main once it has applied the migrations and
#   redeployed the edge functions.
# - When the push changed `apps/cloudflare`, "Cloudflare · D1 schema" and one
#   "Cloudflare · Deploy <worker>" per directory under
#   `apps/cloudflare/workers`, the checks `cloudflare.yml` runs for it.
#
# Every one of them has to pass. Failed, cancelled or skipped stops the update:
# the app would call a backend that is not there. A check that never appears
# times out the same way.
#
# Needs GH_TOKEN with `checks: read`, BEFORE (the commit before the push) and
# the history between the two (the update job checks out with fetch-depth 0).
set -uo pipefail

timeout=${WAIT_TIMEOUT_SECONDS:-1800}
deadline=$(( $(date +%s) + timeout ))
url="repos/$GITHUB_REPOSITORY/commits/$GITHUB_SHA/check-runs?per_page=100"

expected=("Supabase Preview")
# A diff that cannot be computed is not an empty one: without it nobody knows
# whether a Worker changed, so stop instead of assuming it did not.
if ! changed=$(git diff --name-only "${BEFORE:-HEAD~1}" "$GITHUB_SHA" -- apps/cloudflare .github/workflows/cloudflare.yml); then
  echo "::error::Could not compare ${BEFORE:-HEAD~1} with $GITHUB_SHA, so whether this push changed a Worker is unknown."
  exit 1
fi
if [ -n "$changed" ]; then
  echo "This push changed apps/cloudflare, so its Cloudflare deploy comes first."
  # Found the way cloudflare.yml finds them, so a new Worker is waited for
  # without an edit here.
  expected+=("Cloudflare · D1 schema")
  while IFS= read -r worker; do
    expected+=("Cloudflare · Deploy $worker")
  done < <(find apps/cloudflare/workers -mindepth 1 -maxdepth 1 -type d -exec basename {} \; | sort)
fi
echo "Waiting for: ${expected[*]}"

api_failures=0
while :; do
  if runs=$(gh api "$url" --jq '.check_runs[] | [.name, .status, (.conclusion // "")] | @tsv'); then
    api_failures=0
  else
    # One failed call is not a failed check; five in a row (about a minute)
    # is not going to recover.
    api_failures=$((api_failures + 1))
    if [ "$api_failures" -ge 5 ]; then
      echo "::error::Could not read this commit's checks from the GitHub API five times in a row."
      exit 1
    fi
    runs=""
  fi

  pending=()
  passed=()
  for name in "${expected[@]}"; do
    # The newest run of a name: GitHub lists them newest first.
    line=$(awk -F'\t' -v n="$name" '$1 == n' <<< "$runs" | head -n 1)
    if [ -z "$line" ]; then
      pending+=("$name (not started)")
      continue
    fi
    IFS=$'\t' read -r _ status conclusion <<< "$line"
    if [ "$status" != completed ]; then
      pending+=("$name")
    elif [ "$conclusion" = success ]; then
      passed+=("$name")
    else
      echo "::error::$name did not pass ($conclusion), so the update is not sent."
      exit 1
    fi
  done

  if [ "${#pending[@]}" -eq 0 ]; then
    echo "Deployed: ${passed[*]}."
    exit 0
  fi

  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "::error::Still waiting for the backend after $timeout seconds: ${pending[*]}"
    exit 1
  fi
  echo "Waiting for ${pending[*]}..."
  sleep 15
done
