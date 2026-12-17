#!/usr/bin/env bash
# Checks that JavaScript bundled from this environment file can reach the
# update server, before anything built from it ships (README: Over-the-air
# updates).
#
#   check-ota-env.sh <env file>     # an `eas env:pull production` file
#
# A store build or an update that cannot ask https://ota.ricecal.app for the
# next update can only be fixed by another store release: every phone running
# it is stuck on it. So this refuses:
#
# - `EXPO_PUBLIC_HOT_UPDATER_URL` (production always uses the default server);
# - `HOT_UPDATER_CHANNEL` (production builds embed `production`);
# - analytics switched off (a store build never is);
# - a client key the server does not accept right now, found by asking it what
#   a phone asks: the catalog of a scope with no updates, which answers 404
#   with `x-hot-updater-catalog: none` to a good key and 401 to a bad one.
set -euo pipefail

file="$1"
[ -f "$file" ] || { echo "::error::$file does not exist."; exit 1; }

if grep -q '^EXPO_PUBLIC_HOT_UPDATER_URL=' "$file"; then
  echo "::error::EXPO_PUBLIC_HOT_UPDATER_URL is set in the production environment; production only ever talks to https://ota.ricecal.app."
  exit 1
fi
if grep -q '^HOT_UPDATER_CHANNEL=' "$file"; then
  echo "::error::HOT_UPDATER_CHANNEL is set in the production environment."
  exit 1
fi
if grep -Eiq '^EXPO_PUBLIC_(ANALYTICS|GA4)_ENABLED=["'"'"']?false["'"'"']?[[:space:]]*$' "$file"; then
  echo "::error::The production environment switches analytics off, which a store build would not."
  exit 1
fi

raw=$(sed -n 's/^EXPO_PUBLIC_HOT_UPDATER_API_KEY=//p' "$file" | tail -n 1)
if [ -z "$raw" ]; then
  echo "::error::EXPO_PUBLIC_HOT_UPDATER_API_KEY is not in the production environment."
  exit 1
fi
# The file may quote the value; the binary gets what is inside. A key is made
# of URL-safe characters only, so anything else means the value the probe
# would send and the value the app would carry could differ: refuse it.
key=$raw
if [[ $key == \"*\" ]]; then key=${key:1:${#key}-2}; fi
if ! [[ $key =~ ^[A-Za-z0-9_-]{16,}$ ]]; then
  echo "::error::EXPO_PUBLIC_HOT_UPDATER_API_KEY is not a client key HotUpdater issues (letters, digits, - and _ only)."
  exit 1
fi
echo "::add-mask::$key"

headers=$(mktemp)
trap 'rm -f "$headers"' EXIT
zeros=$(printf '0%.0s' $(seq 64))
if ! status=$(curl -sS --retry 3 --max-time 20 -o /dev/null -D "$headers" -w '%{http_code}' -H "x-api-key: $key" \
  "https://ota.ricecal.app/release-catalogs/fingerprint/ios/cHJvZHVjdGlvbg/$zeros"); then
  echo "::error::Could not reach the update server to check the production client key."
  exit 1
fi
if [ "$status" = 200 ] || { [ "$status" = 404 ] && grep -qi '^x-hot-updater-catalog: none' "$headers"; }; then
  echo "The update server accepts the production client key."
else
  echo "::error::The update server answered $status to the production client key, so nothing built with it could ask for an update."
  exit 1
fi
