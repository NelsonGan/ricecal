#!/usr/bin/env bash
# Decides, per platform, how a commit reaches people (README: Over-the-air
# updates, "What a merge ships"). Money2Time's CI / CD decides the same way.
#
#   release-plan.sh <push|dispatch|schedule> <profile> <ios|android|all>
#
# Writes to $GITHUB_OUTPUT:
#   store    the store build matrix (a JSON array, possibly empty)
#   ota      the platforms to send an update to ("ios android", "ios", "")
#   version  a store build's version (store-version.sh), or for an update the
#            newest store build's, which its source maps are labelled with
#
# A push to main, and an `ota` dispatch, is an update: to `beta` at once and
# to `production` an hour later (deploy.yml's `beta`, `soak`, `promote`). Per
# platform it asks HotUpdater whether a store build with this commit's native
# fingerprint is registered on `production` (`native-build find`); CI
# registers every store build it uploads (deploy.yml's `register`), so
# "found" means a binary with this exact native interface is in the store and
# this commit's JavaScript can reach it. A push skips a platform with none (a
# native change: it ships with the next store build); a dispatch, which asked
# for it, fails. It then drops each platform whose beta already has this
# commit's update (`ota-pending.sh`); a push also steps aside for a newer
# merge's update there, and a dispatch fails on one.
#
# Monday's `schedule`, and a `production` dispatch, is a store build. Monday
# skips a platform whose app has not changed since its last store build (the
# `store-build/<platform>/<version>` tag `register` pushes). The version is the
# next one after every registered store build (store-version.sh), so on main a
# failed lookup fails the run rather than reuse a version.
#
# A failed lookup fails the run rather than reading as "not found".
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
    echo "::error::The $1 store build lookup failed, so this run cannot tell whether an update can reach anybody." >&2
    return 1
  fi
  # Exactly one JSON document, for the platform and channel asked about, whose
  # `nativeBuild` is none or a build with an id. Anything else is not an
  # answer, and guessing from it could send an update nobody receives.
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
updates=""
version=""
summary() { [ -z "${GITHUB_STEP_SUMMARY:-}" ] || echo "$*" >> "$GITHUB_STEP_SUMMARY"; }

if [ "$event" = schedule ] || [ "$profile" = production ]; then
  recorded=""
  if [ -n "${HOT_UPDATER_CLOUDFLARE_API_TOKEN:-}" ]; then
    if ! recorded=$(.github/scripts/store-builds.sh versions); then
      echo "::error::Could not read the registered store builds, so the next version is unknown. Re-run." >&2
      exit 1
    fi
  elif [ "${SUBMIT:-true}" != false ]; then
    echo "::error::An uploaded store build runs only from main." >&2
    exit 1
  fi
  for p in "${platforms[@]}"; do
    if [ "$event" = schedule ]; then
      last=$(.github/scripts/store-builds.sh last-commit "$p")
      if [ -n "$last" ]; then
        git -c core.quotePath=false diff --name-only --no-renames "$last" HEAD > "${RUNNER_TEMP:-/tmp}/since-store.txt"
        if ! grep -vE "$NON_APP_PATHS" "${RUNNER_TEMP:-/tmp}/since-store.txt" > /dev/null; then
          echo "No app change since the last $p store build (${last::7}): not building it."
          summary "### $p: no app change since the last store build, nothing built"
          continue
        fi
      fi
    fi
    store+=("$(store_entry "$p")")
  done
  # One version a line, split on purpose.
  # shellcheck disable=SC2086
  version=$(.github/scripts/store-version.sh "$(jq -r .version apps/mobile/version.json)" $recorded)
  if [ "${#store[@]}" -gt 0 ]; then
    echo "Store version: $version"
    summary "### Store builds: version $version"
  fi
else
  for p in "${platforms[@]}"; do
    if ! answer=$(shipped "$p"); then exit 1; fi
    if [ "$answer" = yes ]; then
      echo "$p: a store build has this fingerprint, so it gets an update."
      ota+=("$p")
    elif [ "$event" = push ]; then
      echo "::notice::No update for $p: no store build on production has this commit's fingerprint. It ships with the next store build (Monday, or deploy.yml with profile production)."
      summary "### $p: no update, this commit needs a store build"
    else
      echo "::error::No store build on production has this commit's $p fingerprint, so an update would reach nobody. Build for the store instead (profile: production)."
      exit 1
    fi
  done
  # Every platform the update is for, sent now or before: `promote` takes
  # them to production, so a re-run whose beta deploy sends nothing (it
  # already went) still promotes.
  updates="${ota[*]-}"
  if [ "${#ota[@]}" -gt 0 ]; then
    on_newer=fail
    [ "$event" = push ] && on_newer=skip
    if ! pending=$(cd apps/mobile && CHANNEL=beta ROLLOUT=100 ON_NEWER=$on_newer ../../.github/scripts/ota-pending.sh "${ota[*]}"); then exit 1; fi
    read -r -a ota <<< "$pending"
    if [ "${#ota[@]}" -eq 0 ]; then
      summary "### Nothing sent: beta already has this commit's update, or a newer one"
    fi
    # Only a label for the update's source maps: the newest registered store
    # version, or version.json's when the registry cannot say.
    version=$(.github/scripts/store-builds.sh versions 2> /dev/null | sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1) || version=""
    [ -n "$version" ] || version=$(jq -r .version apps/mobile/version.json)
  fi
fi

{
  echo "store=[$(IFS=,; echo "${store[*]-}")]"
  echo "ota=${ota[*]-}"
  echo "updates=$updates"
  echo "version=$version"
} >> "$GITHUB_OUTPUT"
