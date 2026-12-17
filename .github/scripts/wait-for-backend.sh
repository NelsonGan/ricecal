#!/usr/bin/env bash
# Waits until the backend this commit ships has deployed, so an over-the-air
# update never reaches a phone before the code it calls exists. Deploy the
# schema first, then the code that reads it: D1, the Workers, the edge
# functions, then the app (README: Deploying).
#
# A store build took long enough that the order held by itself. An update is
# out in minutes, so the update job runs this first:
#
# - "Supabase Preview", the Supabase GitHub integration's check, which it
#   posts on every commit to main once it has applied the migrations and
#   redeployed the edge functions.
# - When the push changed `apps/cloudflare`, every "Cloudflare · D1 schema"
#   and "Cloudflare · Deploy <worker>" check of this commit (`cloudflare.yml`).
#
# Any of them failing stops the update: the app would call a backend that is
# not there. A check that never appears times out the same way.
#
# Needs GH_TOKEN with `checks: read`, and BEFORE, the commit before the push.
set -uo pipefail

timeout=${WAIT_TIMEOUT_SECONDS:-1800}
deadline=$(( $(date +%s) + timeout ))
url="repos/$GITHUB_REPOSITORY/commits/$GITHUB_SHA/check-runs?per_page=100"

cloudflare=0
if git diff --name-only "${BEFORE:-HEAD~1}" "$GITHUB_SHA" -- apps/cloudflare .github/workflows/cloudflare.yml 2>/dev/null | grep -q .; then
  cloudflare=1
  echo "This push changed apps/cloudflare, so its Cloudflare deploy comes first."
fi

api_failures=0
while :; do
  if runs=$(gh api "$url" --jq '.check_runs[] | [.name, .status, (.conclusion // "")] | @tsv'); then
    api_failures=0
  else
    api_failures=$((api_failures + 1))
    if [ "$api_failures" -ge 5 ]; then
      echo "::error::Could not read this commit's checks from the GitHub API five times in a row."
      exit 1
    fi
    runs=""
  fi

  # The newest run of each name, as GitHub lists them newest first.
  wanted=$(awk -F'\t' -v cf="$cloudflare" '
    $1 == "Supabase Preview" || (cf == 1 && ($1 == "Cloudflare · D1 schema" || $1 ~ /^Cloudflare · Deploy /)) {
      if (!seen[$1]++) print
    }' <<< "$runs")

  failed=$(awk -F'\t' '$2 == "completed" && $3 != "success" && $3 != "skipped" { print $1 " (" $3 ")" }' <<< "$wanted")
  if [ -n "$failed" ]; then
    echo "::error::The backend did not deploy, so the update is not sent: $failed"
    exit 1
  fi

  pending=$(awk -F'\t' '$2 != "completed" { print $1 }' <<< "$wanted")
  have_supabase=$(awk -F'\t' '$1 == "Supabase Preview"' <<< "$wanted")
  have_cloudflare=$(awk -F'\t' '$1 ~ /^Cloudflare · Deploy /' <<< "$wanted")
  if [ -z "$pending" ] && [ -n "$have_supabase" ] && { [ "$cloudflare" -eq 0 ] || [ -n "$have_cloudflare" ]; }; then
    echo "Deployed:"
    cut -f1 <<< "$wanted" | sed 's/^/  /'
    exit 0
  fi

  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "::error::Still waiting for the backend after $timeout seconds:${pending:+ $pending}${have_supabase:- Supabase Preview has not appeared}"
    exit 1
  fi
  echo "Waiting for the backend${pending:+: $(tr '\n' ' ' <<< "$pending")}..."
  sleep 15
done
