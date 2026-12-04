#!/bin/sh
# Typechecks and tests the Deno edge functions, which sit outside the pnpm
# workspace and so outside turbo. `pnpm check` runs this; the functions job in
# supabase-migrations.yml runs it too, so the two cannot drift.
#
# `--no-lock` because a lockfile left in a function directory is one the
# Supabase bundler picks up: writing them once took the deployed script from
# 738 kB to 1.8 MB, which is cold-start time on every scan.
set -eu
cd "$(dirname "$0")/../functions"

if ! command -v deno >/dev/null 2>&1; then
  # CI sets REQUIRE_DENO, so a broken Deno setup fails rather than skips.
  if [ -n "${REQUIRE_DENO:-}" ]; then
    echo "functions:check FAILED: deno is not installed." >&2
    exit 1
  fi
  echo "functions:check SKIPPED: deno is not installed, so the edge functions were not checked." >&2
  echo "Install it (brew install deno) to run what CI's supabase-migrations.yml runs." >&2
  exit 0
fi

# One entrypoint per function, each with its own import map, which is what
# teaches Deno that `@supabase/supabase-js` is a dependency rather than a bare
# specifier. `_shared` is checked through each function that imports it.
for fn in */; do
  name="${fn%/}"
  [ -f "$name/deno.json" ] || continue
  echo "== deno check $name"
  deno check --quiet --no-lock --config "$name/deno.json" "$name/index.ts"
done

# `--allow-env` because `llm.ts` reads OPENROUTER_* at module load; nothing
# under test touches the network.
deno test --quiet --no-lock --allow-env --config scan-meal/deno.json _shared/
deno test --quiet --no-lock --allow-env --config social/deno.json social/ photos/
deno test --quiet --no-lock --config groups/deno.json groups/
