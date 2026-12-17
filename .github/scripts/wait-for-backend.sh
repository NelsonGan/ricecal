#!/usr/bin/env bash
# Waits until the backend this commit ships with has deployed, so an
# over-the-air update never reaches a phone before the code it calls exists.
# Deploy the schema first, then the code that reads it: D1, the Workers, the
# edge functions, then the app (README: Deploying).
#
#   wait-for-backend.sh        before an update: Supabase and Cloudflare
#   wait-for-backend.sh schema before reading the OTA server's D1: Cloudflare
#
# A store build took long enough that the order held by itself. An update is
# out in minutes, so the update job runs this first. It waits for:
#
# - "Supabase Preview" on this commit: the Supabase GitHub integration's check,
#   which it posts on every commit to main once it has applied the migrations
#   and redeployed the edge functions. (Not in `schema` mode.)
# - A `cloudflare.yml` run on main that succeeded and includes the newest
#   change to `apps/cloudflare` at or before this commit. That run's schema job
#   applies every D1 schema and migration and its deploy jobs deploy every
#   Worker, so one successful run covers all of them. The run is found from
#   GitHub, not from this push's commits: the change may be an earlier push
#   whose own release the next push cancelled, a merge commit, or a commit in
#   the middle of a push the workflow ran only for the last of; and a newer run
#   than this commit, which deployed this change and more, counts too.
#
# Anything else stops the update: a failed run, a commit that changed a Worker
# with no run that covers it, a check that never appears (it times out).
#
# Needs GH_TOKEN with `actions: read` and `checks: read`, and the history up to
# this commit (the jobs that run it check out with fetch-depth 0).
set -uo pipefail

mode=${1:-all}
timeout=${WAIT_TIMEOUT_SECONDS:-1800}
deadline=$(( $(date +%s) + timeout ))
repo="repos/$GITHUB_REPOSITORY"

# The newest change on main's own line of commits: `--first-parent`, so a merge
# commit stands for the branch it merged, as the workflow saw it.
if ! cf=$(git log -1 --first-parent --format=%H "$GITHUB_SHA" -- apps/cloudflare .github/workflows/cloudflare.yml); then
  echo "::error::Could not read the history of apps/cloudflare at $GITHUB_SHA."
  exit 1
fi
[ -n "$cf" ] && echo "Newest Cloudflare change at or before ${GITHUB_SHA:0:7}: ${cf:0:7}."

cache=$(mktemp -d)
trap 'rm -rf "$cache"' EXIT
api_failures=0
api() {
  if gh api "$@"; then
    api_failures=0
    return 0
  fi
  # One failed call is not a failed deploy; five in a row is not going away.
  api_failures=$((api_failures + 1))
  if [ "$api_failures" -ge 5 ]; then
    echo "::error::Could not read GitHub's API five times in a row."
    exit 1
  fi
  return 1
}

# Whether `$1` includes the change: it is the change, or a descendant of it.
# Asked of GitHub, because a run newer than this commit is not checked out.
includes_change() {
  local sha=$1
  [ "$sha" = "$cf" ] && return 0
  if [ ! -f "$cache/$sha" ]; then
    api "$repo/compare/$cf...$sha" --jq '.status' > "$cache/$sha" || { rm -f "$cache/$sha"; return 1; }
  fi
  grep -qxE 'ahead|identical' "$cache/$sha"
}

# Prints "ok", "pending <why>" or "failed <why>" for the Cloudflare deploy.
cloudflare_state() {
  local runs sha status conclusion
  runs=$(api "$repo/actions/workflows/cloudflare.yml/runs?branch=main&per_page=30" \
    --jq '.workflow_runs[] | select(.event == "push" or .event == "workflow_dispatch")
          | [.head_sha, .status, (.conclusion // "")] | @tsv') || { echo "pending (GitHub did not answer)"; return; }
  # Newest first: the first run that includes the change decides.
  while IFS=$'\t' read -r sha status conclusion; do
    [ -n "$sha" ] || continue
    includes_change "$sha" || continue
    if [ "$status" != completed ]; then
      echo "pending (cloudflare.yml on ${sha:0:7} is $status)"
    elif [ "$conclusion" = success ]; then
      echo "ok"
    elif [ "$conclusion" = cancelled ]; then
      # Cancelled by a newer push to apps/cloudflare, whose run is next.
      echo "pending (cloudflare.yml on ${sha:0:7} was cancelled; waiting for a newer one)"
    else
      echo "failed (cloudflare.yml on ${sha:0:7}: $conclusion)"
    fi
    return
  done <<< "$runs"
  echo "pending (no cloudflare.yml run on main includes ${cf:0:7} yet)"
}

supabase_state() {
  local line status conclusion
  line=$(api "$repo/commits/$GITHUB_SHA/check-runs?check_name=Supabase%20Preview&per_page=10" \
    --jq '.check_runs[0] // empty | [.status, (.conclusion // "")] | @tsv') || { echo "pending (GitHub did not answer)"; return; }
  if [ -z "$line" ]; then
    echo "pending (Supabase Preview has not started on ${GITHUB_SHA:0:7})"
    return
  fi
  IFS=$'\t' read -r status conclusion <<< "$line"
  if [ "$status" != completed ]; then
    echo "pending (Supabase Preview is $status)"
  elif [ "$conclusion" = success ]; then
    echo "ok"
  else
    echo "failed (Supabase Preview: $conclusion)"
  fi
}

while :; do
  states=()
  [ -n "$cf" ] && states+=("Cloudflare: $(cloudflare_state)")
  [ "$mode" = schema ] || states+=("Supabase: $(supabase_state)")
  if [ "${#states[@]}" -eq 0 ]; then
    echo "Nothing to wait for."
    exit 0
  fi

  waiting=0
  for state in "${states[@]}"; do
    case "$state" in
      *": failed"*)
        echo "::error::$state. Nothing that needs it goes out."
        exit 1
        ;;
      *": pending"*) waiting=1 ;;
    esac
  done
  if [ "$waiting" -eq 0 ]; then
    printf 'Deployed: %s\n' "${states[@]}"
    exit 0
  fi
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "::error::Still waiting after $timeout seconds: ${states[*]}"
    exit 1
  fi
  echo "Waiting: ${states[*]}"
  sleep 15
done
