# Working in this repo

RiceCal: an Expo app (`apps/mobile`), its Supabase backend (`apps/supabase`: schema,
pgTAP, Deno edge functions), Cloudflare Workers and D1 (`apps/cloudflare`), the
website ricecal.app (`apps/web`, built by vinext, not Next.js) and the App Studio
for store assets (`apps/app-studio`).

**[README.md](README.md) is the documentation**, including "Rules you must not
break", each of which records a bug that shipped. Read the section you touch.

**`pnpm check` before you say you are done.** It runs typecheck, every test suite,
lint, the repo rules in `scripts/repo-rules.test.mjs` and the edge functions'
`deno check` and `deno test`. A failing rule says what to do.

## What no check can catch

- **The app is released, so the backend can only be extended.** A store binary
  calls Supabase and the Workers forever. An OTA update reaches only binaries
  with its native fingerprint, never 1.0.0 or anything before HotUpdater, and
  a phone can skip updates. Add fields, keep answering with the old ones,
  default anything new; never narrow an enum, constraint, RLS policy or
  response shape. Ask what 1.0.0 does when it meets your change.
- **Deploy the schema first, then the code that reads it:** D1 schema, Worker,
  edge functions, app. A merge to `main` deploys all of them and, when it
  changes the app, sends an update to TestFlight at once and to every store
  install an hour later, so never merge or push to `main` unasked.
- **When the user asks for a merge, wait for green CI, then squash merge
  directly.** Never turn on auto-merge: `main` requires neither an approval nor
  passing checks, so GitHub would not wait for CI. Only merge PRs opened by
  NelsonGan, unless the user names the PR.
- **Never push a hot update unasked.** Unless the user asks for it in this
  conversation, do not run `hot-updater deploy`, change a bundle's rollout,
  enable, promote or force-update a bundle, or dispatch `deploy.yml` with
  `ota` or `production`, `ota.yml` or `ota-promote.yml` (README: Over-the-air updates). When
  asked to try an update on a device, deploy to a channel no store build uses,
  such as `ota-test`, never to `production` or `beta`.
- **The database is declarative.** Edit `apps/supabase/schemas/*.sql` and run
  `pnpm db:diff <name>`. Never hand-write a migration or apply SQL through a
  dashboard or MCP server.
- **Every visible UI change starts from a generated mockup**, which the final UI
  is checked against and which goes in the PR beside the final screenshot.
- **PR evidence is attached, never committed**: save it in
  `.github/pr-assets/<topic>/` and pass that path to `gh pr create --attach`.
- **Expo has changed.** Read <https://docs.expo.dev/versions/v58.0.0/> before
  writing Expo code.
- **Copy is terse** and is carried into 12 more languages. Comments explain why.
- **The history was rewritten on 2026-11-09.** A branch older than that carries
  the old history: `git rebase --onto origin/main <its old base>`, never push it.
- **This repo is public.** Secrets live in the main checkout's `.secrets/`
  (gitignored), the login keychain, or the console that issued them. Never write
  a value, an account address or a store identifier into the repo. Weights, amounts,
  names and business figures from the conversation stay out of code, tests, commits
  and PRs too: show the same case with made-up numbers.
- **Never put our pricing or revenue on GitHub**, whatever the source: prices, price
  tests, sales and who gets them, revenue, buyer, user or install counts, running
  costs. That covers code comments, docs, commits, branch names, PR titles, text and
  screenshots, and issues. Edits and renames stay in the history.

## Production, the stores and live accounts

Everything here acts on something outside the repo. Do it only when asked.

**Credentials.** The Supabase CLI token is in the login keychain
(`security find-generic-password -s "Supabase CLI" -w`); the service-role and
publishable keys come from
`GET https://api.supabase.com/v1/projects/<ref>/api-keys?reveal=true` with it.

**Hotfixing an edge function between merges.**
`supabase functions deploy <fn> --workdir apps --project-ref <ref> --no-verify-jwt`
with `SUPABASE_ACCESS_TOKEN` set to that token. The CLI bundles from disk; the
MCP `deploy_edge_function` takes the content inline, which turns a deploy into
reproducing thousands of lines exactly. Each function bundles its own copy of
`functions/_shared`, so a change there means redeploying every function that
imports it.

**SQL on the hosted database.**
- Its role is not superuser: `set "pg_trgm.similarity_threshold"` inside a
  function body does not take, so put an explicit `similarity(...) >= x` beside
  the `%` operator.
- pgTAP is not installed there and must not be. To check a pgTAP file's logic,
  run its payloads inside one `begin; … rollback;` and assert on the rows.
- A direct connection (for `COPY`) goes through the session pooler on port 5432,
  not the transaction pooler on 6543, and not `db.<ref>.supabase.co`, which does
  not resolve from here.

**Sessions on the hosted project, with no mailbox.**
- `POST /auth/v1/admin/generate_link` with the service-role key returns
  `email_otp` in plaintext and sends no mail. Pass `redirect_to` explicitly or it
  falls back to `site_url`, and an allow-list test passes without testing anything.
- A code a real client asked for has no plaintext anywhere, and `generate_link`
  would overwrite it. GoTrue stores `sha224(email + otp)` hex in
  `auth.users.confirmation_token` (`recovery_token` for magic links and resets);
  a six digit code brute-forces in about a second.
- The mailer allows one mail per address per 60 seconds, so a second `/signup`
  answers 429. Create the prior account with `POST /auth/v1/admin/users` and
  `email_confirm: true`, which sends nothing. Use `+tag@` addresses and delete
  them with `DELETE /auth/v1/admin/users/<id>`; nothing else cleans them up.
- A row inserted straight into `auth.users` makes `generate_link` answer
  `500 "Database error finding user"` until its token columns are `''` rather
  than NULL. `confirmed_at` is generated; assigning it fails the statement.
- The app's `verifyOtp` rejects a code it did not send, so sign the app in with
  a password. Two sessions on one account kill each other's refresh-token chain
  (`refresh_token_already_used`), and setting a password revokes every session:
  give a script its own throwaway account.
- To see the free side of a gate on the Pro test account, set its
  `subscriptions.status` to `expired`, look, and put it back; write the restore
  down first. Restart the app rather than reloading: the subscription query is
  persisted, so a reload shows the old answer.

**Over-the-air updates** (README: Over-the-air updates). The CLI runs from
`apps/mobile` with `.env.hotupdater` there, a copy of the main checkout's
`.secrets/ricecal-ota.env`: the D1 and R2 token, the account id and the bundle
signing key. Reading is free (`bundle list`, `native-build find`, `insights`,
`doctor`); everything that changes what a phone runs is the rule above.

**Payments.** RevenueCat (MCP), App Store Connect (`asc`), Google Play (`gplay`).
- When a purchase fails, check the store, not RevenueCat: a product "active" in
  RevenueCat may exist on no store at all.
- The RevenueCat MCP key cannot attach products to an entitlement (403); that is
  a dashboard click.
- A Play offer needs top-level and per-phase `regionalConfigs` plus
  `--regions-version` from `gplay pricing convert`, and an ACTIVE base plan.
- The `gplay` CLI and RevenueCat use separate Google service accounts, each
  invited by hand in Play Console; a grant can take 36 hours to work.
  `gplay auth doctor` only checks that the key parses: test with
  `gplay edits create --package com.nelsongan.ricecal`. `gplay apps list` also
  needs `playdeveloperreporting.googleapis.com` enabled.

**The store listing.** App Studio uploads change the live listing: upload only
when asked, and dry run first. Replace a capture set in one commit, and keep PR
screenshots small JPEGs; the captures are most of this repo's size.

**Catalogue data** is authored in the sibling repo `ricecal-food-database`
(Python, DuckDB, `uv`), which must sit beside this one, and loaded into
production D1 with the `foods:*` scripts. Open Food Facts moved its nutrition
panel to `nutrition.aggregated_set.nutrients.<key>.value` (basis in `.per`); a
reader of the old `nutriments.<key>_100g` finds almost nothing without erroring.
National tables reachable without an account, through the endpoint each web tool
calls: Singapore HPB (`pphtpc.hpb.gov.sg/bff/v1/food-portal`), Vietnam NIN
(`viendinhduong.vn`, not `www.`; `/api/fe/tool/` is dishes per portion,
`/api/fe/foodNatunal/` ingredients per 100 g), Thailand INMU
(`inmu.mahidol.ac.th/thaifcd`), Taiwan TFDA (one CSV on `data.fda.gov.tw`),
Indonesia TKPI (`panganku.org`, POST, form field `haha`), India IFCT 2017
(`nodef/ifct2017` on GitHub, energy in kJ). Korea and the Philippines need an
account: ask before signing up in the owner's name.

**Grading the scan pipeline** (`pnpm eval:scan`) spends the eval account's real
daily scans. Two cases are about 50% flaky on identical code (the roti canai
photo's portion weight, the part count on halving a nasi lemak): never read
either as a regression without a control run.
