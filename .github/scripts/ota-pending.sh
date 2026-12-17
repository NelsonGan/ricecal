#!/usr/bin/env bash
# Prints the platforms this commit has not yet been sent to as an update, so a
# second `ota` dispatch of the same commit, or "Re-run failed jobs" after a
# deploy that succeeded and a later step that failed, sends nothing twice. A
# repeated bundle is a new bundle id: every phone would download it again.
#
#   ota-pending.sh <ios android|ios|android>
#
# Run from apps/mobile with the OTA server's D1 credentials. Reads only.
#
# "Sent" is an enabled release on `production` for the platform whose message
# ends in this commit's "(<sha7>)", which is how the Deploy step writes it. A
# disabled one does not count: dispatching a rolled-back commit again is a
# deliberate re-release. A lookup that fails fails the step, rather than read
# as "not sent" and deploy twice.
set -euo pipefail

marker="(${GITHUB_SHA::7})"
pending=()
for p in $1; do
  if ! releases=$(npx --no-install hot-updater bundle list -c production -p "$p" --limit 50 --json); then
    echo "::error::Could not list the $p releases on production, so this run cannot tell whether this commit was already sent." >&2
    exit 1
  fi
  if ! sent=$(jq -er --arg marker "$marker" '
      if type != "array" then error("not a list") else
        [.[] | select((.enabled == true or .enabled == 1) and ((.message // "") | endswith($marker)))]
        | if length == 0 then "" else (.[0] | "\(.id) at \(.rollout_cohort_count / 10)%") end
      end' <<< "$releases"); then
    echo "::error::The $p release list was not a list: $releases" >&2
    exit 1
  fi
  if [ -n "$sent" ]; then
    echo "::notice::$p already has this commit's update ($sent), so it is not sent again. To change its rollout, see README: Over-the-air updates, \"Rolling out and rolling back\"." >&2
  else
    pending+=("$p")
  fi
done
echo "${pending[*]-}"
