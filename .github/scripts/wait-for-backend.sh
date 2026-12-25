#!/usr/bin/env bash
# Waits until the backend this commit ships with has deployed, so an
# over-the-air update never reaches a phone before the code it calls exists.
# Deploy the schema first, then the code that reads it: D1, the Workers, the
# edge functions, then the app (README: Deploying).
#
#   wait-for-backend.sh        before an update: Supabase, then Cloudflare
#   wait-for-backend.sh schema before reading the OTA server's D1: the schema
#
# A store build took long enough that the order held by itself. An update is
# out in minutes, so the update job runs this first. It waits for:
#
# - "Supabase Preview" on this commit: the Supabase GitHub integration's check,
#   which it posts on every commit to main once it has applied the migrations
#   and redeployed the edge functions. (Not in `schema` mode.) Or the same
#   check on a newer commit on main: when two merges land seconds apart,
#   Supabase deploys only the newer one and leaves the older one's check at
#   in_progress. The newer deploy carries this commit's backend.
# - A `cloudflare.yml` run on main that succeeded and includes the newest
#   change to `apps/cloudflare` at or before this commit: its schema job
#   applies every D1 schema and migration and its deploy jobs deploy every
#   Worker, so that change is live. In `schema` mode, the newest change to
#   `apps/cloudflare/d1` and that run's "Cloudflare · D1 schema" job only.
#
# The run is found from GitHub Actions, not from this push's commits: the
# change may be in an earlier push whose own release the next one cancelled,
# behind a merge commit, or in the middle of a push the workflow ran only for
# the last commit of. Any successful run that includes it will do, including
# one newer than this commit: a later run that failed leaves the versions the
# earlier one deployed in place.
#
# It fails when every run that includes the change has failed or been cancelled
# and none is still going, when GitHub cannot be read five times in a row, and
# when the deadline passes. Whatever it cannot positively confirm, it does not
# report as deployed.
#
# Needs GH_TOKEN with `actions: read` and `checks: read`, and the history up to
# this commit (the jobs that run it check out with fetch-depth 0).
set -uo pipefail

mode=${1:-all}
timeout=${WAIT_TIMEOUT_SECONDS:-1800}
deadline=$(( $(date +%s) + timeout ))
repo="repos/$GITHUB_REPOSITORY"

if [ "$mode" = schema ]; then
  paths=(apps/cloudflare/d1)
else
  paths=(apps/cloudflare .github/workflows/cloudflare.yml)
fi
# The newest change on main's own line of commits: `--first-parent`, so a merge
# commit stands for the branch it merged, as the workflow saw it.
if ! change=$(git log -1 --first-parent --format=%H "$GITHUB_SHA" -- "${paths[@]}"); then
  echo "::error::Could not read the history of ${paths[*]} at $GITHUB_SHA."
  exit 1
fi
[ -n "$change" ] && echo "Newest change to ${paths[*]} at or before ${GITHUB_SHA:0:7}: ${change:0:7}."

cache=$(mktemp -d)
trap 'rm -rf "$cache"' EXIT

# Every call to GitHub goes through here, in this shell (never inside `$(...)`,
# which would lose both the counter and the exit), and writes its answer to
# $answer. A failure returns 1; the fifth in a row ends the script.
api_failures=0
answer=""
api() {
  if answer=$(gh api "$@" 2> "$cache/err"); then
    api_failures=0
    return 0
  fi
  api_failures=$((api_failures + 1))
  if [ "$api_failures" -ge 5 ]; then
    echo "::error::Could not read GitHub's API five times in a row: $(tail -n 1 "$cache/err")"
    exit 1
  fi
  return 1
}

# Whether commit $1 includes the change: it is the change or a descendant of
# it. Asked of GitHub, since a run newer than this commit is not checked out,
# and remembered per commit once GitHub has answered. A comparison GitHub
# could not make reads as "no" this round and is asked again the next.
includes_change() {
  local sha=$1
  [ "$sha" = "$change" ] && return 0
  if [ ! -f "$cache/$sha" ]; then
    api "$repo/compare/$change...$sha" --jq '.status' || return 1
    printf '%s\n' "$answer" > "$cache/$sha"
  fi
  grep -qxE 'ahead|identical' "$cache/$sha"
}

# A run created before the change was committed cannot include it, so only
# later ones are compared.
[ -n "$change" ] && since=$(git log -1 --format=%ct "$change")

# Sets $cloudflare to ok, pending:<why> or failed:<why>.
cloudflare=""
check_cloudflare() {
  if ! api "$repo/actions/workflows/cloudflare.yml/runs?branch=main&per_page=50" \
    --jq ".workflow_runs[] | select(.event == \"push\" or .event == \"workflow_dispatch\")
          | select((.created_at | fromdateiso8601) >= $since)
          | [.id, .head_sha, .status, (.conclusion // \"\")] | @tsv"; then
    cloudflare="pending:GitHub did not answer"
    return
  fi
  local runs=$answer id sha status conclusion job_line verdict=""
  local going="" ended=""
  while IFS=$'\t' read -r id sha status conclusion; do
    [ -n "$sha" ] || continue
    includes_change "$sha" || continue
    if [ "$status" != completed ]; then
      going="cloudflare.yml on ${sha:0:7} is $status"
      continue
    fi
    if [ "$mode" = schema ]; then
      # The schema job alone: a Worker that failed to deploy does not stop
      # anybody reading the database.
      if ! api "$repo/actions/runs/$id/jobs?per_page=100" \
        --jq '.jobs[] | select(.name == "Cloudflare · D1 schema") | (.conclusion // "")'; then
        cloudflare="pending:GitHub did not answer"
        return
      fi
      job_line=$answer
      if [ "$job_line" = success ]; then verdict=ok; break; fi
      [ -n "$ended" ] || ended="the schema job of cloudflare.yml on ${sha:0:7}: ${job_line:-did not run}"
    elif [ "$conclusion" = success ]; then
      verdict=ok
      break
    else
      [ -n "$ended" ] || ended="cloudflare.yml on ${sha:0:7}: $conclusion"
    fi
  done <<< "$runs"

  if [ "$verdict" = ok ]; then
    cloudflare=ok
  elif [ -n "$going" ]; then
    cloudflare="pending:$going"
  elif [ -n "$ended" ]; then
    cloudflare="failed:no run that includes ${change:0:7} succeeded (newest: $ended)"
  else
    cloudflare="pending:no cloudflare.yml run on main includes ${change:0:7} yet"
  fi
}

# Whether Supabase has deployed a commit on main newer than this one, set in
# $newer_deployed, with what else the look found in $newer_note. Newest first,
# and only the newest 10: one success is enough. A commit that is not on main
# has no newer ones there (`diverged`). Asked every round, so a check that has
# ended without success is remembered rather than read again.
newer_deployed=""
newer_note=""
find_newer_deploy() {
  newer_deployed=""
  newer_note=""
  if ! api "$repo/compare/$GITHUB_SHA...main" \
    --jq 'select(.status == "ahead") | [.commits[].sha] | reverse | .[:10][]'; then
    newer_note=", and GitHub did not say what is newer on main"
    return
  fi
  local shas=$answer sha ended
  for sha in $shas; do
    ended=$cache/supabase-$sha
    if [ ! -f "$ended" ]; then
      if ! api "$repo/commits/$sha/check-runs?check_name=Supabase%20Preview&per_page=10" \
        --jq '.check_runs[0] // empty | select(.status == "completed") | (.conclusion // "")'; then
        newer_note=", and GitHub did not answer for ${sha:0:7}"
        return
      fi
      if [ "$answer" = success ]; then
        newer_deployed=$sha
        return
      fi
      [ -n "$answer" ] || continue
      printf '%s\n' "$answer" > "$ended"
    fi
    [ -n "$newer_note" ] || newer_note=", and on the newer ${sha:0:7} it ended as $(cat "$ended")"
  done
}

# Sets $supabase to ok, pending:<why> or failed:<why>.
supabase=""
check_supabase() {
  if ! api "$repo/commits/$GITHUB_SHA/check-runs?check_name=Supabase%20Preview&per_page=10" \
    --jq '.check_runs[0] // empty | [.status, (.conclusion // "")] | @tsv'; then
    supabase="pending:GitHub did not answer"
    return
  fi
  local status="" conclusion=""
  [ -z "$answer" ] || IFS=$'\t' read -r status conclusion <<< "$answer"
  case "$status:$conclusion" in
    completed:success)
      supabase=ok
      return
      ;;
    # Dropped rather than failed. GitHub closes a check left unfinished for two
    # weeks as stale, and a job can be run again later than that.
    completed:stale | completed:cancelled | completed:skipped) ;;
    completed:*)
      supabase="failed:Supabase Preview: $conclusion"
      return
      ;;
  esac
  find_newer_deploy
  if [ -n "$newer_deployed" ]; then
    echo "Supabase deployed ${newer_deployed:0:7}, which includes ${GITHUB_SHA:0:7}."
    supabase=ok
  elif [ -z "$status" ]; then
    supabase="pending:Supabase Preview has not started on ${GITHUB_SHA:0:7}$newer_note"
  elif [ "$status" = completed ]; then
    supabase="failed:Supabase Preview: $conclusion$newer_note"
  else
    supabase="pending:Supabase Preview is $status$newer_note"
  fi
}

while :; do
  states=()
  if [ -n "$change" ]; then
    check_cloudflare
    states+=("Cloudflare=$cloudflare")
  fi
  if [ "$mode" != schema ]; then
    check_supabase
    states+=("Supabase=$supabase")
  fi
  if [ "${#states[@]}" -eq 0 ]; then
    echo "Nothing to wait for."
    exit 0
  fi

  done_count=0
  for state in "${states[@]}"; do
    case "${state#*=}" in
      ok) done_count=$((done_count + 1)) ;;
      pending:*) ;;
      failed:*)
        echo "::error::${state%%=*}: ${state#*=failed:}. Nothing that needs it goes out."
        exit 1
        ;;
      *)
        # Anything not recognised is not a confirmation.
        echo "::error::${state%%=*} gave no clear answer (${state#*=}), so nothing goes out."
        exit 1
        ;;
    esac
  done
  if [ "$done_count" -eq "${#states[@]}" ]; then
    printf 'Deployed: %s\n' "${states[*]}"
    exit 0
  fi
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "::error::Still waiting after $timeout seconds: ${states[*]}"
    case "${states[*]}" in
      *"no cloudflare.yml run on main includes"*)
        echo "::error::GitHub may not have started cloudflare.yml for that change at all: its path filter reads only a push's first 300 files. Deploy the change with a new push that touches it, then re-run this job." ;;
    esac
    exit 1
  fi
  echo "Waiting: ${states[*]}"
  sleep 15
done
