#!/usr/bin/env bash
# Decides, per platform, how a commit reaches people: an over-the-air update
# or a store build (README: Over-the-air updates, "What a merge ships").
#
#   release-plan.sh <push|dispatch> <profile> <ios|android|all>
#
# Writes to $GITHUB_OUTPUT:
#   store  the store build matrix (a JSON array, possibly empty)
#   ota    the platforms to deploy over the air ("ios android", "ios", "")
#
# A push to main asks HotUpdater, per platform, whether a store build with this
# commit's native fingerprint is registered on `production`
# (`native-build find`). CI registers every store build it submits
# (`native-build import`, after the submit), so "found" means a binary with
# this exact native interface has gone to the store and this commit's
# JavaScript can reach it as an update. Not found means the native side
# changed (or nothing has registered yet, as on the first run): build for the
# store, as every merge did before.
#
# A failed lookup fails the run rather than reading as "not found": a store
# build cut because D1 hiccuped is forty minutes and a build number spent.
#
# A dispatch builds what it was asked for: `production` builds for the store,
# `ota` deploys over the air and fails if there is no store build to reach.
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

# "yes" when a registered store build has this commit's fingerprint, "no"
# when none has. Called on its own line and not inside an `if`, because bash
# suspends `set -e` inside a condition, and a lookup that failed there would
# quietly read as "no".
shipped() {
  local found
  found=$(cd apps/mobile && npx --no-install hot-updater native-build find -p "$1" -c production --json)
  jq -er 'if .nativeBuild == null then "no" else "yes" end' <<< "$found"
}

store=()
ota=()
for p in "${platforms[@]}"; do
  if [ "$event" = dispatch ] && [ "$profile" = production ]; then
    store+=("$(store_entry "$p")")
    continue
  fi
  answer=$(shipped "$p")
  if [ "$answer" = yes ]; then
    echo "$p: a store build has this fingerprint, so it goes over the air."
    ota+=("$p")
  elif [ "$event" = dispatch ]; then
    echo "::error::No store build on production has this commit's $p fingerprint, so an update would reach nobody. Build for the store instead (profile: production)."
    exit 1
  else
    echo "$p: no store build has this fingerprint (a native change), so it goes to the store."
    store+=("$(store_entry "$p")")
  fi
done

{
  echo "store=[$(IFS=,; echo "${store[*]-}")]"
  echo "ota=${ota[*]-}"
} >> "$GITHUB_OUTPUT"
