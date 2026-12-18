#!/usr/bin/env bash
# What the weekly store build needs to know about the store builds before it
# (README: Over-the-air updates, "What a merge ships").
#
#   store-builds.sh versions
#       every version a registered store build on `production` has, one a
#       line, from the OTA server's `native_builds` table (`register` imports
#       each uploaded build). Exit 2 when the database could not be asked.
#   store-builds.sh last-commit <ios|android>
#       the commit of the newest uploaded store build of the platform, from
#       the `store-build/<platform>/<version>` tag `register` pushes, or
#       nothing when there is none. The registry does not keep commits.
#
# `versions` needs HOT_UPDATER_CLOUDFLARE_ACCOUNT_ID and
# HOT_UPDATER_CLOUDFLARE_API_TOKEN (D1 read). Talks to the D1 HTTP API with
# curl, so it needs neither wrangler nor node_modules. Money2Time keeps both in
# its own `money2time_store_builds` table instead (ota-store-builds.sh).
set -uo pipefail

DATABASE_ID=e5a945a6-3032-4e79-84ee-864f887d8dd2

case "${1:-}" in
  versions)
    if [ -z "${HOT_UPDATER_CLOUDFLARE_ACCOUNT_ID:-}" ] || [ -z "${HOT_UPDATER_CLOUDFLARE_API_TOKEN:-}" ]; then
      echo "HOT_UPDATER_CLOUDFLARE_ACCOUNT_ID and HOT_UPDATER_CLOUDFLARE_API_TOKEN are required." >&2
      exit 2
    fi
    body=$(jq -nc --arg sql "SELECT DISTINCT n.native_app_version AS version FROM native_builds n
      JOIN channels c ON c.id = n.channel_id
      WHERE c.name = 'production' AND n.native_app_version IS NOT NULL" '{sql: $sql, params: []}')
    response=$(curl -sS --fail-with-body --max-time 20 --retry 2 \
      -H "Authorization: Bearer $HOT_UPDATER_CLOUDFLARE_API_TOKEN" \
      -H 'Content-Type: application/json' \
      -d "$body" \
      "https://api.cloudflare.com/client/v4/accounts/$HOT_UPDATER_CLOUDFLARE_ACCOUNT_ID/d1/database/$DATABASE_ID/query") || {
      echo "D1 query failed: $(jq -c '.errors // .' <<<"$response" 2>/dev/null || echo "$response")" >&2
      exit 2
    }
    jq -er '.success == true' <<<"$response" > /dev/null || {
      echo "D1 query failed: $(jq -c '.errors' <<<"$response")" >&2
      exit 2
    }
    jq -r '.result[0].results[].version' <<<"$response"
    ;;
  last-commit)
    case "${2:-}" in ios | android) ;; *) echo "usage: $0 last-commit <ios|android>" >&2; exit 2 ;; esac
    # The newest by version, not by date: a tag is only ever pushed for a
    # version newer than every one before it.
    tag=$(git tag --list "store-build/$2/*" | sort -t/ -k3,3V | tail -n 1)
    [ -z "$tag" ] || git rev-parse --verify --quiet "$tag^{commit}"
    ;;
  *)
    echo "usage: $0 versions | last-commit <ios|android>" >&2
    exit 2
    ;;
esac
