#!/usr/bin/env bash
# Decides, per platform, how a commit reaches people: a store build, an
# over-the-air update, or neither (README: Over-the-air updates, "What a merge
# ships").
#
#   release-plan.sh <push|dispatch> <profile> <ios|android|all>
#
# Writes to $GITHUB_OUTPUT:
#   store  the store build matrix (a JSON array, possibly empty)
#   ota    the platforms to deploy over the air ("ios android", "ios", "")
#
# Both a push and an `ota` dispatch ask HotUpdater, per platform, whether a
# store build with this commit's native fingerprint is registered on
# `production` (`native-build find`). CI registers every store build it submits
# (`native-build import`, after the submit), so "found" means a binary with this
# exact native interface has gone to the store and this commit's JavaScript can
# reach it as an update.
#
# A push never sends an update: updates go out only when somebody dispatches
# `ota`. So on a push, found means nothing to release (the change waits for
# that dispatch or the next store build), and not found means the native side
# changed (or nothing has registered yet, as on the first run): build for the
# store, as every merge did before.
#
# A failed lookup fails the run rather than reading as "not found": a store
# build cut because D1 hiccuped is forty minutes and a build number spent.
#
# A dispatch builds what it was asked for: `production` builds for the store,
# `ota` deploys over the air and fails if there is no store build to reach.
# An `ota` dispatch then drops each platform that already has this commit's
# update, and refuses one that has a newer one (`ota-pending.sh`), so a
# repeat stops here rather than after the update job's waits.
# `development` never comes here.
set -euo pipefail

event="$1" profile="$2" platform="$3"
case "$platform" in
  all) platforms=(ios android) ;;
  ios | android) platforms=("$platform") ;;
  *) echo "::error::Unknown platform: $platform" >&2; exit 2 ;;
esac

store_entry() {
  case "$1" in
    ios) echo '{"platform":"ios","label":"iOS","os":"xcode-27","profile":"production"}' ;;
    android) echo '{"platform":"android","label":"Android","os":"ubuntu-latest","profile":"production"}' ;;
  esac
}

# Prints "yes" when a registered store build has this commit's fingerprint
# and "no" when none has, and exits non-zero for anything else. Bash clears
# `set -e` inside a command substitution and inside a condition, so neither
# the lookup's status nor the parse is left to it: each is checked here, and
# the caller checks this function's status the same way.
shipped() {
  local found
  if ! found=$(cd apps/mobile && npx --no-install hot-updater native-build find -p "$1" -c production --json); then
    echo "::error::The $1 store build lookup failed, so this run cannot tell an update from a store build." >&2
    return 1
  fi
  # Exactly one JSON document, for the platform and channel asked about, whose
  # `nativeBuild` is none or a build with an id. Anything else is not an
  # answer, and guessing from it would cut a store build or send an update
  # nobody receives.
  if ! jq -ser --arg platform "$1" '
      if length == 1 and (.[0] | type) == "object"
         and .[0].platform == $platform and .[0].channel == "production"
         and (.[0] | has("nativeBuild"))
         and (.[0].nativeBuild == null
              or ((.[0].nativeBuild | type) == "object" and (.[0].nativeBuild.id | type) == "string"))
      then (if .[0].nativeBuild == null then "no" else "yes" end)
      else error("unexpected answer") end' <<< "$found"; then
    echo "::error::The $1 store build lookup answered something other than one build or none: $found" >&2
    return 1
  fi
}

store=()
ota=()
held=()
for p in "${platforms[@]}"; do
  if [ "$event" = dispatch ] && [ "$profile" = production ]; then
    store+=("$(store_entry "$p")")
    continue
  fi
  if ! answer=$(shipped "$p"); then exit 1; fi
  if [ "$answer" = yes ] && [ "$event" = dispatch ]; then
    echo "$p: a store build has this fingerprint, so it goes over the air."
    ota+=("$p")
  elif [ "$answer" = yes ]; then
    echo "$p: a store build has this fingerprint, so nothing is released. Dispatch this workflow with profile ota to send it as an update."
    held+=("$p")
  elif [ "$event" = dispatch ]; then
    echo "::error::No store build on production has this commit's $p fingerprint, so an update would reach nobody. Build for the store instead (profile: production)."
    exit 1
  else
    echo "$p: no store build has this fingerprint (a native change), so it goes to the store."
    store+=("$(store_entry "$p")")
  fi
done

if [ "$event" = dispatch ] && [ "${#ota[@]}" -gt 0 ]; then
  if ! pending=$(cd apps/mobile && ../../.github/scripts/ota-pending.sh "${ota[*]}"); then exit 1; fi
  read -r -a ota <<< "$pending"
  if [ "${#ota[@]}" -eq 0 ] && [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    echo "### Nothing sent: this commit's update is already out on every platform asked for" >> "$GITHUB_STEP_SUMMARY"
  fi
fi

# Said where the run's page shows it, so a merge that released nothing does
# not read as a release that went missing.
if [ "${#held[@]}" -gt 0 ] && [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "### No update sent for ${held[*]}"
    echo
    echo "This commit's native fingerprint matches a store build, so it needs no store build, and updates are sent only by hand:"
    echo "run **CI / CD** from \`main\` with profile \`ota\` (README: Over-the-air updates)."
  } >> "$GITHUB_STEP_SUMMARY"
fi

{
  echo "store=[$(IFS=,; echo "${store[*]-}")]"
  echo "ota=${ota[*]-}"
} >> "$GITHUB_OUTPUT"
