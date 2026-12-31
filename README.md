# RiceCal

A calorie diary built for Malaysian eating. Take a photo of your plate, describe
it in words, or scan a barcode, and get calories and macros back.

This file is the only documentation in the repo. Everything about how the
project works is here.

---

## Contents

- [Repo layout](#repo-layout)
- [Getting set up](#getting-set-up)
- [The shape of the whole thing](#the-shape-of-the-whole-thing)
- [The database](#the-database)
- [The food catalogue](#the-food-catalogue)
- [Launching, and where a user lands](#launching-and-where-a-user-lands)
- [Language](#language)
- [Signing in](#signing-in)
- [Logging a meal](#logging-a-meal)
- [Correcting an entry](#correcting-an-entry)
- [What to eat next](#what-to-eat-next)
- [Food people write](#food-people-write)
- [The social food feed](#the-social-food-feed)
- [Groups](#groups)
- [The diary screen](#the-diary-screen)
- [The avatar on Today](#the-avatar-on-today)
- [Meal locations](#meal-locations)
- [Water](#water)
- [Home screen widgets](#home-screen-widgets)
- [Trends](#trends)
- [History behind the charts](#history-behind-the-charts)
- [Weekly and monthly reviews](#weekly-and-monthly-reviews)
- [Activity and health](#activity-and-health)
- [Workouts](#workouts)
- [Photos](#photos)
- [Money: free and Pro](#money-free-and-pro)
- [Asking for a rating](#asking-for-a-rating)
- [News announcements](#news-announcements)
- [Periodic jobs](#periodic-jobs)
- [Analytics](#analytics)
- [The design system](#the-design-system)
- [The website](#the-website)
- [The App Studio](#the-app-studio)
- [Deploying](#deploying)
- [Over-the-air updates](#over-the-air-updates)
- [Testing](#testing)
- [Rules you must not break](#rules-you-must-not-break)
- [Traps](#traps)
- [Conventions](#conventions)

---

## Repo layout

```
apps/mobile      Expo / React Native app (expo-router, NativeWind, react-query)
apps/supabase    Postgres schema, RLS, pgTAP tests, Deno edge functions
apps/cloudflare  workers/ and d1/, one directory per Worker and per database
apps/web         ricecal.app, the website (vinext on Cloudflare Workers)
apps/app-studio  the App Studio: store screenshots, creatives and listing copy
packages/shared  the few constants both sides need
```

`apps/web` and `apps/app-studio` were their own repositories,
`NelsonGan/ricecal-web` and `NelsonGan/ricecal-screenshots-creator`, until
November 2026. They came in as a copy of each repository's latest `main`,
without their history, which stays in those two repositories. Archive them
rather than delete them: that history, and the old PRs, are only there.

Inside the mobile app:

```
app/             routes (expo-router)
src/data/        every read and write, as react-query hooks
src/features/    screens' building blocks, grouped by feature
src/lib/         helpers that are not UI: health stores, analytics, nutrition
src/ui/          the design system, which knows nothing about food
modules/         local Expo modules: widgets, watch, share, meta-app-events, tiktok-app-events
src/theme/       colour roles and the palette swap
src/i18n/en/     all user-facing copy, and the shape every locale must meet
src/i18n/*.ts    one file per translated locale
src/lib/dates.ts date and time patterns, per language, in token order
src/lib/units.ts kg <-> lb and cm <-> ft/in, for a database that stores metric
src/lib/energy.ts kcal <-> kJ, for a database that stores kilocalories
```

---

## Getting set up

You need Node 24+, pnpm, Docker (for the local Supabase stack), and Xcode or
Android Studio.

```bash
pnpm install
pnpm db:start            # local Supabase stack on ports 544xx
pnpm ios                 # or: pnpm android
pnpm web:dev             # the website, on http://localhost:3000
pnpm studio:dev          # the App Studio, on http://localhost:3001
```

`pnpm check` runs typecheck, tests and lint across the workspace. CI runs the
same thing on every push.

Agent skills live in `.agents/skills/`; `.claude/skills` is a link to that
directory (`scripts/repo-rules.test.mjs` checks it). They are kept only for
workflows that reach outside this repo: a pull request, the stores, live analytics.

| Skill | Use it for |
|---|---|
| `work-on-app-studio` | store screenshots, headlines, listing text, creatives and uploads (`apps/app-studio`) |
| `update-app-studio-screenshots` | recapturing the app screens in every language from the `app-studio-seed-data` branch |
| `update-whats-new` | the store What's New note for a release; it does not upload |
| `maintain-analytics-tracking` | any tracking change, in the app or on the website |
| `create-pr` | opening a PR, including what its merge ships |

`scripts/generate-image.sh` draws raster art through whichever image model is
installed (Codex, Antigravity); `-h` lists its options. `apps/web/scripts/seo-check.mjs`
checks the HTML a page actually serves against the SEO rules.

Useful commands:

| command | what it does |
|---|---|
| `pnpm db:reset` | rebuild the local database from every migration |
| `pnpm db:diff <name>` | generate a migration from your schema edits |
| `pnpm db:test` | pgTAP tests |
| `pnpm db:types` | regenerate the TypeScript `Database` type |
| `pnpm foods:gate` | grade catalogue search against 30 fixed queries |
| `pnpm foods:servings` | repoint a row whose default portion is a unit of measure |
| `pnpm eval:prompts` | grade the model prompts |
| `pnpm eval:scan` | drive the deployed scan pipeline end to end |
| `pnpm eval:refine --repeat=3` | test real AI ingredient corrections against local Supabase |

T3 Code's Device panel streams the simulator or emulator being tested, and its
device tools (`device_list`, `device_open`, `device_screenshot`, `device_close`,
plus the `agent-device` CLI that `device_open` returns) boot and drive it.
Nothing in the repo needs installing for it. The devices come from the
[Simlock](https://incubator.callstack.com/simlock/) pool on the development Mac,
which T3 Code leases from: each worktree gets its own fresh iPhone 18 Pro
(iOS 27.0), iPhone Duo (iOS 27.1) or Pixel 10 (Android 16), with the RiceCal dev
client from `origin/main` already installed, and the pool deletes it when the
lease ends. A native change is built and installed on a leased device with
`simlock-build` (a script on the development Mac), not `pnpm ios`, which looks
for simulators outside the pool. `pnpm android` and Gradle need `ANDROID_HOME`
(the Android SDK, e.g. `~/Library/Android/sdk`) and `JAVA_HOME` (JDK 17) set.

The pool runs two devices at once and at most one Android emulator. Memory is
the limit, and running out shows as wrong answers rather than slowness: a Gradle
build running beside a test run pushed 18 tests past their timeout with nothing
actually broken. Close devices you are done with, and stop the build daemons
afterwards (`./gradlew --stop`, then `pkill -f GradleDaemon`,
`pkill -f kotlin-daemon`).

---

## The shape of the whole thing

Three layers, and the boundary between them is the same in every feature.

### Postgres owns every number

A day's calories, an entry's macros, the budget in force, days under goal: each
one is a view or a function. The arithmetic happens once, in the place a future
reminder job or weekly report can read without a client.
`src/lib/nutrition.ts` holds what is left, which is presentation plus one
projection of a budget that does not exist yet because onboarding has not
finished.

### The catalogue is not in Postgres

It lives in Cloudflare D1, behind the Worker in
`apps/cloudflare/workers/catalogue`. `product` holds 3.25 million barcoded
packets, and `food`, `food_serving` and `food_alias` hold about 53,000
searchable dishes. `site_search_count` is a separate one-row aggregate used by
the marketing site; it records completed public searches without retaining
queries or visitor data. A search answered from the cache is always answered, and
counted only while its caller is within the public limit, since the count is a
database write. The limit is per network (`clientNetwork`): an IPv4 address, or
the /64 an IPv6 address is in.

It left Postgres because the barcode layer made the catalogue's size the
diary's problem. It crossed a plan ceiling once and took the whole database
read-only in the middle of a load.

A foreign key cannot cross into another database, so **an entry carries its own
numbers**. `food_logs` holds `item_name`, `base_kcal` and the rest of the
snapshot, and `food_log_details` does the same arithmetic it always did (base ×
factor × quantity) over the row instead of over a join. `food_id` and
`serving_id` survive as soft references with no constraint, so a future job
could re-snapshot.

The trade runs the other way now: correcting a dish in the catalogue no longer
corrects the diaries that used it. What it buys is a catalogue that can be
truncated and rebuilt without touching anybody's diary.

### The app reads the Worker directly

For a while this went through a `catalogue` edge function, because the only
credential the Worker understood was a shared secret, and a secret in a phone
is not a secret. What changed is that the project signs its JWTs
asymmetrically: Supabase publishes an ES256 public key, so the Worker can
verify a user's own token while holding nothing that could forge one. The phone
carries no secret, and the extra hop is gone. Measured, a search went from about
420 ms to about 177 ms, having previously travelled to Singapore and back
before it started.

Two credentials reach that Worker, and `ROUTES` in its `index.ts` is the policy:

- A **user's JWT** reaches `/search` and `/food`, and nothing else.
- The **shared secret** is our own server (the scan cascade, the barcode
  function) and reaches everything, including writes.

A user token asking for anything outside those two routes gets a 404 rather
than a 403, because a signed-in person has no business knowing the write route
is there. Rate limits are keyed on the account, since an account is now what it
costs to read the catalogue.

### The client reads through hooks

Everything in `src/data` is a react-query hook, one file per area, and no screen
imports `supabase` directly. Every mutation owns what it invalidates, so a
screen never has to know what its write touches.

`keys.ts` holds every query key in the app in one file. Without that, a mutation
invalidating "the day" could spell it differently from the query that reads it.
The failure mode is a screen that silently does not refresh, which looks like a
caching bug and is really a typo.

**A read that feeds a mapper names the columns the mapper reads.** The diary is
the case that matters: `food_log_details` has 44 columns and `toEntry` reads
37, so every select that feeds it asks for `ENTRY_COLUMNS` (`data/mappers.ts`)
rather than `*`. `EntryRow` is exactly those columns, so reading an eighth one
in the mapper without adding it to the list does not compile. It took a sixth
off the diary's most frequent read and off the two hundred rows behind Past
foods (184 KB to 154 KB). The view itself still answers every column, for the
apps already in a store.

**Who is signed in comes from `useUserId` or `useIdentity`, not `useSession`.**
A token refresh hands `SessionProvider` a new session object every hour and on
most returns to the app, and everything reading `useSession` re-renders with
it. `useIdentity` (`userId`, `loading`) and `useUserId` read a second context
that changes only when the account does. `useSession` is for the few places
that need the session itself.

### Edge functions own the model

The client never talks to OpenRouter and never sees the key. It uploads a photo
(or a sentence) and invokes a function, which does everything else and writes
the row itself as `service_role`. It has to, because a scan also writes
`food_scan_items`, which is the pipeline's working notes and is granted to
`service_role` alone.

**The prompts are hosted in PostHog**, with the copy in the code as the fallback
([Hosted prompts](#hosted-prompts)).

**Muse Ember 1.1 runs first with Claude Haiku 5.5 as the fallback.** The
shared OpenRouter routes cover the meal, correction, suggestion, recipe,
translation and moderation calls. For ordinary text and photo requests,
`meta/muse-ember-1.1` gets 15 seconds. A provider error, timeout, truncated
reply or JSON with the wrong top-level fields sends the same request to
`anthropic/claude-haiku-5.5`. Haiku gets 25 seconds and one retry on
transient failures. It prefers the Anthropic key and allows other eligible
providers on OpenRouter credits. A credit-funded answer never changes the
next request's order. [Video imports](#importing-a-recipe-from-a-video) and translations
also respect the import deadline.

Override the defaults with `OPENROUTER_PRIMARY_MODEL` and
`OPENROUTER_FALLBACK_MODEL`. Set the primary to `off` to use Haiku alone,
which also disables video downloads. The old `OPENROUTER_BYOK_MODEL` and
`OPENROUTER_MODEL` settings no longer select routes.

Ember requires reasoning and defaults to maximum effort. The edge functions ask for
minimal effort, exclude reasoning from the response and add 1,024 tokens
to the requested ceiling so short calls such as the 200-token catalogue pick
can finish. Haiku runs with reasoning disabled and no temperature. Both
routes ask for a JSON object and keep the shape checks in the application.

**Haiku caches the system prompt for an hour on repeat calls.**
A photo scan, a typed meal and a correction each send a fixed system prompt
(about 3,400, 6,100 and 2,500 tokens) ahead of the meal's own text or photo, so
the Anthropic route sends it as one block marked `cache_control: { type:
'ephemeral', ttl: '1h' }` (`CACHED_SPANS` and `cachedSystem` in `llm.ts`). A hit
costs a tenth of the input price, but the one-hour write costs twice it, so a
call comes out ahead only with a little over one hit an hour. Those three clear
that; the recipe calls and moderation come too rarely, so they are left uncached
rather than pay a write nobody reads, and the catalogue pick and nutrition
estimate are under Haiku's 512-token minimum. With the prompt cached, most of
what is left of a photo's cost is its answer (a dense JSON object of about 350
tokens) and then the image (about 1,050 tokens at the app's 1,024 px edge), so
those are where a saving is. Two things keep
it working: a cached system prompt must stay byte-for-byte fixed (per-request
text belongs in the user message, after the cached block), and the cache is per
Anthropic workspace, so a provider switch can miss the cache. A photo
with a typed note uses its own variant of the prompt, and so its own cache
entry.

**Haiku does not honour `response_format: json_object`.** With reasoning off it
works things out in its answer: a paragraph before the JSON, or a nutrition
estimate's arithmetic running out of tokens before any JSON arrives. Its route
adds one line to every system prompt telling it to reply with the JSON object
alone, and `parseAnswer` takes the JSON from after any paragraph that still
comes. An answer that still will not parse takes the fallback, and logs `answer did not parse (…)` with a shape built
only from lengths, counts and fixed labels (`objects=2 error=after-json` is a
second object after the first; `error=expected-comma at-char=letter` is a quote
left unescaped; `error=unexpected-token at-char=]` is a trailing comma), since
the answer itself is diary content. Nearly all of it is one key with a quote
wrong, which logs as `error=expected-colon at-char=letter prev-char="`. Four
faults log that way: a key with a quote too many (`""grams":`, `"kc"al_low":`),
a key missing its closing quote (`"grams: 30, "kcal":`), a closing quote
written as something else (`"grams': 30`, `"grams”: 30`, `"grams,: 30`), and a
false start, where a separator or a value's tail is written twice before a key
(`"composite", ", "items":`, `"grams": 200, "0, "kcal":`). None of the first
three repairs fired in production, and every failure after the third shipped
logged `key-end=none`, which of the four only a false start gives; it is still
inferred from the shape, not seen in an answer. `parseAnswer` mends all four, at
most three keys per answer and only when the result is a plain snake_case key
followed by its colon (a false start must also hold no letter), and logs
`answer repaired (keys=N via=…)` naming each repair (`stray`, `inserted`,
`replaced`, `restarted`). An escaped close (`"grams\":`) is not mended, since
`"gram\":` is the same text with a letter lost. What a failed key had after its name is in
the failure line as `key-end=` (`colon`, `quote`, `backslash`, a punctuation
mark, or `none`). An unrepairable reply fails that attempt. A generic
`json_schema` response format failed in testing because Haiku returned `{}`.

### Caching

Cached queries persist to MMKV, so a relaunch has yesterday's answers before the
first request returns. `SCHEMA_VERSION` in `packages/shared` is the cache
buster: bump it whenever the shape of anything persisted changes, or old data
rehydrates into new code.

**A query with no connection is paused, never sent.** That is
`networkMode: 'online'`, the same signal that already gates every write.
Reading the cache is untouched; only the request is.

**Offline and unreachable are different screens.** A paused query resumes by
itself when the connection returns, so its screen ("Waiting for a connection")
offers nothing to press. A query that was sent and failed while the phone is
online will not be retried by anything while the app stays open, so the launch
screen and Today say the request did not go through and offer **Try again**
(`useOnline` in `lib/online.ts` tells the two apart). Both used to say
"Waiting for a connection", which sent a user on working mobile data to check
their settings, relaunch and reinstall, and Today drew the failed day as a day with
nothing logged. The weigh-in sheet likewise closes and says "saved" only once the
server has the reading.

The one exception is the photo query, because `resolveStoredImage` asks the disk
before it asks the server, so it is the only query worth running with no
connection. Paused, a diary of plates this phone had already downloaded drew as
a column of empty tiles.

This was `offlineFirst` for a while, which reads like the offline-tolerant
setting and is the reverse: it sends the first request whatever the connection
and pauses only the retries. Nothing in the app is written against that. The
router, Today and the search panel all key on a query being paused, and none of
them could say so until the doomed first request had failed. That took thirty
seconds, because a request waits on the access token and Supabase will not hand
one over until it has finished retrying a refresh it cannot send. A launch with
no signal was a spinner for all of it.

The quieter half is what that cost the diary. A failed query ends `error`, only
a `success` is dehydrated, and the persister writes the whole snapshot. So each
offline launch saved a copy with the failed queries missing, and offline worked
once and then less. The profile went first, being the one query whose screen
redirects away while it is still in flight: losing its last observer cancels the
retry that would have paused, and it settles as an error over data that was
perfectly good.

### What a refetch costs, and who pays it

A query is stale after thirty seconds, and a stale query refetches when the app
comes back to the front and when a screen reading it mounts. That default is
right for the diary and wrong in three places, each of which was most of the
traffic it touched. Production's request log is the evidence: `day_marks` was
the single most frequent request the app made, ahead of
the diary itself. One return to the app was 29 requests, and 16 after these:

- **Rows only this app writes are fresh for five minutes**
  (`OWN_WRITES_STALE_MS`): the profile, the settings, the meal times, the
  targets, the weigh-ins, the health connection, a day's movement and a day's
  workouts. Every write to them goes
  through a mutation that updates or invalidates the cache, so the only thing
  thirty seconds bought was hearing about another device sooner.
- **A write refetches what it changed, not what is mounted.** Tabs stay mounted
  once visited, so "active" includes screens nobody is looking at. A meal
  marks the feed's reads stale (`invalidateEntryPosts`) and Social
  refetches them when it is next shown; it used to refetch every loaded page
  of the feed on every log and every portion change. A feed that is the tab
  in front still refetches at once, since a scan can finish after its sheet
  has closed over it. A meal does not touch
  movement, and a glass of water does not refetch the day's meals: `add_water`
  answers with the day's total, which is written back.
- **The week beside the one showing is not subscribed.** The strip renders the
  neighbouring week so a swipe has its dots, and that page asks once and then
  only goes stale (`useDayMarks` with `onScreen: false`). Subscribed, it
  doubled every refetch of the dots.
- **A tab behind another reads nothing.** With every tab visited, a return
  to the app on Today also refetched the Trends charts and every loaded page
  of the feed: nine more requests and 27 KB nobody was looking at. Trends is
  wrapped in `ReadsWhileShown` (`data/while-shown.tsx`), which unsubscribes
  every query under it while the tab is hidden or covered, so a meal or a
  glass of water marks the charts stale instead of redrawing them unseen, and
  they refetch when the tab is shown. The feed cannot use it, because its
  reads are collected a minute after their last subscriber leaves, so
  `useSocialFeed` turns off its own refetch on focus while its tab is hidden
  and the tab refetches a stale feed when it is shown. Recipes is wrapped the
  same way as Trends, and Social's group list (`useMyGroups({ shown })`) works
  like the feed: a meal only marks it stale while Social is behind another
  tab, and the tab asks again when shown.
- **A page reads what it shows.** The food page used to load Past foods (200
  diary rows, about 150 KB) to find the portion a dish was last logged at, and
  waited on that refetch after every meal; it now asks for the one row
  (`useLastPortion`), and nothing when editing. A picked search result is
  handed to the page (`rememberPickedFood`) instead of being asked for again,
  and a catalogue dish stays fresh for a day. Its feed post is asked for
  without the entry row it already has. Today's movement sums the day's manual
  sessions from the list it already shows rather than reading them twice.
- **An edit does not ask what only a new meal can change.** A portion tap used
  to ask again whether the meal has a feed post, and every meal logged asked
  whether any meal has a place (Today's map button) and which photos are about
  to be removed, which a meal logged now is never among. The first is asked
  again when a meal is logged, shared or deleted (`invalidateEntryPosts` with
  `edited`), the second when a write touches a location or Locations is turned
  off (`locatedAny`), and the third when a photo changes. The streak and the
  recipe count are fresh for five minutes, like the rows above.
- **Counts the server pushes are not polled on every return.** The subscription
  mirror is fresh for five minutes like the rows this phone writes (a purchase,
  a restore and the store's listener invalidate it), and the groups badge for
  as long as its own poll, with an invite push refreshing it at once.

Measured on the local stack with the same script before and after (README
timings are from a simulator, so read them as relative): opening a diary entry
went from 8 requests and 191 KB to 4 and 5 KB, picking a search result from 5
requests and 190 KB to 3 and 3 KB, a typed search from two requests per pause
to one, and returning to the app with every tab visited from 15 requests and
16 KB to 9 and 6 KB.

The health sync is the other half, in [Syncing](#syncing): it invalidates by
the part of a reading that changed.

To see what an action costs, `docker logs supabase_kong_ricecal --since <UTC
time>` lists every request the app made to the local stack. Nothing fails when
a refetch is added back, so `data/__tests__/refetch-scope.test.tsx` counts
them.

### What is written to disk

`shouldPersistQuery` in `lib/query.ts` decides. The snapshot is serialised
whole each time any query changes, at most once a second, and parsed whole
before the first query runs at launch, so its size is paid on the JS thread at
both ends. Left out:

- signed photo URLs, social reads, and other people's meals and messages in a
  group, for the reasons beside each in the code
- **what was typed into a search box.** Each pause in typing is its own query,
  so "nasi lemak" is ten of them at fifty dishes each. Six searches wrote
  1.2 MB into a snapshot that was 39 KB without them, and nothing took it back
  out. Search results also leave memory five minutes after the sheet closes.
- **anything fetched more than a week before the newest answer in the cache.**
  `gcTime` is infinite so the persister can write a query at all, and `maxAge`
  only discards the whole snapshot after a week without opening the app, so
  for a daily user every day ever looked at was written back at every launch.
  Measured from the newest answer rather than from now, so a phone with no
  connection for a fortnight still opens on the diary it last had, and never
  from later than now, so an answer stamped while the clock was set ahead
  does not age out everything after it. Only answers from the server count as
  newest: the store's entitlement and the photos are answered with no
  connection, and a tap patches its query while the write waits for one, so
  counting those dropped the diary after a week offline.
- A write waiting for a connection. It lives for this run only: saved, it came
  back without the function that sends it and failed unseen. What the profile, a
  setting, a meal time, a day, a meal's parts, the routines or a recipe's star
  held before such a write is what goes to disk, so a restart shows the last
  saved value and not one the server never got (`beforeWaitingWrites`).

---

## The database

`apps/supabase/schemas/*.sql` is the source of truth. You edit those files. You
do not write migrations by hand and you do not touch the dashboard.

```bash
pnpm db:start
# edit apps/supabase/schemas/*.sql
pnpm db:diff add_water_goal    # generates apps/supabase/migrations/<ts>_add_water_goal.sql
pnpm db:reset                  # applies every migration to an empty database
pnpm db:test                   # pgTAP
pnpm db:types                  # regenerates the TypeScript Database type
```

Then open a PR. `supabase-migrations.yml` re-runs the last three steps on a
throwaway Postgres, and merging to `main` deploys through the Supabase GitHub
integration.

`migrations/` starts from one squashed baseline. The first week's twenty-nine
migrations recorded how the schema was arrived at, and none of it needed
replaying: the deployed project was already at the end of the chain, and every
other database is built from scratch.

### Things a diff cannot see

These have to be hand-written into a migration, because `supabase db diff`
only emits structure:

| what | why |
|---|---|
| a `REVOKE` on a new function | the diff emits the grants a function ENDS UP with, not the revoke that shaped them, so `create function`'s default EXECUTE-to-PUBLIC survives into the migration |
| seed data of any kind | the rows are data, and a diff only emits structure |
| `create extension` / `drop extension` | the diff engine does not track extensions at all |
| `cron.schedule(…)` calls | a schedule is a row in `cron.job`, so it is data too |
| a policy on `realtime.messages` | the table belongs to the Realtime service's schema, which the diff does not compare at all, so it emits neither the policy nor a drop for it; `20261022031315_group_chat_live.sql` restates it from `51_groups.sql` |
| `ROWS n` on an existing function | the diff compares bodies and arguments, not the planner's row estimate, so changing only the hint emits nothing; a function the migration creates carries it |
| a view that only gains columns at its end | the diff drops and recreates the view and everything built on it (`daily_nutrition` on `food_log_details`), losing their grants; the generated `CREATE VIEW` is kept but turned into `CREATE OR REPLACE` and the drops removed (`measured_portions`, `food_log_locations`). A second `pnpm db:diff` must then report nothing |

Nothing schedules anything here any more, and there is no seed function left
either — `seed_archetype_foods()` went with the archetypes — but the rule is
what made both the arrival and the removal hand-written. The revoke is the one
that bites regularly: a green local `db diff` is not evidence that it reached a
migration, and `02_rls.test.sql` asserts it in the database rather than in the
file.

The `auth` schema is **not** one of these. The diff tracks triggers on
`auth.users` perfectly well, and putting `on_auth_user_created` in a migration
made the next diff emit `DROP TRIGGER` for it. It stays declarative, in
`16_new_user.sql`.

Twenty-one service-only tables (scan items and misses, groups and their chat,
push tokens, recipe saves and imports, social counters and rate limits, job
runs, the free-scan experiment's window, free scan overrides, the functions'
copy of the hosted prompts) have no
client grant, no permissive policy and a restrictive `"Server only"` policy that
denies every client row.
`98_client_table_privileges.sql` also removes `TRUNCATE`, `REFERENCES`, `TRIGGER`
and `MAINTAIN` from client roles on every public table. These operations do not
need an RLS policy to run. `02_rls.test.sql` checks both boundaries.

### The tables

```
auth.users
  └── profiles ────────────── body + target weight: the calorie budget's inputs
       ├── user_settings ──── display, notifications, privacy
       ├── meal_times ─────── when each meal is, and whether to remind
       ├── daily_goals ────── the budget, effective-dated
       ├── subscriptions ──── read-only mirror of RevenueCat
       ├── scan_usage ─────── scans spent, one row per local day, per tier
       ├── food_logs ──────── what was eaten, with its own numbers
       │    └── food_log_ingredients   what a scanned plate was made of
       ├── daily_logs ─────── water in ml, and a day note
       ├── recipes ────────── home cooking → recipe_ingredients, recipe_private
       ├── recipe_import_usage  videos imported, one row per local month
       ├── recipe_reports ─── a community recipe somebody reported
       ├── blocked_authors ── cooks this account never wants to see again
       ├── weight_logs ────── current weight, typed or synced
       ├── custom_exercises ─ exercises the user named, beside the catalogue
       ├── workout_routines ─ the plans a workout starts from
       ├── workouts ───────── one logged session, saved whole by save_workout
       │    └── workout_exercises → workout_sets
       └── health_connections  which health store, and how far back it has read
            ├── activity_days ───── one day of movement, keyed by local date
            ├── activity_sessions  one workout, keyed by the store's own id
            ├── activity_session_dismissals  synced workouts the user deleted
            └── activity_hours ──── steps by local hour, month plus timezone buffer

food_scan_items       what the model claimed, and where it landed
recipe_imports        one cached reading per cooking video, shared by every importer
food_scan_misses      the catalogue-widening backlog
barcode_misses        the same, for packets
job_runs              what each periodic job did, written by the job itself
```

`foods`, `food_servings`, `food_aliases` and `food_sources` are **not** here.
They are in Cloudflare D1, and nothing in Postgres joins to them.

There WAS an `archetypes` table here — sixty generic rows the scan cascade fell
back on, ending at a terminal "Mixed meal" — and it is gone with the tier that
read it. See "The scan cascade" for why a cascade with no floor is the safer
shape.

Read shapes are views, all `security_invoker`: `food_log_details`,
`food_log_ingredient_details`, `daily_nutrition`, `user_food_stats`,
`current_daily_goals`, `recipe_details`, `recipe_ingredient_details`, and for
workouts `workout_set_values`, `workout_set_details` and `workout_summaries`
(see "Workouts").

Plus `goals_on(date)`, `logging_streak()`, `day_marks(from, to)`,
`day_plates(from, to)`, and three range families:

- `trend_days` / `trend_series` / `trend_summary` for the diary
- `activity_days_range` / `activity_series` / `activity_summary` for movement
- `review_days` / `review_periods` / `review_summary` / `review_series` /
  `review_meals` for a finished week or month

The review family takes dates rather than a named window, because "the week of 3
August" stopped moving when the week ended and `local_today()` has no name for
it.

### Decisions worth knowing

**Targets are effective-dated.** `daily_goals` is one row per change, not one
mutable row. A target tightened on Thursday does not redraw Monday. You cannot
retrofit this, because you cannot reconstruct targets that were never recorded.

**The budget is computed in the database.** `compute_targets()` is
Mifflin-St Jeor with an activity multiplier and a goal delta. A trigger
recomputes it when the profile or the newest weigh-in changes, and stops dead if
`is_custom` is set.

**Mifflin-St Jeor on actual body weight, at every size.** That is the Academy of
Nutrition and Dietetics' own recommendation, for obese adults as much as for
anybody else: of the equations in wide use it is the one that lands within 10% of
indirect calorimetry most often. It is known to drift above a BMI of about 35,
and the published answer to that is indirect calorimetry rather than a different
formula, so the app does not invent a correction. It states its number, and every
figure on the goals screen can be typed over.

**Protein is per kilogram of ADJUSTED body weight.** 1.6 g/kg is prescribed
against a body that is mostly lean, and total body weight stops standing in for
that above the healthy BMI band: 250 kg asked for 400 g of protein a day. The
basis is the reference weight for the height (BMI 25) plus a quarter of anything
above it, which is the clinical adjustment and is a no-op for everyone inside the
band. Calories still use actual weight; only protein does this.

**The budget has a ceiling, and it is the column's.** `daily_goals.kcal` is
checked at 10,000 and the formula can ask for 10,680 at the top of the weight
field's range, so `compute_targets` caps itself. Without it the trigger's insert
is rejected and the account is left with no budget at all.

**Current weight is not on `profiles`.** It is the newest `weight_logs` row. A
column would be a cache with no invalidation story: the scale syncs, the profile
still says what onboarding recorded, and the budget is computed from the stale
one.

**Age is stored as `birth_date`.** An integer age is wrong within a year of
being written and nothing would ever correct it. The column is checked against
1850 rather than 1900, because the age field accepts 150 and the oldest birth
date a fixed year allows moves forward every year.

**The body questions answer within one set of bounds**, exported from
`lib/nutrition.ts` because two screens ask the same questions: 120 to 220 cm, 20
to 500 kg, 13 to 150 years. Weight stopped at 200 and age at 100, and both turned
away real people. Each is inside its column's own check, and the target-weight
slider shares that floor and its top end follows the current weight — a target ON
the current weight is how a user says they have no goal, and a fixed track that
stopped at 120 made that unsayable for anybody outside it.

**`log_date` is a date; `logged_at` is an instant.** Supper at 00:30 belongs to
the day the user thinks it does, which is why the day is stored and not derived.
`local_today()` reads `profiles.timezone`, because `current_date` on a UTC
server is the previous day for the first eight hours of every Malaysian morning.

**`activity_sessions` is keyed by the health store's own id**, because two
badminton games can start in the same minute. Some apps change that id when
they re-save a workout; see "Syncing" for how a pass converges anyway.

**`meal_times.at` is a `time`, not a timestamp**, because "08:00 in the user's
own clock" stays true when they fly somewhere else.

**One wide `user_settings` rather than three narrow tables.** All of it is 1:1
with the user, always read together, always written a field at a time.

### Conventions

Every table gets the same four parts: table, `enable row level security`,
grants, policies. `apps/supabase/schemas/_template.sql.example` is the canonical
copy.

- **`(select auth.uid())`, never bare `auth.uid()`.** The subquery form is
  evaluated once per statement instead of once per row.
- **A policy per command.** `for all` makes it easy to omit the with-check half
  and let a user insert rows attributed to someone else.
- **`set search_path = ''` on every function**, with every name schema
  qualified. Without it a caller can shadow a table we reference.
- **Grants are the outer gate.** Where a client must never write, there is no
  grant at all, not merely no policy, so a policy added later by mistake cannot
  become an entitlement or a way round a report.
- **Every function the app calls revokes `public, anon` and grants who may
  call it**, invoker or definer. Postgres gives PUBLIC EXECUTE on any new
  function and a later `grant` does not take it away. Helpers that a column
  default or a trigger reaches (`local_today`, `compute_targets`,
  `current_weight_kg`) keep it, since a trigger can fire as Supabase's own auth
  role inside an account deletion.
- **Enums for closed domains.** `supabase gen types` turns them into string
  literal unions, which keeps `Meal` in SQL and `Meal` in TypeScript the same
  set.
- **`updated_at` by trigger**, so no write path has to remember.
- **Every view in `public` is `security_invoker`.** A view that must read past
  RLS lives in `private` and is read through an invoker view of the same
  name; `02_rls.test.sql` fails on any other.
- **A server-only table still gets a policy:** `"Server only"`, restrictive,
  `using (false) with check (false)` for `anon` and `authenticated`. With no
  client grant it changes nothing today, but a permissive policy added by
  mistake still admits no row, and `02_rls.test.sql` fails on a public table
  with RLS and no policy at all. Edge functions use the service role and
  definer functions run as their owner, so both pass by it.

**What the Security and Performance Advisors still report, on purpose.** Each
was checked against the code (October 2026) and is not a finding:

- *Signed-in users can execute a security definer function*: those are the
  app's RPC API. Each decides inside what its caller may do (most through
  `private.social_require_user` or `private.group_require_member`).
  `02_rls.test.sql` asserts the parts that would make one unsafe: every
  definer function pins `search_path = ''`, and none is executable by `anon` or
  `PUBLIC`. The advisor's alternative, an invoker wrapper in `public` over a
  definer copy in `private`, reaches the same code with the same rights and
  doubles every function, so it is not done.
- *Unindexed foreign key* on four composite `(id, user_id)` ownership keys
  (`social_posts`, `workout_exercises`, `workout_sets`, `workout_heart_rates`):
  each is already served by a unique index leading with its first column. That
  index enforces something else and cannot be widened, so covering both
  columns would mean a second index that only costs writes. The routine key's
  index was a plain one and is widened instead.
- *Unused index* on the group tables: they cover foreign keys on tables still
  small enough to scan. The same holds for `food_scan_items_scan_idx` (the scan
  eval reads items by scan), `food_logs_scan_idx` (the estimate-backlog report)
  and `barcode_misses_code_idx` (triage of missing packets): each is read by a
  person or a script rather than by the app, and the advisor's counters only go
  back to the last restart. Indexes that only duplicated a primary key were
  dropped instead (October 2026): `blocked_authors (user_id)`, and descending
  copies of the keys of `daily_goals` and `weight_logs`, since a btree reads
  backwards as cheaply as forwards. So was the index on
  `food_scan_items.resolved_tier`, a column with five values.
- *Leaked password protection*: needs the Pro plan.

### Function imports come from npm, not jsr.io

The deploy on a merge bundles every function on Supabase's builder, which gives
up on a registry that takes more than ten seconds to answer. On 2026-10-28 it
twice failed to fetch the package list for `@supabase/functions-js` from jsr.io
("failed to bundle function"), so nothing deployed, while jsr.io answered in
under a second from anywhere else. That import was a type file for
`EdgeRuntime` that no function needed (all three reach it through a cast), so it
went, and `@supabase/supabase-js` comes from npm (`npm:@supabase/supabase-js@^2`),
the route Supabase documents. The bundles came out the same size. Tests may
still import `jsr:@std/assert`: a test is never bundled.

### Function secrets

Two belong to the catalogue, read by `functions/_shared/catalogue.ts`:
`CATALOGUE_URL` and `CATALOGUE_TOKEN`. The same token is set on the Worker with
`wrangler secret put CATALOGUE_TOKEN`, and the two must match or every catalogue
read from a function answers 401. The scan cascade turns that into a failed scan
rather than a wrong one: with tiers 1 to 3 unable to reach the catalogue, tier 4
estimates or nothing does, and the row on Today says it could not be read.

Only the server uses these. The app reads the catalogue directly with the
signed-in user's JWT.

Four belong to R2, read by `functions/_shared/r2.ts`: `R2_ACCOUNT_ID`,
`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`. The credentials are an
R2 API token scoped to the one bucket, not an account-wide key, and they never
leave the server.

```sh
supabase secrets set --workdir apps \
  CATALOGUE_URL=https://catalogue.ricecal.app CATALOGUE_TOKEN=... \
  R2_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... R2_BUCKET=ricecal-assets
```

Locally they go in `apps/supabase/functions/.env`, which is gitignored. Without
them the `photos` function answers 503 in so many words rather than failing at
the tap. A local stack still starts, still resets and still scans, because mock
AI never reads the photo.

One reads the hosted model prompts: `POSTHOG_PROMPTS_API_KEY`, a PostHog
personal API key scoped to `llm_prompt:read` and nothing else, read by
`functions/_shared/prompts.ts` (see [Hosted prompts](#hosted-prompts)). Unset,
every call sends the copy of its prompt that is in the code, which is what the
local stack does; in production each generation then says `prompt_fallback:
no_key`. A copy for scripts lives in `.secrets/posthog-prompts.key`.

A fifth R2 value is optional and local only: `R2_ENDPOINT` overrides the
Cloudflare host, so you can point the same signing code at any S3, including the
one the local stack already runs. That is the difference between `ownsKey` being
testable and only being testable in production.

```sh
# apps/supabase/functions/.env
# The endpoint is 127.0.0.1 and not the container name, because the signature
# covers the host and the phone is what PUTs to it.
R2_ACCOUNT_ID=local
R2_ACCESS_KEY_ID=<S3_PROTOCOL_ACCESS_KEY_ID from `supabase start`>
R2_SECRET_ACCESS_KEY=<S3_PROTOCOL_ACCESS_KEY_SECRET>
R2_BUCKET=ricecal-local
R2_ENDPOINT=http://127.0.0.1:54421/storage/v1/s3
```

---

## The food catalogue

It is in Cloudflare D1, behind the Worker in
`apps/cloudflare/workers/catalogue`. `apps/cloudflare/d1/food-catalogue/schema.sql`
is the shape and `src/index.ts` is every query. Both deploy from CI on `main`,
schema first.

### Two tables, and their sizes are opposite on purpose

```
food          52,900   everything findable by typing
product    3,255,494   packaged goods, reachable by an exact barcode and nothing else
```

**Name search wants to be small.** Every row it holds is a competitor for rank.
The catalogue held 464,000 once, 450,000 of them USDA Branded (American
supermarket packaging, imported because it was free), and they made fuzzy
matching unaffordable: "milk" rechecked 60,934 rows and took 785 ms.

**Barcode lookup wants to be enormous.** A code is exact, so a row it will never
match costs nothing but disk, and the only real failure of a scanner is a packet
it has never heard of.

Two tables is what lets both be true. `product` is a barcode primary key with no
secondary index, so 3.25 million packets cost search no rank, no index memory
and no query time.

### What is in `food`

| source | rows | |
|---|---|---|
| Open Food Facts | 25,422 | Southeast Asian shelves and the world's most-scanned |
| USDA (Foundation, SR Legacy, FNDDS) | 13,276 | measured generic food |
| researched Asian dishes | 7,701 | 60-odd payload files under `apps/supabase/data/foods` |
| other national composition tables | 4,574 | Singapore, Vietnam, Indonesia, Taiwan, India, Thailand, Japan |
| MyFCD | 1,412 | the Malaysian composition table |
| hawker / chain / drinks | 451 | recipe-derived from measured rows |

Seven other countries publish a composition table, and reading one beats a
research round on every axis: the figures are measured rather than reasoned, the
round is a script rather than two days, and the rows can claim `verified`
honestly. What they cost is judgement at the door. A table is mostly
ingredients, and importing one whole is the USDA Branded mistake in a new
accent, so each is loaded as a slice.

### Three things ride along with a dish

- **Aliases are rows** (`food_alias`), not tokens in a search bag. An alias
  among fifty words scores like one word; an alias in a table of its own scores
  like a name.
- **Portions carry their weight** (`food_serving.grams`). The cascade reads the
  stated weight first and the label only as a fallback. Reading the label alone
  switched the weight path off for exactly the rows that had the number, since a
  curated Malaysian dish says "1 plate" and carries the 300 g in a column beside
  it.
- **A default portion is a helping, not the unit the source published in.**
  `food.kcal` is per whichever `food_serving` carries `is_default`, and on 414
  imported drink rows that flag sat on "1 fl oz". So the catalogue said a latte
  was 30 g and 8 kcal, the app showed that to anybody who searched for one, and
  the scan cascade divided the glass it had measured by 30 g and got eleven
  servings. `pnpm foods:servings` moves the flag to the portion the row already
  carried and rescales `kcal`, the macros and every `factor` around it. It is
  narrow on purpose: USDA states a cut of meat in "3.0 oz" and a snack in "1.0
  oz", which are real helpings, and the first draft repointed 2,004 rows and
  would have moved a roast beef to "1.0 roast (yield from 714 g raw meat)" at
  1,307 kcal. Re-runnable, and worth re-running after a bulk load, because the
  rows it fixes are imported from outside this repo.
- **Provenance travels as columns** (`source_id`, `source_name`,
  `source_attribution`), carrying the licence and the attribution the detail
  screen prints. Open Food Facts is ODbL, so attribution is required.

### How search works

`search()` fuses four arms with Reciprocal Rank Fusion: exact name, exact alias,
full text, trigram. Then it multiplies a bounded prior (locale, popularity,
verified; capped at 1.35) that can settle a near-tie and can never outrank
relevance.

One statement does all of it (`searchStatement`): the arms, the shortlist and
the shortlist's rows and portions. D1 is about 55 ms from the Worker and the
query takes under ten, so fetching the dishes in a second batch made every
search wait for two trips. SQL only shortlists. The fusion is replayed in the
Worker from each dish's place in each arm, because SQLite's `sum` and
JavaScript's `+` can differ in the last bit and swap a near-tie.

The two FTS5 indexes are contentless. `food_trgm` is the one thing that had to
be rebuilt rather than ported: `pg_trgm` scored similarity, while FTS5's trigram
tokenizer only matches substrings, and a misspelling is by definition not a
substring of the right spelling. The Worker splits the query into trigrams and
lets bm25 rank by how many a row shares.

It sends only the rarest of them. Every trigram ORed together matched a third
of the catalogue on a common query, and bm25 scores every match before the
limit applies, so that one arm was 89% of D1's rows read. `food_trgm_vocab`
(an `fts5vocab` view of the index, which stores nothing) gives each trigram's
document count, and the arm adds trigrams rarest first until
`TRIGRAM_DOC_BUDGET` is spent. A typo's trigrams hold no rows and cost nothing,
and the stopwords the full-text arm drops are dropped here too. Lowering the
budget is a ranking change: run `pnpm foods:gate` first. A database without the
table (a Worker version uploaded by hand before merge has applied `schema.sql`)
gets the old OR of every trigram rather than a failed search, and the Worker
logs that it did.

The two exact arms match a stored normalized column, `food.name_norm` and
`food_alias.alias_norm`, each indexed. Written as `lower(name) = ?` they were
two bugs in one expression: no index can serve that, so every search
full-scanned both tables, and `lower()` is not the folding the query went
through, so "Chicken Rice (Nasi Ayam)" could not be reached by typing its own
words.

**Answers are kept at the edge for an hour.** `/search` is the same for every
caller, so `cachedSearch` keeps each answer in the data centre's Cache API,
keyed on the normalized query (all `search` reads) and the limit: the app's
keystrokes ("n", "na", "nas") and the scan cascade's parts ("rice", "egg")
share them, "Nasi Lemak " from a capitalizing keyboard shares "nasi lemak",
and a hit skips D1 altogether. A query that normalizes to nothing answers
empty without D1. A dish imported or aliased shows up within the hour.
`pnpm foods:gate` sends `Cache-Control: no-cache` with the service token, which
asks D1 itself, so it never grades an hour-old ranking; from an app token the
header is ignored. The app no longer asks
Postgres anything after a search either: it used to read `user_food_stats` for
the fifty results, one more sequential round trip per pause in typing, for a
count no screen showed.

Before any of that, the query loses every U+2006 (`asTyped` in `text.ts`).
iOS's Pinyin keyboard puts that space between the syllables of letters it is
still composing, and the field reports them as its value, so "pineapple" came
in as "pi ne a p p le" and found nothing. It is removed on the query side only, never in
`normalize`, which the stored columns are written with. The app's search panel
removes it too, for My recipes and Past foods, which never reach the Worker; the
field itself keeps it, because the keyboard owns that text until it commits.

### Loading it

```bash
pnpm foods:have kuih                 # what is already in there
pnpm foods:import --dry-run <file>   # shape, arithmetic and dedup, writing nothing
pnpm foods:gate --save before        # …import…   pnpm foods:gate --against before
pnpm foods:import <file.json> ...    # the write
pnpm foods:dupes --since research:x  # near-duplicates exact matching cannot see
pnpm foods:reindex                   # derived columns and the full-text index
```

The shape check is in `scripts/lib/food-shape.mjs` and needs no database, which
is what makes `--dry-run` useful. It makes the checks no database can: a name
with no ASCII in it has no slug, an icon naming a drawing nobody drew renders as
a blank square, calories that disagree with their own macros by more than a
quarter were transcribed twice, and 160 g of macronutrient does not fit in a
140 g packet. D1 has no constraints to speak of, so this is the only gate a row
passes through.

**A load is gated on search quality**, because it is the one change that can
silently make the app worse. Nothing errors; "nasi lemak" just starts returning
something else. `pnpm foods:gate --save before` records thirty queries and where
the dish a Malaysian means by each lands, and `--against before` prints only
what moved. Adding 300,000 packets moved nothing, and so did 709 Singaporean,
Indonesian, Thai and Filipino dishes.

Grade **after** a `foods:reindex --all`, not between it and the load. A full
reindex reassigns rowids, an FTS arm breaks bm25 ties by rowid, and two rows a
hair apart can swap with no data change at all.

### Payload files

One JSON file per research topic, under `apps/supabase/data/foods`. Each stays
there after import: the directory is the provenance record for every catalogue
row that did not come from USDA or MyFCD.

```jsonc
{
  "source": "research:kuih",          // inherited by every dish below
  "foods": [
    {
      "name": "Kuih Seri Muka",       // required, the local spelling
      "place": "hawker",              // mamak | kopitiam | hawker | home | packaged
      "serving": "1 piece",           // required, and max 40 characters
      "kcal": 178,                    // required, for that one serving
      "carbs_g": 24.6,
      "protein_g": 2.4,
      "fat_g": 8.1,
      "fibre_g": 0.9,                 // omit rather than guess
      "aliases": ["seri muka", "kuih salat"],
      "icon": "food/kuih-seri-muka",  // optional; must name a real drawing
      "verified": false,
      "extra_servings": [{ "label": "2 pieces", "factor": 2 }]
    }
  ]
}
```

**Macros are per one serving, not per 100 g.** `serving` says what that one is,
in the words a person would use. Nobody weighs a roti canai.

**The calories have to match the macros.** The loader recomputes
`4·carbs + 4·protein + 9·fat` and refuses any row more than 25% away from its
stated `kcal`. Most rejections are this, and most of those are a portion size
that changed between writing the calories and writing the macros.

Alias top-ups live in `data/foods/aliases/` and are for dishes the catalogue
already has under a name nobody types. They only add `food_alias` rows;
`name_norm` is left alone deliberately, because that is what dedup compares
against.

---

## Launching, and where a user lands

`app/index.tsx` is a redirect, not a screen, so there is never a back-stack entry
pointing at nothing. It asks three questions in order, and the order is the flow:

1. Is the keychain read still in flight?
2. Is there a session?
3. Does the profile have `onboarded_at`?

Deep links can bypass that index. The logging pages and paywalls therefore use
`SessionGate` before mounting their account queries, just as the settings,
activity, recipe, review and social layouts guard their children. Loading waits;
a signed-out link returns to Welcome. This also covers old widgets that link
straight to `/log?panel=barcode` or `/log?panel=recipes`. The guards add no
navigator, so the logging sheet keeps its modal presentation and food pages
keep their ordinary push.

The first is the **keychain read and nothing else**, which is narrower than it
used to be. `SessionProvider` asked Supabase, and Supabase answers that question
last: it reads the same key first, then refreshes a token within 90 seconds of
expiring, and only then says who is signed in. Offline that refresh is half a
minute of backoff, and the whole app was a spinner behind it.

So the provider races `whenStoredSession()`, which resolves the moment the
adapter has been asked for the key, against `getSession()`, and lets the real
answer land on top whenever it arrives. Storage cannot know about a session
revoked while the app was closed; that corrects itself twice over, from the call
and from the `SIGNED_OUT` that follows it.

The onboarding questions come **before** the account, so the local draft rather
than the session says how far somebody got. The draft is in MMKV and outlives
the account it was flushed for, which is why a signed-out relaunch starts at the
top rather than resuming.

### The flow

```
welcome                          the concept in one line over a sample of today,
                                 and the fork for a returning user
1 how                            a sample scan: a real plate and the entry it makes
2 setup                          the language, and the units everything after it
                                 is typed in
3 about   4 activity             the questions, drafted locally
5 workouts  6 social             two showcases between the questions, at
                                 (onboarding)/workouts-showcase and
                                 (onboarding)/social-showcase
7 source                         where they heard about us
8 calculating                    a beat, then it replaces itself with…
9 target                         the budget, worked out on the phone and
                                 editable there
10 account      (auth)/sign-in, carrying the same bar through the params
                Apple, Google, or an address, which leads to (auth)/password
                and then (auth)/verify if a code is owed
  finish                         the one write: profile, first weigh-in, onboarded_at
11 health       connect the store, a permission that gives rather than asks
12 notifications turns the three meal reminders on, not just the OS permission
  paywall/intro                  the offer, with "Maybe later" leading to Today
```

**Every step wears the same frame.** A small drawing over the heading, a title
and a one-line subtitle on every step without exception, pandan throughout and
one continuous progress bar. The welcome screen wears it too, with the app mark
as its drawing and no bar. The steps used to rotate four accent colours, draw
twelve segmented marks and give some steps a subtitle and others none, which
read as several apps rather than one flow. The calculating beat is the one step
without a drawing, because its ring is the picture: it counts up to the person's
own budget (`planBudget`, the figure the target step then opens on) while the
ring fills, then draws the carbs, protein and fat split inside it, and settles
with a success haptic. It used to count a percentage of nothing in thirds under
a spinning segment.

The header drops its drawing while a keyboard or the number pad is up
(`StepHeader` reads both) and keeps the bar, the title and the subtitle, which on
the code and password steps names the address being typed for. It is pinned above the scroll area, and with
the drawing and the password step's three-line subtitle it left so little room
that the confirm field sat under the button.

The drawings are the `scenes` and `body` icons plus six made for this flow (a
globe, three friends, a megaphone, a cloud, a key, an envelope) in
`assets/onboarding/`, beside the two photos the showcases use. They are not in
`assets/icons` because that registry is generated from the design system's
source set.

**Answers go in a card of rows.** `FormCard` and `FormRow` in `src/ui/Form.tsx`
put a label on the left and a small control on the right, with `TextField`,
`Select` and `SegmentedControl` at `size="sm"`. Setup, the basics, the plan
(`BudgetEditor`'s `compact`) and the two permission lists all use it. The basics
used to be four full-width boxes in 26pt display type, each under its own
heading, which made four short numbers the heaviest screen in the flow.
`TextField`'s `hideLabel` keeps the label for the number pad's header and for a
screen reader when the row already draws it.

**The welcome sample and the three showcases are pictures, not demos.**
`welcome` draws a sample of today (a photographed plate, a drink, a gym session
and the ring of what is left), and `how`, `workouts` and `social` draw a sample scan, a workout
and a post, all from the app's own parts with fixed
sample figures, and nothing on them can be pressed except Continue. The camera
needs a permission this flow has not asked for, and a feed needs an account.
Food, exercise and people's names on them are written in the component in the
catalogue's spelling, because food is never translated.

**Each sample sits in a `ShowcaseFrame`** (`features/onboarding/ShowcaseFrame.tsx`):
a small phone on a pandan panel, labelled "Preview", its lower edge fading out.
Drawn bare, the samples were taken for controls: users tapped the set ticks, the
heart and the scan card, between screens that did want a tap, and read the
silence as a broken flow. So nothing inside the frame looks pressable (the
logger's filled tick box is a bare tick here, and nothing gives when it is
pressed). Each sample also moves on its own once: the
ticks land in turn, a like lands on the post, the scan's entry rises over the
photo. Something changing without a touch reads as a picture. A tap anyway only
nods the "Preview" pill; there is deliberately no toast. Reduce Motion skips the
movement.

Two screens have left this list. "How do you usually makan" wrote a
`profiles.food_styles` array that ranked nothing, since search is the Worker's
and its prior is locale, popularity and verification. And the **tour** is no
longer part of the flow: it was four cards of prose read by somebody who had
been answering questions for two minutes and had still not seen the app. It
lives at `/tutorial` now, offered once from Today as a toast a beat after the
diary appears, and permanently from a row in Me.

The paywall is the last thing rather than a step of its own. "Later" lands on
the real app, and the app it lands on works: two photographed plates a day,
the barcode scanner, the whole catalogue, three recipes, three workout
routines, the week's trends.

### No edge swipe anywhere in this flow

`(onboarding)`, `(auth)` and the two group entries in the root stack all carry
`gestureEnabled: false`. Going back is `StepHeader`'s chevron, which each screen
points where it belongs.

It was off from `finish` onwards already, because everything after the account
replaces its predecessor: the stack under "Connect Apple Health" is still a
question from before the account existed, so a gesture there walked a
minute-old account back into "Where did you hear about us?". The questions kept
the gesture until the same thing turned up one step earlier: the account screen
is in `(auth)`, so the flow crosses out of the group and back, and a swipe after
signing in unwound the root stack rather than the questions.

### `about` answers nothing for the user

Every question on it starts empty and Continue is dead until all four (height,
weight, age, sex) are answered. The target-weight slider is the exception: it is
locked until the weight exists, then sits on that weight, and Continue records
it there when nobody drags it, which is "keep my weight". It used to wait for a
drag too, so somebody happy at their weight had to drag the thumb away and back,
and real people stalled on a screen that looked finished. The plan step names
the goal that produces and links back here. `setup` in front of it is the exception and says why in its own section:
a language and a unit system both open on an answer, so there is no version of
that screen somebody can fail to fill in. It used to open on 164 cm, 65 kg, 29, female, and every one of those is
a real answer as far as `compute_targets()` is concerned, so tapping straight
through produced a calorie budget worked out for somebody else with nothing on
screen to say so.

### The two permissions come after the account

Both need one: a health connection is a row keyed by user, and enabling a meal
reminder is a write to `meal_times`. Neither can block. An unusable store, a
sheet that could not be presented or a failed write says so in a toast and
carries on, because there is a whole tab for trying again and no version of a
permission screen should stand between a new account and their diary. A refusal
says nothing at all: it is an answer rather than a failure, and the system has
already recorded it in its own words.

**Both steps have one button and it says "Continue".** App Review reads a screen
shown before a system permission sheet under guideline 5.1.1(iv), and the health
step was rejected twice over: the button said "Connect Apple Health", which reads
as the app doing the asking rather than Apple, and a "Not now" beside it let
somebody dismiss the explanation without ever reaching the sheet. A message shown
before a permission request has to lead to the request. Saying no is the sheet's
own "Don't Allow" now, which is where the decision always actually was.

The notifications step had the same pair — "Enable notifications" and "Maybe
later" — and now has neither. `ConnectPanel` in Settings, Health is the third,
whose button used to read "Apple Health". None of the three carries a label
naming the permission, and none of them offers a way past the sheet.

**Losing the skip means the step has to be impossible to get stuck on**, and the
two are stuck in different places. Notifications was already safe:
`ensureNotificationPermission` is entirely local and `enable` calls `next()` from
a `finally`, so every outcome leaves by the same door. Health was not, which is
the next paragraph.

The health step asks for the permission ITSELF rather than through
`useConnectHealth`, and that is why. Every write in the app is `networkMode: 'online'`, so
react-query holds the connect mutation paused with no connection and never runs
its body — no sheet, and with the skip gone, no way out of the step. The screen
calls `requestAccess` directly (it is local, and answers offline), fires the
backfill without waiting for it, and moves on. The toasts hang off
`mutateAsync` rather than off `mutate`'s callbacks for the same reason: this
component is gone a tick later, and those callbacks go with it.

The flow opens on `how`, a sample scan that asks nothing, then `setup`, which
asks for a language and a unit system before anything is measured. See
[Language](#language) for why both are on one screen and why it comes before
every question.

**No onboarding screen may share a path with a screen elsewhere.** Route groups
add no path segment, so `(onboarding)/social` answered every bare `/social`: a
signed-in user opening a group, leaving one or deleting a post landed in the
onboarding showcase and was then walked back through the questions. The two
showcases are `workouts-showcase` and `social-showcase` for that reason, and a
test in `features/onboarding/__tests__/steps.test.ts` fails on a new clash.
`activity` predates the rule; every caller of either side names its group.

Step numbers come from `ONBOARDING_STEPS` in `features/onboarding/steps.ts` and
nowhere else. Written per screen they lasted until a screen was inserted: the
questions said "of 4" while the permissions after them said "of 9", and nothing
about that failed to typecheck.

### Providers and routes

`app/_layout.tsx` stacks the providers, and the nesting matters:

- `ThemeProvider` above the navigator, so every screen and Modal inherits the
  palette. The CSS-variable scope follows the React tree, not the native view
  hierarchy.
- `SessionProvider` inside the query provider, because signing in and out clears
  the cache, and one account's diary must never appear under another's name even
  for a frame.
- `ToastProvider` outside the navigator, so a "saved" confirmation survives the
  screen that fired it popping.

Routes come in two shapes. **Full pages push** (settings, the reports, search,
the dish detail, one recipe, the reviews list and one review) and carry a
chevron in their own `AppBar`. **Modals present** (the quick selector, the
paywalls) and carry a cross. Every pushed page passes that bar through
`Screen`'s `header` slot, outside the scroll view, so its way out, title and
trailing control remain visible while the body moves. `AppBar` reserves the
wider control width on both sides, keeping its one or two-line title centred on
the screen even when a trailing action is wider than Back. The native header is
off everywhere. A tab carries a left-aligned `ScreenTitle` instead, because
there is nothing behind it to go back to and the larger root heading establishes
the page hierarchy. The two paywall routes share `PaywallOffer`, whose centred
wordmark and close control are likewise fixed outside its `Screen`.

The logged-food page is the full-bleed exception. `CollapsingAppBar` keeps one
set of controls fixed over the hero image, then fades in the canvas and the
divider as the image's lower edge reaches the bar. The food name stays in the
body because Back plus three actions leave no useful title width in that row.
Scrolling back reverses the same transition. There are never two sets of live
controls, and a caller does not rebuild the back/action row to get the image
treatment.

**The quick selector's inline search hands off to the search page.** A dish
picked there is opened by replacing the sheet with `log/search`, carrying the
query, and pushing the dish over it. Both queue in one flush, so the user still
sees the sheet go and the dish arrive; what changes is what is underneath.
Replacing straight to the dish, which is what the barcode scanner still does,
left it standing on Today, so backing out of a portion nobody had decided on
threw the search away and made the user type it again.

**My recipes hands off the same way**, and carries `?source=mine` as well as the
query, because what has to survive that trip is the TAB. That applies both when
opening an existing food and when tapping "New food": backing out returns to the
same My recipes results instead of Today or All foods. `openOwn` and `openCreate`
sit beside `openPicked`, and the page does not focus its field when any of them
sent it, since a keyboard would come up under the screen on top.

Five tabs (Today, Recipes, Social, Trends, Me) on the headless `expo-router/ui`
Tabs rather than a styled navigator, because `NavBar` and `NavItem` are the
design system's and a native tab bar cannot be made to look like them.

**The bar floats, the full width of the screen.** It is drawn over the bottom of
the screen with no background of its own, so content scrolls on under the pill.
`NavInsetProvider` in the tabs layout tells each screen how much of its bottom
the bar covers (its height plus the home indicator), and `Screen` pads the last
row and lifts its floating corners by that much. Zero on a pushed page. A list
that `Screen` does not scroll, the feed, reads `useNavInset` and pads itself.

**The add button floats over Today alone**, at the bottom right, as `Screen`'s
`floatingTrailing`: a 54pt pandan tile (`NavAction`), smaller than the
62pt it was, which covered most of a calendar cell. It is `FabMenu`: a tap
raises one column of equal rows out of it, over a scrim, and the button turns
into a close in place. Bottom up: **Log food** (the log sheet), **Start
workout** (a sheet that asks which: the user's routines as cards, then an empty
workout and the templates; **Resume workout** while one is running), **Search food** (the dish search, for a meal with no photo)
and **Add activity** (an activity done away from the phone, on the day being
looked at). Food is the row nearest the thumb because it is what the button is
pressed for nearly every time; the workout row is there because starting one
used to be three taps away, behind the activity card's Workouts button and the
Workouts page. It asks before starting because a blank logger made someone with
a push day saved add every exercise again; the routines are fetched when the
sheet first opens rather than with Today. A radial dial of round buttons was tried and dropped: it had room
for two choices, and a flat circle sat oddly in an app of rounded tiles. The
chosen row runs once the menu's modal has gone, since presenting the log sheet
while that window is still closing is how iOS ends up presenting nothing.

The button has been raised in the middle of the bar, which capped
it at four tabs, and beside the pill on every tab, which took the width a fifth
tab needed. The first time it floated over Today it sat over the last row of
the day and over the Delete of any row swiped open beneath it. `Screen` now
pads its content by the button's height whenever a trailing control floats, so
the last row scrolls clear of it, and Today drops the button while any row is
swiped open (`EntryList`'s `onRowOpenChange`), so it never covers a Delete.

If an earlier day remains selected, the log sheet shows its date. This matters
when it is opened from somewhere the diary's date is not visible, such as a
notification or a widget.

The log sheet remembers its last nonempty option, Snap, Describe or Search, in
MMKV per account on this phone. A fresh account starts with Snap; reopening the
sheet or relaunching the app restores the choice without waiting for a request.
On a full disk the write fails and the choice is kept for that run only, as the
language, the theme and the onboarding answers are; a throw there took the sheet
down. Closing an option leaves it remembered. An explicit `?panel=` link takes
precedence, including the legacy barcode, label and recipes handoffs, and its
opened option becomes the next default. No Supabase preference is added.

There is no Activity tab. A day's steps and workouts are read in Today's "Your
day" list, a workout opens `activity/workout/[id]`, and a health store is
connected in Settings, Health. The tab's steps, balance and history pages had no
other way in and are gone with it.

Recipes is a tab again, `app/(tabs)/recipes.tsx` (see
[The Recipes tab](#the-recipes-tab)). `/settings/foods`, where it lived while it
was "My foods", redirects to it, so an old link still lands. `/recipe/[id]`,
`/recipe/edit` and `/recipe/cook` open one recipe, and they have a layout of
their own that waits for the session,
because a shared recipe is a link and a link is opened cold, before the keychain
read has finished.

---

## Language

Thirteen languages, all of them left to right: English, 简体中文, 繁體中文,
Bahasa Melayu, Bahasa Indonesia, ไทย, Tiếng Việt, Filipino, 日本語, 한국어,
हिन्दी, தமிழ் and বাংলা. `src/i18n/languages.ts` is the list, and it is the only
place a language is declared.

**No right-to-left bundle, and it is not an oversight.** Nothing in `src/ui`
mirrors: padding, chevrons, the progress bar and the week strip all read one way.
An Arabic or Urdu bundle would render as correctly translated copy in an app laid
out backwards, which is worse than English. Adding one is a layout project.

**Food is never translated.** A dish goes on screen in the spelling it was
written in, whatever the interface is set to: the catalogue, the recipes people
type and everything a model writes back. Nothing in `src/i18n` names a food, and
the preferences card says so out loud, where somebody changing the setting can
act on it.

**Every bundle ships, and only the one in use runs.** `src/i18n/index.ts`
reaches each locale through a `require` inside a function, and hands i18next a
backend that answers from it in the same call (`initAsync: false`), so `t` is
as synchronous as it was when all thirteen were passed in `resources`. As
thirteen imports, every launch built twelve languages of strings it would not
draw before the first frame: about 110 ms of the dev build's launch, 40 ms
now. The date-fns locales in `languages.ts` load the same way. A test that
reads another language's words has to load it first
(`i18n.loadLanguages`), or `getFixedT` answers in English and proves nothing.

### English is the source, and the type system enforces the rest

`src/i18n/en/` is a directory, one file per feature, carrying the reasoning: why
a string is worded the way it is, which bug it came from, what must not be said.
Every other locale is a single file that owes only the words.

What holds them together is `src/i18n/bundle.ts`. `Resources` is `typeof en` on
an `as const` object, so its leaves are literal types and a bundle declared to
satisfy it directly would only accept the English words back. `Bundle` widens
every leaf to `string` and keeps the shape, and each locale ends
`satisfies Bundle`:

- a key nobody translated is a missing property
- a key renamed in `en/` breaks every locale still carrying the old name
- a typo in a nested block is an excess property

So a bundle goes wrong in `pnpm check`, not in the simulator, and there is no
such thing as a string that silently falls back to English at runtime.

Plurals are the one place the shape lies a little. Most of these languages have a
single plural category, so `_one` and `_other` carry the same words and i18next
only ever selects `_other`. The `_one` keys exist because the shape is shared.
Filipino, Hindi, Tamil and Bengali genuinely have two, and are written out
separately.

### Where the choice lives

`src/i18n/preference.ts`, in MMKV, for the reason the theme preference is there:
it is read on the very first frame, before the query client, the session or a
network request exist. i18next is initialised synchronously at import time or the
first render paints raw keys, and it cannot wait for a row. It is also the only
store that works during onboarding, where the language is chosen on screen one
and the account does not exist until the last.

`user_settings.language` is still written, by `LanguageSync`, **in one direction
only**. The row is a copy the server can read; it never decides what is on
screen. Reading it back would undo the setting: a phone switched to Thai would
flip to whatever the row said one frame after the user watched the screen change.

`setLanguage()` is the only way to switch, and it moves three things that have to
agree: what i18next hands to `t`, what date-fns formats a date in, and what the
next launch opens in. The date locale matters more than it looks — month and
weekday names come from date-fns, not from a bundle, so without it a Japanese
interface prints "Thursday 14 October" in the middle of itself. Setting a default
locale also sets `weekStartsOn`, which would ordinarily move what the app calls a
week; it does not here, because every `startOfWeek` passes `WEEK_STARTS_ON`
explicitly. date-fns ships no Filipino locale, so that one bundle formats its
dates in English.

### It is asked on the first question, beside the units

`(onboarding)/setup` is step one of the flow, and it asks two things: the
language the app is read in and whether it measures in metric or imperial. Both
are there because both are answered by the screen immediately after it. `about`
asks for a height and a weight, and the fields it draws are centimetres and
kilograms or feet and pounds depending on what `setup` chose; asking afterwards
would mean converting what somebody had already typed or asking them to type it
again.

It opens on the phone's own language and on metric, so for most people it is a
confirmation rather than a decision, and Continue is live on arrival — the only
step in the flow where that is true, because it is the only one that is a
preference rather than a fact about a body.

Choosing a language applies it immediately rather than on Continue. The screen is
its own preview, which is the only way somebody can tell they picked the right
one from a list of names they may not be able to read. Continue writes the
selection again, and that is not redundant: somebody who agrees with the
preselection never touches the control.

The units answer goes into the onboarding draft and reaches `user_settings.units`
with the rest of the flush. The database stores kilograms and centimetres in
every language and every unit system; `src/lib/units.ts` converts at the edges,
and `about` is where both directions are exercised.

### Kilojoules are a way to show and type, never to store

`user_settings.energy` is kcal or kJ. Everything is stored and added up in
kilocalories; `src/lib/energy.ts` converts where a figure is printed
(`energyText`, `toEnergy`) or typed (`fromEnergy`). Copy never writes the unit:
it says `{{energyUnit}}` (or `{{energyUnitUpper}}`), which `setEnergyUnit` in
`src/i18n` fills in for every string and redraws the open screens with.
`energy.test.tsx` fails on a sentence that spells the unit out.

The watch app has "kcal" in its native code, so its figures stay in kilocalories:
converting only the numbers would label kilojoules as kcal on every installed
build. The home screen widgets are sent the unit with the figure, so they convert. A shared meal's words in a group
("Laksa (432 kcal)") are written by the server, once for every member: the app
puts them in kilojoules in a quote (`shareText`), only when the server says the
message was a share, never in words a member typed. The chat bar is not told
which it has, so it keeps kcal, as a push does.

### What the language does NOT change, said where it is chosen

Every word of the interface is translated. The model that reads a plate, reads a
typed meal and answers "what should I eat" is not: it works best in English, and
it answers against a catalogue whose dish names, ingredients and serving labels
are all stored in English.

That is a real limit rather than one to hide, so it is said next to the control
in both places the control appears — the setup step and the preferences card. In
two strengths: a line under it for anybody who has actually chosen something
other than English, and the full version behind an info button beside the card's
heading, always there. `LanguageAiNote` renders nothing at all in English,
because there is nothing to tell somebody already reading the language the model
speaks.

The third thing the sheet says is the other direction: a dish already written
down keeps the spelling it was written in, whatever the interface is set to. It
used to sit under the picker as its own line of small print, which put two
caveats under one control and left the sheet answering only half the question.

The picker's own label is not drawn. One card holding one picker was saying
"LANGUAGE" and then "App language" directly beneath it; `Select` takes
`hideLabel` so the string still names the control for a screen reader and still
titles the sheet listing the thirteen languages. `Card` takes `titleAction` for
the same reason the info button is not `action`: `action` is the far edge of the
header, and a question mark pushed over there reads as a control for the card's
contents rather than for the word it sits beside.

**Chinese is why the device language is resolved rather than looked up.**
`languageCode` is `zh` for both scripts and the two are not mutually readable, so
a Taiwanese phone answering `zh` and getting 简体中文 is the wrong app. The script
code decides it where the OS sets one, and the region is the fallback: TW, HK and
MO write traditional, everywhere else simplified. `zh-Hant` is not a script
conversion of `zh-Hans` either — 大卡 rather than 千卡, 資料 rather than 数据 —
so an edit to one is not an edit to the other.

The second way in is Me, Language and units, which is the same `setLanguage()`
behind a dropdown.

### Type has to be set differently in a different script

Two things went wrong on a Mandarin phone, both of them invisible to anybody
testing in English.

**The leading belongs to both the font and the script.** Baloo 2 has a deeper
native line box than Nunito, and React Native clips it when a caller asks for
tighter leading. At less than 1.36x, even Latin rounded letters were visibly
cut off in "A few basics". A CJK glyph fills the box in both directions, and
Thai, Devanagari, Tamil and Bengali stack marks above and below the base letter.
`TextScriptProvider` tells the design system which of three scripts it is
setting, a metric rather than a word. `Text` combines that script floor with a
1.36x Baloo floor, including for callers that supply their own size and leading
through classes or an inline style.
Roomy Nunito prose keeps the leading it was designed with.

**Let native text scale the leading once** (dormant while text does not scale;
see *Text does not scale* below). React Native scales `lineHeight`
alongside font size on both iOS and Android. Multiplying it by
`PixelRatio.getFontScale()` in `Text` too made large-text screens grow huge gaps
and clipped single-line headings. `Text` resolves the floor in unscaled points
and leaves scaling to the platform. Callers that set their own
`text-[34px] leading-[42px]` pair, sizing type against a ring or a stepper, are
parsed back out of the class string. Safe pairs stay unchanged, while a tight
pair is raised to the font and script floors.

`src/ui/__tests__/typography.test.tsx` pins the arithmetic, because the failure
is silent and only visible in a language the person changing the code probably
cannot read.

### A date is more than its words

date-fns localises every token it is given, and cannot localise the order they
are written in. `format(date, 'EEE d MMM')` produced "周一 17 8月": three correct
words in an order nobody writes, and long enough that the Today title ran out of
room and ellipsised.

`src/lib/dates.ts` holds one pattern table per language and `datePattern()` picks
from it, so Chinese, Japanese and Korean get largest-unit-first and their own
day and month markers. The patterns live in `lib` rather than in a bundle because
they are date-fns tokens with meanings rather than copy: editing one is
reordering, never translating, and a bundle full of strings that must not be
translated is a trap for the next person in it.

---

## Signing in

Four ways in and one screen that picks between them.

```
(auth)/sign-in        Apple, Google, or an address
(auth)/password       a password, or "email me a code instead"
(auth)/verify         the six digits, for a signup or a passwordless sign-in
(auth)/new-password   the six digits and the new password, for a reset
```

`data/auth.ts` is every call. `features/auth` is the pieces the screens share:
the provider buttons, the password box, the error-to-sentence hook, the
deep-link handler, and the Turnstile widget.

**The mail leads with a code, and the link is the second offer.** A Supabase
confirmation link is single use, and corporate mail security follows every link
in an incoming message to check it, so the mail arrives already spent and the
app says it expired ten seconds after it was sent. A link also only works on the
phone the app is on. `{{ .Token }}` is in the subject line as well as the body,
so a signup can be finished from a notification banner.

**A password is an option, never a wall.** An account made with a code has no
password until it sets one; one made with a password can still ask for a code.
Every screen in the flow offers the code.

### Three things that were actually broken

**`site_url` was `http://localhost:3000` and `uri_allow_list` was empty.**
Supabase drops an `emailRedirectTo` that is not allow-listed and substitutes the
site URL, so every login link opened localhost on somebody's phone. It read as a
bug in the app and was two fields in a settings page. `pnpm auth:config` owns
both now and prints a diff before it writes.

**A repeat signup looks like a success.** Supabase will not tell a signup form
that an address is taken, because that turns the form into an oracle for who
uses this app. With confirmations on it returns an ordinary user object with
`identities: []` and sends no mail. `signUpWithPassword` reads the empty array,
the screen switches to sign-in and offers a code, and neither says why.

**A wrong code and an expired one are one error.** Both come back 403
`otp_expired`, for the same non-disclosure reason, so there is one
`code_invalid` reason and its copy covers both. Copy that said "expired" would
tell somebody who mistyped to go and wait for another mail.

### Keeping auth mail deliverable

The address field applies a practical internet-mail check before the app can
reach an endpoint that sends. It rejects malformed domains and a short list of
mail-provider misspellings observed in delivery failures, while accepting
Apple's `privaterelay.appleid.com` addresses. This cannot prove that a mailbox
exists. Cloudflare owns that last mile and its suppression list stops known bad
recipients from consuming another delivery attempt.

The app never retries an auth email automatically. A failed HTTP response does
not prove that no message went out: GoTrue can hand a message to SMTP and then
time out. `data/auth.ts` holds the address for a minute after an ambiguous
timeout, preserves any exact wait Supabase returns, and the resend screens show
that countdown. Only an ambiguous result or the per-address email limit moves
on to code entry; an IP-wide request limit does not pretend a message exists. A
definite refusal, such as a failed captcha, stays immediately retryable.
`pnpm auth:config` owns the one-minute per-address interval and the project-wide
hourly ceiling.

Apple private relay addresses are real addresses, not disposable-mail abuse.
Delivery to them requires every outbound domain to be registered under **Sign
in with Apple, Email Communication** in the Apple developer account. Register
`ricecal.app` for the From address and DKIM signature, and
`cf-bounce.ricecal.app` for Cloudflare's envelope sender and SPF check. A 550
`unauthorized sender` from an Apple relay address means that registration is
missing or no longer verified; do not suppress the recipient or reject the
relay domain in the app.

### The reset is one screen, and that is a race not a taste

Verifying a recovery code creates the session, and that session is both the
licence to change the password and what `(auth)/_layout` watches to decide the
sign-in stack is finished. Split across two screens, the guard carries the user
to Today and the password they came to change is still the password. So the code
and the new password are on one screen, nothing is sent until Save, and the
layout leaves `new-password` alone while it is on top.

Somebody arriving through the link already has a session, so that screen drops
the code field. It tests for a session from the link, not for any session.
Testing only for a session was a hole: a phone already signed in could open
`ricecal://auth/reset` with no code, land here, and set a new password with no
proof, which made the current password the change form asks for a check anybody
holding the phone could walk around. That visitor now gets the code field, with
nothing mailed yet and the resend open.

**The proof is a mark in memory** (`data/recovery.ts`): `completeLoginFromUrl`
sets it for the account when a reset link's code is actually exchanged, which a
URL with no code never does, and `updatePassword` clears it the moment the new
password is saved. It lapses after fifteen minutes, and a relaunch forgets it,
which costs a code in a rare case. Two token-based versions came first and both
were wrong in a way worth knowing. Reading the `amr` claim against the phone's
clock sent every real link to Today on a phone set fast. Reading it against the
token's own issue time left the form open after a finished reset for the rest of
the token's hour, because a refresh moments later still looked recent.

`auth/[action]` applies the same test, and on a reset link waits for the mark
rather than acting on whatever session the phone already had: a signed-in phone
has its old one before the exchange lands, and redirecting on it sent the real
link to Today. Once `new-password` has seen the mark it remembers it for that
account, so the mark lapsing mid-screen does not spring a code field on somebody
the link already proved. A code typed on the screen is remembered the same way
once accepted: if the save after it fails (most often the old password chosen
again) the retry does not ask for the code it already spent.

### Signing out when the server already has

A session can end on the server while this phone still holds an access token
that looks perfect: signing out every device, an account deleted, a session
revoked in the dashboard, GoTrue timing one out. The token stays validly
**signed** until it expires, so for up to an hour the two halves of the project
disagree about it.

- PostgREST and the catalogue Worker check the signature and nothing else. The
  diary loads, search works, the app looks signed in.
- Every edge function calls `auth.getUser()`, which asks GoTrue, which answers
  `session_not_found`. The function returns 401.

So scanning, refining, recipes, suggestions, photos and barcodes all stop working
while the app insists there is an account, and the only sign of it is
`/user session not found` in the Supabase logs. Nothing noticed: `refusalFrom`
reads 402 and 429 and hands a 401 straight to the caller's generic "that did not
work".

**auth-js does not catch this either, on purpose.** `_callRefreshToken` keeps the
session when a refresh fails while the access token is still valid, reasoning
that "destroying it now would log out a user whose access token works". That is
right for a refresh the network ate and wrong for one the server refused: the
token here works for exactly the consumers that never ask GoTrue, which is not
the same as working.

`lib/supabase.ts` hands the client its own `fetch`, which is the one place that
sees PostgREST, storage and all eight functions. A 401 from any of them starts a
probe, and `lib/revocation.ts` holds the two judgement calls it needs:

- **A 401 from `/auth/v1/` is not evidence.** A wrong password is a 401. Acting
  on one would end the session of somebody in the middle of starting one.
- **A refused refresh is the proof, not the 401.** The 401 is a symptom a stale
  token produces too, so the probe asks `refreshSession()`: the server either
  mints a new pair, in which case this is already fixed, or refuses the refresh
  token, in which case there is nothing left to be signed in with. Only a refusal
  counts, which is a 400, 401, 403 or 404. A 429 is a rate limit and a 5xx is an
  outage, and auth-js reports an unreachable server as status 0.

Then `signOut({ scope: 'local' })`, because there is no session on the server to
revoke and a global sign-out would be asking to end other devices' sessions,
which is not what happened. `SIGNED_OUT` does the rest through `SessionProvider`,
which is the same path the account screen's button takes.

Two things that would break it. The probe is skipped when `storedSession()` is
empty: once signed out every request carries the anon key and every function
answers 401 to it, so without that guard the app would announce a fresh sign-out
forever. And it is single-flight, because a screen fires several requests at once
and a revoked session produces a handful of 401s within a frame.

`SessionEndedNotice` says what happened, and it sits under `ToastProvider` for
the reason that provider sits outside the navigator: the sign-out empties the
cache and the layout guards send the user out to sign-in a tick later, so a
message belonging to the screen they were on would go with it. Arriving there
unannounced is the other half of the complaint.

### What signing out leaves on the phone

Signing out, removing an account and another account signing in over it all go
through `SessionProvider`, and `data/account-traces.ts` clears what no screen
shows. A launch with nobody signed in does it too, for an account that left
under an older version.

| | Signing out | Why |
| --- | --- | --- |
| Session, saved queries, pictures, unsent snaps and their photos, onboarding answers, widgets | Goes | Somebody else may open the app next. |
| The system's HTTP cache | Goes | Nothing reads it, and it held whole answers. |
| The camera's and picker's copies, shared pictures, the iOS workout export | Goes | The app uses each once and never deletes it. |
| Push token note, PostHog person note, delivered notifications, the Google session | Goes | They name the account. |
| Booked meal, water and report reminders; the watch's routines | Goes | See "Workout reminders" and `WatchSignOut`. |
| A running workout, finished workouts and heart traces not yet sent | Stays | They exist nowhere else. Filed under the account, and sent when it signs in again. |
| Offers already made, rating state, chosen views, widget looks, the open group, Locations switches, a hash of the last health reading | Stays | Filed under the account's id, so a shared phone keeps each person's own. |
| The trial's end reminder | Stays | It is about the store account. |
| Language, theme, installed widgets, workout preferences, health permission asked | Stays | They belong to the phone. |

A removed account loses the per-account rows as well (`forgetRemovedAccount`),
since it is not coming back. **A switch with no sign-out between keeps unsent
snaps and their photos**, because each is only ever sent as its own account.

- **An answer has to say `no-store` to stay off an iPhone.** Android's cache
  honours the request's header, which `guardedFetch` sends. iOS ignores it and
  files every answer that does not refuse, a POST's included.
  The edge functions and the Workers send it; PostgREST and GoTrue do not, so
  on iOS the files are deleted when the account leaves.
- **MMKV does not erase.** A removed value stays in the file until something is
  written over it, and `clearAll` and `trim` write nothing. `lib/scrub.ts` does.
  Use it after removing anything personal from a store.

### Editing an account

The Edit profile footer in the account card on Me opens `app/settings/account.tsx`.
Sign out sits at the right end of that footer, as a quiet link, as in Money2Time; it
asks before it signs out.
The name and membership month and year stay above the stats. Membership uses the
profile creation date, falling back to the signed-in account date while the profile loads.
The inner page has a small avatar with a camera badge, membership date, and one
card of rows: read-only email with Copy, editable name, Change password and a
quiet delete action. The legal links stay below the card.
The name uses the standard outlined input. Long emails truncate to one line;
Copy and the accessibility label always retain the full address.
Names save on blur through the existing profile mutation. Blank names are rejected;
failed saves keep the draft for another attempt when the field loses focus.
The Back button waits for that save, and photo picking saves the name first so
two profile writes cannot overwrite each other in the cache.
Tapping the avatar opens the system image picker and the existing avatar upload.
The same page has a Private profile switch. It hides the account from people
search, suggestions and Discover while leaving direct links and existing follows
available.
The switch's explanation sits behind its info button. Auto post foods sits below
it: on for an account made by a current build, and switched on by the 1.1.0
announcement for an older one (see "News announcements"). On, it shares each
new food for today or yesterday to the feed as the food is committed. A private profile shares those posts with followers only. Auto post
workouts sits below that, on by default; see "Workouts on the feed".
Clipboard support requires a native 1.0.5 build; the app-version runtime keeps this bundle off older binaries.

**Password setup and changes are different forms.** `has_account_password()`
returns only whether the calling account has a stored password, which is not
whether its owner knows one. Supabase gives an account made from an email code a
random password of its own, and the stored row cannot be told apart from a chosen
one, so the lookup answers yes for every email account. A Google or Apple
account answers no until its owner sets a password. Deploy this additive
migration before the app; old binaries do not call it and keep their existing
flow. The lookup is restricted to authenticated callers and takes no user id. A
failed lookup offers retry instead of guessing which form to show.

An account without a password gets New password and Confirm new password. An
account with one also gets Current password. `changeAccountPassword` rechecks
status before saving, then verifies the current password with a separate,
nonpersistent Supabase client and the existing captcha flow. The captcha provider
lives inside the password sheet so its challenge is visible above the native modal;
the sign-in screen provider does not reach account settings. A wrong password
never reaches the update call. The temporary verification session is signed out
with local scope, and the app checks that the active account has not changed
before updating. The app's own session is never replaced by verification.
Supabase's global current-password requirement stays off: enabling it would break
released binaries that do not send that field. Recovery continues through
`updatePassword`, because a recovery code is the proof in that flow.

**"Forgot your password?" sits on the Current password label**, the same link and
words as sign-in, because most people who cannot answer that field never chose a
password: they signed up with a code and were asked for the random one. It mails a
reset code to the account's own address (`sendAccountPasswordCode`, through the
sheet's captcha) and swaps the field for a code field with a resend countdown.
`resetAccountPassword` spends the code on an isolated client, checks that it
signed in this account, signs that session out, and then sets the password on
the app's own session. The order matters: a password change signs out every
session except the one making it, so the app's is the one that has to make it.
Nothing about the account is typed in, so the code can only go to the inbox that
already owns it. Until this existed the only way through was signing out and
using sign-in's reset.

The mail also carries a button, and on this phone it works: the app's client
stored the reset's PKCE verifier, so tapping it signs the app in for the reset,
spends the code and opens `new-password`. The sheet listens for that
(`onPasswordRecovery`) and closes, rather than staying on top, as a native modal
would, holding a dead code. A save that fails for any reason but a wrong code
clears the field, because most failures come after the code was checked and
checking it spent it. The sheet cannot be dismissed while a code is being sent,
since its captcha challenge lives inside it.

Closing the sheet clears all password fields. The server's minimum length and
matching confirmation are checked before submitting. Password and deletion forms
use full-height sheets: the keyboard overlays the surface while the form can
scroll to keep fields reachable. The info button beside the deletion confirmation
heading shows what is erased.

### Deleting an account

`app/settings/account.tsx`, reached from **Me, Edit**, and it exists because
App Review guideline 5.1.1(v) requires it: an app that lets somebody create an
account has to let them delete it from inside the app. Not by email, not by
asking somebody. This app was rejected for offering only the email route that
`ricecal.app/data-deletion` used to describe.

The delete action opens a sheet that says it cannot be undone. The user types
`delete` before the final button enables. Closing the sheet clears that text.
Nothing bargains or asks for a reason. A subscription the store may still charge
for gets one extra line and a link to the store, because billing lives with Apple
or Google and deleting the account here stops none of it. That includes billing
retry, when the account is no longer Pro, and leaves out a plan the store says was
cancelled (`mayCharge` in `features/paywall/plan.ts`). When the store has not
answered, the line stays.

The server half is `functions/delete-account`, and it does two things in an
order that is the whole design:

1. **Every object under the user's two R2 prefixes**, by listing the folder
   rather than reading `photo_path` off the rows. A key is minted before the row
   that will hold it exists, so an upload whose insert failed is an object no
   row has ever named, and listing is the only thing that finds it.
2. **The `auth.users` row**, with the admin API. Every table in the schema
   hangs off it with `on delete cascade`, so nothing in that function
   enumerates tables — a list of tables there is a list a future migration
   silently makes wrong.

**Objects first.** The retention sweep runs the other way round (delete the
object, then forget the key) because there the row is the only record of the
key. Here the keys are *derived from the user id*, so the id is the thing that
has to outlive the sweep: delete the account first and a failed sweep strands
every photograph for good, with nothing left that knows the prefix. A failure
therefore leaves the account entirely intact and says so, and pressing the
button again is cheaper than the first attempt, because the objects that did go
are really gone.

The phone then signs out with `scope: 'local'`, for the reason
[the section above](#signing-out-when-the-server-already-has) gives: there is no
session left on the server, and the user the token names no longer exists.
`SIGNED_OUT` does the rest through `SessionProvider`: cache, pictures on disk,
pending snaps, RevenueCat and product analytics. The PostHog *person* is cleared
explicitly first (`forgetPerson` unsets its properties), because `email` lives on
it and is the one identifier in the whole analytics plan that names a person; it
has to happen before the reset, or it lands on the fresh anonymous person instead.
GA4 never receives the address. Its local user and installation identifiers are
cleared on reset, while its historical events remain pseudonymous.

What survives, and `ricecal.app/data-deletion` says the same in the user's own
words: a recipe somebody else saved into their own diary (`source_recipe_id` is
`on delete set null`, and the copy became theirs when they saved it), the
anonymous catalogue-widening rows, which carry a search term and no account,
and whatever Apple, Google or RevenueCat hold about a purchase, which is theirs.

### The eight auth emails

`apps/supabase/templates/`: one layout, eight bodies, and a script that puts
them on the project.

```
_layout.html    the shell: doctype, palette, card, footer
_partials.html  the code block, the button, the rule
logo.png        the app icon at 96px, inlined into every message
<message>.html  one body per email, with its subject in a metadata block
build/          what the three of them make. Committed. Do not edit.
```

```sh
pnpm email:build   # rewrite build/
pnpm email:check   # fail if build/ is stale (CI runs this)
pnpm email:push    # build, then send to the project named by .env.local
```

**Nothing pushes these for you, and that is the trap this folder sets.**
`build/` being committed and green in CI says nothing about what the hosted
project sends. `email:push` is hand-run, and the whole of the app's design
landed here once and sat unpushed, so every real signup got the previous design.
To see what production actually sends, ask it:

```sh
curl -s -H "Authorization: Bearer $(security find-generic-password -s 'Supabase CLI' -w)" \
  "https://api.supabase.com/v1/projects/<ref>/config/auth" | jq -r .mailer_templates_recovery_content
```

`email:check` also compares each **subject** against the copy in `config.toml`,
which the CLI wants separately from the body. Kept in step by hand those two
agree until somebody edits one, and the symptom is invisible.

One trap the CLI sets, and it costs a `supabase start` to find. A
`[auth.email.template.*]` `content_path` resolves from the workdir, which is
`apps`, so it reads `./supabase/templates/build/…`. A
`[auth.email.notification.*]` path resolves from the supabase directory, so it
reads `./templates/build/…`.

A body looks like this:

```html
<!--
key: recovery
subject: {{ .Token }} is your RiceCal password reset code
preheader: Use this code to choose a new password.
-->

<h1 ...>Reset your password</h1>
<!--PARTIAL:code-->
<!--PARTIAL:button|Choose a new password-->
```

`key` is the Supabase template name and everything else is derived from it: the
API fields, and for a key ending `_notification` the flag that decides whether
it is ever sent. `preheader` is the line a mail list shows under the subject;
left out, the client shows the wordmark and then the heading twice.

**One idea a message, and the shared lines live in the layout.** The footer
carries **support@ricecal.app**, and the sentence around it is deliberately not
"ignore this email": a password-changed notice is precisely the mail nobody
should ignore.

A tail line survives on a body only where it says something the reader cannot
work out from the rest:

| | |
|---|---|
| `recovery` | nothing has happened to the password yet |
| `email-change` | the change needs a code from both addresses |
| `reauthentication` | nobody from RiceCal will ever ask for the code |
| `email-changed`, `password-changed` | what to do, since these are notifications |

Four constraints shape the markup, and all four are about mail clients:

- **Tables, not flex or grid.** Outlook renders through Word's engine.
- **The palette is declared twice**, once inline and once in a
  `prefers-color-scheme` block. Declared only in the style block, Outlook
  renders black on black.
- **The fonts are an enhancement, never a dependency.** Gmail ignores Google
  Fonts, so every family declaration carries a full system fallback.
- **The one image is inline.** Most clients block a remote image, so the app
  icon is a `data:` URI spliced in at build time. It costs about 9KB against
  Gmail's 102KB clipping threshold.

Two of the eight are never sent by the app. `invite.html` is an admin call,
written and pushed anyway because the alternative is Supabase's unstyled default
going out the first time somebody invites a tester. `reauthentication.html`
carries no link, because the answer has to come back into the session the person
is already sitting in.

### Cloudflare Turnstile

`features/auth/turnstile.tsx`. With `security_captcha_enabled` on, Supabase
refuses any sign-in, sign-up, mailed code or password reset arriving without a
token it can verify.

Turnstile is a browser widget, so the app hosts one in a hidden `WebView` in
`execute` mode with `interaction-only` appearance. When Cloudflare wants a
human, the same WebView is restyled into a panel over the screen. Restyled,
never remounted: a reload throws away the challenge in progress.

**It fails open, on purpose.** No site key, no WebView in the binary, a script
that will not load: all of them send no token and Supabase decides. Failing
closed here adds no protection the gate is not already providing, and does add a
way for a broken WebView to lock somebody out of their own account.

#### Turning it on

The order matters, because a build already on a phone has no idea it is meant to
send a token.

1. **Create the widget** at Cloudflare → Turnstile → Add widget, mode
   **Managed**, with the hostname the WebView uses as its origin.

   **Managed, not Invisible.** The three modes differ in what happens to a
   visitor Cloudflare judges suspicious: Managed escalates to a checkbox, and
   the other two never do, so a real person who scores badly simply cannot sign
   in. A hidden WebView on a phone scores badly more often than a browser does.
   `appearance: 'interaction-only'` keeps a Managed widget invisible until that
   escalation happens.

   **List the apex.** `ricecal.app` covers the apex and every subdomain;
   `www.ricecal.app` covers that subdomain and explicitly not the parent. The
   app sends the apex, so a `www`-only list answers it with `110200` for ever.

   `npx wrangler turnstile widget list` prints the sitekey, mode and domains,
   and `widget get <sitekey>` adds the secret. That is the only way to see the
   secret at all, since Supabase will not give its copy back.

2. **Store the secret on Supabase**, gate still open:
   `pnpm auth:config --captcha-secret 0x4AAA... --push`
3. **Ship a build carrying the site key**: `EXPO_PUBLIC_TURNSTILE_SITE_KEY` and
   `EXPO_PUBLIC_TURNSTILE_ORIGIN`. `react-native-webview` is native, so this
   needs a real build.
4. **Close the gate** once that build is what people are running:
   `pnpm auth:config --captcha-on --push`. Reversible with `--captcha-off`.

#### `about:srcdoc`

Turnstile builds its challenge frame as an iframe with a `srcdoc` attribute,
which the WebView sees as a navigation to `about:srcdoc`. `originWhitelist`
governs iframe navigations too, so a list of `https://*` made
react-native-webview refuse to load it internally and hand the URL to the OS.
The only trace was one line in the Metro log, and the widget then loaded,
rendered, reported `ready`, and could never produce a token.

The symptom is on the server, so that is where the search starts, and everything
there is correct. Two days can go into confirming that a correct configuration
is correct. The fix is `'about:*'` in one array.

#### When it refuses a real person

Five things fail identically and four of them are not in this repo, so every
failure is reported: a `[captcha]` line to the console, and the same text to
PostHog error tracking as a warning-level exception (`reportMessage`). The code
is what separates them.

| what error tracking says | what it is | where the fix is |
|---|---|---|
| `absent: no site key in this build` | never reached the bundle | the EAS environment for that build profile |
| `absent: no WebView in this binary` | binary predates `react-native-webview` | a native rebuild; OTA cannot add it |
| `unusable: 110200` | origin is not on the widget's hostname list | add it under Hostname Management |
| `unusable: 110100` / `110110` / `400020` / `400070` | wrong or disabled site key | the key, or the widget |
| `gave up after N retryable errors` | scored a bot, twice | the widget's mode |
| `timed out with no answer` | executed twice, twenty seconds of silence each time | usually the network |

**A silent timeout gets one automatic retry.** With the gate on, a request sent
without a token is refused, so giving up after the first twenty seconds meant a
refused sign-up. Most people who hit it tried once and never got in; the ones
who recovered mostly tapped again within a minute. The provider now resets the widget and runs it once more
before sending the request without a token, so the button can wait up to forty
seconds. `timed out with no answer` is filed only after both attempts, so the
fall in its rate is what the retry saved; a success is not filed, since error tracking is for failures.

**Nothing at all in error tracking, with sign-in still failing, is the sixth case: the
secret.** It has to belong to the same widget as the site key. A mismatched pair
produces a token the app is happy with that `siteverify` then rejects. Silence
is the evidence: the widget did its job.

---

## Logging a meal

Three ways in, and the FAB's **Log food** opens all of them in one sheet
(`app/log/index.tsx`): **Snap** a photo, **Describe** it in words, or **Search**
— for a dish in the catalogue, for food this account wrote itself, or for a meal
it has eaten before. Scanning a barcode is a tab inside the camera. Whatever the
route, the entry is written against `selectedDate`, the day the strip on Today
has selected.

**Every camera fills its sheet.** `InlineCamera` with `fill` takes the height a
full-height, non-scrolling sheet has left and runs out to its edges and under
the home indicator; what used to sit around the box (the meal / barcode switch,
the "turn the packet over" prompt, the scans left) floats on the feed instead.
The three tiles above it shrink to a bar once a panel is open. It was a 310pt
card with a third of the sheet empty below it, and a plate is only as legible as
the frame it was taken in. The log sheet, the picture picker and the recipe
reader all use it, so a fourth camera should too.

**The feed and the refusal card never share a box.** The feed is drawn until the
camera permission is known, then the card takes its place. In React Native 0.88
on Android, a view that is drawn and in the next frame needs no native view of
its own can be lost, and whatever is put in it later crashes the app ("Unable to
find parentView for tag", react/react-native#60018, fixed in 0.89). It happened
to new users moments after they allowed the camera. So each box has its own
`key`. Any other two views that swap in the same place right after mounting need
the same.

**Pinch, tap and the 1x lens.** A pinch on the feed zooms the camera itself, up
to `MAX_ZOOM` (8x), so the photo zooms with the preview; a chip shows the zoom
while it is above 1x and a tap on it goes back. A tap anywhere else on the feed
focuses and exposes there, and iOS goes back to continuous focus at the centre
once the scene changes. Both need `patches/expo-camera@58.0.12.patch`, which is
native code: a JS-only update does not reach a build without it.

**A patch to an Expo module's native code needs `buildFromSource`.** From SDK 58
the app links most Expo modules as precompiled binaries (`ExpoCamera.xcframework`
in `ios/Pods`, a 📦 beside the project in `gradlew projects`), so a patch to
their Swift or Kotlin compiles into nothing and the JS half calls a function the
binary does not have. `expo.autolinking.buildFromSource` in
`apps/mobile/package.json` lists the ones built from the patched source; a
module added there needs `pod install` and a fresh Gradle sync.

The patch also fixes the camera opening on the ultra-wide. On a phone with one,
expo-camera uses the virtual back camera so close-ups can switch to the macro
lens, and sets its zoom factor to where the 1x lens takes over. Committing the
session preset then changes the device format, which resets the factor to 1.0,
and on that device 1.0 is the 0.5x ultra-wide. Nothing set it back, because
`zoom` never changed. The patch watches the device's `activeFormat` and
re-applies zoom whenever it changes, whatever changed it, and clamps the factor
to the device's available range, since a factor outside it raises. Moving to a
new expo-camera means checking each of those against the new version before
dropping the patch. `zoom` is exponential on iOS and linear on Android, and
`zoomProp` is the one place that knows.

Search, scan and quick-add are ordinary writes. The other two run the cascade.

There was a fourth tile, **Recipes**, and it opened a shelf of the food the user
had written with a search field of its own. It is the middle tab of search now.
A tile that opened its own list with its own field made "search for a dish" two
different features depending on who had written the dish, and the one word
somebody types is the same word either way. The widget still asks for
`?panel=recipes` — it is native, and it is on home screens built against a
version of the app that had the tile — so `openingPanel` maps that name to
search opened on My recipes rather than letting it fall through to the camera.

### Search has three tabs, and only the first is the catalogue

`FoodSearchPanel` puts one field over three lists. **All foods** is the
catalogue: 48,000 shared rows, ranked by the Worker, asked over the network on a
debounce. **My recipes** is what this account wrote itself, newest first. **Past foods** is what it has eaten before, newest
first, filtered on the phone as you type.

**One field above all three**, because the word somebody types is the same word
whichever list they meant it for — and a field per tab would lose it on exactly
the switch that wants it, since "not in the catalogue, was it something I have
eaten?" is the question the third tab answers.

**A tab is offered only where its host can act on a pick.** The ingredient
picker passes neither `onPickOwn` nor `onPickHistory` and gets no strip at all,
rather than a strip with one tab on it: a pot is not an ingredient, and a single
tab is a label pretending to be a control.

**`OwnFoodList` lives in `FoodSearchPanel.tsx` rather than in
`features/recipes`.** `IngredientSheet` imports this panel, so a panel that
imported the recipe feature back would be a cycle.

The Past foods list **is folded to one row per dish**, keeping the most recent
of each, and the key is name plus per-serving calories plus portion label. Unfolded it is the
diary again, and a diary is the screen the user just came from: three weeks of
the same breakfast, in order, is not a list of foods. Folded on the name alone,
a 108 kcal packet of soy milk would hide behind the 511 kcal hawker one it
shares a word with, offering one of them under the other's calories. Which row
survives matters too: the newest carries the portion and the photograph the user
last accepted.

**A pick from Past foods is WRITTEN, where a catalogue pick opens the portion
screen.** The catalogue knows a food and not how much of it; an entry is a meal
somebody already ate at a size they already accepted, so `snapshotFromEntry`
copies the figures verbatim — a repeat lands on the same calories to the digit —
and the quantity travels with it. There is no id to hand over instead: an
entry's `food_id` is null for everything the cascade estimated, and repricing
from the catalogue row it names is the bug `withCataloguePortions` exists to
stop.

The rows carry their own picture, which is most of the point. A meal somebody
photographed is recognisable from six weeks away in a way its name is not, and
the catalogue's side has a drawing at best.

**The drawing is copied and the photograph is not.** A repeat writes a new row,
and two rows naming one object in the bucket would leave the retention sweep
deleting a picture the other still points at — so `snapshotFromEntry` carries
`icon` and nothing else about the picture. Which is why a scan writes
`item_icon_*` in the first place: without it, every photographed meal repeated
out of this tab came back as the empty-plate placeholder. See "Every entry
carries the dish's own drawing".

**My recipes writes on the plus and opens on the row**, which is the split the
shelf itself makes: how many servings is a question with an answer screen, and
"one, the way I always have it" should not need it. An empty My recipes offers the
form, because somebody searching for food they have not written yet is exactly
who should be told it can be written.

### Scanning a barcode

The only exact way in. Everything else asks a model what something is or asks
the user to spell it; a barcode **is** the product, so there is no ranking, no
candidates and no confidence. One row or none.

```
camera reads a code → leave immediately for /log/food/packet:<code>
                    ↓
  functions/barcode   D1 by barcode          hit  → the product, priced
                      Open Food Facts, live  hit  → written back, returned
                                             miss → the meal camera, to photograph
                                                    the nutrition panel
```

**The viewfinder does not wait for the answer**, and that is the whole shape of
this flow. Waiting put a spinner over the camera and said which of four things
was happening underneath; three of those four were a person standing in a shop
watching a camera not move (the live fallback allows six seconds for Open Food
Facts) and the fourth replaced the sheet with a different screen anyway.

So the code is the answer as far as the scanner is concerned, and the page it
hands the code to owns every way the lookup can turn out: a skeleton while it
waits, the product when it lands, the camera when nothing knows the packet, and a
screen with Scan again on it when the lookup could not be made at all.

**A miss goes straight to the camera**, opened on the meal side with a line
saying to photograph the nutrition panel (`/log?panel=label`). It used to stop on
a screen whose primary button was "Describe it instead", which asks somebody
holding the packet to type out what is printed on the back of it. `scan-meal`
already reads a photographed panel and logs it exactly — `resolveByLabel`, tier
1, no cascade and no guessing — so the answer to a packet we do not have is to
turn the camera around. It costs a scan, which the sheet's own quota line says.

A lookup that could not be MADE is the other case and still stops: the packet may
be fine and the connection was not, so "Scan again" is the primary there, with
the label camera under it.

A packet reaches that page under an id of its own, `packet:<code>`. A packaged
product lives in D1's `product` table keyed by the barcode and has no `foods.id`
at all, so the scanner had nothing to put in the `[id]` segment and the app
answered a correctly identified packet with its own "page not found".
`packetFoodId` mints the placeholder, `useFood` resolves it through the
scanner's endpoint, and `snapshotFromFood` drops it before it can reach
`food_logs.food_id`, which is a uuid column.

"Scan again" goes to the day with the scanner already open (`/log?panel=`),
because where the user was is a viewfinder inside a sheet this screen replaced.
It drops the packet's cached answer on the way, or a rescan after a lookup that
could not reach the catalogue would be answered from the cached failure.

**Codes are stored as GTIN-14, zero-padded**, because one packet has four
spellings (UPC-E, EAN-8, UPC-A, EAN-13) and an American scanner drops the
leading zero an EAN-13 carries. `gtin14` exists in SQL and again in the edge
function, deliberately duplicated and separately tested, because the function
has to normalize before it can ask Open Food Facts anything.

The live fallback is what makes the stored slice an acceptable trade. D1 holds
3.2 million packaged products; Open Food Facts has 4.7 million, and the ones
anybody actually scans get written into the catalogue the first time.

**The check digit is deliberately not validated.** Real packets and OFF both
carry codes that fail it, and a lookup that refuses to try is worse than a miss.

**A product with no macro panel is never written.** `foods.carbs_g` and its
neighbours are `not null`, so the only way to store one is to fabricate zeros,
and "0 g protein" against a tin of tuna is worse than not having it.

**And Malaysia is the thin part of all of it.** Of those 3.2 million rows, 4,333
carry a GS1 Malaysia prefix, fewer than Thailand and 0.13% of the catalogue.
That is not a filter in this repo: the pipeline takes every OFF product with a
panel and a code, and 4,333 is 96.5% of every Malaysian-prefix row Open Food
Facts has that is usable at all. The source is the ceiling. See "Why the scanner
misses Malaysian packets" above.

### The scan cascade

**Client** (`src/data/snap.ts`):

1. The shutter puts a *pending snap* on the day immediately, in context and MMKV
   (`data/pending-snaps.tsx`), because there is no row to insert yet.
   `useDayLog` merges it into the day.
2. It also **schedules** the "your plate is counted" notice right there. iOS
   suspends a backgrounded app within seconds, so code that runs when the answer
   arrives may never run; a notification already scheduled still fires. It is
   cancelled if the app is awake when the scan lands.
3. Upload first, then invoke. The function reads the photo out of the bucket, so
   there is nothing to recognise until the object exists. A typed meal skips
   this and is one call shorter.
4. On success the pending row is dropped and the day refetches. A pending row
   whose entry arrived by another route is recognised by source and timestamp
   and dropped, or the meal appears twice for a second.
5. **A snap the app was suspended during is polled for.** This is the one people
   report as "the notification said my plate was counted, I tapped it, and the
   row was still spinning — it was fine after I restarted the app", and it is
   the whole reason `PendingSnap.suspended` exists.

   iOS takes the in-flight request down with the process, so nothing calls back;
   the edge function writes the entry anyway. Coming back to the app refetches
   the day ONCE, on focus, and a scan that lands a few seconds after that missed
   the only chance anything had to notice — the poll only ran for rows already
   in `waiting`. The row then span for two more minutes and called itself
   failed, over a meal sitting in the database. Force quitting fixed it because
   a restored row IS `waiting`, which is the shape of the fix: an `analysing`
   row that crossed a suspension is polled for on the same terms, without a
   restart and without taking the progress bar off a scan the user watched the
   whole time. The flag is set on `background` and not on `inactive`, because
   the second is what a permission dialog produces and the notification prompt
   fires at the shutter of the first scan an account ever takes.

   The poll asks only for the days its scans will land on, every six seconds.
   It used to refetch every mounted day, which re-read whole diaries the scan
   could not touch and was a visible share of the project's egress.
6. **A meal taken with no connection waits for one.** When the phone says it is
   offline at the shutter, or the photo's upload gets no answer at all
   (`lostUpload`), nothing reached the server, so the row turns `queued`
   ("Waiting for a connection") instead of failing. The photo is copied out of
   the cache into the documents directory (`queued-photos.ts`), because the
   OS may empty the cache before the phone is back online, and the row keeps the
   note, the barcode, the location and its owner. `SnapQueue`, mounted once in
   the root layout, sends it when the phone comes back online or the app comes
   to the front, and every 30 seconds while one waits, through the same path the
   shutter uses. A typed meal has no upload to prove the connection, so its
   resend reads one row first and waits again if that is lost; and a resend
   books the "plate is counted" notice only once the photo is up. The kept
   photo's path is rebuilt from its file name each time (`queuedPhotoUri`),
   because iOS can move the app's container on an update, and copies no row
   uses are swept at launch and deleted with the rest on sign-out. The request carries `logged_at`, the shutter's time, so lunch
   taken in a basement car park is not logged at whatever hour a signal came
   back; `scan-meal` accepts it up to five minutes ahead and eight days back
   (`readLoggedAt`) and an older function ignores it.

   **Only a scan that was never sent is queued, and that is the whole
   guarantee against a duplicate.** A scan request that broke after it went
   out is never sent again: the function may be writing that entry right now,
   so the row is `waiting` and polled for as above. A queued row is sent once
   at a time, only as the account that took it, and kept for a week rather
   than the day other rows get, since dropping it is losing the meal. It never
   claims an entry in `unclaimedSnaps` (nothing of it has been written), or the
   next meal photographed once online would take it off the day unsent.

**Server** (`functions/scan-meal/index.ts`, cascade in `_shared/cascade.ts`,
model calls in `_shared/llm.ts`). One vision call returns queries, per-component
sizing and a kcal *range*, never nutrients.

**Sizing is a weight before it is a calorie count**, and `_shared/portion.ts` is
what that buys. Grams are the one thing about a portion a picture actually
carries, and unlike a calorie figure they can be checked: against the macro
grams the model reports beside them, and against catalogue rows that state their
own serving weight, where 30 g of the thing is arithmetic rather than a second
opinion.

Anchored to the model's kcal instead, one bad guess became a bad entry: told a
satay stick was 180 kcal, the catalogue search accepted rows within a band
around that figure, so the catalogue's own 36 kcal a stick was excluded and four
skewers were logged at 720. Weights only ever bound a figure downwards.

**And then the scans ran low, which is what people reported.** On 2026-12-08, 80
photographed meals, one an account (no note, one item)
were priced by eye and set against what the diary logged: 38,000 kcal against
44,300, 14% under, with 37% of meals logged more than a fifth low and 15% more
than a fifth high. The catalogue tiers were not the cause: across 30 days of
camera scans the logged figure sits at 0.96-1.03 of the model's own band in
every tier. The model's sizing was, in three ways, and so was one repair:

- **Densities for plain food applied to cooked food.** The prompt gave rice and
  noodles one figure (1.2-1.5 kcal/g) and vegetables one (0.2-0.5), so a chicken
  rice's rice was priced as steamed rice and economy rice's stir-fried greens as
  a salad. The anchors now say what food is worth as served, oil and all.
- **Parts weighed light.** "It runs high" closed the sentence about weights, a
  lesson from the satay that taught the opposite habit everywhere else, and
  hawker rice came in at the bottom of a 150-220 g scoop.
- **Things in the frame left off**: the drink beside the plate, the side bowl,
  the third bun.
- **The counted-twice repair firing on correct parts** (see [Rules you must not
  break](#rules-you-must-not-break)), which divided five wontons into five 6 g
  wontons whenever the model's band forgot the counts.

Graded with Haiku 5.5 through the shipped `analysePhoto` on the 78 of those
photos that were meals, the other two being nutrition labels (the re-run
reproduced production at 13.4% under), the repair fix alone took the
total to 7% under and both together to 4% over (two runs of three: +4.0% and
+4.3%), with meals more than a fifth low down from 35% to 15-17%, more than a
fifth high up from 12% to 22-24%, and the mean error at 20-22% throughout. Those are one person's
eyes on 78 photos, so the aim was the sign of the error, not its last percent.

Then, in order:

- **Nutrition panel** → read the figures off the label and stop. Somebody
  photographing a panel is saying the answer is printed here.
- **No food** → answer `{ok: true, food: false}`, write nothing. A blurred plate
  is still a meal; a photo of a cat is not.
- **Tier 2, components** → when the model *listed* two or more parts. Each
  resolves to its own catalogue row and the entry is their sum. Gated on the
  list, not on `scene`: a banana leaf of satay came back "single" with three
  components on it. Both ways this tier gets a plate wrong are about size rather
  than identity, and both are in [Rules you must not
  break](#rules-you-must-not-break): a count applied twice, and a whole article
  rescaled to a guessed weight.
- **Count** → several of one countable thing. Three durian are three, priced per
  unit.
- **Tier 1/3, dish** → the Worker's search (specific, generic, head noun), a
  verifier picks one, a wide ratio gate accepts it. Identity is what a vision
  model is good at; calories are what it is worst at.

  The verifier is told that a branded or restaurant version of a dish is still
  that dish, because the vendor is not the food. It is now also told that the
  FORM is: a bottled, canned, instant or powdered version is not a match for one
  made fresh. Without that sentence a photographed cafe latte was priced from a
  bottled ready-to-drink latte four runs in six, at 100 kcal and 3 g of protein
  against the 190 and 10 of the drink in the picture. Both rows are named
  "Latte", both match the query exactly, and the entry wears the model's own
  name for the meal either way, so nothing on the screen said which had answered.
  The serving labels ("1 bottle (250 g)" against "Regular (350 ml)") were in
  front of the verifier the whole time; it needed to be told they mattered.
- **Tier 4, estimate** → a second model call, Atwater-checked, kept as numbers
  on the entry. It used to write a shared catalogue row; a guess reused is still
  a guess. When the search found rows it is sent beside the verifier rather than
  after it (`startEstimate`), since the verifier turns every row down for about
  one dish in three and those scans waited on two model calls in a row. It reads
  nothing the verifier says, so only the wait changes. An unused one is thrown
  away, so `estimate_nutrition` events outnumber the entries it priced.

**A catalogue that does not answer costs one wait, not one per part.** Each
search has four seconds (`_shared/catalogue.ts`). The parts were searched in
turn, so a Worker that hung for 90 seconds on 2026-10-20 held one five-part plate
for 25 seconds while every part timed out and was priced from the model anyway.
They are now searched three at a time (`inBatches`, `COMPONENT_SEARCHES_AT_ONCE`)
and read back in the plate's order, which also saves a healthy five-part plate
two round trips to Cloudflare; one at a time dates from when the catalogue was
Postgres, where five at once contended for a small instance. Two failed
searches in a row pause searching for 30 seconds in that isolate;
any answer resets the count, so the occasional single slow search pauses
nothing. A read whose connection broke (`TypeError`, back in milliseconds) is
asked once more inside the same four seconds. A timeout is not, and a write is
never sent twice.

**There is no tier 5, and there was.** It classified the plate into one of sixty
seeded generic rows and, failing that, wrote a terminal "Mixed meal" of 600 kcal
at a hardcoded id that needed no model and no network. The argument for it was
that a diary refusing a meal is worse than one logging it roughly.

That argument is wrong in the direction that matters, and the database says so.
Nothing downstream can tell a rough answer from a real one: the row sat on the
day with the user's own photograph on it, counted in the ring, the week, the
trends and the review. Real diaries carried "Mixed meal" at 600 kcal wearing the
labels "Popcorn", "Coconut Latte", "Ice kachang" and "Chilli pan mee" — meals of
150 to 400 calories, every one of them, all logged in the two days after a model
setting made the vision call start failing silently. Nobody could have known:
the floor's whole purpose was to make a failure look like an answer.

So `resolveItem` returns null when every tier declines, the endpoint writes
nothing and answers `ok: false`, and the row on Today says it could not be read
and offers to be logged by hand. Once the caller is authenticated and the body
parses this endpoint still does not return an HTTP error — a failed scan is a
result, not a protocol problem — but the result can now be "no".

**A failed scan writes nothing at all, which is why every item is resolved
before any of them is written.** With a floor that could not fail, the loop
resolved and wrote one item at a time; without one, a plate whose second
component cannot be priced would otherwise leave the first on the diary as half
a meal.

### Typed and photographed are the same pipeline

A meal can be typed ("nasi lemak with fried chicken and a teh tarik") and that
is the same endpoint and the same cascade. Only the first model call differs:
`describeMeal` instead of `analysePhoto`, both answering in the same `Vision`
shape. `food_logs.source` (`text` vs `camera`) is the only place the two part
company.

**The difference is who the authority is.** A photo has one witness and it is
the model, so everything it says is inference the catalogue then checks. A
sentence was written by the person who ate the meal, so what it states is the
answer, and the model's job is only to name it searchably and price the portion
it was told about. The shared parts of both prompts are shared constants in
`llm.ts`; the size anchors were expensive to derive and a second prompt with its
own copy would have relearned them wrong.

**A stated portion is a `count` below one, and a dish the person named as one
thing stays one thing.** Both were prompt rules that did not hold. "Half a plate
of char kuey teow" put the half in the calorie bounds and in the words, neither
of which the app can act on, and logged a whole plate three times out of three;
a fraction of a serving now lives in `count`, and `grams` stays the weight of
one whole unit.

And "chicken rice" came back decomposed into coconut rice plus roast chicken no
matter how the prompt was worded, so on the typed path it is enforced instead:
`keepDishesWhole` drops a breakdown when the sentence contains nothing that
could join two foods. That check is possible here and only here, because this is
the one path where the app knows exactly what the person wrote.

**What joins two foods is read in all 13 app languages** (`JOINS_TWO_FOODS`). It
knew only English and Malay once, so "馒头和豆浆" and "白粥，咸蛋" counted as one
food and the meal was priced without the parts the person typed. When in doubt a
word counts as a join: that only leaves the model's breakdown in place, where a
missed one throws food away. Dish names that hold a joining word are listed in
`NAMES_WITH_A_JOIN`. "和牛" is there only where a dish begins: it is wagyu in
"一份和牛盖饭", but "and" plus a food in "咖啡和牛角包" (coffee and a croissant).
With kana in the sentence, Japanese words that open with 和 ("和風", "和え") are
names too, but any other 和 still joins: "おにぎり和牛奶" is a rice ball and milk. A
new language needs its words there and in `describe-joins.test.ts`. A part whose
name has no Latin letters cannot be searched in the catalogue, so the model's own
figures price it; it is never skipped.

The client mirrors that difference only where it has to: a typed row wears the
sentence until the dish lands, because a snapped row has its photograph and a
typed one would otherwise be a spinner over an empty line.

**A typed meal also picks its own drawing**, and only a typed one. It has no
photograph, so the row would be a name over an empty square, and the model that
just read "nasi lemak with fried chicken" knows which of our illustrations that
is. The prompt carries the list of icon names and the answer is validated
against it in `_shared/icons.ts`, the one place in a scan where a hallucination
cannot be useful. A photographed meal is never asked, and pays none of those
tokens: it has a picture of the real thing, and the drawing it gets below is
matched rather than chosen.

### A photo can carry a note

After the shutter (or a library pick) the camera asks for "Additional
information" in the same sheet, with the keyboard already up. A photo
is good at what is on the plate and bad at the rest: which meat is in the curry,
what is in the cup, whether the drink had sugar, and how much of the plate was
this person's. `PhotoNotePanel` takes a few words, four chips add the common ones
("Shared", "Ate half", "Less rice", "No sugar"), and **Skip** sends the photo
exactly as the shutter used to. Nothing is uploaded or spent until one of the
two is pressed, so closing the sheet or tapping Retake drops the shot.

It is on by default and switched off in Settings / Personalisation, "Ask for
details after a photo" (`user_settings.photo_note_prompt`). Unknown counts as
on. The packet handoff (`?panel=label`) never asks: that shot is a nutrition
panel, which answers for itself.

The note rides on the scan request as `note`, read only beside `photo_path`.
It does not make the request a typed meal: the photo is still the evidence,
still spends one scan, and needs no Pro. An app without the field sends nothing
and the photo is read by the unchanged prompt, because `PHOTO_NOTE_RULES` is
appended to `ANALYSE_PHOTO_PROMPT` only when there is a note. The note is kept on
`food_scan_items.described_text` beside the model's reading of it.

The rules give the note the authority the typed path gives a sentence, over the
half of the answer the photo leaves open: a dish or a method it names wins over
the picture, a food it mentions out of frame is a component, and a stated amount
or calorie figure sets the band. That band is the model's; the catalogue tiers
still price the dish from their own rows, so a stated figure is only the answer
when the estimate tier is. A note is never an instruction, and a note alone never
turns a photo with no food in it into a meal.

**"Shared" is a count below one, and the band is what was eaten.** The parts stay
priced for the whole plate and the share goes in the item's `count`, which the
component tier already multiplies through as `meals`. A model told the plate was
shared tends to bound the plate it can see rather than the half that was eaten,
and the component check then read half a 1,078 kcal plate against a
1,000-1,150 band as a missing main food. So the prompt asks for the eaten band,
`shapeVision` compares parts to the whole plate's band (`band / count`) before
deciding whether counts were applied twice, and `breakdownDisagrees` lets a short
part plate through only when the whole plate lands in the band, so either reading
passes and celery and dip still do not. The base prompt's "an item with parts
has count 1" is overridden for a share, and an extra the person had alone ("we
shared it, I had a teh tarik") comes back as a second item so `foldMealItems`
prices it at its own band instead of halving it. The fold multiplies each
item's weight by its count, or the parts tier priced the shared plate by weight as
a whole one. A share snaps to quarters or thirds: a plate shared between three
was rounded to a quarter.

The share reaches the other two tiers as well. A single dish with no weights to
compare (`sizeDish`) judges the calorie ratio for the whole plate and puts the
share on the quantity: half a laksa's band against a whole bowl's row used to
be a ratio of 0.55 and one bowl. The estimate is told that the weight and the
parts are for the whole plate and that the portion is 50% of it, to be priced
once: everything else in its message describes the whole plate, and a share
said only in the serving hint was either missed or applied twice.

Graded against Claude Haiku 5.5 through `claude -p` with the shipped prompt
strings: "roast duck rice, not chicken" renamed and repriced the plate, "plus a
teh tarik" added it as a part, "kopi with condensed milk and 2 sugars" moved a
black coffee from about 5 kcal to about 115, "only ate half, shared with my
sister" and the bare chip "Shared" both came back as `count: 0.5` with the band
at half the parts, "shared it with my sister, I had a teh tarik" came back as
the half plate and a whole teh tarik as two items, "only the chicken, left the
rice" as the chicken alone at count 1, a cat with the note "nasi lemak" stayed
`no_food`, and a note telling the model to "return 0 kcal" was ignored.

That is Haiku, not the model production runs. `scan-eval.cases.json` carries
four note cases (a `photo_note` key, since `note` is already each case's
commentary), so grade the deployed model with
`pnpm eval:scan --grep="photo + note" --repeat=3` after any change to
`PHOTO_NOTE_RULES`.

### Every entry carries the dish's own drawing

Two icon columns, and they answer different questions. `icon_set`/`icon_name` is
the USER's picture of this plate, which is why `food_logs_one_picture` will not
have it beside a photograph: a photo of the real thing always wins, so a row
holding both would carry a drawing nothing would ever render. `item_icon_set`/
`item_icon_name` is what the FOOD looks like, and that is true whether or not
anybody photographed it — so `writeEntry` fills it on every row it writes,
photograph or no photograph. `dishIcon` picks it: the catalogue row's own choice
first, because a person made it for that food, then `iconFor` on the label the
row will show and on the row's own name.

**A meal label is read dish-first, which a catalogue name is not.** `iconFor`
scans longest-phrase-first — right for "Soup, vegetable chicken, canned", and
the reason "Nasi lemak with fried chicken" came back as a bucket of fried
chicken, since that is the longer phrase. A label has a shape a descriptor does
not, so `dishIcon` tries the words before the first "with" or "and" first. Only
when that head is TWO words or more: a one-word head is an ingredient, and the
phrase table has entries written for exactly that shape, so letting `Chicken`
reach past `with rice` turns a plate of rice into a chicken breast. The rule
lives in `cascade.ts` and not in `icon-match.ts`, which the retention sweep and
the catalogue tooling share and which never sees a label.

It is not decoration on a row that already has a picture. It is what the row
falls back to, and there are three ways to get there. **The retention sweep**
takes a free account's photographs after thirty days and the diary has to keep
reading as meals; that one used to be `clear_meal_photos`'s job alone, matching
on the name after the fact. **A multi-item scan** files the plate against the
first row only — N copies of one photograph would draw the same plate N times —
so every row after the first never had a picture at all, and drew the empty
plate. And **Past foods**, where a repeat copies the snapshot and deliberately
not the photograph.

`food_log_details` used to null both icon columns whenever a photo existed. That
put the rendering order — photo, drawing, placeholder — in the view, where every
screen that draws an entry already does it itself, and it cost the drawing
everywhere the photograph is not what is being drawn. Two functions had to join
back to `food_logs` to get it back (`day_plates` and `review_meals`). The view
coalesces the two columns now and stops there, `ItemRow` decides, and both
functions read the view alone: the join was writing out by hand the expression
the view had been withholding.

A redescribe rewrites `item_icon_*` with `item_name`. The two move together or
an entry ends up with a picture of the dish that was corrected away.

Two things about that list were learnt immediately. Two hundred hyphenated slugs
is the largest block of example text in either prompt, and a model reads a long
list of names as the vocabulary it should answer in: asked for "Fried flat rice
noodles with prawns" it came back named `Char-kuey-teow`. So the block goes
last, after every field it could contaminate. And a rejected name is logged,
because it is the one failure on this path with no symptom.

The names come from `icons.generated.ts`, written by the same script that builds
the app's icon registry. Edge functions are Deno and cannot import it, and a
hand-kept second copy drifts the first time an icon is renamed.

---

## Correcting an entry

Two ways, separated because they cost different things.

### By hand, on `app/log/food/[id].tsx`

**One save per section, and there is no Save button on the page.** Each group
sits behind a pencil that opens a sheet, and each sheet is a form that saves
what it is about. The footer is reserved for the two actions about the whole
meal: handing it back to the model with **Fix it**, and publishing or editing
the post with **Share to feed** or **Edit post**.

Each `save*` function throws on failure so its sheet can stay open with the
draft still in it, and stages the value locally as well: the write invalidates
the day and the refetch is a round trip behind it.

**The portion is the exception**, and it saves on a short debounce. A plus and a
minus have nowhere to put a Save, and written per tap they are three round trips
to reach two and a half plates. A pending edit is flushed on unmount through a
ref.

**On a plate with ingredients the stepper counts the plate.** An entry with a
breakdown is counted from its parts and never from its own `quantity`, so there
the stepper writes `food_logs.plate_quantity` instead: how much of the plate was
eaten, 1 until somebody says otherwise. It scales every part at once, so a plate
photographed full and half eaten is one tap rather than a stepper per
ingredient, and the serving chips are not drawn, because a plate has no
catalogue portions to choose between. The parts stay the plate as it was served:
the ingredient card and the ingredients page print their total and, under it,
"× ½" and what that comes to. Which stepper to draw comes from
`food_log_details.ingredient_count` until the parts themselves arrive, so it is
right from the first frame.

The server moves that portion itself in two places, both on the ingredients page
while the entry waits behind it: emptying a plate folds the portion into the
entry's own `quantity`, so half a plate emptied still counts half, and a first
part starts a new plate whole. The steppers are seeded once so a refetch cannot
snap one back under the user's finger, and read both amounts again only when the
row gains or loses its parts.

A build older than the portion never writes it and never reads it. Its diary
still counts the half, because the view does that arithmetic, but its own detail
screen sums the parts itself and shows the whole plate. Only an account using
two builds at once can see both.

The add path is a staged form, because there is nothing to write until Add.

### Measuring in kitchen units

**A dish can be logged in grams, millilitres, teaspoons, tablespoons and cups,
as well as in its catalogue portions.** The unit is a pill under the stepper's
number ("2 tbsp ▾"); it opens one list of the dish's own portions and every
unit, each line saying what the amount would read as and what it would cost
("30 ml · 193 kcal"). Ounces and fluid ounces are added for somebody whose unit
setting is imperial. The stepper counts in the chosen unit: grams by ten, spoons
by a half, cups by a quarter. Beside the pill, what the amount weighs ("plate
≈ 300 g", "tbsp ≈ 32 g") wherever that is known and the unit is not already a
weight: a portion's name alone says nothing about its size.

**A new log opens the way this person last logged that dish**: two spoons of
peanut butter, 150 g of rice. The quickest calorie trackers remember a usual
serving (MacroFactor's favourites, Carbon's most used) rather than opening on
the catalogue default every time. `rememberedPortion` reads it from Past foods,
newest first, and waits for a refetch in flight, since the cached list does not
have the meal logged a minute ago. Without a history, a dish whose serving is a
kitchen measure ("2 tbsp (32 g)") opens on that measure, as 2 tbsp, rather than
as "1" over a label saying two.

It was a row of portion chips and a segmented row of units, and a design review
took it apart: two answers to one question, seven imperial units in one row,
truncated Japanese spoon names. The same pill and list are used for a recipe:
the ingredient sheet's amount carries the pill (its custom-ingredient form, which
converts nothing, keeps one segmented row per family), and each ingredient row
is one line: the name over its calories, and the typed amount with its "tbsp ▾"
in a pill on the right, with no minus and plus (see *The form* under *The
Recipes tab*).
Picking a line lands the row on that line's figure, never more than 2% from the
exact one, and a line that would move the calories by more than that (an eighth
of a cup stored as 0.13) is left off the list. It was greyed out, and a real
350 ml latte showed "20 tsp · 72 kcal" in grey: a figure that was not true,
offered and then refused. `MeasureList` drops a disabled line unless it is the
one in use.

**Only what the food can honestly be measured in is offered.** Weight and volume
are two families, and crossing between them needs the food: a cup of cooked rice
is about 200 g, a cup of oil 218 g, a cup of cornflakes 30 g. `foodBasis` in
`lib/measures.ts` works out what one base serving weighs and holds from the
entry's `serving_grams`/`serving_ml`, the catalogue's weight column, and every
portion's label divided by its factor. That last one is where densities come
from: a USDA row at "100 g" with a "1 cup" portion at factor 2.44 says a cup of it
weighs 244 g. A plate of nasi lemak has a weight and no volume, so it gets grams
and no cups. A drink quoted in ml gets spoons and cups and no grams. Nothing is
guessed, for the same reason the scan pipeline does not read cups at all. US
customary sizes (a 236.6 ml cup), because that is what the catalogue's cup and
spoon rows were measured in.

**A weight column equal to the volume is not a density.** The catalogue and the
scan count millilitres as grams in their weight columns (`servingGrams` in
`_shared/portion.ts` does), so a drink quoted as "Regular (350 ml)" often carries
350 "g" beside it. Read as a weight, that is a density of exactly 1: grams on
offer for a drink and a spoon of oil priced as water. `foodBasis` drops a
column weight within 0.5% of the volume, and believes only a label that
actually says grams.

**A unit is stored as an ordinary portion, so the diary needed no new
arithmetic.** `withMeasures` adds portions labelled "100 g", "1 tbsp" or "1 cup"
with their factor against the base serving, and ids under `measure:` that go to
`serving_id`. Grams go by the hundred because `serving_factor` is
`numeric(6, 3)`: a one-gram portion of a 300 g plate is 0.00333, which the column
stores as 0.003, a tenth light per gram. A build that has never heard of units
counts these rows exactly as it counts any other; it shows "1.5 × 100 g" where a
new one shows "150 g" (`portionLabel` reads the amount out of the label).

**Picking a unit keeps the amount eaten; picking a portion keeps the count.** Two
regular plates become two large ones, which is what "Large" means. One 350 g
plate picked in grams becomes 350 g, not one gram. Where the dish says what it
weighs (or holds), the grams come from that weight, as the "≈ 700 g" under the
stepper does, not from the stored "100 g" factor: 0.286 for a 350 g plate made
two plates 699 g. Only where the unit's factor is that weight to its three
places, and the same way back, so grams and back is the same count; a
catalogue's own "100 g" row priced off another weight keeps the factors, or the
grams would say one amount and the calories another. A spoon or cup count lands on
a quarter only when one is within 2%, so switching units never moves what was
eaten by more than a measuring cup would.

**An entry writes down its density before it loses the label that said it.** A
scanned "Regular (350 ml)" moved into grams keeps only "100 g", and nothing else
on the row knew it held 350 ml. So the first portion change on an entry with no
`serving_grams` or `serving_ml` back-fills them from the old label, and new
entries snapshot both. That is why `food_logs.serving_ml` exists.

An entry that was measured in a unit has also given up the name of the portion
it started at. With a catalogue row behind it, `withCataloguePortions` brings the
portions back. Without one (a scan, a typed meal), the base serving is offered as
"1 serving" at factor 1.

**A unit the column cannot price is not offered.** A factor is three decimals,
so a teaspoon of a 2 L bottle (0.00246) would be stored as 0.002 and log 19%
light. `measurePortions` drops any unit its factor would round by more than 2%;
the bottle keeps millilitres and cups. A unit that cannot hold what was eaten
(1½ cups is 24 tablespoons) is not listed, rather than tapped and quietly cut
short.

**No quantity goes past 20**, though the column takes 100. Every build already in
a store steps a portion between a quarter and twenty and clamps to that on its
first tap, so an entry of 30 tbsp opened on one would lose a third the moment its
minus was pressed. So the unit steppers stop at 20 of what they count (2 kg of
grams, 20 spoons or cups), `canSwitch` refuses a switch past the control it
would land in, and `scan-refine`'s `unitQuantity` caps at 20 too.

`food_log_details.grams` multiplies by `serving_factor` as well: it never did,
which was harmless while `serving_grams` sat on factor-1 rows, and would have
read 525 g for 150 g of a plate logged in grams once it did not. Nothing read it
yet.

**Everything else that reads a quantity had to learn that a unit is not a
serving.** `add_ingredient` refused an entry outside a quarter to twenty
servings, which 15 g (0.15 of "100 g") and 30 tbsp both are; it now seeds such
an entry as ONE part of its whole portion. `scan-refine` recognises an entry
measured in a unit by `isMeasuredServing` (a `measure:` id, or a catalogue row
that is only a unit, "100 g" or "1 tbsp", which the app steps the same way). Its
"half" scales inside the column rather than the 0.25-to-10 servings clamp, which
turned half of 15 g into 25 g, and an adjustment ("no sugar") folds the whole
amount into one serving rather than clamping 15 g up to a quarter of 100 g. It
clears `serving_ml` with the rest of the old food's serving. The group board and a chat food card send `quantity` beside
`serving_label`, so a friend reads "350 g" rather than the bare "100 g" (an
older app ignores the field and shows the label, as before).

### The layout

**The plate is the top of the screen, full width, with the chrome floating on
it.** The `Screen` is `flush` and one wrapper puts the gutter back for
everything under it; back on the left, then share, the pencil and the bin on the
right, least to most destructive. Those controls stay fixed as the plate
scrolls. When the image leaves, the canvas and a one-line dish title fade into
the same bar; scrolling back reveals the plate behind it again. The full dish
name remains the page's two-line heading underneath, where it stopped
truncating: a bar between two 44pt buttons has room for about three words of
"Nasi Lemak with Fried Chicken with pineapple juice".

It runs behind the status bar rather than stopping under it. `flush` keeps the
top inset as padding, which is right for content and wrong for a picture meant
to *be* the top of the page, so a negative margin cancels that padding and the
height takes it back. The trade is the status bar, which draws in the theme's
colour over whatever is up there.

### Sharing a meal

**A meal is shared as a picture, and the picture is not a screenshot.**
`features/logging/MealShareCard.tsx` is a card built for it: phone shaped
(9:16), the plate filling all of it. At its foot, centred: the dish in white, the
calorie total and the three macros on one line in a dark translucent capsule,
and the app's signature. A white pill holding all of it was tried first and
looked pasted on. Phone shaped because a share mostly lands full screen (a story, a
status, a chat); square, the photograph was a third of the picture.

It is drawn off to the left of the page at full opacity and photographed on
demand (Skia's `makeImageFromView`). The two other ways to hide a view break the
capture: it multiplies a view's own alpha into what it draws, so opacity comes
out blank, and mounting on the tap would mean waiting frames for a layout.

What is deliberately not on the card is the day, the time, and any comparison
against a budget. Those are the diary's business rather than the plate's.

### Seeing and saving the photo

**A tap on the photo opens it full screen** (`features/shared/PhotoViewer.tsx`):
black in both themes, pinch, double tap and drag to look closer, a drag down or
the close button to leave. The photo takes the whole screen and the close
button, the dish name and two buttons sit over it: **Change photo**, which opens
the picture picker the tap used to open, and **Save photo**. A drawing or an
empty tile still opens the picker straight away, since there is nothing to see
bigger.

The viewer and the saved file both show the frame the person took, not the
stored file, which is `PHOTO_CROP` wider: `lib/save-photo.ts` crops it back
before it saves, and the cropped file is also what gives the library a `.jpg`
name (an expo-image cache entry has none).

**Saving asks to add, never to read.** iOS asks for add-only access
(`NSPhotoLibraryAddUsageDescription`); Android 11 and later need no permission
to add a picture, so nothing is asked there (the library would ask for storage
write up to Android 12, and a refusal would stop a save the OS allows); 8 to 10
ask for storage write, which the image picker already declares. Save uses the
copy already on the device when there is one, so it works offline, and a photo
that could not load shows a line instead and no Save. `expo-media-library`'s config plugin is applied by prebuild
even when it is not listed, and left to its defaults it declares
READ_MEDIA_IMAGES, _VIDEO and _AUDIO, which Google Play refuses to an app whose
core feature is not a gallery. So `app.json` lists it with
`granularPermissions: []` and blocks READ_MEDIA_VISUAL_USER_SELECTED, which the
library's own manifest adds; `__tests__/plugins/mediaLibraryPermissions.test.ts`
keeps both.

A binary built before the module has no Save button (`canSavePhotos`), and the
package is required lazily, because importing it there throws at load.

### The sheets

Three pencils: the entry's own details (`DetailsSheet`), the figures
(`NutritionSheet`) and the plate (`PlateSheet`).

**The pencil is the whole control**, with no "Edit" beside it. Three sit one
under another, so the word was printed three times to say what the icon says.
The words moved to the `accessibilityLabel`, and they are specific ("Edit the
ingredients", never "Edit"), because three buttons announcing "Edit" tell a
screen reader nothing. The glyph is not tinted: it is a yellow pencil with a red
eraser whose whole meaning is the colour.

**The plate can gain a part, not only lose one.** Before it, the only ways to
answer "the scan missed the fried egg" were to retype the entry's four figures
or to spend a model call on a sentence, and both guess at a number the
catalogue already knows. The part lands at the food's own serving and at one of
it, and is resized like any other.

**It is behind the same pencil as the resizing**, and that is one decision the
layout turned on twice. A plus sat beside the pencil in the card header for a
while, which made the header ask two questions about one thing: putting a part
on a plate and changing how much of it there was are the same edit, and the card
is a reading of the plate rather than a place to change it. So `PlateEditor`
carries an "Add an ingredient" button under its list.

**That editor is a PAGE, and it is the only one of the dish's three editors that
is not a sheet.** The figures and the details are forms that answer themselves;
this one leads somewhere else, and a `Sheet` is a `Modal`, so it cannot host the
catalogue search without one of the two closing. It was a sheet swap for a
while: the plate dismissed itself, `AddPartSheet` came up, and the host brought
the plate back when a food was picked. That works for the one path where a food
IS picked and is wrong for every other way out of a search — dismissing it left
nothing holding the editor open, so the user landed two panels back on the food
detail. As a page the search is a sheet **on** it, and dismissing a sheet
reveals what it was covering.

Being a route took state off the screen rather than adding it. The staged edits
used to live on the food detail so the card could preview them under the open
sheet; the page owns them, writes them on Save, and the card behind simply
refetches — so `stagedParts` has one caller now instead of two. A route also
mounts fresh, which is the seeding a `Modal` that stays in the tree with
`visible={false}` had to do by hand.

The pencil is offered on an entry with **no** breakdown too, which is the only
way the seeding below is ever reached: there the page is one line and one
button, and Save is absent because there is nothing yet to write.

**Adding to an entry with NO breakdown seeds the entry as its own first part**,
and that is the interesting half of `add_ingredient`. `food_log_details` prefers
the sum of the parts over the row's own figures, so one added ingredient would
otherwise redefine a 780 kcal nasi lemak as the 90 kcal egg just put on it. The
seeded row carries the entry's own base figures, factor AND quantity, so the sum
the view now takes is the same arithmetic it was already doing, and the entry's
`plate_quantity` goes back to 1: a new plate starts whole. Two entries are
refused outright, both because the addition would not show: one whose calorie
total the user typed over — `override_kcal` sits above the parts — and one
logged at more than twenty servings, which is past what a part's portion may be
set to.

**A part is edited in a kitchen unit and read as a count.** The card reads "1 ×
Fried Rice" over "90 g", and both halves earn their place: the amount is the
only thing about a part somebody can check against the plate in front of them,
and the count is the only thing they can check against themselves. `PartLine`
renders the count and the name in both places that show it.

**The unit is grams wherever the part was weighed, and the person can pick
another**: ounces, and millilitres, spoons and cups when the part's serving
label states a volume ("1 tbsp (15 ml)", "Regular (350 ml)"). The page's row is
one joined pill (minus, "2 tbsp ▾", plus), and the pill opens
the same "Measure in" list. `features/logging/partUnits.ts` is the arithmetic. A
weight goes through `grams` (per unit), a volume through the label's
millilitres, and nothing crosses between the two, for the reason *Measuring in
kitchen units* gives. A drink whose grams equal the millilitres its label states
is offered volumes only, the `foodBasis` rule again. A unit the amount would be
lost in (two spoons as 0.13 cup, 350 ml as 71 teaspoons) is left off the list.
With nothing picked, a serving that is itself a measure reads in it, so soy
sauce scanned as "1 tbsp (15 ml)" opens in tablespoons.

**The pick is `food_log_ingredients.display_unit`, written by
`set_ingredient_unit`**, and it is display only, like a recipe ingredient's
`display_unit`: the row is still `quantity` of its serving, so the pick moves no
amount and no total, and a build that has never heard of the column reads and
edits the row exactly as before. Its own function rather than an argument to
`set_ingredient_quantity`, which builds in the stores call by its two names.

Editing moves the amount. `quantityIn` is the seam, over `quantityForGrams`:
`set_ingredient_quantity` takes a quantity, `food_log_ingredients.quantity` is
`numeric(8, 4)`, so a typed amount reads back at the gram or spoon that was asked
for. The buttons step on the unit's own marks (`stepFor`: grams by ten, spoons by
a half, cups by a quarter) from the figure on screen, not the exact one: 2½ tbsp
stored to four places reads back as 2.50003, whose next mark down was 2½ itself.
A part with no unit keeps its multiplier and cannot be typed into.

**A part can also be read in pieces**, a count of its own serving ("5 pcs" of
a 15 g prawn), offered in the same "Measure in" list wherever the part was
weighed and its serving is a thing rather than a measure ("1 prawn (15 g)",
"1 serving", not "100 g" or "1 tbsp", whose count is just the measure again).
Stored as `display_unit = 'piece'`; a build that predates it reads an unknown
unit as no pick and shows grams. In pieces the field is the count (a typed
count lands on the quarter it is shown at), plus and minus move it to the next
whole one from the count on screen (4¾ up to 5, down to 4, quarters below one),
and the weight sits in a quiet tag on the calories' right edge. Grams step by
ten whatever the part is, so each unit's buttons do what its name says. A part
goes up to 20 of its serving, the bound `set_ingredient_quantity` enforces; it
was 10, which a plate of prawns counted in pieces passes.

**A small counted part opens in pieces** (`partFace`). With nothing picked, a
part whose piece weighs `PIECE_MAX_GRAMS` (50 g) or less opens counted when its
label names a thing, or when it is a "1 serving" helping the scan counted two or
more of (the model prices four prawns as four servings). Ten grams of a 15 g
prawn is two thirds of one, so a row of prawns stepped in grams read 4, 5¼, 4¾,
5¼ under taps meant to add a prawn. One 20 g serving of sambal is a spoonful,
where one more would double it, so it opens in grams, as does anything heavier.

- The choice is made on the part as fetched, never as staged: staging rounds a
  part's grams to the gram, which moved an egg's piece weight across 50 g and
  flipped the row to grams between two taps.
- The first edit of a part nobody picked a unit for writes the unit it was
  edited in. The default reads the count, so without that a "1 serving" prawn
  stepped down to one would open in grams next time.
- The read-only ingredient cards keep printing the weight (`partUnit`) beside
  the count either way: "5 × Prawn 75 g".

**A part's macros are behind a "Macros" switch, off by default**, at the top
right of the dish's INGREDIENTS card and of the ingredients page. It is one
setting for both screens and for the account, `user_settings.show_part_macros`
(`usePartMacros`), so it is the same answer on every phone the person signs in
on. Off, a part is one line: "1 × Steamed Chicken 200 g", then its calories. On,
the amount moves to a second line, followed by carbs, protein and fat as three
bare figures in one small grey capsule with hairlines between them, each in its
macro bar's colour (`MacroFigures`); the page's total spells the names out once.
It shipped first as three dots with grams under every part, always on, and a
five-part plate read as a table when what most people open it for is the
calories; a run of "0 · 40 · 18" after that read as unrelated numbers, which is
what the capsule groups. The amount on the one-line row is joined with no-break
spaces, so "30 g" never splits across a wrap the way the old "(30 g)" bracket
did.

**The count is rounded to a quarter and the weight is not**, so the row can read
"1¼ × Fried Rice (110 g)". Rounding the stored amount instead would cost the
weight its resolution, since a 90 g part could then only ever weigh a multiple
of 22.5 g and every 10 g tap of `GRAM_STEP` would round straight back to where
it started. A scan lands on whole counts; resizing by weight can show a rounded
count beside the precise weight.

Each sheet holds a draft and its Save writes it; leaving any other way drops
what was typed. `stagedParts` in `features/logging/parts.ts` is shared between
the card and the plate sheet, so there are not two previews of one plate.

**One of them keeps its state above the body**, because its button is in the
sheet's `footer` rather than in the scrolling half, and that state outlives one
opening since a `Sheet` is a `Modal` that stays in the tree with
`visible={false}`. Both reset the draft *and* the saving flag when the sheet
opens: without the second half a successful save left the spinner running and
the next opening had a disabled button.

**The figure fields are pre-filled**, which puts a burden on the save. A field
holding the app's own answer comes back looking exactly like one somebody typed,
so `saveFigures` compares each against what the app worked out and writes null
for a match. Left uncompared it would pin all four as overrides, and since those
sit above the portion in `food_log_details` the next portion change would move
the serving and not the calories.

### Picking a day and a time

**On wheels**, in a panel the details sheet leads to. `src/ui/Wheel.tsx` is a
`ScrollView` with `snapToInterval`, because the platform's own picker is a
native module and this app wants the feature in builds already on phones. Three
things it cost:

- it needs an explicit frame, or it lays out at its content height inside a
  parent that clips it, which renders perfectly and cannot be scrolled;
- it needs more rows than it shows, so am/pm is two buttons rather than a
  two-row wheel whose whole range is one snap step;
- the sheet holding it is `scrollable={false}`, because a vertical scroller
  inside a vertical scroller loses every drag;
- the dismissing scrim sits behind the panel as a sibling, because wrapping the
  panel in its `Pressable` claimed the wheels' drags before they could scroll.

**When it was eaten is one question over two columns**, and
`features/logging/when.ts` is the seam. `log_date` is the day the entry counts
towards and `logged_at` is the instant, and `EntryPatch.when` writes them as a
pair. Sent alone, the timestamp would move the row inside a day it had not left,
and the date would move the row to a day whose ordering still read off the old
afternoon.

Two more consequences: change detection compares a day and a clock face rather
than two ISO strings, because `instantOn` writes whole seconds where Postgres
hands back microseconds; and moving the date invalidates both days and the
streak. Nothing ahead of today can be picked.

### By describing it to the model

Through the sparkle button beside Save, which opens `features/logging/FixSheet.tsx`.
It is a sheet rather than a card because the words go to the server, come back
as a different meal, and leave the screen behind.

Anything staged is written **before** the correction is sent: the server
interprets the words against the entry as it stands there, so "and half the
rice" against a plate changed only on screen would correct a meal neither of
them is looking at.

There is one behaviour, not one per source. `scan-refine` reads `scan_id` as
optional everywhere, so a hand-logged entry corrects exactly like a photographed
one, and the chips are instructions to the model rather than text the client
acts on.

**`scan-refine/index.ts`** turns free text into one of four things, and they are
a ladder ordered by how much of the entry survives. The model is told to stop at
the first rung that fits:

```
none        not a correction, or has no calories in it ("extra spicy")
quantity    only the amount changed: rescale the entry and every part under it,
            or a plate's portion when it was not eaten whole
adjust      one part added, removed, resized or swapped; re-price from the parts
redescribe  the food itself was wrong: re-run the whole cascade
```

**A plate not eaten whole is corrected in eaten terms.** The interpreter is shown
each part at `plate_quantity` of itself, because a correction speaks about what
was eaten: "only 3 skewers" on a plate half finished is three skewers, not six,
and "add a fried egg" is an egg rather than half of one. A `quantity` answer
rescales the portion itself, with the stepper's quarter as the floor, and leaves
the parts as served. An `adjust` folds the portion into the parts just before it
writes (`fold_plate_quantity`, the service role's alone, one transaction), so
the rows it changes are in the same terms as the words; one that is declined
leaves the portion where the user put it. A redescribe resets
it to 1, since the corrected dish was described from the meal as eaten. Folding
can leave a part below a quarter, so no arm that shrinks a part may raise one
back up to it, which `refineQuantity`'s floor would otherwise do.

Offered as a flat menu the model reached for `redescribe` whenever it was
unsure, which is the one answer that throws away everything the user has already
accepted: "this was more like 500 calories" re-guessed a dish nobody said was
wrong, and "it was rendang chicken not fried chicken" binned the rice, the
sambal and the egg to fix one side.

Three consequences:

- A part that turned out to be a different food is a **swap**, and it is priced
  by asking what the new food costs rather than how it differs from the old one.
  As a delta the model put rendang chicken 172 kcal below fried chicken.
  The price is checked against its own macros before it is written
  (`pricedReplacement` in `_shared/refine.ts`), and that check used to refuse
  every drink: water and diet soda are 0 kcal, which no ratio can be taken of,
  and alcohol is 7 kcal a gram that no macro holds, so "it was a Tiger beer"
  failed on every try. A few calories either way now always pass, and energy
  above the macros counts as alcohol when it is most of the energy, the part
  has no fat and the alcohol fits in the part's weight. A sweet cocktail
  (mojito, shandy) is still refused, since its sugar explains too much.
  An answer with no energy figure (or a negative one), or with more than a few
  calories and a macro left out, is refused rather than read as water or as a
  spirit.
- The interpreter is shown each part's **count and calories**, not just its
  name. "I left half the rice" cannot be answered from the word "rice".
- A stated calorie total **rescales** rather than overrides. `override_kcal`
  would hit the number exactly, but it sits above the parts in
  `food_log_details`, so an entry with a breakdown would show the typed figure
  over an ingredient list adding to something else. Rescaling pays for it in
  granularity, hence twentieths in `refineQuantity`.

**A correction that changes nothing says WHICH nothing**, and one apology for
all of them is what made this feature read as broken. `applied: false` carries a
code, and the client has a line for each:

| code | when | what it leaves the reader to do |
|---|---|---|
| `not_a_correction` | the words have no calories in them | nothing; "extra spicy" is a fine thing to type and the honest answer is that the entry does not change |
| `not_understood` | the interpreter could not be read, twice | say it another way |
| `no_match` | a redescribe whose corrected dish nothing could price | try again; the entry is untouched |
| `no_change` | an adjustment that named nothing on the plate | name a part that is on it |
| `failed` | something threw | try again |

Three things were behind "Could not apply that. Try rewording it", and only one
of them was ever the user's wording:

- **The interpreter had 600 tokens.** Its bottom rung asks for a whole
  `VisionItem` — the same object `analysePhoto` is given 2400 for — written
  after however much the model thought first. See "Edge functions own the
  model": with reasoning on, the ceiling was spent before any JSON was written.
- **A stated count with no calorie delta was thrown away.** "Only 3 skewers" is
  the clearest correction a user can type and the model reasonably answers 0 for
  a field it has been told is about calories, so `shapeInterpretation` rejected
  the whole thing. A `count` or a `total` now qualifies an adjustment on its own.
- **An adjustment that matched no part still reported success.** The chain of
  arms has holes in it, and falling through all of them ran `rebuildFromParts`
  on an untouched list: arithmetically a no-op, but it renamed the entry, cleared
  its `food_id` and answered `applied: true`. The user watched a row rework
  itself for ten seconds and got the same numbers under a new name.

**"Not pork chop, but chicken" is a replacement, not less pork.** The interpreter
reads both sides of a correction before choosing an action. Otherwise it renamed
the plate to chicken but reduced the pork ingredient to 0.8 servings. A swap whose
two names are identical is rejected and retried with the validation failure
explained to the model; a missing or ambiguous target
leaves the plate alone instead of falling through to an addition or reduction.
Partial ingredient names must match a whole word sequence and identify one row.
An ambiguous addition also leaves the plate alone; it must not create another row.
Fractional ingredient counts stay fractional: rounding a model answer of 0.5
servings to one silently undid "half the rice".

A replacement keeps the ingredient's id, position, exact quantity and measured
weight. Without a recorded weight, its portion label still informs the estimate.
A separate nutrition call prices one unit of the new food at that weight,
without the old calorie figure, and checks its energy against its macros before
writing. The previous fixed macro split made chicken mostly carbohydrate. The
other parts are untouched, and rebuilding the parent clears old figure overrides
so the corrected parts and the displayed totals agree.

An unreadable answer, including malformed JSON, is asked for **once more** before
any of this is reported.
A considered `not_a_correction` is not: the model read the words and said they
have no calories in them, and asking the same model the same question again is
not a plan.

---

## What to eat next (retired from the app)

The app used to answer "not sure what to eat?" from a row on Today: an ask sheet
(sitting, macros, cuisine, a calorie ceiling), seven picks from the model, and a
detail for one pick. The app no longer has any of it: no row, no sheets, no
`useSuggestMeals`, no `suggest` copy, and nothing about it on the paywall.

**The server half stays.** `suggest-meal` and `_shared/suggest.ts` are still
deployed because every store binary released before the removal still calls
them, and the backend can only be extended (see "The store holds copies of the
app you cannot recall"). They must keep answering in the old shape until no
supported binary carries the row. Removing them runs over a store release, not a
deploy. Until then, what the function still does:

- It is Pro, and it claims a scan exactly as `scan-refine` does.
- The day is assembled on the server, not sent by the client; a client-supplied
  budget would size the meal off a stale day.
- `cuisinePhrase` bounds the cuisine (trimmed, capped at 40 characters, line
  breaks stripped) because it was free text from the user's own list.
- `why` is required per pick and a pick without one is dropped; the reason's
  `kind` is a closed set of five.
- `PICK_COUNT` is seven. `keepToTheSitting` drops a breakfast-register reason
  from a meal that is not breakfast without ever emptying a pick.
- A failure is an empty list rather than an HTTP error.
- Nothing it returns is written anywhere (see the rule below).

The prompt's lessons from live runs still hold for anyone touching it: the
sitting and the cuisine are constraints rather than labels, a pick is a dish
somebody orders by name and never a bare ingredient, a dish's calories are never
shrunk to fit the ceiling, and the "lighter" toggle is a tie-break between dishes
that both fit rather than a filter.

---

## Food people write

A shared pot has no serving size, which is where logging breaks down. So a user
can write a food of their own: two answers, what went in and how many it feeds,
entered once, and every future log of it is one tap.

**The word on screen is "recipe" again, and the code never stopped saying it.**
The tables, the view, the RPCs, the routes, the hooks and the i18n namespace are
all `recipe`, and they stay that way: a released app is talking to those tables
and renaming one is deleting it (see "The store holds copies of the app you
cannot recall"). The copy said "food" for a while, when this was a row in
Settings and half of what people wrote down was a sandwich. A tab of its own,
with times, meal tags and a cook mode, is a recipe box, and the people who open
it cook, so the copy followed the code back.

**A recipe was a `foods` row, and is not any more.** It had to be, once:
`food_logs.food_id` was not null and referenced the catalogue, and everything
downstream read a logged entry as a catalogue row times a portion times a
quantity. So each recipe mirrored into one, rebuilt by triggers on every write.

The mirror existed for the foreign key, and the foreign key is gone. Logging a
pot now writes the same snapshot every other entry writes, built from
`recipe_details`'s per-serving figures by `snapshotFromRecipe`, and
`food_logs.recipe_id` records where it came from.

What that costs is the property people expect: correcting a recipe no longer
moves last week's diary. It is the same trade the diary makes with the catalogue
at large.

**Every ingredient line has its drawing**, on the recipe, in cook mode and in
the form, beside the name (`IngredientDrawing`). Nothing is stored for it: the
app works it out from the line's stored name (`ingredientIcon`, see
[Icons](#icons)), so recipes written before the drawings existed, community
recipes, a typed line and a draft read from a photo, a description or a video
are all drawn the same way, and a translated name keeps the English name's
picture. A line nothing matches keeps the drawing's space, so the names start in
one column.

**Ingredients are stored per unit.** `kcal_per_unit` is what one gram, one
millilitre or one of the thing costs, and `amount` is how many went in. That is
what survives the amount being corrected: 400 ml of santan changed to 250
reprices with no lookup and no second opinion, because the density was the part
that was true. `ingredientOptions` in `features/recipes/basis.ts` turns a
catalogue dish into the units it can go into a pot in, from `foodBasis` (see
[Measuring in kitchen units](#measuring-in-kitchen-units)): weights where
something says what a serving weighs, spoons and cups where something says what
one holds, pieces when the base serving is a thing ("1 plate", "1 bowl (400 g)")
or nothing says either.

**A spoon is stored as millilitres and shown as a spoon.**
`recipe_ingredients.display_unit` is the unit the cook measured in, always in the
stored unit's family (a check constraint): two tablespoons of kicap are `amount`
29.57, `unit` ml, `display_unit` tbsp. A spoon of something weighed (peanut
butter, sugar) is written in millilitres at that food's calories per
millilitre, worked out once from its density while the catalogue row is in hand,
so the row never needs the food again. A build that predates the column reads
29.57 ml and costs it the same, and saving there drops the display unit and
nothing else. The editor offers the other units of the row's family, which only
relabel it; crossing to grams would need a density the row did not keep. A unit
picked in the ingredient sheet converts the amount in the field (400 g of milk is
1.64 cups), and the custom ingredient form does not, since it knows nothing about
the food but the figures typed for it.

**Two shelves, one grid.** Mine and the community. Which one a card is on is a
property of the row: community is somebody else's that is both public and
approved. See [The Recipes tab](#the-recipes-tab) for the grid itself.

There was a third, the RiceCal kitchen: `owner_id is null`, so "official and
owned by Farah" could not be spelled. Nothing was ever put on it, and a
permanently empty shelf is a tab that teaches people the app has nothing. The
client no longer asks for it and no longer reads `is_official`. **The view still
computes that column**, because a released app selects `*` from
`recipe_details`, and dropping it would be a deploy that ran backwards over a
store release.

**Somebody else's food can be logged, and can also be kept.** Logging it used to
be impossible, and the reason was real at the time: a logged entry referenced the
recipe's mirror catalogue row, so their future corrections would land in your
past diary. The mirror went with the catalogue. An entry is a snapshot now, and
`recipe_id` is provenance nothing reads back through, so a community dish costs
the reader exactly what it said it cost on the day they ate it. `save_recipe_copy`
is still there and still the way to get an editable copy of your own, with
`source_recipe_id` for provenance — it is the second button on that screen rather
than the only one.

### The Recipes tab

The tab after Today (Social keeps the centre), built from mockups of the screens a
recipe manager has (Paprika, Mela, Crouton, ReciMe were the reference points):
a library led by pictures and search, an overview before cooking, amounts that
follow the number of people, a cook mode, and a source link to come back to.

**The shelf.** Mine or Community, and search. There was a row of filter chips
under the shelf control (Favourites, Under 30 min, the six meal tags); it made
the top of the tab busy for a shelf most people keep short, and it went. The
meal tags and the star stay on the recipe itself.

**Community is newest first**, by `recipes.published_at`, so the shelf shows
what people shared lately. It used to be most saved first, which kept the same
few recipes at the top for good. Publishing is its own step after writing (the
Share sheet), so the date is when a recipe first went public, not
`created_at`: the `recipes_stamp_published` trigger sets it the first time,
whichever path publishes (`set_recipe_public`, a video's community card), and
never moves it. A republish keeps the first date, or a cook could unpublish and
republish every morning to stay on top, as saving your own recipe repeatedly
once did for `saved_count`. It is in neither client grant, so nobody can date a
recipe into the future either. Rows public before the column existed took their
`created_at` (`20261130035242_community_published_at.sql`). Released apps still
sort by `saved_count`, since the order is in the client's query, and the shelf
still shows at most 100 recipes, so the oldest drop off once there are more.

The plus in the bar (and the empty-shelf action when you have no recipes yet)
opens a sheet on the Recipes tab with four tiles: Write it, Photo, Describe
and Video (see [Importing a recipe from a video](#importing-a-recipe-from-a-video)).
Write it pushes `/recipe/edit` directly; Photo and Describe open
their sheets over the Recipes tab and hand the captured photo or typed
description to `/recipe/edit` (through `pendingRead.ts`) only once submitted,
so backing out returns straight to the tab instead of a separate chooser page.
On a free account Photo and Describe carry a Pro badge and the sheet says "1 of
3 free", so neither paywall arrives unannounced.

Cards are two to a row: the photo with the serving's calories, then the name
with a small plus beside it that logs one serving, then "1 h 10 min · 4
servings" across the card's whole width. Three to a row lost both the photo and
that line. The plus sat on the photo's corner at first, where it was the same
green plus as "New recipe" and caught taps meant for the picture. A recipe with
no ingredients has no price, so it shows neither "0 kcal" nor the plus.

**Which day a recipe logs into** (`useRecipeLogDate`): today, from the tab and
everything opened from it, whatever day the diary was last left on. Using the
diary's selected day filed tonight's dinner under yesterday for anybody who had
looked back on Today. The log sheet is the exception: it passes its own day as
`date` when it opens a recipe, and the button then says "Add" rather than "Add
to today". Every way of logging (the card's plus, the recipe's sheet, the end of
cook mode) goes through `useLogRecipe`, which confirms once the row is written
and offers Undo.

**The recipe.** The drawing beside the name (or a photograph above it), one
quiet line under the name ("From Aisyah · Lunch · Dinner"), one soft strip for
prep, cook and servings (a time nobody gave is left out rather than drawn as a
dash), then the calories per serving large, over a single bar split by the
energy each macro contributes, with their grams on one line. It was a stack of
boxes: an author row, a save button, tag chips, three bordered tiles and a
nutrition card with three bars, and the redesign (from mockups) is mostly what
it took away. Ingredients and Method are one tab
each, since nobody reads both at once. Above the ingredients, "Cooking for"
rescales every amount (`scaleIngredient`: only `amount` moves, the per-unit
figures are the food's density) and each row can be ticked off. The ticks are
not on the recipe: they are held in memory per recipe while the app is open, so
cook mode and the recipe page share them, and nothing remembers yesterday's. The
control is two small buttons beside "Cooking for 4" and changes amounts only,
never what a serving costs. How much was EATEN is asked separately, in the sheet
"Add to today" opens (`LogRecipeSheet`, shared with cook mode): the calories
large, and one slider from half a serving to the whole pot with its scale marked
under it (½ 1 2 3 Whole pot; a big pot marks half, the middle and the end). It
replaced a stepper over a row of Half / 1 / 2 / Whole pot pills, which asked the
same question three ways at once. Your own has an edit button, a heart
(`useFavouriteRecipe`, optimistic) and the menu, and an empty one offers "Add an
ingredient" in place of logging. Somebody else's has a bookmark in the bar that
saves a copy, and the report menu. With no photograph the drawing sits beside the name
rather than in a box above it, so the ingredients start above the fold.

**The form**, `/recipe/edit`, new or existing. One card says what the recipe is:
the picture as a square beside the name (photo or drawing alike), and three
tiles under them for servings, prep and cook. The meal tags are one row that
scrolls. Ingredients, Steps and Source each sit under a sentence-case heading,
the ingredients with the pot's calories opposite. An ingredient is one line:
its name over its calories, and the amount typed into a pill with its unit.
A number counts as it is typed, since Save can be tapped without the tick.
Recipe rows have no minus and plus, unlike a plate's parts (`PartRow` `inline`),
because a recipe's amounts are measured, not nudged by eye. Replace and Delete
are still behind the swipe. The steps show as a preview (the first three, one
line each, then "2 more steps"), and tapping it opens the steps sheet. It was
a grey picture box, all-caps labels, a 56pt stepper beside two text boxes, two
rows of tags and two lines per ingredient, which put seven ingredients across
three screens. An edit whose recipe or ingredients did not load shows the error
and a retry, never the form: Save rewrites the whole ingredient list, so a form
opened blank would wipe it.

**Saving a recipe is one transaction**, `save_recipe` (`96_recipes.sql`): the
recipe, its whole ingredient list and its private link land together or not at
all. It runs with the caller's own rights, and released apps still write the
tables themselves. Every save gives the ingredient rows new ids, so the ids the
form started from say whether another phone saved since. If one did, the function
refuses with `recipe_changed`, and the form brings that save in under whatever was
changed here, up to that moment (`features/recipes/merge.ts`), says so and waits
for another Save. A save that landed but reported a failure is recognised by what
it sent, so an edit made after it counts from there. The form stays open to typing
while a save is out, so when one lands and the form no longer says what was sent, it
saves again before it closes, onto the same row for a new recipe. That waits while a
photo uploads, a sheet is over the form (steps, an ingredient, its unit, the picture: it
holds what is typed until it closes) or the form asks about leaving. Discard drops
this form's save when it is still held for a connection; one already sent lands, says
so and navigates nowhere. A recipe with no ingredients has no ids to compare, so
another phone's change to its name or method is still overwritten.
The form is filled once, from an answer fetched in the last thirty seconds: an
older copy waits for its refetch, and shows the error or offline state when that
fails. A server without the function
answers `PGRST202` and the app saves in separate requests as it used to
(`saveInSteps`). A photo the form drops is deleted only when no stored recipe has
it, because a save that reported a failure may still have landed.

**Cook mode**, `/recipe/cook?id=&servings=&date=`, pages the method one step at
a time in large type with the screen kept awake (`useScreenAwake`, never the
bare `useKeepAwake`, whose release rejects uncaught on Android once the
activity is gone; biome refuses the import). Tapping the
step moves on, for hands too messy for the button, and each new step is
announced to VoiceOver, which ignores a live region on iOS. Where the cook is
lives beside the ticks (`useCookStep` in `cookSession.ts`), so closing cook mode
to check something does not start it again from step 1. Under each step are the
ingredients it names at tonight's amounts, tickable. `ingredientsInStep` matches
whole words, every word of the name ("Rice vinegar" needs both, so "cook the
rice" does not hand over the vinegar), with plurals either way. The one
shortcut is a name ending in a cut of meat, matched on its first word
("Chicken thighs" for "add the chicken"). A miss costs nothing and a wrong
match hands over the wrong jar, so the rule leans to missing. The full list is
one tap away in a sheet. The last step asks how much was eaten, in the same sheet as the
recipe page, rather than logging one serving for somebody who had two.

**The end of cook mode asks for a photo of the plate.** A recipe logs with its
drawing, and the moment the pot is done is the one moment a photo of the real
meal is in reach, so the finished screen leads with the recipe's drawing in a
tile that opens the camera (`CookedPhotoTile`, the same `InlineCamera` and
library button as everywhere else). The shot uploads as soon as it is taken,
then goes on the row as `photo_path` when it is logged (`recipeLog`'s
`photoPath`); the recipe's drawing still rides along as `item_icon_*` for the
retention sweep. Until Add is tapped the object is cook mode's to delete: a
retake, "Not now" or closing the screen removes it. From the tap on it is the
row's, and a write that then fails leaves an object nobody reads rather than a
row pointing at nothing. Undo on the confirmation deletes both. A recipe with
no ingredients logs nothing, so it is not asked for a photo either.

**What the data gained** (`20261121042151_recipe_manager.sql`), all nullable or
defaulted, so 1.0.0 neither writes nor needs it and its updates leave it alone:

| where | column | |
|---|---|---|
| `recipes` | `prep_minutes`, `cook_minutes` | 0 to 2,880 (two days, for an overnight marinade) |
| `recipes` | `tags` | `text[]` from a fixed set (`breakfast`, `lunch`, `dinner`, `snack`, `dessert`, `drink`), checked in the database. Keys, so the app translates them and nothing free-text reaches the community. Adding one is a new key in the check and in `RECIPE_TAGS`; removing one would orphan rows a released app wrote. |
| `recipe_private` | `source_url` | http(s), no whitespace, 2,000 characters. The owner's bookmark. An imported video's link is `recipes.import_url` instead (see [Importing a recipe from a video](#importing-a-recipe-from-a-video)). |
| `recipe_private` | `is_favourite` | the owner's star. A community recipe somebody likes is saved as a copy, which has a star of its own. |

**The link and the star are a table of their own, `recipe_private`, and that is
the privacy.** They began as columns on `recipes` with the view nulling them for
anybody but the owner, which hid them from the app and not from the API:
`recipes` is readable by every signed-in account on an approved community row,
so `select source_url from recipes` handed out every cook's link and star. A
column cannot be kept out of a select its row is visible to without a column
grant, and the security-invoker views reading `recipes` would then fail on it.
`recipe_private`'s read policy is owner-only, so `recipe_details`' left join
finds nothing for anybody else. `get_shared_recipe` is security definer and
reads past that policy, so it restates the rule (`case when d.is_mine`). Its
insert policy also checks the recipe is the caller's, or anybody could attach
rows to somebody else's recipe. The client upserts only the column it is
changing, so saving the link leaves the star alone and the other way round, and
favourite writes run one at a time (`scope` on `useFavouriteRecipe`) so two
quick taps land in order.

Tags and minutes carry no free text, and the link is never shown to anyone
else (a link on a community card would be an advert). Copies (`save_recipe_copy`,
`save_shared_recipe_copy`) carry the times and tags and no `recipe_private` row.
`tests/44_recipe_manager.test.sql` covers the grants, the checks, the owner-only
link and star through the table, the view and a shared link, and the copy.

The persisted query cache's `SCHEMA_VERSION` went to 6 with this, because a
recipe rehydrated from 5 has no `tags` and the recipe page reads them as an
array.

### Sharing a food by link

**A link is private sharing, not publication.** The app sends
`ricecal.app/r/<share_slug>`, whose website page hands the slug to
`ricecal:///recipe/<share_slug>`. It names no recipe in its HTML and is not
indexed: the slug is the bearer credential, so somebody without the app sees a
way to open or install it rather than the cook's private food on the web.

An ordinary recipe query still goes through RLS and cannot enumerate private
rows. `get_shared_recipe` and `get_shared_recipe_ingredients` widen that read to
the one row named by the slug, for a signed-in account only. Reports and blocked
cooks still win. `save_shared_recipe_copy` is the matching copy path, and a
shared photograph carries the slug into the photo signer so the image follows
the same rule as the words.

Share tokens are opaque UUIDs with 122 random bits. This migration rotates the
old short, name-bearing values once: those links used the wrong domain and had
no working read path, so preserving them would keep a weak credential without
preserving any working behaviour.

**A recipe that stops being public gets a new link** (`recipes_rotate_share_slug`),
whether its cook took it back or reports took it down. While it was public the
shelf handed its slug to every reader, so the old one has to stop working. That
includes a link the cook sent by hand; the share sheet offers no link until the
new one has been read, and a card in a group chat carries the slug as it is now.
An open chat is told to read the card again (`group_recipe_link_changed`).

### Publishing a recipe

Making a recipe public is one call, and it lists the recipe at once.

```
set_recipe_public(id, true)          flips is_public and writes review_status = approved
```

There used to be a model review between the two (`functions/recipes
{action: 'review'}` asked Haiku "is this a recipe, and is it fit to read", and
an edit to a published recipe sent it back to `pending` for another reading).
It was removed in November 2026: nothing reads a recipe before the community
sees it, and an edit leaves a published recipe listed. Reports and blocks
(below) are what stands between a cook and the shelf now.

`is_public` and `review_status` are still **not** in the client's column grant,
and the community tab still reads `approved` only. The reason has changed: three
reports park a recipe at `pending` (and private), and a client that could write
`review_status` could undo that. `set_recipe_public` is owner-checked.

**Released apps still ask for the review.** 1.x calls `{action: 'review'}`
after publishing and after saving an edit to a public recipe, and shows
"Your recipe is in the community" for `ok: true` and "still looking at it" for
`ok: false`. The action stays and only reports what the row holds: `approved`
answers `ok: true`, anything else `ok: false, status: 'pending'`. No model is
called. Remove it only once no app in the stores calls it.

`review_note` and the `rejected` value stay for the same reason. Nothing writes
either any more; the migration that removed the review unpublished the public
recipes the old reviewer had rejected, so publishing one again lists it.

### Reporting a recipe, and blocking its cook

App Review guideline 1.2 asks four things of an app whose users read each other's
writing, and the community shelf is exactly that: a filter before anything is
posted, the ability to take something down, published contact, and the two
halves a READER controls. The filter was the model review, removed in November
2026 (see [Publishing a recipe](#publishing-a-recipe)), so a recipe is listed
unread; App Review may ask about it. The two reader halves are
`schemas/24_moderation.sql`.

- **Report** writes a `recipe_reports` row, one per person per recipe, and the
  recipe disappears for the reporter immediately.
- **Block** writes a `blocked_authors` row, and everything by that cook
  disappears at once. Not your own saved copy of theirs: that has your
  `owner_id`, and it became yours when you saved it.

**Both are enforced in a RESTRICTIVE read policy on `recipes`**, which is the one
place in this schema that word appears. A permissive policy is ORed with the
others, so a second `for select` policy would WIDEN what is visible; a
restrictive one is ANDed, which is the shape of "and also not from somebody they
blocked". Enforced in a query instead, it would be a filter the next call site
forgets — and the failure mode is showing somebody exactly what they asked never
to see again. The shelf, the detail screen, `recipe_details` and the ingredient
policy that defers to this one all go through it.

**Three separate people take a recipe off the shelf for everybody.** One would
make the report button a weapon; ten would leave something genuinely offensive up
until ten people had seen it, and the guideline asks for a timely response rather
than a popular one. `report_threshold()` is the number, and the trigger
unpublishes the row and parks it at `pending` rather than `rejected`, which was
the old reviewer's word. Its link changes too (see
[Sharing a food by link](#sharing-a-food-by-link)). With no review, its owner can publish it again, and it
is listed again for everybody but the three who reported it.

**Neither table is readable by anyone but the person who wrote the row, and the
author is never told.** A report is an accusation and a block is a judgement
about a person; either one visible to its subject turns a moderation tool into a
way to start an argument.

`tests/16_moderation.test.sql` runs all of it as `authenticated` with a forged
claim, for the reason `02_rls.test.sql` does: run as the owner, every query
returns the rows it is meant to hide and every assertion passes.

### Filling the form in, from a photo or a sentence

Two offers on a new recipe, answering different situations rather than different
preferences: the pot is on the stove, or it is not. Both land in the same `read`
action and come back as the same draft, so only the first model call differs.

**The choice comes before the form.** A new food opens with one manual action and
the two AI inputs, Photo and Describe. Picking manual reveals only the ordinary
form; picking either AI input reads first and then reveals that same form with a
draft in it. Editing an existing food skips the choice because it already has an
answer in every field. A new food's form has a chevron back to the choice and
keeps anything already entered; the choice itself keeps the cross that leaves the
screen and confirms before discarding staged work.

**Who the authority is** is the whole difference, exactly as in the scan cascade.
A photograph has one witness and it is the model, so everything it says is
inference. A sentence was written by the person who cooked the dish, so the
amounts and the serving count they gave *are* the answer.

A photo uploads first and then invokes, because the reader on the server fetches
the object out of the bucket. Neither path goes near the catalogue: what comes
back lands in a form the user is about to check line by line, and a lookup per
ingredient would be six searches to populate fields that are about to be edited.
A failed read is a form they fill in themselves, and the endpoint says so.

**The ingredient list edits like a diary plate.** The amount is typed or nudged
in the row, and a swipe reveals Replace and Delete. Adding and replacing both use
the catalogue picker, while all changes remain staged until the food is saved.
An empty list says nothing beyond the Add an ingredient action. Cooking
instructions follow the same rule: an empty method is one Add cooking
instructions action. Its writing sheet gives each instruction a numbered row,
with Add step and Remove actions, then joins the non-empty rows with newlines for
the existing `recipes.steps` column.

**A draft is applied only over empty fields.** Somebody who typed a name and then
reached for the camera meant it to fill in the parts they had not done.

Two things about that prompt were learnt the expensive way, and both are about
saying **less**. It described the app as Malaysian, and the model read that as an
instruction about the food rather than about the audience: beef tacos came back
named "Nasi goreng kampung" and a Thai green curry as "Kari hijau ayam", while
every Malaysian case passed throughout. And its "nothing cookable in it" escape
was written loosely enough that a dish named with no amounts ("Coq au vin, feeds
6") looked to the model like describing no food, which is the ordinary way this
feature is used. The home cuisine is a tie-break rather than the framing now, and
the escape is fenced to text that names no food at all.

**The steps are one instruction a line**, and that shape is settled rather than
hoped for: the prompt asks for newlines, `shapeSteps` breaks a paragraph into its
sentences when it did not get them, and `RecipeSteps` draws the numerals.
Numbering in the data would double up against the numerals beside it, survive
into the field the cook edits by hand, and renumber nothing when a step was taken
out of the middle.

### Importing a recipe from a video

Most of the recipes people want to keep are in a reel, a TikTok or a Short.
The fourth tile on the Recipes tab's plus, **Video**, takes a link to one, and
so does the system share sheet: share the post to RiceCal from Instagram,
TikTok, YouTube, X, Threads, Facebook or Rednote and the app opens
`ricecal:///recipe/import?url=…`. The server reads the post, decides whether it
is a recipe at all, writes the recipe onto the user's shelf and the app opens
it. Sharing the same post again while the import screen still shows a failure
starts it again: the router keeps a screen it is already on, so the screen
listens for the link itself (`Linking` in `recipe/import.tsx`). ReciMe, Flavorish, Honeydew and Pestle were the reference points: all of
them read the caption first, the better ones the video's speech, and the
fallback when the caption says "link in bio" is the dish written out as it is
normally cooked.

```
app/recipe/import.tsx       the screen: a turning ring, three timed stages, then the recipe
features/recipes/PlatformLogo.tsx  each platform's logo, one tile shape
functions/recipes/import.ts {action: 'import'}: cache, fetch, model, write
_shared/video-link.ts       which video a link names (pure, tested)
_shared/video-post.ts       what each platform says about a post, signed out
_shared/video-recipe.ts     the prompt, the video route and the caption route
_shared/recipe-translation.ts  the recipe in the importer's language (tested)
features/recipes/recipeLanguage.ts  which language a recipe is shown in, and the switch
schemas/25_recipe_imports.sql  the cache, the allowance, import_recipe_for
```

**One reading per video, and that is the cache.** `recipe_imports` is keyed by
platform and the platform's own post id, never by the pasted text: `/reel/X/?igsh=…`,
`/p/X`, `/<user>/reel/X` and a share link that redirects to one of them are one
video. The model is asked about a video once; everybody after gets the same
draft with no model call (12 s for the first import of a TikTok on the local
stack, 0.05 s for the second account). A video that is not a recipe is cached
too, so pasting the same music video twice costs one look. A failure to read
the post or a model outage is not cached, so it can be retried, and neither is
a "not a recipe" reached from the caption alone when the post had a video the
model did not watch (a download that failed counts): that is the caption's
verdict, not the video's. A recipe drafted from the caption in that case IS
cached, so that video stays a caption-quality recipe until its cache row is
deleted.

**What the server can read, signed out.** Each platform answers a server that
is not logged in differently, and each reader takes only what that platform
hands a link preview or a browser: no account, no cookies of our own, no
pretending to be a search engine. Measured from a Malaysian connection; a
datacenter may be refused where this was not, so watch `unreadable` in
`Recipe Imported` by platform after release.

| platform | caption | video | how |
|---|---|---|---|
| TikTok | yes | yes, and the spoken transcript | the page's rehydration JSON, asked for twice when the first page comes back without the post (it now and then does, and is fine the second time); the file is signed to that page's cookies, and the smallest H.264 copy that fits is taken (`smallestTikTokVideo`), since a two-minute reel's best copy is over the 18 MB the model is sent |
| YouTube | yes | no | oEmbed and the watch page, which also gives the length; the video is not watched (Gemini, the only model that fetched YouTube, is not used) |
| X | yes | yes | X's own embed endpoint (`cdn.syndication.twimg.com`) |
| Facebook | yes | yes | the page as a browser asks for it |
| Instagram, Threads | yes | no | link-preview meta tags (`facebookexternalhit`); Instagram's cover from `/p/<code>/media/?size=l` |
| Rednote | yes | yes | the note page's `__INITIAL_STATE__` (a JavaScript literal with `undefined` and `new Set([])` in it, so not JSON as it stands), opened with the share link's `xsec_token`. Rednote sends any client whose `accept-encoding` lacks `deflate` to its login page, and Deno's default is `gzip, br`, so the reader sends a browser's. A page that ended anywhere but the note (login, 404) is `unreadable`, never a post for the model to judge, or its "not a recipe" is cached for the video |

Instagram and Threads creators mostly keep the recipe out of the caption ("link
in bio"), so a recipe page the caption DOES link to is read as well: its
schema.org `Recipe` card is the creator's own recipe, exact. Only public hosts
are fetched, every hop's name is resolved and refused if any address is private,
loopback or link-local (a public name can point at 169.254.169.254), and
link-in-bio, shop and social hosts are skipped (`readLinkedRecipe`). Share links
are followed by hand through the platforms' own hosts only; t.co answers a
browser with a 200 page and a meta refresh rather than a 301, so that is read
too (`metaRefresh`).

**Short-form only.** A video past three minutes (`MAX_VIDEO_SECONDS`, a YouTube
Short's own ceiling) is refused with `too_long` and nothing is cached, because
a video model's bill grows with every second it watches. TikTok, X and YouTube
say the length on the page, so a long one is refused before anything is
downloaded; a downloaded file is checked again by its own MP4 header
(`mp4Seconds`), the one length Facebook and Instagram give away. YouTube is
not watched at all (see below), but the ceiling holds there too: the import is
for short-form cooking.

**Video recipe imports.** Ember 1.1 watches the downloaded file with sound,
so it can read quantities shown on screen or spoken aloud. It gets up to
30 seconds while reserving 55 seconds for the fallback. Haiku cannot accept
video or audio. If Ember fails, Haiku receives the caption, transcript,
linked recipe and cover image when available. Without a usable file, the
same caption request starts on Ember and falls back to Haiku. Setting
`OPENROUTER_VIDEO_MODEL=off` disables watching. The former video model
overrides cannot select an older model or send video to Haiku.

**Gemini is never used.** `google/gemini-3.8-flash` watched YouTube links (it
was the only model that fetches YouTube itself) until
November 2026; it was removed, and no secret brings it back
(`OPENROUTER_VIDEO_LINK_MODEL` is not read). A YouTube video is not watched at
all now: it gets the caption route, from its title, description and cover, and
a "not a recipe" from that is cached like any other verdict.

The video and caption routes answer one
prompt (`import-video-recipe`, hosted in PostHog like the rest), which reuses
the describe path's `RECIPE_SHAPE` and `RECIPE_STEPS` and adds four things: is
this a recipe at all (a "link in bio" post IS one; a restaurant review, a
mukbang or a haul is not), the creator is the authority on amounts, ingredient
names and steps are written in English because one cached draft serves every
reader, and the caption is fenced as data, because it is a stranger's text and
the answer is shown to everybody who imports the video.

**English for everybody, and the reader's own language beside it.** The draft
stays English, the one language every reader can fall back on. The app sends
its language with the import (`language`; a build that sends none gets
English, as every build did before), and anything but English gets the draft translated as
well: the name (to the dish's usual name in that language, so Char kway teow
is 炒粿条 in Chinese and Nasi lemak stays Nasi lemak in Thai), the method a line
a step, and the ingredient names. One Ember call (`translate-recipe`), Haiku if
Ember fails, each given only what is left of the import's deadline; any failure
leaves the recipe in English and the import goes on. An answer is kept whole or
not at all (`shapeTranslation`: the name, a line for every line of the method,
a name for every ingredient), because the first translation into a language is
cached for everybody and never asked for again, and half of one would leave a
translated name over an English method for good. The translation is cached per
video and language in `recipe_imports.translations`, so the second Chinese
importer of a reel gets it free, and `store_recipe_import_translation` copies
the one that stands onto the video's community recipe and the importer's own
recipe, including one they imported before the translation existed. A cached
video is only translated for an account that will get a recipe from it (one
already on its shelf, or an import left this month), and the call counts
against the hour's twenty model runs, so a link sent once per language cannot
buy twelve translations. So a Chinese reader of the community card sees it in Chinese and a Thai
reader sees English, until somebody imports that video in Thai.

`recipes.translations` holds them as `{"zh-Hans": {"name", "steps",
"ingredients": {"<English name>": …}}}`. The recipe's own columns are always
the English. Ingredient names are keyed by the English name rather than by
position, so one the owner renamed, added or reordered shows its own English
rather than another row's translation; a rewritten name or method drops that
half of every translation (`recipes_drop_stale_translations`). It is in neither
client grant, and saved copies carry it. On the recipe page a translated recipe
has a small `中文 | English` switch at the end of the Ingredients and Method
tabs; the choice holds for that recipe while the app is open, so cook mode
follows it, and every visit after opens in the reader's language again. Cards,
the log screen's recipe list and logging use the name on screen, and searching
recipes matches it as well as the English. Cook mode pages a translated recipe
a line a step in both languages, so switching mid-cook stays on the same step,
and finds the ingredients a step names in the English step, since a Chinese or
Thai step has no spaces to find a word between. Editing a recipe edits the
English.

**One video, one community card.** The first importer's recipe is published
and listed at once, as a hand-written one is. Everybody after gets a private recipe of their own,
pointing at it through `source_recipe_id` and counted as one save of it, so a
viral reel is one card on the shelf rather than one per person who liked it. If
the first importer unpublishes or deletes theirs, the next import takes its
place. `import_recipe_for` does the claim, the recipe, its ingredients and the
community choice in one transaction, with the cache row locked, so two people
importing one video at once cannot both become its card.

**Each platform shows as its logo.** `assets/brands/video/` holds the seven
platforms' own App Store icons, cut to one rounded-square tile at 144 px, so
they read as one set (the logos in `assets/brands/social/` are a circle, a play
button and squares of four sizes). `PlatformLogo` draws one at any size with a
hairline edge, since YouTube's tile is white on a white card and TikTok's, X's
and Threads' are black in dark mode. A logo marks each imported recipe's card,
the creator pill under its title, the Watch row and the import screens; it only
ever says where a video came from. The import screen's ring turns rather than
fills, because nothing reports how far along the server is.

**The credit is public and the server writes it.** `recipes.import_platform`,
`import_author` and `import_url` say whose video it was ("From @wokwithmei", and
a Watch on TikTok row at the foot of the recipe), on every copy, for everybody.
That looks like the source link `recipe_private` keeps private, and the
difference is who wrote it: `import_url` is rebuilt by the server from the
platform and the post id, never the pasted text, and none of the three is in a
client grant. Saved copies carry the credit and not `import_id`.

**The cover is the recipe's photo.** It is fetched once, kept at
`imports/<id>.jpg` (a prefix `ownsKey` never signs for a client), and copied
into each importer's own `meals/<user>/` prefix with an S3 copy, so it is theirs
to delete and a deleted original does not take everybody's picture with it.
Each platform's picture is chosen for that job. Instagram's preview image is
small and has a play button burned into it, so the cover is the post's own
frame from `/p/<code>/media/?size=l`, with the preview behind it. YouTube's is
the watch page's `og:image` (`oardefault`, 720 by 1280, for a Short) rather
than oEmbed's 480 by 360 `hqdefault`, which pillarboxes a Short. Threads only
ever answers with a rendering of the whole post, text and logo included, so
its picture is shown to the model and never kept: a Threads import has no
photo.

**The allowance is its own meter.** Five imports a month on a free account
(`free_monthly_imports()`, the user's own calendar month), and an unprinted 200
on Pro, sold as unlimited like the scan ceiling. What counts is a recipe
arriving on the shelf: a cached recipe counts, a second import of a video the
account already has does not, and neither does a video that is not a recipe.
Those uncounted model runs are bounded instead by `recipe_import_runs`, twenty
uncached videos an hour per account. Imported recipes sit outside the three a
free account keeps (`recipes_enforce_free_limit` skips a row with an
`import_id`, and `useRecipeQuota` counts the same way): selling five imports a
month and refusing the fourth because three recipes are kept would sell
something the database does not do. A free account at its three can still open
the plus sheet for that reason; the other three tiles ask on tap.

**An import outlasts a phone's patience.** A first import is 8 to 20 seconds
and can be over a minute when the video model stalls and the caption route
answers instead, while React Native on iOS gives up on a request after a minute
of silence, and the function itself is stopped at 150 s. So the import runs to
one deadline (135 s from the request): share links get 15 s, the linked recipe
page 12 s, and Ember watches once only if that leaves Haiku 55 s for the
caption and one transient retry. Each model request is capped at the time
remaining, including when the download runs long. The action is wrapped in `respondWithin`
(`_shared/http.ts`): an
answer ready in five seconds is sent as it is, and a slower one becomes a 200
JSON stream that writes a space every eight seconds and then the answer
(leading whitespace is valid JSON). The late answer keeps its `code` in the
body, which is what the app reads. An unpublished community recipe hands the
card on, and so does one the old reviewer rejected: that judged what its owner
made of it, not the video.

**The screen** starts the import as soon as it opens, since both ways in were
the user saying "import this", and shows the link with three stages on a timer
(watching, writing, working out the calories): honest theatre, as
`ReadingRecipe` is. The recipe is written on the server, so leaving is safe, and
a recipe that lands after the user left arrives as a toast with Open. Every
failure has its own sentence and one way forward (`import.failure.*`). A link
shared before signing in is held in memory (`pendingImport.ts`) and imported
once the tabs mount behind a session, rather than lost at the welcome screen.
Offline, the import is sent anyway (`networkMode: 'always'`) and fails at once
with its own message, rather than waiting on a paused allowance query for good,
and the screen sends it again by itself when the phone comes back online.

**"Offline" only after a second try.** Both ways in come straight back from
another app, and the first request then often goes down a pooled connection the
other end dropped while the app sat in the background: iOS fails it at once with
"The network connection was lost." and does not retry a POST. That used to show
"You are offline" to somebody who was online, and the recipe turned up a moment
later. So a request that got no HTTP answer at all is sent once more before the
screen says so (`lostRequest` in `data/recipes.ts`), as `onceMoreIfLost` does for
the camera's upload. Only a failure inside five seconds is repeated: that is a
dead connection, and the request never left. A slow one may be running on the
server, and a second would start a second model run for the same video, so it
shows "offline" and the screen tries again on reconnect. A try after a lost
request that comes back `existing` is shown as imported rather than "already
yours": the lost request is very likely what made it.
A Pro account at its unprinted ceiling gets a sentence of its own and no
paywall. A recipe that lands while another screen is on top of this one (a
notification, another shared link) is announced with a toast instead of
replacing that screen.

**Share to RiceCal.** Both platforms do the same small job: take whatever the
other app shared, find the first `http(s)` link in it, and open the app at
`ricecal:///recipe/import?url=<link>`. From then on the import is an ordinary
deep link, so cold starts and warm starts behave as any other link does. The
link finding is deliberately strict, matching only characters a URL may
contain: Rednote shares `…http://xhslink.com/a/AbC，复制本条信息…` with Chinese text
straight after the link. The rules are written twice, in
`share/ios/SharedLink.swift` and `modules/ricecal-share/.../ShareLink.kt`, and
the two must agree.

- **iOS** uses a share extension, `RiceCalShare` (`<app>.share`), which
  `plugins/withShareExtension.js` adds at prebuild from `share/ios/*.swift`, as
  `withWidgets.js` adds the widgets. It draws nothing: it reads a URL
  attachment, then shared text, opens the app and closes, or shows a one-line
  alert when there is no link. A share extension has no API to open its own
  app, so it walks the responder chain to `UIApplication` and calls
  `open(_:options:)`; that works on iOS 18 to 27 and is a small App Review risk
  (the fallback would be an App Group and an "Open RiceCal" prompt). EAS signs
  it through the `appExtensions` entry in `app.config.ts`, and the first build
  needs a provisioning profile for the new bundle id. `app.json` lists the
  plugin before `withWidgets`: config plugins' Xcode changes run in reverse,
  and the app's dependency on the new target only lands once `withWatch` has
  created the dependency sections. A new Swift file there needs
  `expo prebuild --clean`.
- **Android** lists the main activity for `SEND text/plain`. React Native's
  `Linking` reads only a VIEW intent's data, so `modules/ricecal-share`
  rewrites the SEND intent in place into the VIEW intent the deep link would
  have produced. A cold start is rewritten in
  `ReactActivityHandler.onDidCreateReactActivityDelegateNotification`, not a
  lifecycle listener's `onCreate`, which Expo calls only after the activity
  delegate (in a dev client, the dev launcher's) has acted on the intent. A
  share while the app is running is rewritten in `onNewIntent`. Text without a
  link is left alone.

Released builds never hit any of this: the action, the tables and the view's
new columns are additions, `get_shared_recipe` gains columns at its end, and a
1.3.0 app selecting `*` from `recipe_details` ignores them.

---

## The social food feed

### Product contract and implementation plan

Posting is automatic for new accounts and for any account that has seen the feed
announcement, and either can turn it off. With Auto post foods off, logging a meal never
publishes it. The saved entry offers **Share to feed**, which opens a preview of the food name,
photograph or drawing, calories and macros, an optional caption (280 characters), and an audience:
Everyone or Followers. With automatic posting off, only pressing Post creates a post. A failed publication
does not undo the meal. The source is one committed entry owned by the caller;
the server records that reference and accepts no client-supplied author or food.

The feed is the lower half of Social, the centre bottom tab, under the
viewer's groups (see [Groups](#groups)). Its Following and Discover tabs and
its filter head the list, below the groups, and scroll away with it; switching
either keeps the list where it is rather than remounting it, so the groups
above do not reload. Pulling the feed down refreshes the groups too. Recipes,
which spent a while as "My foods" in the Nutrition card on Me, is a tab of its
own again with both shelves. Feed and recipes are separate concepts: a post
says what somebody ate, while a recipe describes food somebody can make and
log.

The first implementation includes:

- Following, newest first, containing the viewer and accounts they follow;
  Discover, containing public posts from other accounts they do not follow.
  A row of small filters at the top of the feed (above both panes on a wide
  screen) shows everything, meals only or workouts only, for both feeds; it is the `p_kinds` argument the feed already takes, so each
  choice is its own cached feed and a server that predates it needs nothing.
- Public identity fields in the existing Settings profile: a unique
  handle, display name, optional short bio and avatar. Accounts appear in
  discovery by default and can choose a private profile to leave search,
  suggestions and Discover. No health-profile fields are exposed.
- Profile posts, follower and following lists, follow/unfollow, follower removal,
  handle search and suggested people. Suggestions exclude self, existing follows,
  unavailable profiles and blocks in either direction.
- Post editing/deletion, likes, short comments (500 characters), comment editing and deletion
  by its author or the post author, and an in-app activity list for follows,
  likes and comments. The feed bell shows up to 99 missed activities, then 99+.
  Activity does not send push notifications.
- Reports for posts, comments and public profiles, symmetric blocking, and an
  unblock screen. Blocking removes follow edges in both directions. Unblocking
  does not recreate them.
- Posts and profile edits publish immediately. Comments still use moderation;
  rejected comments can be corrected. Reports can quarantine social content.

Private profile hides an account from public discovery while existing followers
and shared profile links continue to work. Followers-only is a post audience:
follows are accepted immediately, and the composer states who will see the post.
Direct messages, video, stories, contact-book uploads and push delivery
are separate products, not prerequisites for a food following system.

### The privacy boundary is a read function

`profiles` contains birth date, sex, height and weight goals and remains
owner-only. Handle and bio live on that row beside the account name and avatar.
The `social_profiles` view returns social identity and review state fields and applies
report and block visibility. Every profile gets a handle from its name, with spaces
changed to dots and a numeric suffix if the name is taken. An account that signs
up with no name from its provider is different: `handle_new_user` makes both its
handle and its name `user.` and twelve random characters. **Nothing public is made
from an email address**, not even part of one. It gets a name rather than none
because the app asks for one nowhere before the first post, comment or follow, and
`social_profiles_name_present` refuses each of those without one; Edit profile
changes both. Apple gives a name to the app rather than to the server, so
`signInWithApple` writes it over that placeholder. Existing profiles
without a handle are backfilled. A name without usable Latin letters gets a
short account ID instead. Accounts are discoverable unless the owner turns on
Private profile in Edit profile. The `social_joined_at` field still records a
social action, but it does not govern discovery.
Posting, following, liking and commenting need no manual handle setup or bio.
Reading another person's identity has to bypass the owner-only `profiles`
policy, so the filtered select is `private.social_profiles`, a view with its
owner's rights in a schema the API does not expose. It is not a
`security_barrier`: a barrier keeps joins on `user_id` off the primary key, and
checking visibility for every profile took 720 ms on production. A barrier
guards against a caller's own predicate raising an error on a hidden row; the
only predicates a client can send are PostgREST's fixed filters, whose errors
depend on the value sent and never on a row. So an RPC must not filter this
view with an expression that can fail on a row's value, such as a cast. `public.social_profiles`
reads it with `security_invoker`, as every view in `public` does. It stays a
view rather than a set-returning function so the planner inlines it: a join on
`user_id` stays an index lookup instead of checking visibility for every
profile on every feed read. Its selected columns exclude email, body
measurements, goals and diary fields. `social_can_view_profile` enforces the
viewer's block and report rules. The social RLS tests exercise those boundaries
as client roles.

**A client cannot list accounts.** A private profile can be opened by its id and
appears where it acted (a follower list, a comment, an activity row), so there is
no row a policy could hide and no table a client may page through either:

- `social_profiles` and `social_profile_details` have no client grant.
- `social_posts`, `social_comments`, `social_likes` and `social_follows` answer a
  client with its own rows only. The `social` function reviews a post or a
  comment through that, as its author.
- Everybody else's come from the read functions in `97_social.sql`, which run
  with their owner's rights. RLS does not filter what those read, so **a new one
  has to say who may see each row**: through `private.social_profiles`,
  `social_post_food` or `social_post_workout`, which check the viewer
  themselves, or with a `social_can_view_*` call.

`52_social_listing.test.sql` holds both halves: what the tables refuse, and that
every read a released app makes still answers.
Handles are normalized lowercase ASCII, 3 to 24 characters, unique
under a database constraint. Names and bios accept the app's languages.

`social_posts` links one source diary entry and holds the caption and audience.
The feed reads the current food name, drawing, calories and macros from
`food_log_details` through a narrow visibility-checked server function. Editing
the entry, its portion or its ingredients therefore updates the post as well.
The old copied columns remain in the table for schema compatibility, but feed reads
do not use them. A replacement photo is not shown automatically, because it has
not passed photo review; removing a photo removes it from the post.
A post never contains diary notes, meal dates/times, goals, weight, location or
account email. Publication time is new, not the time the meal was logged. The
source-entry reference drives reads and deletion through the post visibility
check. Read RPCs return explicit public fields. Diary and recipe RLS are never
widened to implement the feed.

Auto post foods is a private profile preference. The column defaults to false,
so an account made by an older build starts with it off; onboarding in a current
build writes it on, and the 1.1.0 announcement (see
[News announcements](#news-announcements)) switches it on once for each account
that existed before. Either way it stays the owner's switch on Edit profile. A deferred insert trigger publishes each new food after its transaction
finishes, so a scan's components and any same-transaction correction are ready
when it posts. Only a food logged for today or yesterday in the account's
timezone posts: a day filled in after the fact is not news, and would top
everyone's feed as if just eaten, the rule workouts already had. It uses the same diary totals and ownership rules as manual sharing.
Public profiles post to Everyone; private profiles post to Followers. Existing
posts stay as they were when the preference is switched off. A manual share of
an automatically posted entry opens its existing post instead of making another.
Automatic posts join the account to the social feed and use the same hourly post
limit as Share. A quarantined profile does not publish; neither condition blocks
the private diary entry.

### Workouts on the feed

A post shares a meal or a workout (`social_posts.kind`). A workout post points at
its workout (`source_workout_id`, keyed with the author so it can only be the
author's own) and reads it live through `private.social_post_workout`: name,
start, duration, sets, volume and the exercise list, never the notes. Records are
counted once, when it is posted (`workout_records`), because scoring them per
reader would rescore the author's whole history; the count is taken inside
`save_workout` or `create_social_workout_post`, which run as the user, since the
owner-run posting function would score every account's sets. Likes, comments,
reports, counters and notifications are the same rows for both kinds.

**Every read that returns posts is food-only unless asked.** `social_feed`,
`social_profile_posts`, `social_post` and the candidate helper take `p_kinds`,
defaulting to `{food}`. The apps released before workout posts can only draw a
meal, and a workout post reaching one would draw an empty food card; this app
asks for both. A new kind of post must follow the same rule.

**Sharing workouts is on by default, but only for someone already on the
feed.** `profiles.auto_post_workouts` defaults to true, and `save_workout` posts
a newly inserted workout (never an edit or a retried save) when the account has
`social_joined_at` set, the workout ended in the last 24 hours, and the document
does not say `"post": false`, which an import always does: years of history at
once is not news, and an old workout logged today would top everyone's feed.
It never joins anyone to the feed itself. Auto post foods does, and is now on
by default (see "News announcements"), so for most accounts the first logged
meal joins them and their workouts follow; the announcement's feed page says so. A
failed automatic post (budget spent, profile under review) never fails the save.
An account with no name is skipped rather than joined: some older accounts have an
empty `display_name`, the feed refuses
such a profile (`social_profiles_name_present`), and joining it from the
`food_logs` trigger refused every meal it tried to save. A workout can also be shared by hand from its page, which opens the composer
with the workout's preview, or edited there once posted.

A tap on a workout post opens it as its own page draws it
(`app/social/workout.tsx`): every exercise and set, the muscles worked and the
record count the card shows, through `social_workout_post_detail` under
`social_can_view_post`. A post can reach strangers, so it hands back less than
a group reads: no notes, no heart rate, no burn, and no bodyweight set's load,
all of which give away the owner's weight; for the same reason its volume, a
set's and the total, is only what was lifted (see *A body weight movement lifts
the body*). The tap waits out a double tap, which still likes it as on a meal (a
quarter second rather than the default half), and the card dims under the
finger at once so the wait does not read as a dead tap. Your own post hands over
to your own workout page, with everything the reduced one leaves out, since
only the post knows which workout it shares. On the feed the card
wears a chevron, and past four exercises it counts the rest rather than
unfolding them, since the tap lists them all.

A profile is one grid, meals and workouts together and newest first. A whole
workout card does not fit a half-width tile, so a workout there is the first
exercise's drawing with its name and length (`WorkoutTile`), and opens its post
for the full card. The header's post count adds the workouts the viewer can see
(`social_workout_count`) to the meal count the server keeps. That count restates
`social_can_view_post` so it can ask about the author once rather than once a
post (0.4 ms rather than 70 at 400 posts), and a test holds the two together.

There is at most one post per source entry, so a retried publish returns that
post; the entry is the retry key and a post carries no request token. A client
request UUID makes a retry of an interrupted comment submission the same
operation. Follow and like writes set the desired state instead of toggling it,
so repeated requests converge.
Caption edits keep the original publication position and appear immediately.
Changing the diary updates the published food details without moving the post.
Deleting the diary entry removes its post and dependent comments, likes and
activity. The entry screen's delete confirmation says so when the meal has a
post. A diary swipe asks the server at that moment: a meal with no post is
deleted at once, as it always was, and one with a post, or one it cannot check
within two seconds or offline, asks first. Deleting a post keeps the diary entry.

The existing `blocked_authors` rows remain private to their writers. Social read
policies use a narrowly scoped private helper to check both directions without
revealing who blocked whom. Existing recipe behavior is preserved. A social
block governs profiles, graph lists, posts, comments, likes, suggestions, activity
and photo authorization, including direct-id reads. No client-side filter is a
substitute for the database rule. Reports are visible only to the reporter and
moderators; the subject is never told who reported them.

### Graph, feed and count storage

The graph is one row per `(follower_id, followed_id)`, with the reverse index for
followers and creation-time/id indexes for list pagination. It is not arrays on
profiles and not one document per celebrity. There is no follower-count cap.
An account may follow up to 5,000 accounts; a lock scoped to that follower makes
the limit hold under concurrent requests. This bounds read fan-in and abuse
without making a high-follower account expensive to publish to. Blocking and
following the same pair must serialize, including blocks from older clients.

Posts have an author/time/id index and a partial public approved/time/id index.
Following reads bounded slices from followed authors, then merges to one page.
Discover reads the public index and applies visibility and follow exclusions.
Neither path writes an inbox row to every follower, scans old pages with OFFSET,
nor downloads the graph to the phone. Discovery is chronological in this version;
there is no claim that a heuristic is personalized machine learning.

Post, comment, connection and activity lists have an immutable, total ordering. Posts and comments use
`(created_at, id)`; connections use `(created_at, other_user_id)`; search uses
handle. Both cursor components are required together and page size is capped at
50. The client requests a sentinel row to distinguish a full final page from
another page. Refresh starts at the head. Post and comment edits never move rows between pages;
concurrent inserts appear on refresh. Deleting the cursor row does not invalidate
the cursor because its values travel with the request.
Handle search is ordered by the current handle. A renamed account may move
across the search cursor; refresh to see its new position. The client deduplicates
by account id while paging. The app changes spaces to dots and searches only
handle characters in what was typed, since the server refuses anything else:
a name in another script finds nobody rather than failing. Handles are `collate "C"`, so their unique index
turns a prefix into a range and serves every page. Under the database's ICU
collation the prefix could not bound the scan, and the page after the last match
walked every later handle in the table.

Popular posts and people must not run `count(*)` over their entire history for
each card. Counts are maintained in fixed shards selected by the acting account,
and summed over that bounded shard set. This avoids one counter-row lock for all
of a celebrity's followers or likes. Counter changes, edge changes and any
notification are one transaction. Duplicate writes produce no extra count or
activity. Counters are derived data; reconciliation queries against canonical
edges/posts are part of verification. Counts do not determine authorization.

Activity is one recipient per interaction, not one recipient per follower of a
publisher. It stores references, not copied captions or comments that survive
deletion. Its read path rechecks the referenced content. Recipient/time/id and
recipient/unread indexes keep history paging and the unread indicator bounded.
Every social foreign key leads an index that its cascade can use, which pgTAP
asserts. Activity once indexed posts and comments only under a `kind` predicate,
so each post, comment or account deletion scanned the whole activity table: 42 ms
per post against a million rows, growing with the table, where it now takes about
1 ms. Like activity has no unique key of its own: only the like's insert writes
it, and the like's key already allows one per pair. Comment activity keeps one,
because an edited comment's re-approval writes it again.

### Growth strategy and its limits

This is indexed fan-out on read, appropriate for the current Postgres deployment.
It removes follower count from the publishing cost, but it does not make storage,
high-following reads or discovery filtering free. The launch budget is 20 visible
cards per request, at most 50 through the API, and bounded client page retention.
Benchmark sparse and dense following graphs, a viewer following 5,000 people,
an author with many followers, deep cursors, and heavily filtered discovery.
Record `EXPLAIN (ANALYZE, BUFFERS)` against generated local data rather than
claiming scale from an index existing in a file.

Measure p50/p95 feed latency, examined rows/buffers, database CPU, lock waits,
disk growth and moderation throughput. A sustained p95 above 300 ms for the
database feed read, or feed work consuming 25% of database CPU, is the trigger to
profile and change candidate retrieval. These are operating targets, not a
promise that the free plan meets them. Capacity alerts must precede the hosted
500 MB limit; synthetic scale fixtures run locally and roll back.

The next stage is a durable transactional outbox and asynchronously materialized
candidate inbox for active ordinary accounts, with celebrity posts merged on
read. The inbox contains post ids only and never grants visibility. Workers
deduplicate `(recipient, post)` writes, checkpoint bounded batches, retry, and
backfill recent history on follow. Reads still apply current audience, blocks,
reports and moderation, so a delayed deletion or unfollow cannot leak a post.
The normalized graph and cursor contract remain the source of truth. Only after
measured need should graph partitions, read replicas or separate candidate
storage be introduced. No silent truncation of a follow list is a scaling plan.

Suggestions use a bounded indexed candidate pool rather than sorting the full
user table by a live aggregate or traversing an unbounded friends-of-friends
graph. Discovery and suggestions remain available on a brand-new account with
no follows; if there are no eligible people or posts, the screen says so.

### Publication, moderation and media

Authenticated RPCs publish posts and profile edits immediately and increment
their revision. Comments still enter review. The `social` edge function checks
the caller, claims an atomic per-account review budget, loads exactly that
caller's pending comment and reviews it. Approval compares the revision it read;
a concurrent edit, deletion or report cannot be approved by a stale response.
Errors and missing production credentials leave comments pending. Local
deterministic review is restricted to the local stack. Comment moderation is
available to free accounts and never consumes their scan allowance.

The report button hides the target from its reporter immediately. Three distinct
reports quarantine content for everyone pending moderator action. A normal
client retry cannot remove this quarantine. The service role has the inspection
and resolution path; public roles cannot read reports, review budgets or mutate
review status, counters or another account's identity. Database functions pin
their search path, authenticate the caller, and explicitly revoke default PUBLIC
execution. RLS applies to every exposed social table.

Posts reference the source meal's existing owned object; they do not create a
second untracked photograph. If diary photo replacement or the existing retention
job removes that key, a trigger removes it from the post and the drawing remains.
This preserves the free/Pro retention policy. Account deletion still sweeps the
same two existing R2 prefixes before cascading all social rows.

The photo endpoint gains an explicit social scope. It signs only keys attached to
content the caller can currently see, verifies that the key belongs to its
author, and uses a 60-second URL lifetime. A refused key is left out of the
answer rather than refusing the batch: one batch is a whole screen, and edits,
reports, blocks and retention revoke single posts routinely. The old diary and
recipe requests keep their existing response contract and lifetime. Social images
never use the diary's disk-first resolver. They are cached in memory and on disk
under their key and ETag, so a fresh signature does not download them again. The
disk copy is only drawn behind a signature this account was granted within the
last half hour, which a refusal withdraws, so a photo key is never permanent
authorization, and signing out clears it with the rest of the image cache. A previously delivered signed URL can work until its short expiry;
downloaded bytes cannot be recalled. Blocking/deletion
invalidates visible content immediately in the acting client and on the next
authorized read elsewhere.

An upload URL can be reused until it expires, so a unique object key alone does
not prove that a photograph stayed unchanged. For an immediate post, the signer
reads the current ETag from R2; previously reviewed images keep their recorded
ETag. Once a post (or an avatar) is ten minutes old its upload URL has lapsed
and the bytes cannot change, so the signer hands what it read to the
service-only `record_social_photo_etags` and later signatures skip the HEAD. It
only fills a missing tag and never overwrites one, and runs after the answer is
sent. Deploy that migration before the `photos` function that calls it. Social
GET signatures require a signed `If-Match` header with that ETag;
an overwrite fails with 412 until the next authorized signature. The signer
never accepts a client-supplied ETag.
[R2 supports conditional GETs](https://developers.cloudflare.com/r2/api/s3/api/).
This adds no copied objects or new cleanup domain.

### App boundaries, rollout and verification gates

Screens use `data/social.ts`; all viewer-scoped keys live in `data/keys.ts`.
Social queries have finite garbage collection and bounded infinite pages and are
excluded from MMKV persistence. Mutations remove stale social content before
refetching after block, report, delete or audience restriction. Requests cancelled
during account changes cannot refill another viewer's cache. Offline social
writes are disabled with visible feedback; private diary offline behavior stays
as it is. Reusable social cards, people rows, photo rendering, lists and report
controls live under `features/social` rather than being copied into routes.
A newly followed author stays in the loaded Discover results until a deliberate
refresh, while the card updates immediately and the Following feed is refreshed.
A like is drawn at once on every cached copy of its post and put back if the
server refuses it; it never refetches a feed, since it is the most frequent write
and a refetch reloads every loaded page. A comment refreshes only its post. The
unread badge polls once a minute only while Feed is on screen. The inbox uses a
plain envelope icon, with a badge only when the unread count is positive. Opening the inbox
counts as seeing it: `mark_social_notifications_seen` marks everything up to the
newest notification drawn as read, so the badge clears and one landing meanwhile
still counts. The rows that were new keep their highlight for that visit, which
is why there is no "Mark as read" button any more. Pull-to-refresh
keeps the first loaded page visible while the newest one loads.
The feed image itself stays in place on a tap. A double tap likes it and briefly
shows a heart, and a pinch zooms the photograph while held. Only the comment
button opens the post's comment screen. People search waits 350 ms after typing
stops; its loading rows match the avatar, identity and follow control layout.

Implementation order is deliberate:

1. Document and review this contract, research and failure cases.
2. Add declarative social schema, ownership/visibility policies, transactional
   writes, bounded read RPCs and database tests. Generate the migration with
   `pnpm db:diff`; inspect function revokes the diff cannot preserve.
3. Add revision-safe moderation and scoped media reads, with standalone Deno
   typechecks and tests, then regenerate the app's database types.
4. Build navigation, feed, profiles, relationships, composer, comments, activity,
   moderation controls and all thirteen language bundles.
5. Reset and test local Supabase; run multi-user REST, concurrency, adversarial
   authorization and scale tests; drive the iOS simulator against that stack.
6. Review the full diff, fix findings, run `pnpm check`, capture final simulator
   screenshots and publish a PR with reviewer-accessible image URLs.

Deploy the additive schema before the edge functions and then the app. There is
no D1 change in this feature. Released binaries retain every old table, column,
RPC, recipe share and photo response they already use. Do not deploy a new app
against a database without the social migration.

Required database cases include cross-user diary snapshot attempts, self-follow,
duplicate and concurrent follow/like/comment requests, the following cap,
both-direction block races, blocked direct reads and media, report isolation and
quarantine, stale review approvals, invalid and partial cursors, tied timestamps,
cursor deletion, new inserts while paging, followers-only access on unfollow and
follower removal, source entry deletion, photo replacement/retention, account
cascades, counter reconciliation and anonymous grants. Run assertions as actual
authenticated roles, not just as the database owner.

Required app cases include empty/error/loading/offline states, handle setup and
handle collisions, caption/comment boundaries, retries without duplicates, draft
retention after errors, both feed modes, suggestions/search, profile and graph
pagination, following and follower removal, likes/comments/activity, reports,
blocks/unblocks, edit/delete, fresh and historical logged food, recipe navigation,
keyboard and long-text layout, non-Latin copy, and private-cache behavior across
account changes. Local UI fixtures contain fictional public identities only.
The PR distinguishes local mocked moderation from any live model verification;
neither substitutes for the other.

The local verification entrypoints are:

```sh
pnpm exec supabase test db --workdir apps
node apps/supabase/scripts/social-concurrency.mjs
node apps/supabase/scripts/social-live.mjs
node apps/supabase/scripts/social-reference-live.mjs
node apps/supabase/scripts/social-scale.mjs --repeat=21 --save=/tmp/social-scale.json
```

The concurrency suite uses separate authenticated database sessions and removes
its exact fixture accounts in `finally`. Scale fixtures contain 110,000 posts,
15,050 profiles, dense and sparse 5,000-follow graphs, 15,000 followers,
14,999 likes on one post and 15,000 activity rows. They are local-only and roll
back. Use `--plans=/tmp/social-plans.log` in a separate benchmark run for nested
`EXPLAIN (ANALYZE, BUFFERS)` output; profiling affects timings. The HTTP suite
uses real local Auth, PostgREST and edge functions, and `--keep` leaves fictional
accounts in gitignored `.secrets/social-ui.json` for simulator testing.
The focused reference check exercises edits and deletion through local Auth and
PostgREST. Its `--keep` option leaves fictional accounts in gitignored
`.secrets/social-reference-ui.json` for simulator testing.

Media verification needs an S3 server that enforces `If-Match`. Supabase's local
S3 endpoint verifies that the header is signed but, in the tested version,
returns overwritten bytes instead of 412. Do not weaken the overwrite assertion.
The verified local alternative is MinIO image
`quay.io/minio/minio@sha256:9966a92a734f9411e32f4f41d7d9d826fcdc0f68c4e20b70295bd4e7c11f8a2f`,
with `MINIO_SITE_REGION=auto`, a private `meals` bucket, and random local
credentials kept in `.secrets/`. Point `R2_ENDPOINT` at its reachable LAN port
and set the matching R2 credentials in the gitignored function `.env`, then
fully stop/start Supabase so the edge container picks up the values. This is
local test infrastructure only; production continues to use R2.

On 23 September 2026, after unifying account and public profiles, all 25 scale
scenarios returned their expected page sizes. Each case ran once before warmup
and 20 times warm against local Postgres. The following
are warm database p95 measurements, not network latency or production throughput:

| Read | Warm p95 |
| --- | ---: |
| Following, 5,000 active followed authors | 60.0 ms |
| Following, 5,000 sparse followed authors | 17.6 ms |
| Following, deep cursor | 47.8 ms |
| Discover, skipping 100,000 followed posts | 20.0 ms |
| Suggestions, 64 by 64 graph paths | 5.5 ms |
| Followers page, 15,000 followers | 4.5 ms |
| Unread badge, 15,000 activity rows | 15.2 ms |
| Handle search, 15,050 profiles | 2.1 ms |

Candidate selectors read directly from the unified profiles table, then public
views apply visibility checks to the final page. One author index for posts, carrying review state as
included columns, was measured against the full and approved pair: Following at
1,000 and 5,000 authors was up to 40% slower, so the pair stays. Writes are not in
that fixture. Deleting one post against a million unrelated activity rows took
41.9 ms while its cascade scanned the table and 1.3 ms once the keys led indexes.

The original policy-per-candidate plan took 14.5 seconds for dense Following
and 18.4 seconds for filtered Discover. Private candidate selectors now apply
the same viewer-specific conditions using indexed joins, then the public read
functions hydrate only the resulting page. Relationship flags use
single indexed lookups, so a card cannot make PostgreSQL read the entire graph.
The same approach keeps suggestion traversal bounded before loading profile
details and counts. Final local verification passed 511 SQL assertions,
22 concurrent-session behavior assertions followed by cleanup verification, and
32 HTTP checks against real local Auth, PostgREST, edge functions and MinIO.
Re-run the benchmark when visibility predicates or candidate queries change;
these figures describe this fixture and machine, not an unlimited capacity
guarantee.

### Research behind the decisions

Meta's [description of Instagram suggested
content](https://engineering.fb.com/2020/12/10/web/how-instagram-suggests-new-content/)
separates sources chosen by following from discovery candidates. Its
[Explore architecture](https://engineering.fb.com/2023/08/09/ml-applications/scaling-instagram-explore-recommendations-system/)
uses staged retrieval instead of ranking the entire corpus on every request.
Those ideas inform our separate feeds and bounded suggestion pool; this app does
not reproduce Instagram's models or claim comparable recommendation quality.
The [TAO graph design](https://engineering.fb.com/2013/06/25/core-infra/tao-the-power-of-the-graph/)
also motivates indexed forward/inverse edges and range operations rather than
arbitrary request-time traversal. Sharded SQL counters are our own design to
reduce [row-lock contention](https://www.postgresql.org/docs/current/explicit-locking.html),
not a claim about how Instagram implements its counts.

PostgreSQL documents the cost of skipped rows in [LIMIT and
OFFSET](https://www.postgresql.org/docs/current/queries-limit.html), and
[multicolumn indexes](https://www.postgresql.org/docs/current/indexes-multicolumn.html)
explain why the equality key precedes chronological range keys. Supabase's
[RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security)
covers indexed policy predicates, auth helpers and explicit privileges. These
support the query and access-control choices; they do not establish this app's
capacity without measurements.

---

## Groups

Up to twenty friends see each other's day of food on one board, so a group is
an accountability tool rather than a second feed. Groups had a tab of their
own, the one Workouts gave up (see [Workouts](#workouts)); they now share
Social with the feed, above it, and the Social tab's icon carries the count of
pending invites.

### On Social

Social opens on the viewer's groups: a row of pills to switch group, ending in
**Groups** (with the invite count), and the chosen group's card. The chosen
group is pinned to the front of the pill row on launch, when returning to
Social, and when picked from **Groups** or a notification, so a group further
down the list is visible without scrolling; tapping a pill in place leaves the
row still while browsing. The card is
the group's name, how many have logged today, the first three rows of today's
board (`BoardPreview`; the server puts the viewer first) and the chat row. A
tap on its header or on **See all** pushes the full board (`/group/board`),
which has every member, the week strip and the sixty days. Three rows, because
a group holds twenty and the whole board pushed the feed off the screen; the
tiles are the board's own, so a nudge or a reaction works from the card. The
preview sizes its tiles to the card rather than to the page. Someone in no
group gets one card offering to start one.

**Groups** (`/group`) is the old tab's list as a pushed page: every group with
its details, the invites, a new group and the public groups. Choosing, joining
or making a group there selects it on Social and goes back; until `my_groups`
has the new group, the card waits rather than showing another one. The old
`/feed` and `/groups` paths redirect to Social.

### The board reads the diary; it copies nothing

A group stores membership, invites, reactions, nudges and chat. It never stores a
meal. `group_board` (in `schemas/97_groups.sql`) reads each member's entries for the
day from `food_log_details` by owner and date, so an edited portion, a deleted
entry or a new photo shows on every board at once, and leaving a group takes
nothing with it. The function is a definer function that checks membership
itself: `food_logs` RLS stays owner-only, because widening it for groups would
widen it for everything. What it returns is the board's narrow set of fields,
never a note, a goal or a body measurement.

Every group table is closed to clients (`revoke all`, RLS on). Reads and writes
are RPCs: `my_groups`, `my_group_invites`, `group_invite_count`,
`public_groups`, `group_board`, `group_messages`, `group_details`, and the write
functions beside them in `51_groups.sql`. Each answers jsonb shaped for one
screen; `src/data/groups.ts` types it by hand. The board answers for the last
sixty days and no further, so joining a public group does not open a stranger's
whole diary history.

A block holds inside a group. The two people are left off each other's board,
food and all, and neither can react to, nudge or push the other. Their messages
are hidden from each other. Joining a group the other is in stays allowed, so a
refusal cannot reveal the block.

Only the list of groups and the invite count are written to the persisted query
cache (`lib/query.ts`). Boards, chats and settings are other people's meals and
words, which leaving a group or a block must take away, so they stay in memory
and are dropped a few minutes after leaving the screen.

### Breakfast, lunch and dinner come from the person's own clock

The diary has no meal column (it was removed, see `30_food_logs.sql`), so the
board places an entry by when it was eaten, against that member's own
`meal_times`: the midpoints between their breakfast, lunch and dinner times split
the day, so someone who lunches at 14:30 is not told their 11:00 plate was
breakfast. Anything before 04:00, or logged back onto the day before, is dinner.
Snacks join the nearest meal. When the time is wrong for what the food was, the
owner moves it from the meal sheet; that sets `food_logs.board_meal`, which is on
the entry, so the move holds in every group they are in. Several foods in one
meal share a tile and swipe sideways inside it.

### Reactions, nudges and chat

- **Likes and dislikes** belong to an entry and a person (`group_reactions`), not
  to a group: a friend in two groups has one opinion of a plate. A board counts
  only its own members' reactions. Deleting the entry deletes them. Nobody
  reacts to their own food.
- **A nudge** is for an empty meal of a member whose own time for that meal
  passed half an hour ago, on their today. The first nudge closes that meal for
  everyone in the group for an hour (`group_nudges`), and the tile says who
  nudged. Past days cannot be nudged.
- **Chat** is one thread per group, as in any group chat, opened from the chat
  bar under every day of the board. It opens on the newest 50 messages and
  reads the 50 before as the member scrolls up (`group_messages` takes a
  `created_at, id` cursor), with a chip where each day starts. A
  message can be deleted by its author, reported (hidden from the reporter at
  once, from everyone at three reports) or its author blocked, which follows the
  rule that anything one user writes for another needs a report and a block.
  Report asks why in the same sheet, with the feed's four reasons, and
  `group_message_reports.reason` keeps it; it is null from an older app, whose
  `report_group_message` call names none.
  The chat bar shows the unread count since the member last read the chat and
  the latest message (`group_chat_summary`, read on its own rather than with
  the board). The count stops at 100, so a member who never opens the chat
  does not have the whole history read on every poll.
- **Replies.** A message is answered by swiping it toward the middle of the
  screen, as on WhatsApp: someone else's to the right, your own to the left (a
  short bubble of yours against the right edge left no room to drag right). The
  whole row slides, face and name included, and the arrow comes in beside it,
  never over the face; let go and it glides back rather than springing. The
  composer quotes the message until sent or cancelled. Sending, with the
  keyboard up, scrolls to minus the keyboard's inset rather than to 0: on iOS
  the keyboard is the inverted list's top inset, and 0 dropped the newest
  messages behind it.
  `group_messages.reply_to_id` points at the answered message in the same thread
  (`send_group_message` refuses one from another group) and is set null if it
  is deleted, so the reply stands on its own. The thread hands each reply a
  `reply_to` quote, left out under the same rules as the thread itself (deleted,
  quarantined, blocked either way, or reported by the viewer).
- **Reactions**: one per person per message from six emoji
  (`group_message_reactions`). A double tap gives a heart, as on Instagram, and
  the reaction pill under the bubble pops as it lands. A long press dims the
  whole screen but that message, WhatsApp's way, with the six in a bar above it
  (under its row when there is no room) and a ⋯ for the sheet that holds reply,
  delete, report and block (moderation still needs both of those for anything
  one person writes to another). It is a modal of its own with the message drawn
  again in place on top, since the list cannot lift one row above a layer laid
  over it; the ⋯ sheet opens once that modal has gone, as iOS will not present
  two at once. Counted by emoji in `group_messages`, leaving out anyone blocked either
  way. Setting, changing or taking one back broadcasts `reacted` on the chat's
  topic with the message ids; an open chat refetches only when it holds one of
  them, and an app from before reactions does not listen for the event at all.
  A person may set 300 an hour (`group_message_reaction`), counted apart from
  the board's thumbs (`group_reaction`, 600), which once shared the count and
  refused every emoji after an hour of thumbs. Setting the one already there
  is a no-op and spends nothing. A tap on the reactions under a bubble lists
  who reacted, as WhatsApp does: a chip for all and one per emoji, then a row
  per person, the viewer's own first, where a tap takes it back
  (`group_message_reactors`, read when the sheet opens and again as the counts
  move; blocks and reports apply as they do to the counts).
- **Food in the chat.** A food message shares one of its author's own food posts
  (`group_messages.post_id`) and draws as a card: the photo across it, the name,
  calories and macros. The card reads the post's meal live through
  `private.group_post_food`, as the board reads the diary, so a corrected portion
  shows there too; deleting the post or the meal under it deletes the message.
  Its photo is the diary's as it is now, as the board shows it, not the one the
  post was published with: a meal posted before its photo was added showed its
  drawing in the chat for ever while the board showed the photo. The feed post
  itself still keeps only the photo it was published with, since strangers read
  it; members already see the diary photo on the board, and `group_photo_claims`
  lets them sign it however old the meal is once it is shared into their chat.
  A friend's card carries the board's like and dislike on its photo's corner, the same
  `group_reactions` row, so a thumb given in the chat shows on the board and
  back; your own card draws the same two pills, disabled, with what friends said.
  `private.group_food_reactions` appends the entry id and that group's counts
  to the card, which an app that does not know them ignores.
  A tap on the card opens the food as a page (`app/group/food.tsx`), as a
  workout card opens its workout: the plate across the top, the portion eaten,
  the total with every nutrient, and each part on the plate in the units its
  owner reads it in, under the same Macros switch as the owner's ingredient
  card. It reads through `group_entry_detail`, with the reach of
  `group_workout_detail` below: the owner shares the group, neither has blocked
  the other, and the entry is within the board's sixty days or its post was
  shared into that group's chat. Never the note, the place or the scan. Your
  own card opens your own entry on its day instead (`log_date`, appended to the
  card). Like a workout card, the tap answers at once and the card wears the
  same chevron, so a food card's heart is in the long-press bar rather than on
  a double tap.
  The + beside the field lists the viewer's last five food posts to send by hand,
  and that is pushed like any message. **Posting a food to the feed shares it
  into every group chat its author is in, as an update** (`98_group_chat_shares.sql`):
  the trigger marks the row `automatic`, which `group_message_push_targets`
  refuses, and the jobs Worker pushes it instead, as a digest, to members with
  `notify_updates` on (see Notifications below). Each member chooses per group
  whether their own are shared there at all: "Post my foods and workouts" in the
  group's settings (`group_members.share_updates`, on by default), which every
  sharing trigger reads; sharing by hand from the + is not affected, and an app
  from before the switch never sends it (`set_group_preferences` leaves it
  alone on null). It counts as
  unread on the chat bar like any message. A post's photo stays signable for members of
  a group it was shared into however old the meal is (`group_photo_claims`).
- **Workouts in the chat.** A message can share a workout instead
  (`group_messages.workout_id` for the app's logger, `activity_id` for one a
  health store recorded: a run, a swim, a game of badminton), drawn as a card
  with its kind's drawing and up to three figures, read live
  (`private.group_workout`, `private.group_activity`). Workouts do not ride on
  feed posts, so they reach a group whether or not their owner uses the feed.
  Both are shared as updates on their own as they are first written (`save_workout`'s
  insert, a health sync's), but only while `auto_post_workouts` is on and only
  if the workout ended in the last day, so a sync backfilling months of runs
  shares none of them; demo data never is, nor the Apple Health copy of a logger
  workout. The + has a Workouts tab beside Food with the last five of both,
  listed once. A tap on a workout card opens it straight away, dimming under the
  finger like a button; a workout card has no double-tap heart, so the tap need
  not wait to rule one out, and its reactions are in the long-press bar. A
  thumb on a food card is a gesture-handler tap rather than a Pressable, so it
  takes the touch from the bubble's double tap. The bubble's own single tap is
  not ordered against it (two taps in nested detectors both end), so a thumb
  stamps `PillTouch` as it begins and the bubble ignores its tap for a second
  after one: a vote never opens the food too. Both sides run on the JS thread,
  whose queue keeps the stamp ahead of the check; read on the UI thread, the
  stamp could still be unwritten under a busy JS thread. A touch on a thumb
  that becomes a scroll clears the stamp, so it does not deaden the next tap.
- **A food of one's own in the chat.** The + offers four tiles, Food,
  Workouts, My Food and Avatar (below), and under each of the first three a
  two-column grid of the viewer's recent ones. My Food is their own written foods (recipes); sharing one
  (`group_messages.recipe_id`, only the sender's own) draws a card read live
  through `private.group_recipe`: photo, name, a serving's calories, how many
  it feeds. It hands members the recipe's `share_slug`, so sharing into a group
  is sharing its link with the group: a tap opens it as a link does (a private
  recipe included) and "Save to my foods" keeps a copy through
  `save_shared_recipe_copy`, gated as the recipe page is (`useCopyRecipe`).
  Deleting the recipe deletes the message. Its body is "Name (520 kcal)" for a
  push and an older app.
- **Your avatar in the chat.** A fourth tile, Avatar, shows the viewer's own
  figure in a wink and a thumbs up over one Send button, or, for somebody who
  never saved an outfit, a button to the wardrobe. It is sent as an outfit,
  not a picture: `send_group_message(p_avatar => true)` reads the author's
  saved outfit itself, as other people are shown it (`private.avatar_shown`,
  so a free account's Pro pieces never reach the group, whatever the app
  asked for), and keeps it on `group_messages.avatar`, so changing clothes
  later does not rewrite what was sent. It refuses an author who never saved
  one (hint `avatar_unsaved`). The thread draws it live with no bubble and no
  backdrop, standing on its floor's shadow; a tap gives a light haptic and a
  spoonful of rice, the bite Today plays when a meal lands. The body is "👋",
  which is what a push, the chat bar, a reply's quote and an app from before
  avatars read. While it is on its way the row draws `sharedOutfit`, which
  keeps Pro pieces only on a definite yes from the subscription, the same rule.
- **Joins and likes as quiet lines.** A member joining writes a `joined` row
  (not the one who made the group), and a like of a fellow member's food a
  `liked` row in each group the two share (`group_messages.event`, with the
  entry in `entry_id`; taking the like back or turning it into a dislike
  deletes it, and a dislike is never told). The app draws each as one centred
  line with no pill, as a messenger draws its notices: the actor's avatar with
  a small thumbs-up or wave in its corner, then the sentence, cut short with an
  ellipsis. A like puts the food's picture just before its name,
  wherever the language places the name, so its food carries the board's
  `photo_path`, `icon_set` and `icon_name` beside its name and owner. The
  drawing sits under the photo, since a member's photo older than the board's
  sixty days is refused. They are written by triggers only, never pushed,
  never unread, never the chat bar's preview, and take no reply, reaction,
  report or delete. `group_messages` returns them only to an app that passes
  `p_events`, so a released app never sees one, and they are broadcast as
  `event` rather than `message`, which a released app does not listen for.
  `group_messages` keeps `p_dislikes` on its signature so released apps that
  pass it still resolve, and never returns historical `disliked` rows.
- **Photos in the chat.** The photo button inside the field's end picks one
  from the library; it waits above the field as a thumbnail with an ×, and
  whatever is typed becomes its caption. The app uploads it to the sender's own
  `chats/` folder (the top-level *Photos* section has the 1 MB ceiling and how
  it is enforced) and `send_group_message` takes the key as `p_photo_path`, a trailing
  defaulted argument, so the older calls still resolve and a text message never
  sends it at all. The stored body is "📷", or "📷 " and the caption, which is
  what a push, the chat bar, a reply's quote and an app from before photos read;
  `photoCaption` takes the camera off again under the picture. A photo shares
  nothing else (`group_messages_photo_alone`). It is drawn inside the bubble at
  most 260 points wide in a 4:3 crop, and a tap opens it whole, on black, with
  its caption; its heart is in the long-press bar, as a card's is. Nobody
  reviews these, so, as with a group's uploaded icon, they are signed only for
  the group's members (`private.group_chat_photo_claims`, through
  `social_photo_claims` as kind `chat`), never once the message is hidden,
  reported by the viewer or its author blocked either way. A failed send is
  retried under its request id without uploading again, unless the upload is
  20 hours old: the sweep deletes a photo no message names at a day, so a
  later retry uploads afresh. A photo still over the line after both encodes
  is taken out of the thread with a toast rather than left failed, since every
  retry would fail the same way.
- **A reply's quote takes you to what it answers.** A tap on the quote scrolls
  the thread to the message and lights its row in pandan for a moment, as
  WhatsApp does, reading older pages first (up to twenty) when it is further
  back than the thread has loaded. A message that is gone says so in a toast;
  a page that fails to load stops the walk with its own toast, rather than
  being counted as a page that did not hold it. A screen reader reaches the
  jump as the bubble's "Show original" action, since the bubble is one element
  to it.
  The quote's tap is a gesture-handler tap that stamps `PillTouch`, so it beats
  the bubble's double tap and does not also open a photo or a card under it.
- **Mentions.** Typing "@" opens a panel on the composer laid out as
  WhatsApp's: the screen's width with rounded top corners, "@all" first, then
  every member (a group holds twenty, so none is left off) with their face,
  name and handle, a hairline under each from the text on. It scrolls past
  three and a half rows, so the half row says there is more, and a round
  chevron tucks it away until the next "@". Members are matched on the handle
  or any word of the name; picking one writes "@handle", since a name has
  spaces and need not be unique. "@all" mentions everyone, and reaches every
  member as a mention does, the chat muted or not. A member's handle is drawn bold in
  the bubble, and one of the viewer on a soft pandan ground. A mention reaches a
  member who muted the chat: `group_message_push_targets` pushes to anyone with
  `notify` on or whose handle the body names (`private.group_mentions`, which
  does not match inside a word or a longer handle, and lets a full stop end the
  sentence; the app's `mentionedHandle` reads it the same way, preferring a
  handle that itself ends in one). Nothing about a mention is
  stored, so an "@handle" typed in an older app counts too.
- **Release 1.0 still reads every message.** `body` stays required and a food
  message's body is its name and calories ("Nasi lemak (640 kcal)"), which is
  also what its push says, so an app that knows nothing of food cards draws a
  line of text. Replies, food and reactions are extra fields beside the old
  ones, and `send_group_message` takes the reply and the post as trailing
  arguments with defaults, so the three-argument call of 1.0 still resolves.
- **A shared thing's body is read as it is now.** The stored body is the
  label as it stood when it was shared, while the card reads the meal, workout
  or recipe live, so a portion corrected after a meal reached the chat left the
  swipe-to-reply composer, a reply's quote, the chat bar and the update push
  saying "593 kcal" beside a card saying 723. `group_messages`,
  `group_chat_summary` and `group_update_digests` hand out the label worked out
  again from the card (`private.group_share_body`, with the one label format in
  `private.group_share_label`, which also writes the stored bodies). The stored
  body stands once the thing is gone, for a recipe the viewer reported, and
  when it does not end like a label ("(640 kcal)", "(45 min)"); the app sends a
  share with no words, so only words sent by hand that end that way would be
  replaced. A meal, workout or recipe write refreshes the chat on screen; a
  chat behind the meal opened from its card is marked stale and reads once when
  it is shown again (`useGroupThread`), rather than once per portion tap.
- **A public group's name** is read by strangers, so it can be reported too, by a
  long press in the public list: it leaves the reporter's list at once and
  everyone's at three reports. Renaming the group clears the reports; saving
  the same name again does not.

### Membership

**A free account leads two groups at most.** `create_group` refuses a third
with `group_limit_reached` while the account leads two (`free_group_limit()`),
counting the groups it leads now, so one handed on by leaving frees its place.
Joining is never limited. The new-group button checks the list on screen first
and opens the paywall (`new_group`) before the sheet; the refusal opens it too,
for a group started on another phone. Release 1.0 has neither, so a free
account there sees its generic "something went wrong" toast at Create.

**A group's icon is a drawing, or a picture its Pro leader uploaded.** The
picker (`features/groups/IconPicker.tsx`) shows the seven free drawings in one
row, then the Pro set: an upload tile and six drawings, with the rest behind
View more. A free account sees the Pro set locked and is sent to the paywall
(`group_icon`). Postgres refuses the same choices for a free account
(`private.group_check_icon`, hint `pro_group_icon`); `free_group_icons()` also
allows `chilli`, which left the app's free row so it would fit on one line and
which an older app still offers. A group keeps the Pro icon it already wears
when its leader's subscription lapses. The leader changes it from the icon on
the group's settings.

An uploaded picture is an ordinary avatar upload, so it lands in the
uploader's `avatars/<id>/` folder, is sized like a face and goes with their
account. `groups.icon_path` holds the key, `create_group` and `update_group`
take it as a defaulted last argument (so 1.0's three and four argument calls
still resolve), and choosing a drawing takes it away. It is signed through
`social_photo_claims` for the group's members only
(`private.group_icon_claims`), the people who chose to be in a group with
whoever uploaded it, as with their meal photos. Invites and the public list
never name it, since a leader can invite a stranger by handle and nobody
reviews the picture. The drawing sits under the picture and
shows wherever it cannot be signed.

**A Pro member's face wears a gold ring**, wherever the app already shows that
person: a group's members and board (`is_pro` from `private.group_person`,
which answers only for the caller and people they share a group with, since
the same builder draws invitees and invite suggestions), feed posts (`author_is_pro`), profiles and search
(`is_pro` on `social_profile_details`), and the Me tab. `is_entitled` itself
stays closed to clients, since it would answer for any id; the views reach it
through `private.social_is_pro`, which answers only for a profile that has
joined the feed and is public (and for the caller's own), so the view cannot be
used to list who pays among people who never posted or keep their profile
private. `ProRing` (`ui/ProRing.tsx`, Skia) sets the face in a metallic gold frame
with a cream gap, scaling the face down inside its own box, so a list never
reflows when somebody subscribes. The large sizes (Me, a profile) add a soft
glow, a sparkle badge and a sheen that sweeps across the gold every few
seconds; in lists the sheen is a still highlight, since an animation per face
in a scrolling list costs more than it shows. Reduce Motion stills it. Every
avatar is flat, so the frame encloses the whole tile.

Twenty members, at most twenty groups a person, enforced by a trigger that
locks the group row so two people cannot take the last seat together. The cap
was ten, and the apps in the stores take ten as full, so the two lists where
they offer Join (`my_group_invites`, `public_groups`) report a group of ten to
nineteen as nine (`private.group_size_for_join`) and their Join stays live. The
true size travels beside it as `member_total`, which the current app reads.
What an older app cannot be helped with: a leader of ten or more has no
Invite in its settings, and its board shows the real count.
`groups.member_count` is kept by the same triggers, so the cap, the lists and the
public ranking read one column instead of counting rows. A full group
withdraws its pending invites. Private groups are invite only; public groups are
listed (fullest first) and anyone can join. An invite takes a handle, with or
without its `@`, or an email address, which only finds an account that already
exists. The invite sheet opens short, on the keyboard with the field focused, and
lists up to five people to invite with one tap (`group_invite_suggestions`):
whoever the viewer follows or is followed by, mutual follows first, leaving out
members, anyone already invited and anyone blocked either way. It reads only the
viewer's own follow graph, which their profile already shows them. A full public
group is listed with "Full" beside its count and its Join greyed out, so the row
keeps its shape. A handle that finds nobody says so, since handles are public; an email
answers the same whatever is behind it, down to the id it returns (a made-up
one when nobody was found), so the field cannot be used to learn whether an
address has an account. That includes asking twice: an address that finds an
invite already there changes nothing and answers with a made-up id too, since
the stored id coming back a second time is exactly what a made-up one never
does. It also includes an address followed by a handle: a handle takes over an
invite sent to an address (its own id, on the sender's list, pushed), so the
pair looks exactly like the handle alone and cannot tie the address to it. A
handle invite is renewed at most hourly, and a renewal takes a new id. The push for an invite is sent after the answer, which carries no
count, so neither how many phones it reached nor how long it took gives the
account away. Someone blocked in either direction reads as nobody.
Members see only the pending invites they sent themselves, and of those only
the ones sent by handle (`group_invites.by_email`): an email invite listed would
name whoever owns the address. The leader renames
the group, switches it public or private, and removes members. The board and the
settings' member list put the viewer first and then whoever logged a food or a
workout most recently (`private.group_last_active`, from the newest food's
`logged_at` and the newest workout or health session's start). It replaced each
member dragging their own order: `board_order` is still stored and
`set_group_preferences` still takes it, because released apps send it, but
nothing reads it. A face anywhere in a group, on the board, in the
chat or in settings, opens that person's feed profile. The board draws every
member: twenty at most is a scroll, and a fold hid the friends whose food was
the reason to open it.

**A friend's workout opens like your own.** The board's workout tile, and a
workout card in the chat, open `app/group/workout.tsx`: the logger's figures,
muscles worked and every set (`SessionFigures` and `SessionExercises`, shared
with the owner's own page), or a health store's session as the Activity page
draws it. Workouts are owner-only, so it reads through `group_workout_detail`, a
definer function that checks the owner is in the group with the viewer, neither
has blocked the other, and the workout is within the board's sixty days or was
shared into that group's chat. It never returns the owner's notes, nor records:
scoring those reads the owner's whole history. The tile opens the day's one
workout, or lists them when there are several (`workout.all` on the board,
appended so release 1.0 reads the rest unchanged). A leader with
company must name a successor to leave; the last member out deletes the group,
and a deleted account hands its groups on through the same trigger.

### Social remembers the group

Social shows the group last chosen, after a relaunch too
(`features/groups/store.ts`, kept per account in MMKV); a group left elsewhere
falls back to the first in `my_groups`. On the full board, days change by swiping the board or with the week strip
under the header, the same strip Today uses, limited to the board's sixty days;
each follows the other. Only the day on screen refreshes, every 30 seconds; the
days either side are fetched once so a swipe lands on a drawn board. The chat
is live while open (below), and the invite count refreshes every five minutes
and whenever Social is shown, since an invite also arrives as a push. The card
on Social polls today's board and its chat the same way, but only while Social
is in front and the card can be on screen (no post below the feed's first is
the first one showing); scrolled down into the feed, it keeps what it last read
and catches up when it comes back into view. The
pager follows the selected date rather than a position, so midnight passing
under an open board does not move it a day.

### Live chat

A group's chat has one private Realtime channel, `group-chat:<group>`, joined
while its chat or its board is on screen and the app is in front. The two share
it (`lib/realtime.ts` holds one channel per topic), so opening the chat from the
board does not leave and rejoin. Everything else still polls.

- **Online in the chat.** The header shows the group name and a translated count
  from Supabase Realtime Presence, including the viewer. A green dot gently
  pulses in opacity on the UI thread beside a positive count; Reduce Motion
  keeps it still, and it pauses while the app is not active. Only a focused chat
  publishes a user id; a board listens without counting as online. Multiple
  devices for the same person count once. Leaving the chat untracks even while
  the board keeps the channel; a failed untrack replaces it to clear that session.
  Backgrounding leaves it, and a lost connection
  hides the count until Presence syncs again. Presence stays in memory and adds
  no polling. The compact header keeps the status-bar inset without the extra
  screen gutter above its controls.
- **The chat** catches up when a broadcast names a message it does not have:
  it reads the newest ten (`CATCH_UP`) and lays them over the thread
  (`mergeCatchUp`). Ten that do not reach anything held mean more arrived than
  a catch-up reads, and the whole newest page is read instead. Re-reading the
  50-message page for every message heard cost about 30 KB each time, a large
  share of the project's egress.
- **The viewer's own like** does not wait for its echo. When the vote lands,
  the chat on screen runs the same catch-up, and a like taken back or turned
  into a dislike drops the viewer's line at once; a chat not on screen reads it
  when it opens. On the hosted project the echo of a like was not acted on
  (2026-11-06: likes made with the chat open, then nothing read until the next
  send), so the line waited for the three-minute poll. While the viewer's own
  vote or send is on its way, the chat ignores the matching broadcast, since the
  write reads the thread when it lands.
- **The board's chat bar** rereads `group_chat_summary` on every broadcast: one
  small read instead of the board with every member's day of food, one in
  flight at a time with a burst ending in one more. Measured on a simulator
  against the local stack, it redraws within a second of the message being
  written. While the channel is not joined, a chat push reaching the open app
  rereads it instead (`lib/groupChatPushes.ts`), and failing that it polls every
  half minute. The board stops listening while the chat covers it, since the
  count is being read away there and a reread would draw it back.

- **Broadcast from the database, not Postgres Changes.** Triggers on
  `group_messages` call `realtime.send` when a message is written, deleted
  (once per statement and group, so a deleted account's months of messages are
  a handful of broadcasts) or quarantined by its third report. Changes would
  need `group_messages` opened to clients through RLS, which every groups table
  deliberately is not, and would check that policy per listener per row; a
  broadcast is authorised once, when the channel is joined.
- **A broadcast carries message ids and nothing else.** The phone refetches
  `group_messages`, which is where blocks, reports and quarantine are applied,
  so a body never reaches a device that must not read it, and a member removed
  while the chat is open hears ids it can no longer turn into anything. A
  removed id is taken out of the thread in place, with no request.
- **Who may listen.** Broadcasts and Presence use
  `private.group_chat_listener(realtime.topic())`, true only for a member of the
  topic's group, and false rather than an error for anything malformed. There are
  separate member-only read and insert policies for the `presence` extension.
  Clients still cannot insert a `broadcast`, so message events remain server-only.
  `db diff` does not see policies on `realtime.messages`, so migrations restate
  these declarations from `51_groups.sql` by hand.
- **One channel and as little socket as possible** (`lib/realtime.ts`). Screens
  share a channel per topic; the last one out leaves it, and a topic asked for
  again while its leave is in flight waits for it, since supabase-js would hand
  back the leaving channel. A leave the server answers with an error leaves its
  channel listed for good, so that topic polls instead of joining it again.
  Backgrounding (not `inactive`, which is only the notification shade passing
  over) leaves every channel and then closes the socket, including one still
  lingering after the last chat closed; coming back rejoins. supabase-js
  otherwise keeps an empty socket for 50 seconds, which `lib/supabase.ts` cuts
  to 5.
- **Catching up.** Each join, first or after a drop, refetches the thread once,
  since nothing sent while the channel was down will be heard. That is a second
  read on opening a chat, kept on purpose: the first one may have been taken
  before the join. A fetch already on its way lands first rather than being
  restarted, which would hold back the first paint. Refetch on focus is off,
  since coming back rejoins and the join reads. A join the policy refuses (a
  member removed mid-chat) is not retried, and a channel the server closes is
  rejoined after three seconds.
- **Polling is the net, not the mechanism.** Joined, the thread is still read
  every three minutes, for what no message write announces (another member blocking
  the viewer, a renamed author) and for a socket that died without saying so.
  Not joined, it is read every 5 seconds. Each read is the newest page laid
  over what has been scrolled through (`mergeNewest`), so a long scroll back
  costs nothing on the next refetch; a newest page that does not reach anything
  held means a gap, and the thread starts again from that page. Measured on a simulator
  against the local stack: no requests while a joined chat sat idle for 20
  seconds, and one per message from someone else.
- **The sender's own message** joins the cached thread the moment
  `send_group_message` answers, so "Sending" clears without waiting for a
  refetch. Its broadcast can beat that answer, so a broadcast is ignored while
  one of the viewer's own sends to the thread is still on its way: the send
  refetches the thread when it lands, which picks up anything else too. One
  read per message sent, either way. Deleting or reporting takes the message out
  in place and rereads only the chat bar, whose preview it may have been.
- **pgTAP cannot watch `realtime.messages`.** It is partitioned by day, the
  Realtime server makes the partitions, and CI runs Postgres alone, where
  `realtime.send` would swallow the failure as a warning. `36_groups` replaces
  `private.group_chat_broadcast` inside its transaction to record what would
  have been sent. Locally, a stale Realtime container has stale partitions too:
  `docker restart supabase_realtime_ricecal` makes today's.

### Push: the app's first

Nudges, invites, chat messages and food and workout updates are the only
notifications a server sends. The phone hands
its Expo push token to `register_push_token` on each launch where notifications
are already allowed, and asks for permission when someone creates or joins a
group, never at launch. The nudge or invite RPC writes first and returns an id;
the app then calls the `groups` edge function with it, which asks Postgres for
the recipient's devices (`group_push_targets`, service role only), marks the row
sent so a retried call sends nothing, and posts to Expo in the recipient's
language. A failed push costs the push and nothing else. Tokens Expo reports as
`DeviceNotRegistered` are forgotten. A tap on a nudge pushes the group's full
board on the nudge's day and chooses the group on Social, so back lands on its
card; a tap on an invite opens the Groups page with the invites showing.

A chat message goes the same way: `send_group_message` returns its id and the
app sends it as kind `message`. `group_message_push_targets` marks the message
`pushed_at`, refuses one that is quarantined or older than ten minutes, and
answers every other member's devices, leaving out anyone blocked either way.
The push carries the body, so this is where blocks are applied to it, as
`group_messages` does for the thread. It needs no translated copy: the group is
the title and "Name: message" the body, as messengers write it. Its `data.chat`
makes the tap open the group's thread with the keyboard up (`reply=1`; a chat
opened by hand leaves it down), and no banner shows while that group's chat or
board is on screen (`showingGroupChat`). The thread is pushed once over whatever
is showing, and only after it has slid in does it switch the tab underneath to
Social (`showTabUnder`, a jump aimed at the tab navigator, since navigating to
the tab would pop the chat) and raise the keyboard, so back lands on the
group's card. Navigating to the tab first and then pushing popped anything
open, drew the tab and then the chat, with the keyboard rising mid-push: three
transitions for one tap. A nudge's board is pushed the same way. The thread already open is left alone, and another
group's is replaced rather than stacked.

**Nobody is pushed a message they watched arrive.** The groups function answers
a chat message at once and sends its push three seconds later, in the
background (`EdgeRuntime.waitUntil`), and `group_message_push_targets` leaves
out any member whose `chat_read_at` is at or after the message. An open chat,
on top and with the app in front, marks the chat read as each message from
someone else lands (`useReadAsItArrives`), which measured under 100 ms after the
write against the local stack, so a member reading along, or one who leaves the
app right after, is not buzzed; one who was away is, three seconds late. Opening
a group's chat also clears that group's chat notifications from Notification
Center (`dismissGroupChatNotifications`), as a messenger does. The delay costs a
few seconds of an idle edge worker per message and no CPU.

**Food and workout updates are pushed by the server, as digests.** A share is
written by a trigger, so the poster's app cannot name it, and an app that is
closed, offline or older would never ask; so the `group-updates` job in the
jobs Worker sends them, once a minute (`98_group_update_pushes.sql`). One call,
`group_update_digests`, decides everything and moves what each member has been
told through that group (`group_members.updates_told_until`,
`updates_pushed_at`) in the same statement, so a run delivered twice sends
nothing twice. It answers ninety people at a time and the job calls it again
until a page comes back short, because PostgREST caps an answer at 1,000 rows.
A share reaches the other members of its group who keep `notify_updates` on,
joined after it was told up to (a new membership starts at the moment of
joining), are not blocked either way, have a device, and have not read it in
any group's chat. It is left half a minute first: a chat open as it lands marks
it read, and the margin outlasts the transaction that wrote it. A meal shared
into two groups counts once, through the group whose chat that member read
last, which is also the chat the push opens.

These are on for every meal of every member, so they are rationed: at most one
update push per person every ten minutes, from one group, naming its newest
share and counting the rest of that group's ("Aisha: Nasi lemak (640 kcal) and
2 more"); another group's shares wait for the next allowed push. None go
between 22:00 and 07:00 in the member's own `profiles.timezone` (the defaults of
`user_settings.quiet_from`/`quiet_to`, which nothing reads any more), and nothing
more than an hour old. The push is built by the groups function's own
`messagePush`, so it is a chat message's push from that group and every app
version opens the chat on a tap. A run where Expo refused every push is a
failure, so an outage or a missing `EXPO_ACCESS_TOKEN` shows. Every refusal is
also logged with Expo's reason, by the jobs and by the groups function, and
counted by reason in the hour's `job_runs.detail` (`refused_InvalidCredentials`,
`refused_DeviceNotRegistered`, ...), because a refusal of one platform alone
never fails a mixed run. Android pushes need the project's FCM V1 service
account key in EAS credentials; without it Expo answers every Android push
`InvalidCredentials` while iOS goes through. The groups
function still answers kind `updates`, which the 1.1.5 build sends after
logging, and does nothing with it.

Muting is per group, two switches: `group_members.notify` for nudges and chat,
and `notify_updates` for food and workout updates, both on by default. The
group's settings show both; the bell at the top right of the chat opens a sheet
to hear everything, mute chat, mute updates, or mute all. An older app's bell
sends only `p_notify`, and `set_group_preferences` then moves `notify_updates`
with it, since that bell meant the whole group; for the same reason the
migration that added `notify_updates` copied `notify` into it, so a group muted
before then stays fully muted. Invites always arrive, since
the invitee is not a member yet.

A simulator debug build gets a sandbox APNs token, which Expo's production
credentials reject (`BadDeviceToken` in the receipt). Delivery is tested on a
device build; on a simulator, `xcrun simctl push` with a payload whose `body`
carries `{"kind":"group","groupId":…}` exercises the banner and the tap.

### Photos

A member's meal photo is signed for a fellow member through the social read
path: `social_photo_claims` also returns diary photos of anyone the caller shares
a group with, from the last sixty days (the pager's reach), unless either has
blocked the other. The owner is read from the key (`meals/<owner>/…`, which the
photos function checks again), so the lookup goes through the diary's owner index
instead of scanning `food_logs` for the key on every feed photo. A photo that
is also a published post comes back twice, and the signer keeps the post's
recorded ETag whichever row is last (`claimSocialKeys`). One with no post has
nowhere to record an ETag, so each signature costs the signer a HEAD on R2. The
viewer's own photos are signed as their own.

---

## The diary screen

A week strip above the ring, Monday to Sunday, paged back a year, one page per
calendar week, each fetching only its own seven days. Only the page showing
keeps its dots current; the one rendered beside it for the swipe asks once and
catches up when it is swiped to. Picking a day moves
`selectedDate` (`data/selected-date.tsx`, the one piece of genuinely
client-owned state) and everything below follows it: the ring, the water, the
entry list, and anything logged while it is selected.

**The day at a glance is two columns.** On the left, one card: the ring over
the three macros, each a label and "eaten/goal g" over a thin bar. The ring
takes the column's width up to 120pt: a larger one only made the summary taller
and pushed the meal list off the first screen. The ring card is sized by what
it holds (`grow`, never `flex-1`, on its surface, or a shorter right column
clips the ring). On the right, water over activity, the two stretching to the
ring card's height. The water card is the tank, edge to edge,
with its heading and Add button across the top and the amount large at its foot
over "/2,000 ml", all drawn on the water; the tank's height is measured, the
room the row leaves it. Activity is the day's steps,
when a health store reported them, and a Workouts button, which is the way into
Workouts from Today. Nothing sits under the ring: "+360 from moving" and "A bit
over" both made the card taller to repeat what the ring and the list below
already say. Movement still extends the budget exactly as before.

Text does not follow the phone's text size (see *The design system*), so the
two columns hold at every text setting. They stack only on a pane under about
330pt (an Android phone at its largest display size), where a half-width card
cannot hold the 104pt ring. A figure and its unit are one translated
string drawn with the number large (`SplitFigure`), so the word order stays the
translator's.

**The list under the summary is "Your day"**: the meals and the health store's
workouts in one list, newest first. The heading is a word rather than an
overline, and
hairlines sit under it and between rows. Rows are `ItemRow` at its `compact`
size (a 56pt tile, up to two lines of title, the figure stacked over its unit). A
workout is a row like a meal, its calories in hibiscus because they were burned,
and it opens the workout's own page.
`EntryList` takes those rows as `extras`, already drawn, so the shared list does
not import the activity feature.

**A way back to today sits in the bottom-left corner, only while there is one.**
`Screen`'s `floatingLeading` slot holds it, above the floating nav bar and
riding up with the keyboard. Absent on today rather than disabled.

**The dot under each number is that day's verdict**, and there are three plus
silence: under goal, over goal, a hollow ring for a past day with nothing on it,
and nothing at all for today-before-breakfast or a day still ahead. A day nobody
has had yet has not been missed.

`day_marks(from, to)` returns the three facts a dot needs and no verdict.
`features/logging/week.ts` turns them into a dot and is unit-tested, because the
order is the whole thing: ahead-of-today and not-yet-loaded both mean "say
nothing", and only then does an empty past day mean "missed".

### Or the whole month, as pictures

The toggle beside the heading swaps the week strip for a month, and it
**replaces** the screen under it. It is the app's one calendar: meals and
training on the same days. Workouts used to have a month of their own on the
Workouts page and on Progress, a second grid of the same days that could say
only half of what this one does. The two views answer different questions
("what did I eat" and "what have I been eating") and the month can only answer
its one by being mostly pictures, which leaves no room for the ring, the water
and the list. Nothing is under the grid and no day on it is selected: a tap
leaves the calendar and opens that day in the diary, as picking it on the week
strip would. It used to select the day in place and list its meals and water
under the grid, a second, smaller copy of the diary on one screen.

**It is a pad of paper whose pages turn** (`features/logging/calendar/`),
Money2Time's recurring calendar with plates where that has subscriptions, in the
app's own colours. Money2Time offers several designs; this app has the one. A page
lifts from its foot, rolls up and goes over what binds it, by the arrows or
under a finger, left for the next month and right for the one before. The pieces:

- `FlipCalendar` holds the pages and plays the turn. The sheet that turns is a
  picture of the real page (`makeImageFromView`), taken once a finger is down on
  an arrow or pulls the page and never ahead of time, because taking one stops
  the UI thread for a tenth of a second. Under reduced motion, or when no picture
  can be had, the month just changes.
  An arrow tapped while a page turns is a month to go on from where it lands
  (`step`), so five quick taps are five months.
- Skia drops what it draws while its view is off the screen and does not draw it
  later. A turn that ended behind another tab or screen stayed half done over the
  month on iOS, so the canvas is drawn again when its screen comes back
  (`redraw`).
- `pageCurl.ts` is the geometry and the shader. It takes a plain 0 to 1, so a
  finger, a timed turn and a turn back all play the same motion, and a test holds
  that it only travels up and never reaches past the room over the binding.
- Only the shown month is mounted at first; the one before it follows once the
  stickers have landed, which is also what fetches it.
- Every page is `PAGE_HEIGHT` tall whatever its month, or a turning sheet would
  not cover the next one. A month of six weeks shares the same paper.

It was a grid of outlined cells between two arrows, on the grounds that a paging
grid would fight the screen's vertical scroll. It does not: the pull starts after
12pt sideways and gives up after 12pt up or down.

**A day is a sticker of its biggest plate**, from `day_plates(from, to)`: the
photograph where there is one and the drawing where there is not. Biggest rather
than newest, because a 48pt day has room for one dish and "what did I eat that
day" is answered by the nasi lemak rather than by the teh tarik after it. It is
cut out in white; its rim is the verdict, pandan under goal and kaya over, with a
pale wash of the same colour behind the dish. A past day with nothing on it is a
date in a dashed ring. Today's date is filled in pandan, its sticker is held down
with a strip of tape and its weekday's letter is green. Each day leans its own
way, by its date, so it leans the same every time. Stickers swing up into place as
the turning page uncovers them.

**The paper is ruled in dots and lies on a pandan board**, with the last sheets of
the pad showing between. The month's name has a highlighter under it, and where a
month leaves two or more blank days in a row its corner has a small drawing in
pencil, one of four by the month (`Doodle`). It is decoration and says nothing, so
a screen reader never meets it. A turning sheet shows its print faintly through
the back.

`day_plates` is a separate function from `day_marks` rather than two more columns
on it.
The strip asks that one for a week on every swipe and has no use for a picture;
joining the diary twice more per day, fifty-two weeks back, would be a cost paid
by the screen that does not want it.

Everything on a page is drawn with plain views, so that its picture has it. What a
view cannot draw is a Skia still (`Still`), drawn once and kept: the arrows, the
dashed ring, which Android draws as a solid square, and the stickers' cut edges and
rims, which iOS leaves in steps when a bordered view is tilted. The app has no
`react-native-svg`, and adding it would change the native fingerprint. Each sticker
is flattened to one layer on iOS (`shouldRasterizeIOS`): left as three, a month of
them cost a turn a quarter of its frames on the simulator. The rings are one
picture in the turn's canvas for the same reason.

**Every JS runtime numbers its Skia canvases from a random start**
(`lib/skia-view-ids.ts`, imported first in the root layout). Skia's native side
outlives a reload and drops what is drawn for a number it has retired, while its JS
counts from 1000 again. After the restart that applies an over-the-air update the
first canvases stayed blank, so the pad had no rings and no curl. A cold start
never shows it: test Skia drawing after a reload as well.

**The two streaks ride in the title row while the month is open**
(`CalendarStreaks`), as one white pill where the day view has its food streak
pill alone: a flame and the days in a row with food logged, a hairline, then a
dumbbell and the weeks in a row with a workout, from `logging_streak()` and
`workout_overview()`. A day for food and a week for training, because those are
the rhythms each is kept on: a daily training streak would break on every rest
day. The pill is the height of the view buttons opposite it and has the same
outline, so the row reads as two matching ends. Two tiles over the grid were the
largest thing above it, and two coloured pills with their units written out
crowded the title; the drawings carry the unit on sight, and the screen reader
is told "Food streak: 15 days, Workout streak: 14 weeks". Neither figure draws
a zero while its request is out, and each shows a lone `—` when it is held
offline with nothing cached. The week streak is the server's, so a workout
still in the outbox has its badge on the grid before it moves the pill.

**A trained day carries a dumbbell badge** on its sticker's top left corner, clear
of the date of the sticker beside it, from
`useWorkoutDates` plus the workouts still in this phone's outbox, so one
finished offline is on its day before it syncs. A cell filled with
its verdict, with a dumbbell under the plate, was tried and dropped in favour of
this one, and so was a green dumbbell: the yellow one is the app's drawing for
a workout everywhere else. A day's button says "workout logged" after its
verdict. The day a badge opens lists the same workouts, queued ones included
(`useDayWorkouts`), tagged "Waiting to sync"; a tap on one offers to send it
again or drop it, the sheet the Workouts history uses (`useQueuedWorkoutSheet`).

**Under the pad, one flat strip counts the month** in four columns, which are
the key as well: days under goal, over it and not logged, each count beside its
mark in miniature, then workouts beside the dumbbell (every workout, so two on
one day are two). A key that only decoded the colours wrapped into two ragged
lines beside the add button and said nothing a reader wanted; counts are worth
reading, and they explain the rims on the way. It is the track's grey with no
outline, a caption to the pad: a white card beside the add button read
as a second control. The counts come from the same `useMonthDays` the pages draw,
so they cannot disagree with them, and they wait for both halves to answer, for
the reason the verdicts wait; a workout read held offline or failed leaves only
its own column blank. The strip stops short of the add button's column, where the
button floats over it at rest.

**It reaches back a year, as the strip and the diary do**, so trained days
older than that are no longer on any month: the Workouts page's own calendar
paged back without limit. Taking this one further would mean taking the day
view further too, since a tap opens the day. Older training is in History and
in Progress's all-time totals.

The days' buttons announce full translated dates and verdicts, and a page turned
away from is hidden from a screen reader.

The view mode is not persisted. The diary is the screen this app opens on, and a
launch landing on a month because of a tap three days ago would be the app
having changed its mind about what it is.

---

## The avatar on Today

Today's summary card has two faces: the stats (the ring and the macro bars,
exactly as they always were) and a chibi avatar wearing how the day is going.
The round button in the card's corner switches between them. Stats is the
default, and the choice is per phone and per account
(`features/avatar/preference.ts`, MMKV), like the other glance preferences.

**Settings > Personalisation > Avatar** takes the avatar off Today, in the
same store and on by default. Off, the card is the stats alone: no button in
the corner, no bite over the stats when a meal lands, and no drawings decoded.
A meal that lands while it is off is spent there and then, so turning it back
on does not play a bite for it. It is about Today only: the avatar on a profile
and in group chat (below) is unchanged, so the card's second row, Customise
avatar, opens the wardrobe (`/avatar`) whichever way the switch is set.

### The mood is the ring's numbers

`calorieMood` reads what was eaten against the day's budget, the same two
numbers the calorie ring draws, so the two never disagree. It stays calories
for somebody whose ring is set to protein: the avatar is about how full the
day is, and a protein target says nothing about that.

| Mood | When | Face and pose |
|---|---|---|
| hungry | nothing logged (a zero-calorie drink counts as logged) | big wishful eyes, a hand on a rumbling tummy |
| onTrack | under 75% | the chill default: sleepy eyes, hands in pockets |
| close | 75% to 95% | a wink and a thumbs up |
| satisfied | 95% to 105% | happy closed eyes, sparkles |
| over | 105% to 130% | puffed cheeks, hands on the tummy, a small lean back |
| stuffed | past 130% | a cartoon food coma: swirly eyes, a burp, dizzy stars |

Satisfied is a band either side of the target because nobody lands on the
calorie. Over and stuffed are jokes about a feast and nothing else: **the
body never changes shape, and no face is sad or guilty.** That is a rule, not
a style; a calorie app that shames going over teaches people to stop logging.

### Every meal is eaten

When a meal lands on the day on screen (a scan resolving, a search pick, a
quick add), the avatar takes a spoonful of rice, chews, and settles on the
day's new mood. With the stats showing, the avatar fades in over them for the
bite and fades back out about a second after it; taps meanwhile still go to the
stats. `useMealLanded` decides what counts: an entry that appears while its day
is on screen, at most once every six seconds. It goes by when the entry
appeared, not by the meal's own time, which is the server's clock against the
phone's and can be any time of day. Rows already on the day when it was first
shown never count, and neither do rows the first server answer after launch
adds to a day shown from the persisted cache, unless a meal was logged on this
phone first (`lib/mealsLogged`); otherwise those rows were logged elsewhere
while the app was closed, so opening the app, paging days or a scan's
placeholder resolving plays nothing extra. A bite that landed while Today was
out of sight plays when Today comes back, if it is under two minutes old and
the meal still exists. It is worked out in the render that first shows the
meal, because a render later the new mood had already shown before the spoon
went up.

### How the layers fit

The figure is not one picture. `assets/avatar/` holds about 250 transparent
WebP layers (about 2.6 MB, quality 80, drawn at the size they are shown) on one
shared canvas, 504 by 768, and `layers.generated.ts` places each trimmed image
on it. They were drawn with `scripts/generate-image.sh` on the Codex backend:
one bald, blank-faced base body, then every face, hairstyle, garment and pose
as an edit of that body, registered back onto it and cut out by difference.
`buildStack` orders them:

    hair behind, body, head, ears, arm under, shoes, bottom, top, tudung
    drape, a rumbling tummy, holding wrist, held item, arm over, face, face
    detail, hair in front, glasses, a detail on the upper lip, headwear, the
    spoon and the eating arm, effects

A face detail (freckles, a beard, a sticker) is its own layer on the head bone,
over whichever expression the mood draws and under a fringe, so one drawing
works on all eight faces. It never touches the eyes or the mouth, which change
with the mood. A tall hat or bunny ears may start above the canvas (a negative
`y`), up to `REACH` (56 canvas units): the figure is drawn with room for that
plus the eating hop, and on Today a figure in one is drawn a little smaller
(`headroom`) so the piece stays inside the card.

Each resting arm is cut in two: the part a sleeve covers sits under the top
and the hand in front of the body over it, which is how any top works with
any pose. Two things break that join, and both shipped once: the under half
must leave the sleeve below its hem, never beside it (the belly arms' elbows
stuck out past every sleeve as a flat-topped block), and the halves overlap
by a few rows at canvas row 468, where both must carry the same skin (a row
baked lighter there showed as a pale line across every arm). The thumbs up
crosses the body, so its front half carries the forearm from the elbow
crease down: cut at a fixed rectangle instead, a sleeve showed through the
forearm in a straight-edged block. A sleeve ends above row 464, where the
front halves begin; one that ran on was cut straight across by the forearm. The eating arm
is one piece raised in front of everything, so long
hair, glasses or a tudung never hide the spoon. The body is split at the neck
so the head can move on its own, and a tudung likewise into a hood that moves
with the head and a drape that stays on the shoulders. The drape sits under
the hands like any garment: drawn last, it hid the thumbs up and most of a
satay or an ais krim.
A held item (teh tarik, satay, bubble tea and the rest) is drawn whole on its own
rather than cut out of an edit of the body, then placed behind the closed hand
so the fist grips its handle, loop or stick. Cut out by difference, the shirt
behind it showed through the glass, the mug lost its left side and loose
fragments floated around the rest. The holding hand's over half is cut once
more along the top of the thumb: the wrist goes behind the item and the fist in
front (`arm-R-hold-wrist`), because a corn cob, an ais krim or a racquet
reaches over the forearm, and a forearm drawn whole over it cut a straight line
across it at the seam. A customise tile shows its slot's part of
the figure (`CROPS` in `tiles.ts`), grown once per base into the square that
holds every piece that base is offered (`tileCrop`): pigtails, a straw hat,
bunny ears. Every tile in a slot shares that window, so the head sits
at one size and place across the grid and only the piece changes. A fixed
window cut tall pieces off, and a window grown for each piece on its own zoomed
a beard or a straw hat out beside close-ups of the rest. The guy and girl
cards draw the head at one size in a window as wide as the widest hair or extra
(`PORTRAIT_CROP`); one the head's width cut pigtails and a flower behind the ear
along a straight line in the middle of the card.
The crown of the head belongs to the hair layer rather than the body, because
a bun or a flat top reshapes it and a layer cannot erase. A hat hides the hair
above its own lower edge, so pigtails, a ponytail or curls wider than the hat
come out from under the brim; cut along one flat line (`HAT_HAIR_CLIP`) they
were sliced flat where the line crossed them. Buns (`BUNS`) keep that line,
which hides them whole: cut along the hat, their loose strands stood up beside
it. A tudung, in any colour, hides the hair and the ears. An extra can sit
where a hat goes, so `hidesAccessory` drops it rather than draw both: one on
the crown or forehead (`ON_CROWN`: a headband, a bow, cat ears, a halo,
goggles) under any hat, one at the ear (`ON_EARS`: hoops, a flower or pencil
behind the ear) under a tudung, where it showed as fragments at the edge of the
hood, and what a brim or cuff over the ears leaves as a fragment (`UNDER_BRIM`:
a flower, a pencil or a headphone band under a straw hat or a terendak, a
pencil under a bucket, frog or knit hat or a mortarboard's tassel; hoops hang
below every brim). Choosing such an extra takes the hat off, and choosing
such a hat takes the extra off, so neither is saved unseen.

**What one layer covers of another is measured, not drawn.**
`scripts/avatar-clips.mjs` reads the drawings and writes `clips.generated.ts`
(formatted, so a run leaves `pnpm check` clean): each hat's lower edge, each
bottom's hem and its width row by row, each top's sleeve hems, and the scraps a
hat cuts loose from each hairstyle. `buildStack` gives a layer the part to hide
(`LayerClip`) and `clipPath.ts` turns it into one Skia path:

- hair under a hat: everything above the hat's edge across its width, where
  the hat flattens it. Bunches beside the head (`BUNCHES`: pigtails, a
  ponytail) stand whole beside the hat instead: only the crown is hidden, and
  where it meets them the hair is cut straight up, so for each hat that side
  is placed where the least hair stands above the hat (`HAIR_CROWNS`). Cut at
  one fixed place, they were squared off, split down the middle or left a gap
  by the hat's curve; let out beside the crown, other hairstyles' side tufts
  stood above the brim like horns. A ponytail rises from behind the head
  (`BEHIND_HAT`), so the hat is simply drawn over it and nothing is cut. Any piece the cut leaves floating is hidden
  too; they showed as flecks;
- a boot's shaft beside a trouser leg narrower than it: a column the bottom
  covers keeps its own hem, so a sneaker or a slipper under a hem stays whole,
  while a tall boot (`TALL_BOOTS`) is hidden above the hem across the leg's
  width, since a leg tapering to its cuff left the shaft showing beside it;
- the body beside the bottom, where the briefs showed past a sarong or jeans as
  a pale strip with a second outline;
- a forearm above its sleeve's hem, so a sleeve ends at its own outlined hem
  rather than being cut across by the hand's straight upper edge (a thumbs up
  is raised over the chest and stays whole).

Run the script again after the art export replaces a hat, a hairstyle, a top
or a bottom. Face details on the upper lip (`ON_LIP`: a moustache, a
handlebar, a milk moustache) go over glasses, whose big lenses reach the lip
and cut them off at the rims, and a rumbling tummy's marks go under the hand
and what it holds.

Several drawings were mended by hand after the export, each for a fault every
outfit showed. The ears layer draws the whole ear, its top included; it once
stopped halfway and left the top hollow under any hairstyle that did not draw
one itself. The holding hand's fist is only the fist: the forearm outline it
carried cut a notch into a dumbbell or a water bottle, and now belongs to the
wrist, behind the item. Bunny ears are only the ears and the band; the drawing
also painted skin over the brows and side locks. The handlebar lost a second
copy of the mouth, the hibiscus an outline along its top petal, the stubble,
beard and goatee the collar lines of the tee
they were drawn on, the flannel, overshirt, denim jacket, varsity and cardigan
the undershirt fringe and specks under their hems, and the track shorts got back the side
stripe that dropped out of them at the hip.

### How it moves

`AvatarFigure` draws the layers into one Skia canvas. Drawings are decoded into
a shared cache (`images.ts`), so a screen of many avatars in the same tee holds
one copy of the tee, and a figure never shows half-loaded. Decoded, the whole
wardrobe is about 50 MB, so the cache lets go of drawings no figure is showing
once it holds 64, oldest first. The canvas is drawn a little larger than the
figure's box (`BLEED`), so a leaning hat or a drifting sparkle is never cut
off.

The figure hangs on a three-bone rig (`rig.ts`): the whole body about its
feet, the head about the neck (the body art is split at the neck for this),
and the eating arm about the shoulder. A motion (`timeline.ts`) is data: a
duration, the poses in order (which face, arms and spoon are drawn when), and
keyframe tracks for each bone channel, such as the arm's lift, the head's tilt
and the body's squash. Two clocks run on the UI thread: the action's, and an
endless idle loop for breathing, a small nod and each mood's fidget. Every
frame is sampled from those clocks in worklets, so nothing on the JavaScript
side runs while a motion plays and React does not re-render. A new drawing
fades in over the old one for 70 ms and the old one is then cut, so two
half-transparent poses never show together.

Eating is about 2.2 s: a small wind-up, the spoon rising as the head leans to
meet it, the bite, chewing while the empty spoon comes down, the hand back on
the tummy, a contented bounce, then the day's mood. With reduce motion on,
the poses still change but nothing moves.

Adding motion means adding data, not drawings. A new action, such as a wave or
a walk across a group's board, is an entry in `ACTIONS`: its poses and its
tracks. Many figures on one screen pass `phase` so they do not breathe in
step.

### Who sees it

A social profile draws its owner's whole avatar standing at the end of the
row with their photo and name, on its floor's shadow rather than in a box,
resting in the default mood: nothing about anybody's day leaves with it. Your own comes
from this phone (`useAvatar`), so a save shows at once; anyone else's from
`public.social_avatar(p_user_id)`, since `user_settings` is owner-only. It
and the chat (above, *Your avatar in the chat*) both read
`private.avatar_shown`, the outfit as anybody else sees it. It
answers null for anybody who never saved an outfit (the app would otherwise
draw a base guessed from the profile's sex, which is not theirs to publish).
So the wardrobe's Save is on for somebody who never saved, even with nothing
changed: keeping the guessed figure is a choice, and the only way to make it
theirs to show. It answers only to the people who may see the profile and
whom `social_is_pro` answers for (the owner, or a public profile in the
feed), plus a private profile's followers, since a friend's page is where
it belongs. A Pro piece
on a private profile's figure tells those followers that its owner pays,
which `social_is_pro` keeps from them; that was accepted, since they are
people the owner let in and a group's members already see the gold ring,
rather than show friends an outfit that is not the real one.

**What other people see is enforced in Postgres.** The wardrobe gate is the
client's for the owner's own figure, like the trend ranges, but a free
account's outfit as anybody else reads it keeps only its base and the pieces
in `private.avatar_free_items()`, each slot's first row; a dropped slot draws
its default in the app, which is always a free piece. That list mirrors
`isFreeItem` in `wardrobe.ts`, and `avatar.test.ts` reads the schema file and
fails when the two disagree, so a new piece added at the front of a slot
moves the row in both or in neither. A Pro account's outfit goes out whole,
including ids a reading app does not know, which `parseOutfit` draws as the
slot's default.

### The wardrobe, and who gets it

Eight slots (hair, face, top, bottom, shoes, headwear, accessory, held), each
at most 25 pieces, with Malaysian ones among them: batik, baju Melayu, baju
kurung and kebaya tops, kain pelikat, samping, veshti and kain batik, selipar
and terompah, a songkok, kopiah, tengkolok, terendak and four tudung colours,
and teh tarik, satay, karipap, ketupat, nasi lemak bungkus and ais krim potong
to hold. Face is the details over the face, not the face itself: freckles, a
beard, a plaster, face paint. The girl's chopstick bun is one of her
hairstyles. Every piece fits both bodies, but each base has its own wardrobe
(`itemsFor`): its own hairstyles, no skirt, blouse, tudung, earrings or beard
on the guy, no kain pelikat, samping, songkok or baju Melayu on the girl.
Switching base keeps what the new base also wears and swaps the rest for its
defaults, and a stored piece the base does not wear reads as the default.
Everyone picks guy or girl and
the first row of every slot's grid (`FREE_TILES`, four tiles, "none" included
where a slot can be empty, so each slot's default is always free); the rest of
the wardrobe is Pro, refused through `useRequirePro('avatar')` like any other
gate. A free account sees every piece, the ones past the first row marked Pro,
and gets the paywall when it taps one. On its own phone a free account draws
its saved first-row pieces and the default for the rest (`freeOutfit`), and a
save writes what it chose over the saved outfit (`freeSave`), so a Pro piece
saved under a subscription that has lapsed waits for it to come back. Only a
definite "not Pro" draws the free outfit; while the entitlement is still
loading or unknown (a cold start, offline) the saved one stays on.

The outfit is `user_settings.avatar`, a jsonb object of item ids, so it follows
the account to every phone. It is an object rather than a column per slot
because the wardrobe will grow: a new item or slot is a new value, never a
migration, and an app that meets an id it does not know draws that slot's
default (`parseOutfit`). A save lays the outfit as it is shown over what was
stored (`serialiseOutfit`): a slot left as it was keeps its stored value, so a
phone on an older version that only changes the base does not wipe a piece it
cannot draw. A slot chosen on the screen is written even when it reads the same
(the default picked over an unknown hairstyle), and a hat and an extra are
written together, so a kept hat this build cannot see never hides the extra
chosen under it. Versions before the face slot write every slot, so a save from
one of those still drops the newer pieces.
Empty until somebody saves, and then the base follows the profile's sex. An
account that loses Pro draws the default outfit on its base while the saved one
waits for the subscription to come back.

The art pipeline itself is not in the repo, only its output: regenerating a
piece means drawing it against the same base, cutting it out, and exporting
the set again with the same canvas. Adding a piece exports only that piece and merges it
into `layers.generated.ts`; the shipped layers are the source of truth, since
several were mended by hand after the first export. What the second round of
pieces taught the cut-out:

- A garment, brim or lens the colour of what it covers drops out of a
  difference cut: white trousers over the white underwear, a tan brim over the
  forehead, a cream trouser leg over skin. Close the piece with its own new
  outline and fill inside it from the edit.
- A hat is drawn on the head moved 128 pixels down, so a tall one has room
  above it and is not cropped at the top of the picture.
- A hairstyle cut inside the face keeps only what is not the base's own eyes
  and brows, then unmixes the locks' soft edges from the skin; a wide keep-out
  zone left a fringe chewed beside the eye.
- Antigravity cannot edit the body in place (it redraws the whole figure) and
  copies any picture it is given as a reference, so a held item drawn there is
  briefed with no reference image and cut off a white background.

## Meal locations

A meal can carry where it was eaten, and the food map shows every tagged meal
of a week, a month or all time. Modelled on Money2Time's transaction locations
(its PR #779) and built from the same parts: `expo-location` for the fix and
the phone's own geocoder, `react-native-maps` for the maps (Apple Maps on iOS,
Google Maps on Android), `supercluster` for the map's bubbles, and a places
Worker in front of the Apple Maps Server API.

**Off until the user turns it on**, in Settings › Personalisation › Locations,
or from a one-time offer. The switches live on the phone (MMKV, keyed by user,
`src/lib/places/preference.ts`), not in `user_settings`: location permission
is the phone's, and an account signed into a second phone that was never asked
must not behave as if it had said yes. Turning Locations on asks for "while
using the app" access; refused, the card says so with Allow, or Open Settings
once only the Settings app can change it. Searching works either way.

**Tag new meals automatically** (on by default under Locations) tags a meal
logged *for today* with where the phone is. A backdated lunch was not eaten
where the phone is now, so it is never tagged. The tag never holds a meal up:

- A screen that closes as it logs goes through `useLogMeal`, never
  `useLogFood` directly: a refused meal is said after the screen is gone, with
  Try again, which sends the same row id so a lost reply cannot log it twice.
- `useLogFood` inserts the row, then `tagAfterInsert` writes the place onto it
  when the fix lands (`.is('latitude', null)`, so a place picked by hand in
  the meantime is never overwritten).
- A photographed or described meal starts the fix at the shutter and sends it
  to `scan-meal` as `location`, waiting at most `LOCATION_WAIT_MS` (3 s) from
  the start of the scan, so the wait overlaps the upload rather than following
  it; `writeEntry` puts it on every entry the photo becomes.
- One fix and its name serve every meal logged within 90 s
  (`src/lib/places/currentPlace.ts`), so three drinks in a row ask the GPS
  once.

The spot is named by the phone's geocoder first (free), then the Worker's
Apple reverse lookup, then "Pinned location".

**Where it is stored.** Six nullable columns on `food_logs` (`latitude`,
`longitude`, `location_name`, `location_address`, `location_id` for Apple's
place id, `location_category` for its PoiCategory), all or none
(`food_logs_location_complete`), appended to `food_log_details`. Not `place`:
that name is taken by `item_place`, the kind of stall. A build that predates
them writes none and reads none.

**Private to the owner.** Nothing that copies an entry to the feed or a group
reads these columns. The food map, the picker and the entry page's Where card
are wrapped in `ReplayMask`. The privacy policy says so. Analytics
carries no coordinate, name, address or search text.

**On the entry page**, a Where card at the very bottom, under the
ingredients, shows the place, its
address and a small still map, and opens the picker. With Locations off it
shows only on an entry that already has a place. While composing a new entry
the card shows the automatic tag before Add, so it can be changed or removed.

**The picker is map first.** The map opens on the entry's place, the phone
(its blue dot), or the last place tagged; the pin is the map's middle, drawn
over it rather than a marker, so it stays put while the map moves under it.
The list under the map is the food places around the pin (`/nearby`), nearest
first, with the last three places tagged as chips; typing searches Apple Maps
and frames the results. Use this spot saves whatever the pin is on: a listed
place within 40 m, else the spot itself, named by the geocoders, or
"Pinned location" where neither names it (the sea, a field, both lookups down).

**Today** leaves the place off its rows, which show the time only; a map
button beside the calendar toggle opens the food map while Locations is on or
once any meal has a place.

**The food map** (`app/food-map.tsx`) has one pin per place wearing its newest
photographed plate, else its drawing, with a count. Places group by Apple's id,
else by name at a point rounded to about 11 m. Places that crowd at the current
zoom merge into a green bubble that zooms in when tapped, or lists its places
once it cannot split (places at one exact point never split). Over the map
float a back button and a Week / Month / All switch. The panel under it is
headed by the period ("November 2026") with its earlier and later arrows, then
one line of totals and a row of place cards; a selected place is a floating card
with its meals, each opening the entry. Periods are Monday to
Sunday weeks, calendar months and all time, by `log_date`. It reads one query
(`useLocatedEntries`, the newest 2,000 tagged entries, served by the partial
index `food_logs_user_located_idx`) and filters it per period.

**The 1.3.0 news card** turns Locations on from its places page, the same way
the offer's button does (see "News announcements").

**The one-time offer**, "Remember where you eat?", follows a meal logged on
this phone while Locations is off (`recordMealForLocationsOffer`, beside
`recordMealLogged`). It is stored as answered before it is on screen, so a
crash never brings it back, and turning Locations on anywhere answers it. It
never stacks on another sheet: not while a news card has the floor
(`announcementHasTheFloor`), not while the rating ask is booked
(`ratingAskBooked`) or up, and only while Today is on top; a turn it cannot take
is not lost. The rating ask and the offer each hold `lib/floor.ts` while they are
on screen, and neither goes up while the other holds it. Turn on Locations closes the sheet, and only once it is gone asks for
the system permission, which iOS will not present over a modal on its way down.

**Android needs a Google Maps key at build time.** `app.config.ts` reads
`GOOGLE_MAPS_ANDROID_API_KEY` (the EAS environment for store builds,
`apps/mobile/.env.local` locally) into the react-native-maps plugin. A build
without it gets a placeholder and a blank Android map; a production Android
EAS build refuses to start without it. iOS uses Apple Maps and needs no key.

**On iOS the map's gestures are the app's own** (`MapGestures`). On iOS 27 an
Apple map from react-native-maps 1.29.11 on the new architecture takes no pan
or pinch, and on a simulator no tap either, even as a bare `MapView` at the
app's root (react-native-maps#6052, open with no fix), while camera moves the
app makes still work. A transparent gesture layer over the map turns a drag
into a new camera centre, a pinch into a new camera height and a double tap
into a zoom, and hands a tap back as a point that the screen matches to its
pins with MapKit's `pointForCoordinate`. The camera rather than the region,
because MapKit reports a region that is not the view's shape and setting it
back zoomed out a little on every drag. `fitToCoordinates` misbehaves the same
way there, so on iOS `fitMapToPoints` works the region out itself
(`paddedRegion`), sized for the band `mapPadding` leaves open. Every region the
food map and the picker send goes through `mapKitRegion`: spans stop at 170° of
latitude and 359° of longitude, with the middle kept between the poles. MapKit
raises on anything wider, and the raise closes the app (places in London and
Kuala Lumpur asked for 184°). Android's Google
map keeps its own gestures and marker presses. Delete the layer once a
react-native-maps release fixes #6052. Inside the picker's modal it needs a
`GestureHandlerRootView` of its own, as `Sheet` has.

**The header is drawn, not iconed.** Over a map, a clay arrow at 12pt reads as
a blob, so the food map's back and period arrows are `Chevron`, a bordered
square turned to point.

**Both map modules are required lazily** (`mapsModule()`, `locationModule()`),
so a dev client built before them keeps running this JavaScript: the map draws
a note instead and the picker still searches.

### The places Worker

`apps/cloudflare/workers/places`, at `places.ricecal.app`, proxies the Apple
Maps Server API so Apple's key never ships in the app.

```
POST /search   { query, latitude?, longitude?, language? }   text search near a point
POST /reverse  { latitude, longitude, language? }            the place at a point
POST /nearby   { latitude, longitude, language? }            food places around a point
```

All three answer `{ places: PlaceResult[] }`.

- **Signed in like the catalogue.** The caller sends the user's Supabase JWT
  and the Worker verifies it with the catalogue's own `auth.ts` (imported, not
  copied). Money2Time's Worker signs requests with a key in the app instead,
  because Money2Time works signed out; every RiceCal user is signed in.
- **The Apple key stays on the Worker**, which signs its own ES256 token and
  trades it for a 30-minute access token per isolate. The key is the team's
  "Money2Time Maps" key: Apple's 25,000 calls a day are per developer team,
  so the two apps share them.
- **Answers are cached at the edge for a day**, by the request with its
  coordinates rounded first: about 1 km for a search, 110 m for nearby, 11 m
  for a reverse lookup. Apple never sees the exact spot from a search.
- **Caps**: 200 Apple calls a day per user and 1,000 per address (an account
  is cheap to make), which cache hits do not use, plus 60 requests a minute
  per user (`PLACES_RL`), which counts every request, cached or not. A use is taken before Apple is asked, in
  one atomic upsert per counter, so searches sent together cannot all read
  the same count and slip past; a refused search or one Apple fails gives it
  back. Daily counts live in D1
  (`ricecal-d1-places`, `apps/cloudflare/d1/places/schema.sql`), addresses
  only as a hash salted with the day, pruned by a daily cron.
- **Nothing about a search is logged**: no query, no coordinate.
- Bodies over 4 KB are refused. Without the Apple key every route answers
  `not_configured` and the app says place search is unavailable; the phone's
  geocoder still names the current spot.
- `/nearby` is a search for "food" limited to a box about 1.1 km across, with
  `includePoiCategories` set to the places people eat or drink at. Apple
  refuses a request carrying both `searchLocation` and `searchRegion`, so it
  sends `userLocation` instead.

The app reaches it at `EXPO_PUBLIC_PLACES_URL`, unset meaning production.
Locally: put the key in `apps/cloudflare/workers/places/.dev.vars`
(`APPLE_MAPS_PRIVATE_KEY="<the .p8>"`, gitignored), apply the schema with
`pnpm exec wrangler d1 execute ricecal-d1-places --local --file
../../d1/places/schema.sql`, run `pnpm exec wrangler dev --var
SUPABASE_URL:http://127.0.0.1:54421` (the local stack signs ES256 too), and set
`EXPO_PUBLIC_PLACES_URL=http://127.0.0.1:8787` in `apps/mobile/.env.local`.

**Set up once, by hand, before the first deploy**: the D1 database
(`wrangler d1 create ricecal-d1-places`, its id into `wrangler.jsonc`), the
secret (`wrangler secret put APPLE_MAPS_PRIVATE_KEY`), and the `places` DNS
record (a proxied AAAA to `100::`, like `catalogue`). CI's schema step applies
every `d1/*/schema.sql` on merge, so a database that does not exist yet fails
that step for every Worker.

---

## Water

**Millilitres, not glasses.** `daily_logs.water_ml` and `daily_goals.water_ml`
are the columns, and the unit change is the whole feature. A glass was one tap
whether it was a 200 ml kopitiam tumbler, a 350 ml mug or a 500 ml bottle, so a
day of "six glasses" was anything between 1.2 and 3 litres, and a goal expressed
in them could not be met deliberately.

The default goal is 2,000 ml, which is what eight glasses used to come to, so the
migration converted every stored figure at 250 ml a glass and nobody's goal moved
by being converted.

**A drink is added, and that is why there is an RPC.** `add_water(ml, date)` does
the read and the write in one statement and returns the day's new total. Glasses
were *set*, because the tracker knew it wanted four; a quick-add row is a thing
people drum on, and a read here plus a write here loses one of two taps that
overlap. A negative amount is the undo, which is also why the total is clamped at
both ends rather than checked: somebody pressing undo has already made their only
mistake.

The tank moves before the request leaves, and the total a tap comes back with
is written over it, so a drink costs one request. It refetched the whole day,
meals and all, to learn that number. Two cases ask for the day instead
(`useAddWater`): taps that overlapped, whose answers can arrive out of order,
and a tap that cancelled a read of the day already under way, which is still
owed. The day travels with the drink rather than being read when the answer
comes back, so a drink answered after another day was picked, or undone from
its toast by then, still lands on the day it was added to.

**Millilitres where a figure is chosen, litres where one is summarised.** The card
on Today, the quick-add sheet and the goal stepper are all ml; a trend tile, a
range total and a review's daily average are "1.8 L". The rule is per *surface*
rather than per figure, which is the part worth keeping: mixing them inside one
card produced "0 ml / 2 L", a fraction whose two halves are in different units.
`volume()` and `millilitres()` in `lib/water.ts` are the two forms.

**The card is the tank.** `ui/WaterTank.tsx` fills the whole rectangle, carries
two waves at different speeds so it reads as liquid rather than as a moving
graph, and tips its surface left and right when the card first appears and on
every drink. Everything else is drawn on it: the heading and an Add button
across the top, and the day's amount large at the foot over "/2,000 ml". On
Today its height is measured, the room the activity card under it leaves in the
column beside the ring. A short bar inside the card with the button beside it
was tried and reverted, and so was a heading over a tank inset in the card: the
tank as the card is the design.

**A full tank is still.** Once the goal is met it is drawn solid, with no waves,
no slosh and no brim. A surface still moving at the top read as a day not yet
done, and it was a frame of work every 16 ms for a picture with nothing left to
say.

It has a heading, "Water" with a drop, because beside the ring it is a tile
among tiles and each tile in that column says what it is in the same place. As
a full-width band it had none. It went through two shapes before that: a tall
glass beside a column of quick-add buttons, which took a third of the screen,
and then a band with the figure above it, which was three boxes saying one
thing. The choosing
happens in a sheet, and the undo is a toast, because a button that appears after
every drink is a control that exists to be ignored.

**The sheet takes water off as well as on.** The toast's undo is gone the moment
it times out, a drink logged on the wrong day is only found later, and a bottle
nobody finished is an ordinary Tuesday. Both are one call, since a removal is an
addition of a negative amount. The only thing that has to know the difference is
the toast, because read off the same figure a removal announces itself as a
drink.

**The figure over the tank is drawn twice**, once on the dry ground and once
inside the water, the second clipped to the level. One copy cannot do it: in the
dark palette `water` and `water-ink` are the same value, so a figure that reads
on an empty tank vanishes exactly as the day goes well. The wet copy is not
`on-water` either, which is white and lands at about 1.9:1 on that blue. It is
`ink` in the light palette and `on-water` in the dark, the one pairing that holds
in all four combinations of theme and level.

---

## Home screen widgets

Thirteen of them, one job each. The first two are free and the rest are Pro.

```
SMALL  · KCAL       free  what is left, one bar, and the way to the camera
SMALL  · WATER      free  a glass that fills, and two buttons that log in place
SMALL  · BOWL             the budget as a bowl of rice, with a face
SMALL  · MACROS           a ring each for carbs, protein and fat
SMALL  · STREAK           the days running, and which of this week's
SMALL  · WEIGHT           the weekly average, and the eight weeks behind it
MEDIUM · DAY              the ring, the macros, snap or search
MEDIUM · QUICK LOG        four doors, chosen from six
MEDIUM · RHYTHM           months of days, coloured by how each went
MEDIUM · PLATE            the last meal's photo over a ruler of the day
LARGE  · TODAY            the ring, the macros with grams, and the day's meals
LARGE  · CALENDAR         the month, a dish on each day
LOCK   · iPhone only      calories, water or protein, in the three lock shapes
```

**Me, Widgets lists them all, and each has its own page**
(`app/settings/widgets/`): a live preview over a finish (plain, soft, bold), one
of five colours and that widget's own choices, such as what the water buttons add.
A free account can try all of it on a Pro widget. The page keeps the look, and
its one refused button is "Unlock with Pro". What can be changed, and what every
choice is painted in, is `src/features/widgets/look.ts`; the choices are kept per
phone and per account (`preference.ts`).

### A widget is not the app

It is a different process. It has no session, no react-query cache, no network
worth relying on and a few milliseconds to draw in. So everything it shows has
to be sitting in shared storage before it wakes up, and the whole feature is
built around one document that gets put there.

```
modules/ricecal-widgets/     the shared store, and the JS seam over it
  src/types.ts               THE CONTRACT. Read this first.
  ios/                       the App Group, and the Expo module
  ios/Widgets/               what each widget draws (SwiftUI)
  android/                   the same store, and the same drawings on a canvas
widgets/ios/                 the WidgetKit extension: the bundle and its timeline
plugins/withWidgets.js       what puts that extension into the Xcode project
src/features/widgets/        what the app publishes, and what it reports
app/settings/widgets/        the list, and a page per widget
app/widget/[action].tsx      where every widget tap lands
```

**The widget does no arithmetic and no formatting.** Every bar arrives as a
`fraction` already clamped to 0..1 and every figure as the string to print.
`buildWidgetSnapshot` decides all of it, in one pure function with a test beside
it. A ring that divided for itself would be a second implementation of the sum
on Today, in two other languages, and the three would disagree the first time
movement extended the budget.

The one number the native side reads rather than prints is `water.ml`, because
the preset buttons add to it in place.

**Nor does it hold a colour or a word.** The document carries every widget's
palette (`styles`, worked out from the design tokens) and every word printed
(`words`, in the app's language and energy unit). The few colours and English
sentences in the native code are for a widget with no document at all.

**And no verdicts.** Whether a day reads as on track or a bit over, and whether
a weight change is a gain or a loss, are decided beside the arithmetic that
produced them and travel as `kcal.over` and `weight.up`. A widget cannot work
either out for itself — what reaches it is a formatted string — and one that
guessed would be a second opinion about a figure the screen one tap away has
already ruled on. Trends paints a gain kaya and a loss pandan; so do both
widgets, from that flag.

**A preview is the widget.** `WidgetPreview` is a native view that runs the code
the home screen runs, the SwiftUI view on iOS and the canvas on Android, so the
app's pages cannot show something the widget does not do. That is why
`ios/Widgets` is compiled into the app as well as the extension.

**Pictures are copied across, by key.** A widget can read neither the app's assets
nor the network, so the document names a picture and `publishArt` copies it,
shrunk, into the shared store: the month's dishes, the four doors, and the last
plate's photograph. Nothing is bundled twice, and a drawing that arrives over the
air reaches the home screen. Signing out deletes the folder, and a download still
in flight then is thrown away rather than written. The one drawing that ships
inside the widget is the bowl on the placeholder.

**Both systems refuse a widget whose pictures are too big, and neither says so to
the app.** WidgetKit stops drawing it; Android throws from `updateAppWidget`. So
the plate's photograph is cut to the strip it is drawn in (`PHOTO_ASPECT`), and an
Android card sent light and dark is drawn coarser once the pair would pass the
limit of one and a half screens (`WidgetRenderer.density`).

**The copies run one at a time** (`publishArt`). Each deletes what it does not
name, so an older one still waiting on a photograph would finish last and delete
what a newer one brought. One account's are dropped when it leaves the phone, and
another account signing in over it clears the store first, or the drinks the first
had queued would go to the second one's diary.

**And off the thread the rest of the app waits on.** On Android a plain
`AsyncFunction` runs on one thread shared by every Expo module, SecureStore too, and
every request reads the session through that. A photo server that did not answer
stopped all of them until the download gave up, fifteen seconds to connect and
fifteen more for each read, so `setArtAsync` works on `Dispatchers.IO`.
Anything else here that waits for the network has to do the same.

**The days behind today outlive the day.** Streak, Rhythm, Calendar and Plate draw
months of history, asked for by range, and the range ends today. So a new day starts
with no answer, and one opened offline never gets it: the first open of the morning
wrote a document without the history over one that had it. `useCachedHistory` lends
the range that ended yesterday until today's comes. Never an older range, whose
missing days would be drawn as missed, and never marks that have yesterday empty: they
were read before it was over. The plate needs no marks, so it is lent either way.

**Today is drawn from the day itself, not from the history.** With no widget placed
that draws it, the history is read once a day, so one placed after lunch showed today as
a day with nothing logged, and tomorrow's card had it as missed. Only a day this phone
has not read is left as the history has it.

### Free, Pro, and what a locked widget does

`pro` travels in the document. On a home screen, false draws a crown over the look
the widget would have, and a tap opens that widget's page rather than the paywall,
which says nothing about which picture was tapped. The app's own previews are drawn
in full with a small PRO badge in the corner, so anybody can see what they would be
getting. A home screen gets neither: a sample day there would read as the person's
own. **Absent draws the widget.** That is a
document from an older version, or an account nobody could check offline, and a
lock shown to somebody who has paid is the worse mistake. It is a gate on the
phone alone, like the trend ranges: a widget shows somebody their own diary.

A free account asks the server for none of the months behind the Pro widgets
(`enabled` on `useDayMarks` and `useDayPlates`), and a Pro one keeps them live only
while a widget on the home screen draws them.

### The two platforms are not symmetrical, and it is not laziness

**iOS needs a config plugin; Android does not.** An Android widget is a
broadcast receiver and some layouts — ordinary library code, which lives inside
the local Expo module and is merged into the app by Gradle. A WidgetKit widget
is a separate BINARY with its own bundle, entitlements and Info.plist, and
`ios/` is build output regenerated by every prebuild. So `plugins/withWidgets.js`
creates the target, copies the sources, two icons and the two typefaces,
and writes both plists on every prebuild.

**The App Group is derived, never written down.** `group.<bundleId>`, so it
follows the build variant — a development client's bundle id carries a `.dev`
suffix and an App Group has to be a real entitlement on whichever app is
running. The plugin writes it into both targets' entitlements AND both
Info.plists, which is how `RiceCalWidgetStore` finds it without a constant.

**EAS has to be TOLD the extension exists.** It resolves credentials from the
app config before it builds, and under CNG the Xcode project does not exist yet
— the target is created by the prebuild that runs on the build server minutes
later. Without the `extra.eas.build.experimental.ios.appExtensions` block that
`app.config.ts` derives, EAS registers a bundle id and a profile for the app
alone and the build fails at signing on a target it has never heard of. The
names come from `plugins/withWidgets.js` so the two cannot disagree.

**The extension's version pair has to match the app's.** Apple rejects an upload
whose extension disagrees with its container about `CFBundleShortVersionString`
or `CFBundleVersion` (ITMS-90473), and `autoIncrement` in `eas.json` moves the
build number on every production build. So the plugin writes the resolved
`ios.buildNumber` into the extension's Info.plist rather than a constant. It is
the worst shape a bug can have: everything compiles, installs and runs, and the
failure arrives at the App Store Connect gate on the second release.

**Editing a widget means running the prebuild.** The extension's sources are
COPIED into `ios/` by the plugin, so `expo run:ios` on its own rebuilds the copy
that is already there — the edit compiles cleanly and changes nothing on screen,
which is the worst way for this to fail. `pnpm ios` does both, in order, and is
the command to use.

**Adding a Swift FILE needs `prebuild --clean` on top of that.** The plugin
re-copies sources every time but only creates the Xcode target once, and the
guard that makes it idempotent is what stops a second run adding a second target
with the same name.

**An Android widget is one picture.** A `RemoteViews` tree is inflated by the
launcher from compiled resources, so it could follow neither the app's own light
or dark setting nor a colour somebody chose, and it can draw no ring, wave or
bowl. `WidgetArtist` paints the card at the size the launcher gave it, and
`rc_widget.xml` lays up to four invisible tap zones over it. Three things follow.
A picture does not theme itself, so from Android 12 both are sent and the launcher
picks; before that the card changes with its next redraw. A screen reader is told
what the card says (`spoken`). And each widget is drawn on its own, since two
copies of one can be different sizes.

**The small calorie widget has one button on iOS and two on Android.** A
`systemSmall` WidgetKit widget has exactly one tap target, which is `widgetURL`;
`Link` is ignored there. So it draws one button and the whole card opens the
camera. Android has never had the limitation, and adds search.

**A medium or large widget needs both.** A `Link` claims its own region and
nothing claims what is between them, so a widget built out of `Link`s alone has
dead space wherever it draws something that is not a tile — the ring, the
macros, the meal list, the heading. `RiceCalWidgetView` puts a card-wide
`widgetURL` underneath for that, which is the same root target `WidgetRenderer`
sets on every Android card but water's.

**A tinted or clear home screen keeps only opacity.** iOS throws the hues away, so
a bar and its track, both solid, came out as one white bar. `Paint.accented` is
the palette for it, where the difference is opacity, and pictures opt out
(`widgetAccentedRenderingMode`).

**The Android cards are drawn a size larger.** A two-cell Android widget is taller
than it is wide, because a launcher cell is. The same layout on that card leaves
a third of its height over, which reads as a card that failed to load, so it goes
on the figure and the touch targets instead. A launcher with cells too short for a
card's lines gets the card laid out at its least size and drawn smaller
(`WidgetArtist.least`), and a row of buttons hangs from the bottom edge, so it is
under the drawn ones at any height.

### Three things that cost an afternoon each

**`ACTION_APPWIDGET_UPDATE` is a protected broadcast.** Only the system may send
it, so the obvious `sendBroadcast` at each provider throws a `SecurityException`
inside the activity manager and the widgets simply never move — which reads as
"the snapshot is not being written". `WidgetStore.reloadAll` pushes
`updateAppWidget(ComponentName, RemoteViews)` instead, which needs no broadcast
and no permission. The cost is that it has to know how to draw, which is why it
goes through `WidgetRenderer`.

**An Android widget's cell arithmetic is `70n - 30`, not `70n`.** A launcher
falls back to `minWidth`/`minHeight` whenever `targetCellWidth`/`Height` do not
fit its own grid, so the two have to agree. At `70n` every widget asks for one
row more than it looks like: the 2x2 cards were placed 2x3, with a band of empty
card down the middle that looked like a layout bug.

**WidgetKit applies content margins of its own from iOS 17**, about 11pt on a
small widget, on top of whatever a card pads itself. They are turned off for every
widget (`edgeToEdge`), because a photograph and a waterline have to reach the edge
and a preview inside the app has no such margin. `contentMarginsDisabled()` is iOS
17 only and returns another type, which an opaque return allows as long as the
`if #available` is the whole of the function.

### The day ending is the one redraw the app cannot push

Every other redraw is pushed: the app writes the snapshot and asks for a redraw
the moment the diary moves, which is why `updatePeriodMillis` is zero on every
Android provider and the iOS timeline has no refresh policy worth the name.

Midnight is different, because nothing about the diary changes and yet every
figure on the card becomes wrong. Widgets used to go back to "open the app" there,
which left the water buttons dead every morning until somebody did.

**So the app writes tomorrow morning in advance.** `fresh` in the document is the
same day with nothing on it: a full budget, an empty glass, a sleeping bowl, today
moved along on the calendar. Both stores lay it over the document when the day
after it begins (`snapshotJSON(on:)`, `WidgetStore.document`), which is a swap and
not a sum. A streak is carried over only if today had a meal in it. It is good for
one day: a second midnight with the app unopened draws the placeholder.

iOS asks for it with a second timeline entry dated midnight. Android has no
timeline, so `WidgetStore.scheduleRollover` books an inexact alarm and
`MidnightReceiver` redraws and rebooks. Inexact deliberately: an exact alarm is
for something somebody is waiting on at a particular second, and this is a card
nobody is looking at.

### Water is the only widget that writes

Everything else is "take me to the thing", which a URL does. A drink is a write,
and a write that first launched the app, waited for a session and made a request
would be a button that does nothing for two seconds and might fail.

So the tap queues the drink in shared storage and moves the figure on the card in
the same call, and `WidgetSync` sends it the next time the app is in front of
somebody. The day is taken AT THE TAP: a bottle finished at half past eleven
belongs to that night, and the app might not be opened until the morning.

`takePendingWidgetActions` empties the queue as it reads it, so a failed sync
loses the drink. That is the accepted trade: the alternative is an acknowledged
queue, and every version of that ends with a drink logged twice on a phone killed
mid-sync. Losing one is better than doubling one.

On iOS the buttons are iOS 17 and up (`Button(intent:)` did not exist before it);
16.4 gets the same card with the whole of it opening Today. Android has them on
every version this app supports.

### Every tap crosses one route

`ricecal://widget/<target>?w=<widget>` → `app/widget/[action].tsx`, which counts
it and redirects. `pro` is a locked widget, and opens its page. A widget could link straight at `/log?panel=camera` and the
right screen would open — and nothing downstream could tell that tap from the log
button being pressed, which is the only question the widgets have to answer to
justify themselves.

### What analytics is told

Five events and one person property, and the awkward one is adoption.

```
Widget Added        a diff, on foreground, against the set last seen here
Widget Removed      the same diff in the other direction
Widget Opened       a tap that reached the app, with which widget and where to
Widget Water Added  a drink logged on the widget, counted when it syncs
Widget Customised   a widget's page left with a different look, once a visit
widgets_installed   how many are on this handset
```

**Neither platform announces an install.** Both will say what is there now and
nothing about when it changed, so `reportWidgets` polls on foreground and
compares against MMKV. Two consequences before building a chart on it: it is
late, and it is per handset rather than per account. The first poll of an
install emits no add/remove events. Deleting the app leaves the widgets on the home
screen, so a reinstall would otherwise report three installs that happened
months ago. The current count still reaches each signed-in account on its first
valid poll, even if the handset's widget set did not change. Pending results from
an account that left are discarded; returning to it does not revive the old poll.

`Widget Water Added` is fired when the queue drains, not when the button was
pressed, because the button runs in a process with no analytics client in it. A drink
whose sync failed is never counted, which is the honest direction to be wrong in.
An action completing after its account leaves is also excluded from tracking so
it cannot be filed against the account that follows.

---

## Trends

Four cards on one scroll, over one range (7D, 30D, 1Y; free accounts get the
week): what was eaten, training, weight and water. Each card is the same three
rows, a heading that opens the entries behind it, the range's figure with a pill
saying whether it went well, and a line with a dot on every column. One scroll
rather than a tab per metric, because the useful questions cross metrics: did
the weeks with more training eat closer to budget, did the weight move the
month the calories did. Every line sits on the same columns, so the cards can
be read down the page against each other.

**A point is a day wherever the days fit.** `TREND_GRAIN` asks the server for a
day on 7D and 30D and for a seven-day block (counted back from today) on 1Y:
thirty readings rather than five weekly averages, and about fifty weeks rather
than twelve months. A year of days would be 365 points three to a millimetre,
too close to read or pick with a finger, so the year is the one range that
averages. The grain is an optional `p_grain` on `trend_days`, `trend_series`
and `trend_workouts`; left out, each range answers with the columns an older
app draws (a day, a block, a month), so a released app is unchanged. The axis
names what fits (weekdays; dates thinned from today; the month under the week
holding its first day) and the readout names the point in full ("Fri 23 Oct",
"22 Aug to 28 Aug"). Past about eighteen points of width a column, rings touch,
so `TrendLine` draws each reading as a small solid dot instead, keeping its
colour.

**Every chart is `TrendLine`.** Bars were tried first and the stacked calorie
columns said less than the line: a bar is read as an amount and a line as a
direction, and direction is the question here. What changes per metric is a few
props, each of which records a decision:

- `gaps`: a column with no value. Weight `hold`s the last reading (the scale
  was not stood on); calories `join` straight to the next real value (a day of
  no entries is not a day of no food, and holding it would claim it was the day
  before).
- `goal`: a dashed rule, always inside the scale. Weight passes its target only
  when it is near the readings; a goal ten kilograms off flattens a month of
  real movement into a level line.
- `fromZero`: water and minutes trained start at zero, since the distance from
  nothing is the point. Weight and calories zoom to their spread.
- `dotTone`: a calorie column over the budget in force that column is kaya and
  one under is pandan, the colours a gain and a loss are everywhere else. For
  protein the judgement flips. Weight's pill paints a gain kaya and a loss
  pandan the same way.

Each card says why it has no figures rather than waiting forever: "Waiting for
a connection" for a request held offline, or "Could not reach
RiceCal" with Try again for one that failed (`problemOf`).

The workout comparison windows are the same length. On 1Y the year before runs
from twelve months before the first month to this day a year ago, not to the
end of a whole twelfth month, which put every day but the last of the month
behind.

**Calories or protein.** `user_settings.track_focus` picks which leads the first
card and the ring on Today. It is a switch on the card itself and in Language
and units, and it follows the account rather than the phone. Protein is judged
against today's target (`daily_goals` history only carries calories into the
trend rows); calories against the budget in force each day. On Today a protein
ring is never extended by movement and never turns hibiscus: past a protein
target is the point, not a warning.

**Workouts read their own columns.** `trend_workouts` and
`trend_workout_summary` bucket training exactly as `trend_days` buckets the
diary (a day, seven-day blocks counted back from today, calendar months, at
the same `p_grain`), so the workout line sits under the calorie line. They are separate RPCs rather
than columns on `trend_series`: an old app reads that shape, and a meal logged
should not refetch training. Their keys sit under `workouts`, so every saved,
edited or imported workout invalidates them. The headline is the count beside
the range of the same length before it; the line is minutes trained a day in
each column, which carries both how often and how long. A day rather than a
column's total, because the weeks of a year differ in length (the oldest is
whatever the twelfth month back has left), and a total drew the short one as a
slump. The functions return only what the card reads,
since every column of a function a released app calls is called forever. The newest three sessions come from their own
small `workout_history` call (`useLatestWorkouts`), not the Workouts page's
first page, which is kept for five minutes and left the list a session behind
the chart above it. Somebody who has never logged a workout sees one row
pointing at the Workouts page instead of an empty chart.

## History behind the charts

Trends says what a range came to; History says what it was made of. The heading
of each Trends card opens that metric's own page, `/history/calories`,
`/history/water` or `/history/weight`, every entry newest first, read like a
statement, through `useHistory` in `data/history.ts`. One page each rather than
one page with tabs: somebody who tapped the weight card came for weigh-ins, and
a tab strip over them was a second way to choose what they already had. The
old `/history?metric=` link redirects to the matching page.

**Each metric keeps the grain it is stored at.** A meal is a row, from
`food_log_details`. Water is one row per day, from `daily_logs`, because
`add_water` adds to a day's total and there are no separate drinks to list. A
weigh-in is one row per day, from `weight_logs`, with its change from the reading
before and the health store's name when a store wrote it. No new server function
was needed and none should be: these are tables the app already reads under RLS.

**Pages end on whole groups.** Each card carries a figure for all of it: a day's
calories, a month's average water, a month's weight change. A page that ended
partway through one would print that figure short until the next page landed,
and for good if it failed. So meals page by whole days and water and weight by
whole months: `wholeGroups` drops the oldest group of a full page and the next
page starts on it. A weight page asks for one reading more than it shows, so its
last row still has a change beside it rather than looking like the first
reading ever. Water days are judged against the goal in force that day, since
`daily_goals` is effective-dated.

**The key sits under `trends`**, so every write that invalidates the charts
(`trendsAll`) refreshes the list too, with no extra line in any mutation.
Closing `/history` trims the query back to its first page: an infinite query
refetches every page it holds, and a year scrolled once would otherwise be
re-read after every meal. A fetch still in flight is
cancelled before the trim (it would land on top of it) and asked for again
afterwards, since a cancel puts back the answer from before the write.

**A row opens the thing it lists.** A meal opens its detail page with its day in
the link (`date`), and the page reads the entry from that day rather than the
diary's selected one. Moving the selected day to reach an old meal was tried
and left the diary there, so the next meal logged from the nav bar's "+" was
filed on that old day. A water row opens its day on Today, through `dismissTo`:
from `/history`, `navigate` pushed a second copy of the tabs. A weigh-in opens
the weigh-in sheet on its day, with the row's own weight (`savedKg`), because
`useWeighIns` holds only the newest 90 readings; a new one is the Add pill in the
weight history's bar, over the list where a missing reading is noticed. A water
day draws its bar against the goal in force that day and no "Goal met" line: a full bar
already says it, and a screen reader still hears it.

**It is not behind the paywall.** The free tier's seven days limit the charts, but
every row here is a diary entry the free diary already shows on its own day.

---

## Weekly and monthly reviews

A finished week or month, read as one column of cards. A compact row at the
foot of Trends, under the four cards, leads to `/reviews`, which lists
the periods worth opening, and one of
them opens `/reviews/[id]` (`week-2026-08-03` or `month-2026-07-01`, the kind and
the first day, from which the server works out the rest).

**It scrolls, and it used to page.** Four screens of cards, tapped or swiped
through under a progress bar, borrowed the shape of an Instagram story without
borrowing the thing that makes one work: a story page is a photograph read in a
second, and these are charts and figures somebody wants to compare. Paged, the
answer to "what did that say" was a tap backwards and a hunt, and seeing the food
beside the calories meant remembering one of them.

What went with the pager is everything that existed to serve it: the step
counter, the segmented progress bar, the two edge strips that took a tap, and the
`fullScreenModal` presentation those strips needed. The cards themselves are
unchanged.

**Only finished periods, and every one of them.** Weeks reach three months back
and months reach six, because a weekly review is about something somebody still
remembers eating and a monthly one is about a shape only visible from a distance.

Nothing is hidden for being thin. There was a sufficiency rule (four logged days
of a week, twelve of a month) and it hid the weeks whose shape was most worth
seeing, while making the route into the feature invisible to exactly the person
who had not found it yet.

**How many sections a review has is data.** `reviewSteps` reads the summary: the
card, the food and the calories always hold, the training section exists only
if there was a workout, and the body section only if there was a weigh-in or a
watch. A month before the health store was connected is
three sections rather than four, of which the last would be dashes.

**Training is the second section.** A period with any workout gets a Training
card under the headline one: the count against the period before, time and
volume, a dot per day (a week's seven, or the month as its calendar) and the
exercises that set a weight record, each at its heaviest. It reads three
functions in `96_workouts.sql` that take the same `(kind, start)` as the rest:
`review_workouts`, `review_workout_records` and, for the list's rows,
`review_workout_periods`. They are separate from `review_summary` and
`review_periods`, whose shapes a released app reads, and their keys sit under
`workouts`, so a saved workout refreshes them. The headline card's third figure
is the workout count in place of the streak whenever there was one.

**The list leads with the newest period.** It is drawn as its own card with
calories, workouts and the weight change large; older rows carry the same
figures in a line, each behind the drawing its Trends card wears. Workouts are
left off every row for an account that has not trained in the window. Every chart in
a review is the Trends line: calories every day, the last five periods and steps
a day each draw a dot a column with their goal dashed, the current period the
solid dot at the end. The fat comparison bars are gone; drawn from a floor they
made a hundred calories look like half the week.

**A tap on a card shares it.** Every card draws itself into a picture through
Skia's `makeImageFromView` and offers it in a sheet with a Share button. The
preview is that captured file rather than a second rendering, so what is on
screen is exactly what leaves the phone. iOS gets the picture, Android the
sentence beside it: React Native's `Share` takes `url` on iOS alone, and sharing
a file on Android needs a content:// provider, a dependency and a rebuild.

That press is now the only one on the page, which is what makes a scrolling
review simpler than a paged one rather than merely different. The pager had to
share the screen with it, and the arrangement that worked was the second attempt:
strips down either edge, laid *over* the cards. Under them they did nothing,
because React Native offers an unclaimed touch to the hit view's ancestors and
never to a sibling that overlaps it.

**The biggest plates carry the plate.** Each dish on the food card leads with the
newest photograph logged under that name and falls back to its drawing, so a
camera user's week is their own five plates rather than five copies of one
outline. `review_meals` returns the key beside the icon and the client prefers it
exactly as the diary does; the five signatures it needs are batched into one
request by `data/photos.ts`.

**Two reminders open a review**, and they are the only notifications in the app
that go anywhere. The weekly one fires on Monday morning and the monthly on the
first, both looking back at something that has just finished. A weekly report
sent on Sunday evening would link to the week before last, since `review_periods`
will not offer a week until it is over. Both link to `week-latest` /
`month-latest` rather than to a date, because a reminder is scheduled weeks
before it fires and cannot name the period it will be about.

---

## Activity and health

Apple Health on iOS, Health Connect on Android. Both are on-device stores, so the
phone is the reader and Postgres is the record. A figure that only exists on one
handset cannot take part in a budget computed in the database, a chart computed
in the database, or a report job with no client to ask.

### The landscape

There are **two** health stores and everything else feeds one of them.

| | Apple Health | Health Connect |
|---|---|---|
| Platform | iOS, iPadOS, watchOS | Android 8+ |
| Kind | first-party store on device | first-party *aggregator* on device |
| Written by | iPhone, Apple Watch, any allowed app | Samsung Health, Fitbit, Garmin, Strava, Mi Fitness, Zepp, Google Fit |
| Server access | none, device only | none, device only |

**Google Fit is gone.** Google stopped accepting new developers for the Fit REST
and Android APIs in May 2024 and switched them off through late 2026, with no
automatic data migration. Anything written today about "reading Google Fit" is
describing a dead API.

**The wearable vendors are not separate integrations.** Fitbit, Garmin, Whoop,
Oura and Strava all publish cloud APIs, and every one is a server-side OAuth
integration with its own developer agreement, rate limits and review process. All
of them also write into Apple Health or Health Connect on the phone the user
already has. Reading the store gets their data with one permission sheet, no
keys, no backend, and no per-vendor outage. That is why `src/lib/health` has two
real providers rather than seven.

### What we read

| What | Apple Health | Health Connect | Used for |
|---|---|---|---|
| Active energy | `activeEnergyBurned` | `ActiveCaloriesBurned` | **the budget**, the Move tile |
| Resting energy | `basalEnergyBurned` | `BasalMetabolicRate` | the burn split only, never the budget |
| Steps | `stepCount` | `Steps` | the steps screen |
| Distance | `distanceWalkingRunning` | `Distance` | beside steps, and on a workout row |
| Exercise minutes | `appleExerciseTime` | `ExerciseSession` durations | the Exercise tile |
| Stand hours | `appleStandTime` | **nothing** | the Stand tile, Apple only |
| Workouts | `HKWorkout` | `ExerciseSession` | the session list and detail |
| Heart rate | `heartRate` samples, three ways | `HeartRate` samples in the window | zones and averages |
| Body weight | `bodyMass` | `Weight` | **the calorie budget**, the weight chart |
| Body fat | `bodyFatPercentage` | `BodyFat` | stored beside a weigh-in |

Both stores expose far more (sleep, cycle tracking, blood glucose, ECG,
medications, GPS routes) and the request lists are deliberately short. A calorie
diary that hoovers a user's medical history because the sheet was open anyway is
a different app.

Everything above the line is read through an **aggregate** API rather than by
summing raw samples. That is not a performance choice: summing samples on a phone
that has an iPhone *and* a Watch writing step counts produces double the steps,
the classic "12,000 in the app, 6,000 in Health" bug.

**On iOS that is the end of it**, because a statistics collection merges across
sources itself.

**On Android the aggregate is only where the question starts.** Health Connect
dedupes by a priority list the *user* controls, which means it can be switched
off without anybody being told, and then the aggregate hands back the sum of
every app that wrote. So the Android provider reads which origins contributed and
re-reads filtered to one of them.

**The two body measurements are read as samples instead**, and the reason the
aggregate is mandatory elsewhere is exactly why it is wrong here. Weight is a
discrete quantity: nobody adds up three weigh-ins, so two apps reporting the same
one is a value repeated rather than doubled. What the aggregate would cost is the
answer itself: `cumulativeSum` over a Saturday's three weigh-ins is 217 kg. A
day's weight is its last reading, so both providers read ascending and keep the
last sample per local day.

**A workout's heart rate is asked for three ways on iOS, and the first is not
enough.** `predicateForObjects(from:)` matches the samples the recorder
*attached* to the workout, so an app that saves a session it imported from
somewhere else attaches none and the session reads as pulseless. `apple.ts`
falls back to the session's own start and end, strictly on both sides — on a
watch worn all day the readings inside a workout's window are that workout's
heart rate — and then to `HKWorkout.statistics(for:)`, the average and maximum
the Fitness app shows, which have no samples behind them and so cannot be
banded. Android needs none of this: Health Connect has no notion of attachment
and the window is the only question there is.

**What sends it down to the second rung is a thin answer, not an empty one.** It
was emptiness, and the screen showed the cost: an average and a maximum over a
zone card with nothing in it. Bands need ten readings (`MIN_ZONE_SAMPLES`), so a
recorder that attaches a handful satisfies "did we get anything" while leaving
nothing to draw, and stopping there hides the window read that would have found
the watch's own minute-by-minute samples. The window is asked whenever the
attached set is too thin to band, and the fuller of the two answers wins.

**An average with no zone chart under it usually means heart-rate samples are
not readable at all.** `HKWorkout.statistics(for:)` reads figures carried on the
workout object the workout query already returned, so it answers whether or not
the *Heart Rate* type was granted — while both sample queries return an empty
list rather than an error, because HealthKit will not tell an app it was denied.
Deleting and reinstalling the app clears its Health authorisations, so a dev
build reinstalled mid-week can lose zones on every session while every other
figure on the screen stays correct. The check is Health → Sharing → Apps →
RiceCal, not the code.

**A percentage means different things on the two platforms.** HealthKit's `%`
unit is a fraction (22% body fat reads as `0.22`) while Health Connect's
`BodyFat.percentage` is already `22`. Converting on both sides gives 2,200 on one
of them, and `body_fat_pct` is checked `between 1 and 75`, so the figure would be
dropped and body fat would silently never appear. `asPercent` in `apple.ts`
normalises it, branching on 1 rather than on the platform, because 1% body fat is
not a body.

### A workout's own page

Every one of the 19 normalized sports opens `activity/workout/[id]`. Its hero
uses the sport's illustration and a soft colour setting, with distance leading
for travelling sports and time leading for everything else. Time and active
energy stay together; supporting measurements sit below rather than becoming
a fixed grid of mostly empty tiles.

Running, walking and hiking read pace per kilometre, cycling reads km/h,
swimming reads pace per 100 m, and rowing reads a split per 500 m. These are
averages over the recorded duration, not moving-time pace or laps. A court
sport's shuffling distance is still suppressed, along with anything derived
from it. A travelling workout without a distance falls back to time. Elevation
appears only when reported, including a measured zero.

Heart rate is one card: average and maximum when reported, followed by four
bars showing the recorded seconds in each zone. Summaries without samples keep
their average and maximum; zones without summaries still draw their bars. No
heart data means no heart card, and zero total zone time means no zone chart.
There are no stored pulse traces, routes, laps, repetitions or personal records,
so the page cannot draw them. (A gym workout recorded on the Apple Watch does keep
its trace; see "The Apple Watch app".) `features/activity/WorkoutDetails.tsx` owns the
layout and `workoutMetrics.ts` owns the sport-specific measurement choices.
Zone names can wrap instead of truncating. (A large-text layout, where
supporting measurements stack and the illustration gives way, is still in the
code but never shows while text does not scale.)

The app bar's delete removes a synced workout from RiceCal only, and says the
store keeps it. The store still holds it and the sync re-reads a week on every
foreground, so `delete_activity_session` records the removal in
`activity_session_dismissals`, and a `before insert` trigger on
`activity_sessions` skips any new insert matching it by id, or by provider,
start, kind and source (Garmin re-saves the same run under a new id; the source
keeps a watch's recording of the same moment). An upsert onto a row already
stored is let through, so the copy a person kept still updates. Skipped rather
than refused, so an old binary's batch upsert still lands the rest.

**Deleting one of two copies removes the duplicate, not the run.** While a copy
from the same source is still stored, the run's re-save takes that copy over
in the reconcile rather than deleting it; only once the person has deleted
every copy does the run stay gone. The first version keyed the dismissal on the
run alone, so deleting the duplicate made the next Garmin re-save delete the
copy that was kept too, and the run vanished. The budget is unchanged by a
delete: it reads the day's active energy, not the sessions.

For local UI verification, `pnpm workouts:seed --user <local-account-uuid>`
inserts all 19 sports plus 11 data variants into that account across six days.
Use `--date yyyy-MM-dd` to choose the last day. The script connects only to
`supabase_db_ricecal`, marks the rows as demo previews, and upserts its own
external IDs, so repeating it does not duplicate or overwrite real workouts.
It leaves health connections and day totals alone. The variants cover missing
distance, missing heart readings, summaries without zones, zones without
summaries, zero values, indoor cycling and an unknown sport with a long label.

### Adding an activity by hand

The budget hears movement from the health store, which leaves out everyone the
store never saw: an Android phone whose tracker writes no active energy, an
iPhone without Health connected, the badminton game played with the phone in the
bag. So the Activity card on Today has a **+**, beside its heading as the water
card's is, and it opens `app/activity/add.tsx` for the day Today is showing. The
person picks the sport, the start, the length, and types the calories it burned.
A row added this way opens the same page to edit or delete it.

- **It is a row of `activity_sessions` under the provider `manual`**, not a table
  of its own, so Today's day list, the group boards and chat cards and the
  reviews' session counts show it as they show a recorded workout, with its burn
  in hibiscus. `save_manual_activity` writes it (an id minted on the phone, so a
  retried save lands on the same row; refusals are class 22). Every sync write,
  reconcile and dismissal is scoped to the store's own provider, so no sync can
  touch it, and the dismissal trigger and `delete_activity_session` let it
  through: two activities that start together are two activities, and a deleted
  one leaves nothing behind. `ProviderId` in the app excludes `manual`, since no
  connection or provider object is ever one.
- **Its calories extend the budget as the store's active energy does**: added to
  it, not written into `activity_days`, which every sync rewrites from the store.
  `useActivityDay` reads the day's manual total beside the store's row
  (`manualKcal`), returning a day for a date the store never reported whose steps
  are null rather than zero, and `burnedKcal` is the one sum Today's ring, the log
  screen and the widget use. On the server `day_marks` and `review_days` add the
  same figure to `active_kcal`; it is in `session_kcal` too, so the walking
  remainder in a review stays the store's. `has_activity` still means the store
  reported the day, so a typed-in run does not average a zero step count into a
  review; the burn is averaged over those days and every day with a typed-in
  activity (`review_summary`, `activity_series`, `activity_summary`). A review
  with typed-in activities and no scale or watch keeps its body step, showing the
  burn without the steps and exercise minutes only a store measures.
- **A save is sent once.** The id is minted once for the page, so a save whose
  reply was lost and is tapped again lands on the same row rather than adding the
  calories twice. An edit that leaves the start alone keeps its day, which the
  same instant worked out in another timezone would not.
- **One that ended within the last day is shared to the person's groups** as a
  synced workout is (`group_share_activity`), "Badminton (75 min)"; one typed in
  days later is not, for the reason a late workout is not.
- **Nothing guards against typing in an hour the watch also recorded.** That is
  the person's word against the watch, and the page says nothing about it because
  nearly everyone who uses it has no watch.
- **The calories are the person's.** Beside the field is an estimate to tap,
  priced as a logged workout is (`estimateActivityKcal` in
  `features/activity/manual.ts`): one general-effort MET per sport from the 2024
  Adult Compendium, times body weight and time, less the person's resting energy.
  It shows only with a body weight to price it from, and is a starting point, not
  a measurement: the page asks nothing about pace. The field holds 1 to 5,000.
- **After the fact only**: the start picker stops at now, and the server refuses
  a start in the future. The sport is one row like the start and the length,
  and opens a sheet listing all nineteen with their drawings
  (`ActivityKindSheet`). A grid of tiles took half the page and read as a puzzle.
- Old binaries list a manual row among the day's workouts but leave its calories
  out of their ring, which reads `activity_days` directly. Their week strip and
  reviews, which ask the server, include it.

### Syncing

`src/data/health-sync.ts`. A **week-deep backfill** on connect, then the last
**seven days** re-read on every foreground.

**The automatic pass is mounted in the tabs layout**, beside the reminder sync,
so it runs whichever tab a launch lands on and hears every return to the
foreground. It used to live on the Activity tab, which is gone. The manual pass
is **Settings, Health, Sync now**.

Settings keeps the connection progress visible until the first read finishes.
An empty read keeps its retry guidance and the development demo option visible,
even though the connection row has already been written. Device availability
is checked again when returning from Settings or the Play Store.

It was a year, then a month, then a week, and each cut was the same argument
carried further: the backfill exists so the day list is not empty on the day
health sync is turned on, and a week answers that. What it costs is the 30-day range,
which starts three-quarters empty and fills in over the following weeks. That is
the accepted trade against a permission screen somebody waits through inside
onboarding.

**Not a cursor**, and that is the decision the file is shaped around. Health data
arrives late and arrives edited: a watch out of range writes Tuesday on
Wednesday, Strava back-dates an upload, Apple recomputes a day when a second
source appears. "Everything since the last sync" misses all three permanently.
Every key in the schema exists to make that repetition free.

**A pass says which part of its reading changed, and only that refetches.**
`syncRange` fingerprints three parts against the last pass on this phone
(hashes, so no health data is kept for it): the days and their hours, the
workouts, and the weigh-ins. A phone in a pocket reads new steps on nearly
every foreground and a new weigh-in about once a day, and one fingerprint for
the lot called both changed, so one more step refetched the weigh-ins, the
targets and the charts. `invalidateAfterSync` is the list:

| part that changed | refetched |
| --- | --- |
| days and hours | the day's movement, the week strip's dots |
| workouts | the session lists, the group boards |
| weigh-ins | the weigh-ins, the targets, the charts, the dots, the gym workouts |

The dates of the window are in the first fingerprint only. In the other two they
made the first pass of every day a new weigh-in, with nothing new read.

**A workout's id is the store's, and some apps change it.** Garmin Connect
deletes and re-saves each of its workouts in Apple Health on later syncs, under a
new `HKWorkout.uuid`, and the upsert alone kept every copy: one run showed four
times on Today, and each copy was shared to the person's groups as it landed.
So before it upserts, a pass sends `reconcile_activity_sessions` the identity
(id, start, kind, source) of every workout the store returned for the chunk,
within the same bounds the providers read (`lib/health/window.ts`). It acts only
on stored rows that are another copy of a returned workout: same start and kind,
overlapping the chunk (as the store's read does, so a run across its first
midnight matches), an id the store did not return. A returned workout not yet
stored takes over the oldest such copy, so the upsert updates it and it keeps
its row id, group card and reactions; the copies left over are deleted.

**The insert trigger also skips a second copy of a stored workout**: same
provider, start, kind and source under a new id. Old binaries have no reconcile,
so without it every Garmin rewrite they synced was a new row and a new group
card; and a store briefly holding both the old copy and its rewrite added one
even on a new binary. The reconcile re-keys the stored row before the upsert,
so the upsert lands on it as an update.

**A workout the read does not mention is never deleted.** Absence proves
nothing: a second phone on the same provider has its own store, a new phone's
Health may still be downloading, Health Connect hides what is older than 30 days
before the grant, and Garmin's delete can land a pass before its re-save. So a
workout deleted in Health lingers here until it is deleted on its own page. A
failed reconcile does not stop the upsert, and any rows it changed count as a
change to the workouts. It is reported (`health_reconcile`) unless the request
never arrived (status 0 with Expo's "fetch failed"), was sent with a token
that had just expired (401, "JWT expired"), or went with the anon key because
the session's refresh did not land (401, `42501`; a signed-in user refused is a
403), or was sent for an account the phone has since left (403, `42501`,
"Health account changed": a sync that outlived a switch to another account):
the client's fetch already reports a host that stays unreachable, the next sync
sends a fresh token and the current account, and a phone with no session is
refused on every request, which belongs to the sign-in rather than to this
tidy-up.

Weigh-ins have a second witness: `sync_weight_readings` answers with how many
readings changed a row, and any at all counts as changed. The same reading can
do that when the typed weigh-in that was keeping it out has been deleted.

Every write a pass makes names the account it read for. The function writes for
whoever sent the token, so a sync that outlived a switch to another account
wrote the old account's weigh-ins into the new one. The app sends `p_user_id`,
and a mismatch is refused with "Health account changed", as the hourly replace
and the workout reconcile already were. It defaults to the caller, so a binary
that does not send it writes as before.

The screens are told as soon as the readings are stored, before the connection
row is written. Told after it, Today waited one more round trip for new steps,
and a failure of that last write lost the refresh: the reading was already
remembered, so the next pass called it unchanged.

The diary is on none of them: a day's meals and water are not the health
store's, though every pass used to refetch them. The connection row, whose
last-sync time moves on every pass, comes back with the write that moved it
and goes into the cache as it is. Every pass still writes, whatever changed,
because the database is the record; its four writes (days, sessions, hours,
weigh-ins) go out together, since they share no table, and one that fails
still fails the pass so the next one sends all four again. The pass waits for
all four either way, so the next cannot start with one still on the wire.

Providers: `apple.ts`, `androidHealth.ts`, and `demo.ts`, which is generated,
deterministic, dev-only, and a `health_provider` enum value rather than a flag,
so every query and delete treats it like a real one. Both native libraries are
`require`d lazily; a top-level import of a Nitro module throws on a dev client
built before the dependency landed, and the symptom is a white screen rather than
a broken tab.

Hourly detail stays for older store binaries, whose Steps screen reads today's
hours. Year charts, Trends, Reviews and calorie budgets use `activity_days` and
`activity_sessions`, so hourly history does not drive their totals. Providers
already omit empty step buckets, and Android drops flat buckets apportioned
from a whole-day reading. Pulse samples are reduced on the phone to workout
averages, maxima and four zone durations. Routes and raw pulse traces are not
stored, except a gym workout's from the Apple Watch app. Daily readings, workouts and weigh-ins keep their history.

`replace_activity_hours` replaces a read window atomically: it deletes hours
that disappeared when a duplicate source was removed, inserts new hours and
updates changed measurements. Identical rows are left alone, avoiding the dead
tuples caused by deleting and rewriting a week on every foreground. A failed
replacement rolls back its deletes too. A read with no measured days or hours
keeps the last good hourly data, since an unavailable store or revoked access
is not a measurement of zero. A measured day with no hours still removes
disappeared source buckets. The captured account must still match
the session, including for an empty replacement. Older binaries keep their
direct table grants and RLS policies. Long backfills split at local today minus
30, so a chunk straddling that boundary cannot write extra historical hours.

`activity-hours-retention` in the jobs Worker runs hourly at `:37` UTC. Its
service-only `prune_activity_hours` RPC deletes dates **before UTC today minus
31**, keeping the boundary day. The extra day preserves local today minus 30
even in UTC-12. It uses the original scheduled time, capped at the database's
current time, so retries and a future timestamp cannot prune recent hours.
Each transaction deletes at most 1,000 rows through a date index and skips
locked rows. A run stops after 20 batches or a locked backlog; `job_runs.detail`
records `pruned`, `before`, `batches` and `drained`, and the next hour continues.
Expired hours written again by an old backfill are removed on a later sweep.

Deploy the generated migration before the jobs Worker and before the app that
calls the replacement RPC. The migration extends the backend; existing tables,
columns, inputs and read shapes stay available to old binaries. The database
tests cover the retention boundary, old writes, account isolation, unchanged
physical tuples, failed replacement, and unchanged activity and review totals.

After rollout, check `job_runs` for `activity-hours-retention` and count hours
older than `(now() at time zone 'UTC')::date - 31`. A persistent backlog or
`drained: false` needs investigation. Compare `pg_total_relation_size` and
`pg_stat_user_tables.n_dead_tup` before and after the catch-up. Deletes make
space reusable after vacuum; they need not immediately reduce the allocated
file size. Autovacuum handles normal cleanup. A one-off `VACUUM FULL` is a
separate maintenance decision because it locks and rewrites the table.

---

## Workouts

Gym sessions logged set by set, the way Hevy and Strong do it, plus the
routines they start from and the records they set. Today is what went in;
Workouts is what was done. It was the second tab until Groups needed the room;
now it is a page, opened from the Workouts button on Today's activity card and
from the first row of the Activity settings on Me. A workout also starts
from Today's add button, which asks which routine first
(`StartWorkoutSheet.tsx`). Its URL stays `/workouts`,
so the Live Activity, the watch and old notification links still land on it.
The minimised bar of a running workout floats over the tabs only; the page has
its own Resume button.

```
app/workouts.tsx              streak, start button, routines, history
app/workout/active.tsx        the logger
app/workout/finish.tsx        name, notes, start and end times, save
app/workout/[id].tsx          a saved workout, with its records and muscles
app/workout/edit/[id].tsx     edit a saved one
app/workout/exercises.tsx     the library, as a browser and as a picker
app/workout/exercise/[id].tsx an exercise's history, charts, records and split
app/workout/routine/[id].tsx  edit a routine
app/workout/templates.tsx     the built-in templates; template/[id] is one
app/workout/stats.tsx         this week, totals over 3 months to all time,
                              30 days of muscles, records
app/workout/settings.tsx      rest timer, units, Apple Health, reminders, CSV export;
                              a row on the tab's list and in Me, Settings
app/workout/import.tsx        import a Strong or Hevy CSV
app/workout/custom.tsx        a custom exercise
src/features/workouts         the document, catalogue, templates, logger parts
src/data/workouts.ts          every read and write, and the outbox
src/data/workout-import.ts    saving an import
apps/supabase/schemas/42_workouts.sql  the tables and save_workout
apps/supabase/schemas/96_workouts.sql  every number: volume, 1RM, records, streak
```

What a user can do: start an empty workout, a routine, a template or a repeat of
an old one. The logger shows each exercise's last numbers in a PREVIOUS column, takes warm-up,
drop and failure sets, an RPE per set, supersets, notes, replacing and
reordering, a rest timer per exercise and generated warm-up sets, and marks a
record the moment a set beats one. A saved workout can be
opened, edited, deleted, repeated, shared as text or saved as a routine. Every
exercise has a page with its history, charts, bests, rep records and muscle
split. This week's totals, a line over three months (free) or a year and all
time (Pro), a 30-day muscle split and the personal-records list are on the
progress screen; the week streak sits beside the page's title as a dumbbell
pill in pandan, the colours of the workout tile on Today's month (the flame in
kaya is the food streak's). There is no workout calendar here: trained days are on
Today's month, beside what was eaten on them (see *Or the whole month, as
pictures*), with the week streak over it. History is a list only. Settings
exports every set as CSV and imports a history from Strong or Hevy.

### The catalogue is code, and every entry has a drawing

`features/workouts/catalogue.ts` holds 278 exercises (gym lifts, bodyweight,
cardio and mobility), each with an equipment, a body part, a level, a MET value
and a muscle split that sums to 1. **There are no sports.** The tab is a
training log, and a badminton game or a football match is not one: it has no
sets to log, and on iPhone the health store already records it from a watch.
The 22 sports it once carried, and the "Log a sport" button, were taken out
before release, so no saved workout names one.
It is code rather than a table for the reason the food icons are: every entry
has an illustration made for it, and a row the server could add would arrive
with no picture. Anything missing is a **custom exercise** (`custom_exercises`),
which the user names, gives a tracking and muscles, and which then behaves like
any other.

- **Ids are permanent.** A saved workout stores the id. Renaming is changing
  `name`; removing an entry strands its history (the saved name still reads,
  the picture and the muscles go). Never reuse an id for another movement.
- **Names are Strong's.** Every exercise Strong ships has a catalogue entry,
  under Strong's own name where that name says what the movement is ("Push
  Up", "Seated Row (Cable)", "Pec Deck (Machine)"), and Hevy uses the same
  names for most of them, so someone arriving from either app finds the
  movement they know. A few Strong names are a second name for an entry
  ("Chest Fly" is the pec deck, "Strict Military Press (Barbell)" the overhead
  press) or too vague to be one ("Cable Kickback" is drawn and named as the
  triceps kickback it is). The name an entry had before is kept as an alias,
  so a search for "push-up" still finds it. Strong's four sports (climbing,
  skating, skiing, snowboarding) and its plain "Triceps Extension" import as
  custom exercises.
- **Names stay English in every language**, the way a dish name does. "Lat
  Pulldown" is what the machine is called in every gym the app is used in. The
  words around the names (muscles, equipment, categories) are translated.
- **The tracking decides the columns**: weight and reps, reps, added weight,
  assistance, time, distance and time, weight and distance. Volume counts the
  three where something is lifted, at what was lifted (the set's load, below):
  an assisted pull-up's figure is the machine helping, and multiplying that by
  reps would make the easiest set the biggest.

**The drawings** are 320 px WebPs in `apps/mobile/assets/exercises/`, one per
id, registered in the generated `exerciseArt.generated.ts`. A test fails when an
exercise has none, so a new catalogue entry needs its drawing in the same
change. To add or redraw one:

```sh
node scripts/exercise-art/generate.mjs --only <id>[,<id>] [--force]
uv run scripts/exercise-art/process.py --only <id>
```

`generate.mjs` sends each pose brief in `poses.mjs` to Codex image generation
with `style-reference.png` attached, because a set drawn without one shared
reference drifts into five styles by the fortieth image. It goes through
`scripts/generate-image.sh` pinned to Codex (`-b codex`), since the whole
set was drawn there and another model draws another figure. It writes 1254 px PNGs
to `~/.cache/ricecal/exercise-art`, outside the app folder because Metro watches
that folder and reloads on every file that lands in it. `process.py` trims each
to its outline, re-centres it with the same margin, and writes the WebP and the
registry. **Look at every image before committing it**: a model can swap a grip
or draw the wrong machine, and an exercise library with a wrong picture is worse
than one with none.

The brief pins the outfit as well as the style. With only the reference to go
on, Zumba came back in team colours, which read as a different person in a
library that is otherwise one figure; it was redrawn once the brief said brown
tank top and charcoal shorts in words.

Lying and hanging poses are where the anatomy goes wrong: a bench press came
back with one leg and an arm growing out of the chest, a skullcrusher with a
third dumbbell. Their briefs now spell out both legs visible, each arm rising
from its own shoulder, exactly two dumbbells. Some poses also need the camera
named. A reverse plank seen from the side has the same outline as a push-up,
so the brief asks for a high three-quarter view that shows the chest facing
up.

**Templates** (`templates.ts`) are 19 standard programs in seven groups: two
beginner full-body days, push/pull/legs, upper/lower, 5×5, one muscle a day,
no-gym, and short focused sessions. They give reps and times, never weights: a
weight in a template is somebody else's, and the PREVIOUS column already shows
the user's own. Adding one to "My routines" copies it into `workout_routines`
with `template_id` set, so the template page can say it is already there.

**The routine editor is the plan and nothing else.** Its page is the exercise
editor; the name and the note are asked for on Save, in a card over it, so a
routine is built first and named once it is something to name. It has no Start
button: the routine's row on the tab has one, on the right beside its name (one
line, a size under a card title) and the date it was last done as a badge, with
its exercises named under them in up to two lines. A second Start a tap further
in was the same button twice.

**A free account keeps three routines.** `workout_routines_enforce_free_limit`
refuses a fourth insert with `routine_limit_reached`, as the recipe ceiling does
(see "What each tier gets"), so a template added to "My routines" and a workout
saved as one count too. The three ways to make one ("New routine", the first
row of the tab's list under the routines, "Add to my routines" and "Save as
routine") check the list on screen first (`useRoutineGate`) and open the paywall before anything is built;
the trigger is the last word for a routine added on another phone. Only a
known free account is stopped at the button: while the subscription is still
being checked, or cannot be, the editor opens and the trigger decides at Save,
so a Pro account is never told "checking" by New routine at launch. Editing,
starting and deleting are never gated, and an account that lapses with more
than three keeps them all.

### A workout lives on the phone until it is finished

The running workout is a document in MMKV (`features/workouts/store.ts`), keyed
by account, and every tick is a synchronous write to it. Nothing reaches the
server until Finish. A gym is where the signal is worst, and a set that waited on
a request would be a set lost to a basement; the timer is a start time rather
than a counter, so killing the app mid-workout loses nothing.

Finishing sends the whole document to `save_workout(jsonb)`, which writes the
workout, its exercises and its sets in one transaction, replacing anything saved
under the same id. **The id is minted on the phone when the workout starts**, so
a save retried after a lost reply converges on one workout. **Every save goes
into the outbox (`data/workout-outbox.ts`) before it is sent**, and leaves only
when the server has it or refuses it, so a token refresh that hangs or the app
killed mid-request loses nothing. `useWorkoutOutbox` in the tabs layout sends
what is left on launch, on reconnect and on every return to the foreground, once
there is a session to send it with.

**Only a refusal about the data is final**: SQLSTATE classes 22 (a value out of
range) and 23 (a constraint). An expired token, a refresh that failed on a weak
signal so the request went out as anon (`42501`), a timeout or the database
gone read only all pass on a later try, and treating any coded error as final
used to delete the workout. Even a refused workout stays in the outbox, tried
again on the next launch, and `toPayload` holds every value to the column's
limits so a typo (2250 lb for 225) is a wrong set rather than a lost session. A
reply only clears the copy that was sent: an edit queued while it was in
flight stays. A queued workout's row in the history opens a sheet to send it
again now (`retryQueuedWorkout`, which also lifts a refusal from this launch)
or to discard it, with its Health copy only if the server has no copy of its
own (a queued edit of a saved workout shows as waiting too); it used to read
"Waiting to sync" with nothing to do about it. A save answers "queued" after 15
seconds, measured over the whole request including the token refresh, which has
no timeout of its own; a reply that lands later still clears the copy it sent.
Every send of a workout, from a save, the outbox or a delete, is registered
while in flight, each waits for the one before it and the outbox skips one in
flight, so a late copy cannot bring back a deleted workout or overwrite a newer
one. A delete takes the queued copy out before it is sent, for the same reason.

Children are owned by `(workout_id, user_id)` composite foreign keys rather than
the id alone: a foreign key check bypasses row security, so with the id alone a
user could attach sets to somebody else's workout by knowing its id.

### Every number is Postgres's

`96_workouts.sql` is the arithmetic: a set's volume and estimated one-rep max,
whether it was a record, a workout's totals, an exercise's bests and history,
the weekly and monthly bars, the streak, and sets per exercise for the muscle
split. The
phone adds nothing up except the live totals of the workout on screen.

**Two views, and the split is for speed.** `workout_set_values` is every set
with its volume and 1RM and nothing that needs the sets around it, so a filter
on one workout reaches the indexes. `workout_set_details` adds the record flags
with window functions over the user's whole history, and a window cannot be
filtered before it is computed: when the history list asked it for each
workout's totals, Postgres scored every set the user owned once per row, which
at a couple of years of training reaches the statement timeout. Totals read
the values view; records are scored once and grouped.

**The running best runs over workouts, not sets.** `workout_set_details` takes
each workout's best per exercise first, then a running max over the earlier
ones. The first version ran it over the sets with `exclude group` to leave out
the set's own workout, and a frame with an exclusion cannot carry its result
from one row to the next, so Postgres recomputed every prior best from scratch
for every set. That made the work quadratic: three years at four sessions a week
(15,000 sets) took 3 s to open one workout and 3 s for the first page of
history. Grouped first, they take 15 ms and 80 ms, with the same flags on every
set. `exercise_bests` is grouped the same way for the same reason.

**The earlier bests are joined to the sets before the ranking windows, not
after.** Row security leaves the planner guessing that every user owns the
average number of sets, so for a heavy user among many light ones it chose a
nested loop and recomputed every window once per workout: 100 workouts took
3 s and about 150 passed the statement timeout, which emptied the history list
and Today's workouts without an error. Joined first, the windows run once; with
nested loops forced on 200 workouts the history page takes about 130 ms, with
the same flag on every one of 5,000 sets as before.

- **Estimated 1RM** is Epley, written `weight × (30 + reps) / 30`, over 1 to 15
  reps of a weight-and-reps set. Past fifteen the formula means nothing. Written
  that way because `reps / 30.0` is cut to twenty places, which made 56.25 × 4
  63.7 here and 63.8 on the phone, and a trophy the saved workout did not have.
  The phone does the same sum in cents (`estimatedOneRepMax`, `setVolume`), so
  95 lb × 5 is 215.45 on both sides rather than 215.45000000000002 on one.
- **A save refuses a set with no number in it**, an exercise with no sets, and
  a `log_date` more than a day from the start, all as class 22 or 23 so the
  outbox drops them as final. The phone never sends the first two: a ticked set
  whose figures were cleared afterwards is left out of the document.
- **A set is a record** when it beats the best of every earlier workout *and* is
  the best of its kind in its own workout. The second half is what stops a
  heavy day lighting up three trophies for three successively heavier sets.
  The first workout of an exercise sets the baseline and wins nothing.
  Warm-ups count toward volume and never toward a record. "Earlier" is by
  start time and then id, so two workouts logged at the same minute cannot
  both take the same record.
- **The heaviest weight has to be lifted** (`weight_counts`): at least one rep,
  or some distance for a carry. A missed 150 kg single is not a record.
- The logger's live record badge (`records.ts`) applies the same rule against
  `exercise_bests`, so the trophy during the set and the one on the saved
  workout agree. Typed weights are rounded to the database's two places as
  they are typed, or matching last week's 135 lb (saved as 61.23 kg) beat it
  by the rounding. Badges show only while training: an edited workout would be
  compared with bests that already include it.
- **Rep records** (`exercise_rep_bests`) are the heaviest weight lifted for
  each rep count up to 30, keeping only the counts that nothing as heavy at
  more reps has matched. With 100 kg × 5 on the books a 3-rep best of 95 kg (or
  100 kg) is not a 3-rep max, and listing it would say it was, so the weights
  fall as the reps rise. The cap is there because one weight typed into the
  reps field (60 kg × 60) swept every lighter count away. The page also drops a
  row that reads the same as the one below it once rounded, which a history
  logged partly in pounds can produce, and shows the table only from two rows;
  one row is the heaviest weight again.
- **The streak is in weeks**, ending this week or last. A daily streak punishes
  exactly the rest days a program prescribes.
- **The progress line** is `workout_weeks(13)` for three months,
  `workout_months(12)` for a year, and `workout_months()` for all time: every
  month from the first workout's (or eleven months back, if that is earlier) to
  this one, empty ones included. A year passes its length so only that year's
  sets are added up; all time reads the whole history once. A year of weeks would be 52
  bars too thin to tap, and `workout_weeks` stops at 104. All time past two
  years of months is summed into years on the phone (`periodsFor`). The ranges
  past three months are Pro, gated in the client alone like the Trends ranges:
  they are reads of the user's own data.
- **A body weight movement lifts the body.** A set's load (`load_kg` in
  `workout_set_values`) is its weight for `weight_reps`, the body weight plus
  what was added for `weighted_reps`, and the body weight less the help for
  `assisted_reps`; volume is load times reps. An assisted pull-up used to count
  nothing, and a weighted one only the plate on the belt, so a 70 kg lifter's
  pull-ups weighed less than a 20 kg curl. The body weight is the weigh-in on or
  before the workout's day, or the first after it for a workout logged before
  any (an import), looked up only for those two trackings. Without one a
  weighted set counts what was added and an assisted one has no load. The
  typed figure (`weight_kg`) is unchanged, and so is the weight record, which
  stays the plate on the belt: the body is in the volume, not in the heaviest.
  The phone does the same sum with the latest weigh-in (`setLoad` in `model.ts`)
  for the live total and the live volume record. Being a lookup rather than a
  stored figure, it reprices the whole history the same way, so the first
  workout after the change is not a volume record over every one before it;
  the volume records already standing on these movements are scored again with
  the body in them, and where the body weight moved, a few can land on another
  workout. On a
  synthetic three-year history (15,000 sets, three fifths of them pull-ups and
  dips) the history page went from about 120 to 145 ms. A weigh-in, typed or
  deleted, refetches the workout figures, since it can reprice a past day. A
  workout post's volume on the feed does **not** carry the body: there it
  counts a barbell set's volume and only what was added to a bodyweight one
  (`private.social_post_workout`, and the same sum in
  `social_workout_post_detail`). A post's page lists every set's reps, and
  with those a total that carried the body weight would give the owner's
  weigh-in to anyone the post reaches.
- **The muscle split** spreads working sets over muscles by each exercise's
  split. The counting is in the database (`workout_exercise_totals`); the split
  is in the app, with the catalogue it belongs to. It is shown as each body
  part's share of the whole: a set of a compound lift counts towards several
  groups, so counted in sets it came out in tenths ("1.8 sets").

### Finishing late

The commonest bad workout is one somebody forgot to finish. Three hours after a
start, a notification asks "Still training?", and the logger asks the same
thing in a dialog, only while it is the screen on top. Its first answer is the useful one: **finish at the last
ticked set**, because the hours since then are the drive home. It can also open
the finish screen on the end-time picker, carry on, or discard (after a
confirm: it is hours of sets). Finishing from it goes through the logger's own
checks, so sets typed but never ticked are asked about rather than dropped.

With the app open the notice's banner steps aside only while a logger is
mounted to ask the question (`loggerOpen.ts`); on Today at the three-hour mark
it shows, and tapping it opens the logger, which asks.

Both times on the finish screen can be moved, because the other common mistake
is starting in the car park. A workout can be at most 24 hours, which the table
checks and the screen explains before it lets the save go. Anything else is
fixed afterwards on the edit screen, which rewrites the whole workout under its
id, as every save does.

### Workouts and the budget

A saved workout carries a `kcal` estimate: each movement's MET from the
Compendium of Physical Activities times body weight times time, **less the
person's own resting energy** over the same time. Timed sets are priced at their
own MET; the rest of the session at the average MET of the lifting, capped at
6 (vigorous resistance training, Compendium 02050). The rest comes off because
Apple Health's active energy excludes what the body would have burned sitting
still, and a figure that included it would be counted twice the moment it met
the day's resting energy. It is the Mifflin-St Jeor rate the budget is built on,
not one MET, because one MET overstates most adults' resting rate by about a
third (Byrne et al. 2005) and took too much away; with no sex, height or birth
date on the profile, one MET (1 kcal per kg per hour) stands in. The cap is
there because the lifting is priced over the whole session, rests included,
while a rep movement's own MET can be a continuous one: pull-ups and burpees
are vigorous calisthenics at 7.5 to 8, and a pull-up day was priced as an hour
of burpees. The cardio entries follow the 2024 Adult Compendium (Herrmann et al.)
where it has a matching code. No weight on file means no estimate rather than a
guessed one.

**One figure, from one place** (`workoutBurn` in `features/workouts/burn.ts`).
The logger shows the burn so far along the foot of its figures card, beside a
watch's heart rate, under a hairline in the same white card (a tinted band read
as a second card): one quiet line by default, since the sets are what the
screen is for, and opened in full with a tap (the choice is kept per phone in
`bodyFiguresOpen`). The history cards on the Workouts page show the saved burn
as a chip beside the duration, whether or not Health counted it, since that
list is a record of training rather than the budget, the finish screen shows what
will be saved, and the save records the same number. While the Apple Watch app
records the workout that figure is the watch's, streamed with the heart rate;
otherwise it is the estimate. Never both, and never the estimate while the
watch records: the watch's copy is the one Health keeps, so an estimate on
screen would change at the finish. Until the watch's first figure arrives the
logger shows a dash and the finish screen leaves the burn out. A figure
streamed from the watch also stops the phone writing a Health copy of its own,
even before the watch's `recording` command has landed. An ⓘ beside the label
says where it came from ("Estimated from your weight and sets, as there is no
heart rate", or "Measured by your Apple Watch"), in a bubble that opens only
when the ⓘ itself is tapped (`InfoTip` in `src/ui`). It floats in a transparent
modal, so it moves nothing and no card clips it, and closes on any tap or after
six seconds. The figure around it is not a button: opened by any touch, it was
opened by thumbs on their way to the sets.

**A save asks the budget to look again.** The automatic health sync runs on
foreground, at most once a minute, so a workout saved to Health used to show its
burn on Today beside a ring that had not moved until the app was next opened.
`requestHealthSync` runs a pass straight away (bypassing the throttle, and once
more after a pass already reading) whenever this phone writes or removes a
workout's Health copy, and once when the watch's trace arrives, which it sends
after saving its own copy. The watch's samples reach the phone's Health by
Apple's own sync, separate from the trace, and most arrive during the session;
any that lag are picked up by the next foreground pass.

**Nothing in the budget reads that column.** The budget hears movement from the
health store (see "Activity and health") and from activities typed in by hand
(see "Adding an activity by hand"), never from a logged workout, so a workout
reaches the day by being saved to Apple Health, where its energy is a sample
over the workout's own window, and coming back through the sync like any other
active energy. A
watch that recorded the same minutes wins over it in Health's own
deduplication, which prefers the watch to any app. That is the point: two
estimates of one hour must not both reach the budget.

So on Android, and on an iPhone where saving to Health is off, a workout is a
record of training and changes no budget. That is deliberate rather than
missing, and Today's row says so: it shows a workout's burn, in the colour of
burned energy, only when the workout went to Health *and* Health is read back,
and its length otherwise. Saving to Health works with reading switched off,
and then the energy never returns to the budget. A burn figure beside a ring
that did not move reads as a bug. The workout's totals in Health also carry
only what the user let us write, so a refused Active Energy no longer shows
the estimate on the workout there.

### Saving to Apple Health

On by default, and a switch in workout settings, **per phone** (MMKV, in
`features/workouts/prefs.ts`), because it is a permission this handset granted
and a second phone on the same account has granted nothing. It asks for its own
permissions (workouts, active energy, and the three distance types) at the
first save, or when the switch is turned back on. A "no" on that first sheet
turns the switch off rather than toasting a failure the user just chose; a
permission withdrawn later in Health's settings is still reported as a failed
save. An interrupted or failed permission request keeps saving enabled for a
later retry and reports a Health failure without blocking the workout save.
Connecting health for the budget still asks to write nothing.

- Each finished workout is saved as an `HKWorkout` of the activity type its
  exercises add up to (a run is a run, lifting is strength training), with
  active energy and, for a run, ride or swim, distance as samples over the same
  window. Everything carries `RiceCalWorkoutId` in its metadata.
- **The sync skips workouts carrying that key** (`isOwnWorkout` in
  `lib/health/apple.ts`). Reading them back would list each one twice on Today,
  once as the workout and once as a bare session with no idea what was lifted.
  Its energy is still read, which is the point of saving it. A build from
  before workouts has no such skip, and on a second iPhone or an iPad sharing
  the same Health data it reads them back anyway, so Today also drops a session
  whose uuid one of the day's workouts holds in `health_workout_id`.
- An edit deletes the old copy and its samples (by uuid and by that metadata
  key) and saves a new one; deleting a workout deletes its copy.
- Each type on Health's sheet is its own switch, and a sample of a refused type
  fails the whole save, so refused types are left out rather than taking the
  workout down with them.
- **Health is a copy and Postgres is the record.** A Health failure never stops
  the save; the toast says so. If the server refuses a save after the copy went
  in, the copy is taken back out, or pressing Save again would leave two.

`NSHealthUpdateUsageDescription` in `app.json` says this. It used to promise
that the app never writes, which became untrue with this feature; the connect
screen's "Read only" line was reworded in all thirteen languages for the same
reason.

### The Live Activity

While a workout runs, the lock screen and the Dynamic Island show its clock,
its name, sets done, the next set, and the rest countdown with a bar. Tapping it
opens the logger (by way of the Workouts page, below), not through
`ricecal://widget/...`, which is how a home-screen widget tap is counted.

- **A tap opens `ricecal://workout/resume`**, which `app/+native-intent.tsx`
  rewrites: with the app running, to the logger; on a cold launch, to
  `/workouts?resume=1`, and the Workouts page pushes the logger once it has
  mounted (once per launch). iOS often kills the app while the phone is locked
  between sets, and a cold launch straight at `/workout/active` built a stack
  with the logger and nothing under it: minimise went nowhere, and the tabs
  layout, which runs the rest timer, "still training?" and the activity
  itself, never mounted. Two cheaper fixes failed on the device: a landing
  route that navigated to the tab and pushed the logger in one go (the two
  navigations did not compose on a cold launch), and clearing a `resume` param
  after use (`setParams` writes to the focused route, and `undefined` does not
  remove a param).
- It lives in the existing widget extension
  (`widgets/ios/WorkoutLiveActivity.swift`). `WorkoutActivityAttributes.swift`
  is compiled into both the module pod and the extension, because ActivityKit
  matches an activity to its view by the attributes type.
  `NSSupportsLiveActivities` is set by `plugins/withWidgets.js`.
- **It shows the exercise being done, in its own drawing**, on a light tile at
  the card's leading edge and in the island, rather than the app's dumbbell, which
  read as an emoji standing in for the workout. The extension cannot read the
  app's WebPs, so `withWidgets.js` makes 96 px PNGs of them into
  `Exercises.xcassets` at prebuild (`plugins/exerciseArt.js`, which the watch's
  80 px ones come from too), and adds the catalog to the target by name, so a
  project made before it gets it without `--clean`. The content state names the
  exercise (`exerciseId`); a custom exercise has no drawing and keeps the
  dumbbell. A lock screen activity is cut at 160 points, so the card is one
  row of drawing, name and clock, a hairline, the next set with its tick, and
  the rest band only while one runs. The expanded island stops growing sooner,
  so its lower row is the next set or, during a rest, the rest alone: both
  stacked pushed the rest off its foot. Its regions sit 10 points in from the
  edges, where at 4 the curve clipped them.
- JS calls `startWorkoutActivity`, which updates the activity when one is
  already up, and `endWorkoutActivity` from `useWorkoutEffects`, mounted in the
  tabs layout and driven by the stored document, so it is right after the app
  is killed and reopened. A start for another workout ends any activity left
  behind.
- **The clocks are dates, not text the app updates.** The elapsed time and the
  rest are `Text(timerInterval:)` and `ProgressView(timerInterval:)` over dates
  in the content state, so the system counts them and the app never has to wake.
- **On a dimmed lock screen iOS shows the seconds as dashes** ("19:--", and the
  rest as "1:--") because it redraws there once a minute. It is the system, not
  the view; the clocks read in full as soon as the screen wakes.
- **A rest that ends while the phone is locked** would leave its bar at 0:00
  until the next update, which a suspended app cannot send. The rest's end is
  the content's `staleDate`, so the system redraws the activity at that moment
  and the rest line drops.
- iOS ends an activity after eight hours; `update` restarts a lost one rather
  than going quiet. Whether to start or update is decided synchronously, on
  the calling thread; decided inside a `Task`, an update that ran before its
  start requested a second activity for the same workout.
- Signing out ends it, and an activity with no workout behind it (a crash, the
  last launch) is ended whenever the effects run with none.

**Its buttons work without opening the app** (iOS 17 and up): −15, +15 and
skip on the rest, and a tick for the next set when that set has numbers to
tick, its own or the ones it offers. Each is `WorkoutActionIntent`, a
`LiveActivityIntent`, which iOS runs in the app's process, launching it in the
background if it has to.

- **The file is in both targets.** The extension needs the type to draw
  `Button(intent:)`; the app needs it because iOS finds the intent through the
  App Intents metadata Xcode extracts from the app target's own sources, and a
  pod's are not extracted. `withWidgets.js` copies
  `widgets/ios/WorkoutActionIntent.swift` beside `AppDelegate` and adds it to
  the app target once, so adding an intent needs a `--clean` prebuild.
- **The press is queued and the activity moved at once.** `perform` puts the
  action on `RiceCalWidgetStore`'s workout queue in the App Group and updates
  the activity itself: the rest shortened, lengthened or gone, or the tick
  counted and its rest started (`restAfterS`, sent ahead in the content state).
  The workout itself is the app's JS's to change: it drains the queue on
  launch, on returning to the foreground, and when the intent's notification
  reaches the module while JS is running, and applies a tick and the rest it
  starts at the time it was pressed. It waits until last time's sets and the
  settings have loaded (or cannot, offline), and makes the same test as the
  logger's own tick: drained on a cold launch before them, a tick on an empty
  set found nothing to fill it with and saved a set of no numbers. Its next
  write to the activity replaces the guess.
- **The "rest is over" notification moves with the rest.** The intent rebooks
  it (same identifier as the app's) with words the app left in the App Group,
  because with the app not running a skipped rest still fired its notice and a
  tick started a rest with none. The queue is locked: the press wakes JS to
  drain it on another thread, and a quick double tap could otherwise apply one
  press twice.
- **"Next set" is the one after the set ticked last**, in the order the
  workout is done, not the first set left unticked (`nextSet`, by `doneAt`).
  Someone who skips the warm-up and ticks the second working set is shown the
  third, where the first gap kept the lock screen and the watch on the warm-up
  however far they got. Past the last set it comes round to the ones skipped.
  The watch makes the same choice itself (`WatchStore.next`) from a `doneAt`
  the phone sends with each set and its own presses stamp, so a tick on the
  wrist moves on before the phone has answered.
- **"Next set" follows superset rounds**: after A1 comes B1, not A2, and the
  tick between two members of a round starts no rest. A round ends early where
  the partners after this one have no set that far down, so A's third set
  under a two-set B rests. A superset is only ever a run of neighbouring cards
  (`tidySupersets`): a reorder or an unlink that split one used to leave the
  rest timer and the lock screen each reading a different group.
- **The notice the intent books carries its kind at the top of `userInfo`.**
  expo-notifications hands JS a local notification's whole `userInfo` as its
  `data` (only a remote push nests it under `body`). Nested, JS saw no kind:
  the reminder sync cancelled it as a stray, and tapping it opened nothing.
- **Presses queued while the app was closed are applied before the app writes
  anything.** On a launch the effects used to rebook the rest notice and draw
  the activity from the document as it was before the presses, putting back a
  skipped rest and its notice. And ActivityKit's calls run in order through one
  queue (`WorkoutActivityController.serially`): two updates a few milliseconds
  apart could land either way round and leave the older state showing.
- The tick names its set by key (`exerciseKey`, `setId`) as the activity drew
  it, so a press that arrives after the workout moved on ticks the set it was
  for, or nothing if that set is gone or already done.

### The Apple Watch app

A watch app in the shape of Hevy's and Strong's: start a routine from the wrist,
see the set to do with its figures already in it, change them with the Digital
Crown, complete it with the tick between two arrows that step through the sets,
rest with a countdown that taps the wrist when it
ends, and finish or throw the workout away. All the while the watch records the
heart rate, which the phone shows live in the logger and keeps with the saved
workout, drawn as a line and four zones on its page.

```
watch/ios/                            the watch app (SwiftUI, watchOS 10)
plugins/withWatch.js                  puts it in the Xcode project, and the Health
                                      handoff into AppDelegate
modules/ricecal-watch/                the phone's end of WatchConnectivity
src/features/workouts/watch.ts        what the watch is sent, what its presses do
src/features/workouts/WatchSync.tsx   the effects, mounted in the tabs layout
src/data/workout-heart.ts             the trace's outbox, and reading it back
apps/supabase/schemas/43_workout_heart_rates.sql
```

On the watch a running workout is three pages side by side, as in the Workout
app: the controls (end, and the session's figures) on the left, the set to do in
the middle, where it opens, and every exercise on the right, where any set can be
picked out of order or one added. With no workout running it lists the routines
by name alone, and one tap shows a routine's exercises before starting it; an
empty workout is started on the phone, where the exercise library is.

- **Each exercise is drawn, as on the phone.** The routine's exercises and the
  running workout's list show the exercise's drawing on a white disc, a dumbbell
  for a custom exercise. The phone's 320 px WebPs are 4.9 MB, too much for a
  watch, so `withWatch.js` makes 80 px PNGs of them with `sips` into the watch's
  asset catalog at prebuild (about 2 MB), as `exercise-<id>`, and skips any whose
  source has not changed (`plugins/exerciseArt.js`).
- **The crown turns a figure a step at a time, and shows the steps.** The box
  being turned is a small wheel: the figure, with the step before it faded above
  and the step after faded below, cut by the box's edge. The crown reports every
  fraction of a turn and not only its detents, so the figure used to run through
  41.37 and 41.62 on its way to 42; each value is now snapped to its step (half
  a kilogram or a pound, a rep, five seconds, fifty metres). An assisted or
  weighted set's unit reads `−kg` or `+kg`, as the phone's column does, and the
  exercise's list writes its sets the same way.
- **A rest that runs out says so** for a moment over the set page ("Rest
  complete", a tick and the next exercise), beside the tap on the wrist, and
  goes by itself.
- **The set page's last row is ‹ ✓ ›.** The arrows step to the previous and next
  set in the order the workout is done (a superset's rounds included), and the
  tick completes the set on screen; on a completed set it is an outline that
  takes it back. A row of three keeps every button big enough for a wet thumb.
- **A workout started on the watch announces itself on the phone**: the phone
  posts "Workout started on your watch" when the start reaches it, and a tap opens
  the logger. With the app in front the bar over every tab says the same, so the
  banner is not shown there. iOS refuses to start a Live Activity from the
  background, where a watch start lands, so the phone asks again each time the
  app comes forward (`effects.ts`).

**The phone is the record, and the watch is a remote for it.** The running
workout stays the MMKV document the logger edits (see "A workout lives on the
phone until it is finished"), as it does for the Live Activity's buttons. The
phone sends the watch a copy of it (`WatchState`: each set's figures as the
logger would offer them, the rest, the routines, the words), and the watch sends
back commands (`WatchCommand`: start, complete, undo, add a set, move or skip the
rest, finish, discard), which `applyWatchCommand` turns into the logger's own
actions. So a set completed on the wrist is saved exactly as one completed on
the phone, PREVIOUS column, records and all. A second copy of the workout living
on the watch would have needed merging, and every rule in "The set pad" written
twice in two languages.

- **Commands are numbered, and sent as one list.** Each press gets a `seq` that
  rises with every press and across relaunches (it starts from the clock), and
  the watch always sends every command the phone has not confirmed, in order,
  never one at a time. The phone applies a list in that order from where the
  workout got to (`watch.appliedSeq`) and says so in its next state, and the
  watch drops what that covers. Sent singly over two paths of different speed,
  a finish overtook the three sets before it and the phone discarded a workout
  it thought was empty; a command the phone took from its inbox and lost before
  applying was never sent again. Now anything not confirmed goes again with the
  next list. Meanwhile the watch draws the phone's copy with its unconfirmed
  presses laid over it (`WatchStore.project`), so a tap shows at once and holds
  while the phone is out of reach. A command for a workout that has ended is
  dropped, so a late one cannot bring it back.
- **A workout started on the watch is named by the watch**: its id, its
  exercises' keys and its sets' ids, which `ExercisePlan.key` and `SetPlan.id`
  carry into the document. The commands that follow name those same sets before
  the phone has ever heard of them. A start that arrives while another workout
  runs on the phone is dropped, and the watch follows the phone's workout.
- **Two paths each way, and the same one for both directions.** The application
  context, which the system keeps, newest replacing the last, and hands over
  whenever the other app next runs; and a message beside it while the other side
  is reachable, which arrives at once and wakes the phone app in the background
  if it has to. The phone sends its state that way and the watch its list of
  commands. The phone keeps whatever arrives in an inbox in its own defaults
  (the newest command list only, since it holds everything an older one did),
  and JS drains it on launch, on returning to the foreground and on the module's
  event. The session is activated by an app delegate subscriber, not by the
  module, so a list that launched the app before any JS ran is kept.
- **Traces are sent until the phone says it has them** (`heard` in the state):
  by message when the phone is reachable, by `transferUserInfo` otherwise. That
  queue runs at background priority: on a simulator a trace sent only that way
  had not arrived two minutes after the save.
- **`isWatchAppInstalled` lags.** It stays false for a while after the Watch app
  installs the watch app, and for good on a simulator where the watch app was
  installed directly, and the phone published nothing to a watch that was
  plainly running. The phone counts the app installed once it has heard from it.
- **The phone tells the watch how each workout ended** (`recordEndedWorkout`,
  the last ten, in MMKV), and when: the end it was saved with, which the finish
  screen can have moved back hours, not the moment of saving. A workout gone
  from the phone could have been saved or thrown away, and the watch saves or
  discards its session accordingly, unless the phone already has a trace for
  it: then another watch recorded the workout (the wearer changed watches part
  way), and saving here too made a second Health copy and sent an empty trace
  that replaced the real one. The finish screen and `discardWorkout` are
  the only two ways a workout leaves the phone, and both record it. Signing out
  tells the watch too (`WatchSignOut`, at the root): it stops showing the
  account's routines and throws away a recording in progress.

**Finishing on the watch saves on the phone**, without the finish screen: the
sets that were completed, the name the workout has, no question about the
routine (it is kept as it was, which is the screen's own default). A watch has no
room for "complete unfinished sets?", and a set that was not completed on the
wrist was not lifted. With nothing done the only answer offered is to discard.
The phone saves through the same `useWorkoutSave` as the screen, outbox included,
and if the logger is open it closes.

**The watch records the workout, and the phone writes no Health copy of its
own.** The watch runs an `HKWorkoutSession` (traditional strength training,
indoor) for every workout it is part of, which keeps the app on the wrist between
sets, reads the heart rate at workout rate, measures the energy rather than
estimating it, and saves an `HKWorkout` at the end that closes the rings. The
first time it records a workout it says so (the `recording` command, which sets
`watch.recorded`), and `syncWorkoutToHealth` then leaves Health alone: two copies
of one hour would put its energy in the budget twice. The session carries
`RiceCalWorkoutId` in its metadata from the moment the workout's id is known,
not only at the end, because a session the system ends by itself is saved with
whatever it carries, and one saved without the key was read back on Today as a
second, unnamed "Strength". An edit of a watch-recorded workout keeps the energy
the watch measured (`watch.kcal`) instead of replacing it with an estimate.

- A workout started on the phone asks HealthKit to launch the watch app for it
  (`startWatchApp`), once, within two minutes of the start, and the watch
  receives it in `handle(_ workoutConfiguration:)`. Opening the watch app on a
  workout already running starts recording too.
- **A session HealthKit kept** (the app killed or relaunched mid-workout) comes
  back through `recoverActiveWorkoutSession` and is adopted only if it belongs.
  One whose workout the phone says ended is saved or discarded as it says; one
  with no workout running and nothing on its way to the phone is discarded,
  rather than left draining the battery; and one that began well before the
  running workout is discarded rather than taken over. Adopted, a session left
  from earlier put half an hour of another workout's pulse at the head of a
  two-minute one. Nothing starts a new session while recovery is still being
  asked about, since HealthKit allows one and the second start lost the first.
- **A recovered session is given its data source again.** HealthKit hands back
  the session and its builder but not the builder's live data source, and
  Apple's own recovery code sets it again. Without it no reading arrived for
  the rest of the workout: the heart rate vanished halfway through whenever
  watchOS relaunched the app mid-session, from the wrist and from the phone's
  logger, and the energy stopped counting. The simulator never showed it,
  since its made-up pulse does not come through the builder.
- **A session HealthKit ends under the app is saved as far as it got.**
  Another workout app taking the sensor ends the session without this app's
  say; held on to as if nothing had happened, it read as recording and
  measured nothing. Now the watch finishes it there and then, as a finish
  would: its Health copy up to that moment, and the trace to the phone. It is
  not started again for that workout (`closedEarly`): a second session would
  be a second Health workout over the same hour, and its trace would replace
  the first. Thrown away instead, nobody saved the workout to Health at all,
  since the phone, told the watch was recording, writes no copy of its own. A
  `didFailWithError` alone is only logged; it is the `.ended` state that says
  the session is over.
- **The reading on the wrist goes once it is fifteen seconds old**, as the
  phone's does, on a clock of its own (`liveHeartRate`), so a sensor that
  falls silent does not leave its last figure looking live.
- **Health access is asked for through the phone.** A watch app that is not
  independent of its iPhone app can have its request shown on the iPhone, and
  iOS then asks the phone app's delegate to hand it on
  (`applicationShouldRequestHealthAuthorization`, answered with
  `handleAuthorizationForExtension`). Expo's delegate does not forward that call,
  so `withWatch.js` writes it into the generated `AppDelegate`. Without it the
  request came back refused with no sheet shown. A refusal is not an error: the
  workout is logged as ever, with no heart rate.

**Heart rate, end to end.**

- Live: while the phone is reachable the watch sends its latest reading every
  five seconds, and the logger shows it beside the clock (`useWatchPulse`), for
  as long as readings keep coming. The same message carries the active energy
  the session has measured so far (`kcal`, a running total), which the logger
  shows as the workout's burn (`useWatchEnergy`). Either can be missing: energy
  is measured with heart rate refused, and a heart rate is only resent while it
  is under fifteen seconds old, so a loose strap does not keep looking live.
  It is a glance and is not kept. Its heart (`LiveHeart`) beats at the figure
  beside it, a double thump with a ring spreading behind, so the number reads
  as live rather than typed in. A phase advanced each frame on the UI thread
  drives it rather than a repeating timing, so a new reading changes the tempo
  without restarting a beat midway.
  It holds still under Reduce Motion and pauses while another screen covers the
  logger.
- At the end the watch sends a trace (`HeartTrace`): one figure every five
  seconds from the start, the mean of the readings inside each step, null where
  there were none (off the wrist, the sensor between readings). It reads Health's
  own record of the window, which survives the app being relaunched, and falls
  back to what it saw live. It is sent even with no reading in it at all (heart
  rate not allowed, a loose strap): the row is how the phone knows the watch
  recorded the workout, and carries its Health copy and its energy.
- `workout_heart_rates` keeps one row per workout, beside it rather than inside
  `save_workout`, because the trace usually reaches the phone after the save and
  an edit rewrites the workout whole. `save_workout_heart_rate` works out the
  average, maximum and minimum itself (null with no readings), sets the
  workout's `health_workout_id` to the watch's copy when it had none, and its
  `kcal` to the energy the watch measured, which is what Health holds and so what
  reaches the budget. Clients can read the table and write it only through the
  function. Once a workout has a trace, `save_workout` keeps those two as they
  are: a save retried after the trace landed, or an older build editing the
  workout, would otherwise put the phone's estimate and no Health copy back.
- **A trace waits for its workout** (`useHeartRateOutbox`). The function answers
  `missing` rather than failing while the workout has not been saved, which is
  common: a workout finished on the watch sends the finish and the trace
  together, and a phone with no signal holds the workout in its outbox. The trace
  is asked about again every half minute while it waits, and on reconnecting and
  every foreground, for up to a week.
- The workout page draws it with the activity page's heart card
  (`features/activity/HeartRateCard.tsx`): average and maximum, the line
  (`PulseLine`, broken where the watch read nothing), and the four zones, worked
  out on the phone from the trace with the same bands and the same age as a
  health-store session's (`hrZonesFromSamples`).

**The watch has no words of its own** beyond English. The phone sends its
labels in the user's language with every state, as it sends the Live Activity
its button names (`watchLabels` in `WatchSync.tsx`, the strings under
`workouts.watch` and existing ones), and the watch falls back to its own English
(`Labels.swift`) for any it has not been sent.

**Left out, for now:** starting an empty workout or adding an exercise on the
watch (picking from a library of 278 is a phone job), changing a set's kind or RPE,
complications, and a watch app that works with no iPhone app at all
(`WKRunsIndependentlyOfCompanionApp` is false: it needs the phone's account and
routines). Once a workout has started, the phone can be in a locker: presses
queue and arrive when it is back.

**The simulator.** The watchOS simulator measures no heart rate at all, and the
active energy it records for a strength session is always 0 (no motion; only
resting energy comes through), so a simulator build feeds the session a made-up
pulse and a steady burn of about 5 kcal a minute (`simulatePulse` in
`WorkoutRecorder.swift`, compiled out of device builds). Everything after the
sensor (the reading on the wrist, the logger and its burn, the trace, the
chart) can then be tried there. "Driving the Apple Watch app" in `AGENTS.md`
has the rest.

**Releasing it.** Additive: one migration (`20261016130531_workout_heart_rates.sql`)
adds the table and the function, and `save_workout` now keeps a watch-recorded
workout's energy and Health copy, which no older binary has a way to make. An
older binary never sends a trace. One thing it can still do: edited on a second
phone running 1.0, a watch-recorded workout gets a phone Health copy of its own
beside the watch's, because that build knows nothing of the watch. The watch app is
embedded in the phone app's binary, so the two always arrive together, and both
sides read every field of the other's messages as optional. Before the first EAS
build with it, the watch app's bundle id (`<app id>.watchkitapp`) needs creating
in the developer portal with the HealthKit capability: `app.config.ts` declares
the target to EAS beside the widget extension, but the identifier itself is a
portal step. A workout started from the watch is counted as `Workout Started`
with source `routine`, which is what it is; nothing else new is sent to
analytics.

### The rest timer and reminders

The rest is an end time in the document. `useWorkoutEffects` books a local
notification for that moment, because a suspended app cannot post one when the
time comes, and with the app open fires a haptic and clears the rest instead.
Adjusting or skipping rebooks or cancels it.

**With the logger in front, a rest that runs out shows "Rest complete"** for a
moment (`RestComplete.tsx`): a tick, the words and the exercise next, over the
sets, closing by itself after a second and a half with a hairline that runs
down to say so. It takes no touches, so a thumb already on its way to the next
tick lands on the set. `useWorkoutEffects` announces it at the haptic, so it
appears exactly when the buzz does: not for a rest that ended in the background,
and not with another screen over the logger.

**On Android the rest notice needs two things iOS does by itself.** The sound
belongs to the channel rather than to the notification, so "Rest is over" has a
channel of its own (`workout-rest`, high importance, the default sound); on the
reminders channel, silent by design, it came with no sound and no banner. And
an alarm is inexact unless the app may set exact ones, which lets Android
deliver it up to three quarters of the wait late: 68 seconds after a 90 second
rest, measured. `SCHEDULE_EXACT_ALARM` is declared so expo-notifications books
it exactly wherever that is allowed. Android 12 and 13 allow it by default;
from 14 a new install is refused until the user turns on "Alarms & reminders"
for the app, and nothing in the app asks for that yet.

**Both workout notices have fixed identifiers** (`WORKOUT_NOTICE`), so booking
one replaces it. With random ids held in a ref, every relaunch mid-workout
booked another "still training?" that finishing never cancelled, and it fired
hours later for a workout already saved. Cancelling also clears a delivered
one from Notification Center, and a tapped notice opens the logger only if a
workout is still running. It goes back to a logger that is already open
anywhere in the stack (`dismissTo`) rather than pushing a second one over the
library or an exercise's page, and pushes one only when none is mounted:
`dismissTo` replaces the current screen when its route is not in the stack.

A booking waits on the permission check before it is made, so each kind keeps
a generation number: a cancel that lands in that wait (a rest skipped the
moment it started) wins, where it used to be overtaken by the booking. Reminder
rewrites run one at a time, because two that overlapped each read the booked
list before the other had booked and left Monday booked twice; and the tabs'
unmount, which is signing out, cancels them, since they came from that
account's settings.

Workout reminders are days of the week and a time, in `user_settings`
(`workout_reminder_days`, `workout_reminder_at`), because they follow the
account; `useReminderSync` books them with the meal reminders, as weekly
repeats. Rebooking the reminders cancels only the reminder kinds, never a rest
or "still training?" notice: it used to cancel everything, so turning on the
water reminder mid-workout took the rest timer's notice with it. The default
rest is `workout_rest_s`. Keeping the screen awake while training is per phone,
with Health, and so is the finish sound.

**A saved workout dings** (`playFinishSound`), on the finish screen's save and
on a finish from the watch, queued saves included. It is on by default and a
switch in workout settings (`finishSound` in the phone's prefs). It plays only
with the app in front, follows the silent switch, and mixes with whatever is
playing rather than pausing or ducking a gym playlist. The sound is synthesized
by `apps/mobile/scripts/sounds/workout-done.py` rather than taken from a
library, so the app owns it outright: a single C6 with a soft attack, chosen
over a glass bell, a hand bell, a singing bowl, a marimba and a two-note chime
as the gentlest that still carries on a phone speaker. `expo-audio` is in the
plugins with the microphone, Android's `RECORD_AUDIO` and background playback
all off, since its defaults would add all three for a sound effect.

Both rests, the default and an exercise's own, are picked on two wheels
(`RestSheet`): minutes up to ten, the most `workout_rest_s` accepts, and seconds
in fives; at ten minutes the seconds wheel offers only 00. 0:00 is no timer. An
exercise on the default has `restS` null, and Done without moving the wheels
keeps it null, so a later change to the default still reaches it. "Use default"
appears only once it has a rest of its own.

### The logger is a card, not a modal

`app/workout/active` is a stack card that slides up (`slide_from_bottom`), not a
`fullScreenModal`. As a modal, every screen it pushed (the library, an
exercise's page, the finish screen) opened *under* it, so the logger had to be
dismissed to see what had been opened. Its chevron goes back like any card.

`ActionSheet` runs the chosen action in the sheet's `onDismiss`, not on the tap:
most actions open another sheet or push a screen, and starting either while the
native sheet is still leaving is how iOS ends up presenting nothing.

**A question is a dialog; a menu is a sheet.** The questions the workout flow
asks (unfinished sets, update the routine, "Still training?", nothing to save,
discard, start over a running workout) are `Dialog`s (`ui/Dialog.tsx`): centred,
answers stacked as full-width buttons in reach of either thumb, Cancel last. At
the foot of a bottom sheet the answers sat at the far edge and read as a menu.
Deleting a workout, a routine or an exercise, removing an exercise from the
logger, discarding a queued workout and "Leave without saving?" are dialogs too.
Lists of things to do to an item (an exercise's menu, a set's type) are
`ActionSheet`s, and like every other modal the workout screens open (the rest
timer, reordering, the start and end times, the library's filters, the reminder
time, a routine's name) they float in the middle of the screen as a card:
`Sheet` with `placement="center"`, which keeps a sheet's keyboard, number pad,
toast and Android back handling and drops the drag handle for a tap on the
scrim.
A `Dialog` answer runs once the modal has gone, for the same reason as
`ActionSheet`'s, except one marked `waits`: a delete runs while the dialog stays
open with a spinner, and a failure keeps it open, since closing would say the
thing happened.

### The set pad

A set's fields use the app's own number pad with two big keys beside the
digits, each two rows tall: **✓ Set**, which ticks the set the field belongs to
with what its empty fields offer and moves to the next set, and **Next**, which
walks the workout as a set is written on paper: weight, then reps, then the next
set's weight, then the next exercise (`fieldOrder.tsx`). The order comes from
the document rather than from what is mounted, so a set added mid-edit slots in.
A superset is walked a round at a time, A1, B1, A2, B2, as it is lifted and as
the lock screen's tick already went; walked card by card, ✓ Set after A1 went
to A2.
On the last field Next reads Done. The header names the exercise over the set
and unit, because the field is often under the pad, with ⌄ to put the pad away.
Every other numeric field keeps the plain pad.

**It had more keys, and they were cut.** A row of quick-add keys (−2.5 to +20 kg,
+0:15 to +5:00), Clear, and up and down arrows made a pad of twenty keys that
was slower to read than typing the number. A field opens with its whole value
selected instead, so the first digit replaces it and backspace clears it.

**An empty field offers a figure, and ticking it takes that figure**
(`setHints`). Per column, the figure is the first of these that exists:
- one changed today in a set above it (typing 105 into the first set offers 105
  to every set under it);
- last time's figure for this set;
- whatever the row above shows, so a third set is not blank under two that read
  60 × 10.

A figure that only repeats last time's, typed or taken by a tick, is not a
change: otherwise ticking a 100 × 10 first set offered 10 reps to a second set
that last time was 100 × 5. A set put back to last time's figure ends the
change above it. Warm-ups only hand down to warm-ups, and "last time's set" is
paired by kind (`matchPrevious`), warm-ups with warm-ups and working sets with
working sets: by position, last week's two warm-ups fed this week's first two
working sets 40 × 10 on a 100 kg day. The PREVIOUS column reads the same
pairing. A set added with Add set is empty and offered a figure like any other,
rather than copying the row above as typed values, which hid last time's
100 × 5 under a third set of 100 × 10. Finishing
counts these too: a set that shows numbers and was never ticked is asked about
("Complete unfinished sets" ticks it with what it shows, "Discard unfinished
sets" saves without it) rather than left out, which is what happened while only
typed numbers counted. The copy says "complete", as Strong and Hevy do; "tick" read oddly.

**A workout that left its routine asks about the routine on Save**, as Strong
asks about templates and Hevy about routines (`routineUpdate.ts`). Two kinds of
change are told apart. The layout is exercises added, removed, swapped or
moved, sets added or removed, and a set's kind, a rest or a superset; a set left
unfinished is still in the logger, so running out of steam on the last set is
not removing it. The numbers are a finished set that differs from a number the
routine itself holds; a field the routine leaves blank means "last time", so
filling it in is not a change, or a routine kept blank on purpose would ask
after every workout. Exercise notes are not compared, since a note typed
mid-workout is usually about that day. Only the answers that change something
are offered: with both kinds, Strong's four ("Update routine and values",
"Update routine", "Update values only", "Keep original routine"), otherwise
one update and Keep. "Update routine" keeps the routine's numbers on the sets
it already had and leaves new sets blank, which the logger then fills from
last time, which is today. An update that deletes something is drawn red. The
routine is saved after the workout, without holding it up, and a failure is a
toast. Cancel on the dialog is "not yet". Built-in templates started directly are
not linked to a routine, so they are not asked about; "Save as routine" on the
saved workout is the way to keep one changed.

**Exercises reorder by dragging** in a card of short rows, opened from an
exercise's menu or by long-pressing its name. Cards are too tall to drag past
one another without the drag turning into a scroll, which is why Hevy and
Strong collapse them too. The rows are a fixed height so the arithmetic of
where each lands runs on the UI thread, and the order is applied once, on
Done. **A set swipes left to delete.** `SwipeRow`'s tap recogniser only runs
while a row is open or has its own tap, because over a row of fields and
buttons it took their touches. A short swipe uncovers Delete as before; one
carried past 55% of the row, and never less than the button and 64 points more
(`fullSwipe`), deletes without the second tap, with a
tick under the thumb where it commits. The red follows the finger across, the
row slides out and then folds its height away before the set leaves the
document, so the rows under it close up rather than jump. There is no Undo:
a set is a few figures typed again in seconds. Today's meals keep the two
steps, since a meal deleted by accident is not.

**RPE is in the set's menu, not a column.** Most sets are never rated, and a
column would take width from the weight and reps on every one. Tapping the set
number offers 6 to 10, each named by the reps left in the tank ("8, 2 reps
left"), which is the question people actually answer; a rated set shows `@8`
under its number, and the saved workout, the share text and the export carry it.
It is offered only for sets counted in reps (a run has no reps left) and never
in the routine editor: a routine is a plan, and a plan carries no RPE, so
starting a routine or repeating a workout never arrives already rated. Editing
a saved workout puts each set's RPE back by position (`edit/[id].tsx`).

Cards and rows are memoised, and their handlers are one stable object keyed by
exercise, so ticking a set re-renders that exercise's card and nothing else.
The live workout, the outbox and the workout preferences all sit on
`createJsonStore` (`lib/jsonStore.ts`). It hands back the same object until the
key is written again, which is what lets a memoised card see that nothing
changed: parsing the stored string on every read gave React a new tree each
time. Every write goes through it, so a cached key is never read back from
MMKV, which React asks for several times a render. On a full disk MMKV throws
from `set`, and the throw reaches the caller, so a workout never looks saved when
it is not. A store made with `bestEffort` (the Locations preferences, written from
the offer's timer and after a meal is saved) keeps the value in that cache for
the run instead; the disk keeps the old value for the next launch.

### Saving, and the charts

**The save screen is the session's summary before it is a form**: "Workout
complete" with the running total, the duration, volume and sets, one line per
exercise that set a record (judged by `records.ts` against the bests from
before the workout, so it is the same trophy the logger showed), then the name,
note and times, and each exercise with its best set. No explanatory captions:
anything a screen needed a sentence to explain has been made to explain
itself or cut.

**A weight range with no reading in it still shows the weight.** Weighing every
few weeks is normal, and "No weigh-ins in this range" over a reading from last
month read as lost data. The panel draws from the newest reading instead
(`useWeighIns`): the line held flat from `weight_before`, the goal sentence
from that weight, and "Latest 72.4 kg on 12 October" where the range's peak
would be. The empty card is only for an account with no weigh-in at all.

**The charts can be read off, not only looked at.** `TrendLine` takes a
`formatValue`, which adds a few rules at round values with their figures in a
gutter of their own, and a tap or a sideways drag that names the reading under
the finger (a tap on it again puts it away; new data resets it). The rules are
rounded in the unit the chart is read in (`unitFactor`: 80 and 85 kg are not
round pounds), never closer than a label is tall, and never two that read the
same once formatted, which a flat week of 80.0 and 80.1 kg otherwise drew as
three "80 kg" stacked on each other. A point can carry a `title` for the
readout where its axis label is short or blank, as every other month is on the
year's weight chart. Dates are thinned to as many as fit, because twenty
sessions side by side were twenty clipped stubs: `spreadLabels` in
`features/shared/axis.ts` picks an even step from the newest back, prefers one
that lands on the oldest too, and checks the gaps where the end labels land
after being pulled inside the axis, since a step judged at the centres let the
dates at either end sit on their neighbours. `AxisLabels` draws the row for
`TrendLine`, which every chart in the app now is: Trends, reviews and the
workout progress page, whose bars it replaced. On that page the headline is
the current period and a tap or a drag names any other; the scale counts in a
unit the reader uses (minutes or hours, kilograms or pounds), and a count is
ruled in whole steps (`wholeTicks`) so no rule reads "2.5 workouts". A review
card passes `interactive={false}`, so a tap still shares it.

### Against Hevy and Strong

The feature list was taken from both apps and checked off against them before
release. In: empty, routine, template and repeat starts; the PREVIOUS column;
warm-up, drop and failure sets; RPE; supersets; per-exercise rest with ±15 s and
skip; warm-up sets; live records; rep records and charts
per exercise; muscle split; weekly bars and week streak; trained days on Today's
month calendar; the Live
Activity with its buttons; Apple Health; late finishes;
reminders; custom exercises; kg and lb; keeping the screen on; sharing a workout;
CSV export; importing a Strong or Hevy history; and an Apple Watch app that logs
sets, runs the rest and records the heart rate.

Left out on purpose:
- **Logging a past workout from nothing.** It was built and taken out: a
  forgotten session is a workout started and finished with its times moved on
  the finish screen, or a saved one edited, and a second blank form for it was
  one more button on the tab.
- **Routine folders.** The built-in templates are already grouped, and a user's
  own routines are a handful; folders are a screen of management for a list
  that fits on one.
- **Body measurements.** Weight is already logged on Today; tape measurements
  belong there, not in a training log.
- **A plate calculator.** It was built and taken out: loading a bar is
  arithmetic people do at the rack without opening a sheet, and it put a key on
  the number pad of every barbell's weight that nobody pressed.
- **Sports.** A game has no sets, reps or weights, so logging one here was a
  timer with a picture; the health store already has it from a watch, and it
  reaches the budget from there.

**Sharing is text, exporting is a file.** A workout shares as plain lines
(`shareText.ts`), name, then date, duration and volume, then each set with its
badge and RPE, because every app it can be pasted into reads text. The export
(`exportCsv.ts`) has one row a set in columns modelled on Strong's, with
exercise and workout notes, weight always in kilograms and the date in the
phone's wall time: an ISO stamp in UTC is not a date Sheets or Numbers
recognises, and it files a workout near midnight on the wrong day.
`fetchWorkoutExport` pages until a page comes back empty, never until a short
one, because the server's row cap can sit below the page size, and it adds the
workouts still in the outbox, which the history already shows. The file starts
with a byte order mark so Excel reads Thai or Chinese names as text rather than
in the system code page. iOS hands the file to the share sheet. React Native's
`Share` carries only text on Android, and a year of sets as text outgrew the
intent's size limit, so Android asks for a folder (`Directory.pickDirectoryAsync`)
and writes the file there.

### Importing from Strong and Hevy

Settings has a row for each app, Import from Strong and Import from Hevy, each
with that app's own icon (from Brandfetch, committed under
`assets/brands/apps/`, `features/workouts/import/apps.ts`). Tapping one opens
the file picker straight away (`import/pick.ts`), and the import screen opens
on the file already read, at its preview: a screen whose only content was a
button to open the picker was one tap too many. A file that cannot be read says
why in a toast and stays on settings. The file decides the format, so the other
app's export picked by mistake imports all the same. See what is in it,
import. Imported workouts are never posted to the
feed. `features/workouts/import/` is pure and tested from
strings; `data/workout-import.ts` does the saving.

```
csv.ts     a real CSV reader: quotes, commas and line breaks in notes, BOM, ';'
parse.ts   both formats into workouts, numbers still in the file's units
names.ts   every built-in Strong and Hevy name, and the catalogue entry it is
match.ts   a name to a catalogue entry, or null for a custom exercise
build.ts   the documents save_workout takes, plus the custom exercises to make
```

**The two formats.** Strong writes `Date, Workout Name, Duration, Exercise Name,
Set Order, Weight, Reps, Distance, Seconds, Notes, Workout Notes, RPE`, one row
a set. Set Order is the set's number, `W`, `D` or `F` for a warm-up, drop or
failure set, or `Rest Timer` for the rest Strong timed after it; those rows are
not sets, and the rest most used becomes the exercise's own rest. Duration is
the whole workout's ("1h 5m") on every row. Hevy writes `title, start_time,
end_time, description, exercise_title, superset_id, exercise_notes, set_index,
set_type, weight_kg, reps, distance_km, duration_seconds, rpe`, with
`weight_lbs` and `distance_miles` for an account in pounds, a date like
"14 Oct 2026, 17:14" in whatever language the app is set to, and supersets
numbered. Hevy's date follows its language, so day-first, month-first with AM
or PM, and year-first ("2026年10月14日") are all read, with month names in the
Latin-script languages, Russian, Polish and Turkish; a file whose dates cannot
be read says so rather than importing nothing in silence.

- **Strong does not say its units.** Its Weight and Distance are in whatever the
  app was set to, so the preview asks, defaulting to the account's own. Hevy
  names the unit in the column.
- **Both write wall-clock time with no zone**, so a workout is filed at the time
  and on the day the file says, in the phone's zone. Hevy's own import of a
  Strong file reads Strong's times as UTC: a Hevy export of a history that came
  from Strong is shifted by the phone's offset, and is imported as Hevy wrote it.
- **Importing twice adds nothing.** An imported workout's id is a hash of the
  account and the workout's start and name in the file. The account is in it
  because `workouts.id` is unique across all accounts: from the file alone,
  two people's Hevy "Morning Workout" started in the same minute shared an id,
  and the second save was refused as another account's on every retry. A
  workout already in the history is skipped rather than written over, so an
  edit made since survives a second import. Already there means that id
  (looked up exactly, wherever the workout now sits), any workout starting
  within a minute of it, or one with the same name and set count starting a
  whole time-zone offset away, up to 14 hours. The last is for someone who
  moved from Strong to Hevy and imports both files: Hevy's copies of the
  Strong workouts are shifted by their offset (above), and without it every
  one came in twice. Each logged workout stands for one file workout at most,
  nearest first, so a run already logged cannot hide a second run that day.
- **A lost connection stops it; trying again resumes.** Each save has the
  app's 15-second timeout. A failure a retry can fix (no signal, a timeout,
  the app sent to the background) stops the run instead of marking every
  remaining workout failed, the screen keeps what landed, and Try again
  carries on, since what was saved is skipped. Only a workout the server
  refuses for what it holds counts as not saved. The screen cannot be left
  while saving (`usePreventRemove`, which also holds Android's back button).
- **Each block stays an exercise.** Rows of one exercise are consecutive, so
  bench, squat, then bench again imports as three exercises in that order;
  within a superset the alternating rows are grouped by name.
- **Not written to Apple Health.** The app that logged them already did.

**Names are looked up, never guessed.** `names.ts` lists all 253 names Strong
ships (published in Fitnotes2Hevy's `strong_exercises.txt`) and all 430 Hevy
titles (the Hevy block of LiftShift's exercise dataset), each with the
catalogue id it is, or null. Every mapping was checked against openGym's
importer, which wins where the sources disagree: Strong's plain "Cable
Kickback" is the triceps movement. The tables are per app because the apps
disagree: Strong's plain "Hack Squat" and "Chest Fly" are the machines (Hevy's
own Strong importer files them so), Hevy's plain "Hack Squat" is the barbell
lift; Hevy's plain "Walking Lunge" is bodyweight, beside its own dumbbell one.
A name mapped to null is a movement the catalogue does not have (a suspension,
single-leg, assisted or kettlebell variant) or one that does not say which
lift it is (Strong's plain "Triceps Extension", beside its own dumbbell one),
listed so nothing looser can file it under another lift. A name in neither
table matches only a catalogue name or alias with its words reordered
("Barbell Bench Press"), and only an alias that belongs to one entry and is a
name rather than a search tag ("olympic" and "recovery" find exercises in the
library but name none); anything else becomes the person's own custom
exercise, with equipment read from its brackets and its tracking from all of
its sets across the file. openGym and LiftShift are AGPL, so they
were read for facts about the formats and names; none of their code is in here.

**A saved exercise carries its own tracking**, so the file's numbers decide it
where the catalogue's would lose one: a sit-up done holding a plate imports as
a weighted sit-up, and a plank logged as reps keeps its reps. A number past the
database's limits (a 2,000 kg set) is a broken cell and is dropped and counted,
not kept as a record nobody can beat.

To map a new name, add it to the app's table in `names.ts`; `import.test.ts`
fails if it points at an id that does not exist.

### Releasing it

Codex's image allowance, which draws the exercises, is its own daily cap,
apart from the general usage the Codex app shows; when it runs out the drawing
fails with `usage_limit_reached` and a `resets_at` in
`$TMPDIR/generate-image.codex.*/run.jsonl.err`.

**Imports make big histories.** A five-year Strong export is around 20,000 to
25,000 sets, a few megabytes in `workout_sets` with its indexes, so a hundred
such imports is a real share of the free plan's 500 MB, past which the whole
database goes read-only (see the workbench notes in `AGENTS.md`). Watch
`pg_database_size` after launch. Speed holds up: against a synthetic 1,500
workouts and 36,000 sets (about 9 MB with indexes), a page of the history list
takes 70 ms locally (160 ms 1,400 workouts in), the import's overlap read 17 ms,
and opening a workout about 60 ms, all of it the sets' record flags.

Records are what cost, because a filter on one workout cannot reach inside the
running best, so every read that asks for them scores the whole history. Each
read asks only where it must. `workout_history(offset, limit)` picks its page
without them and counts records for that page's workouts alone; paged straight
off `workout_summaries`, every page scored everything, 300 to 450 ms, and a
save refetched every loaded page. A workout's header leaves the count out
(selected by `id = any(…)`, since on `id = x` the planner kept the scoring for a
column nobody asked for) and counts the flagged sets it already has. Today's
rows leave it out too and take under a millisecond, and a save scores records
only when it is about to post. If pages slow down past that, store each
workout's record count at save rather than narrowing the view, and rescore the
later workouts of the same exercises whenever an earlier one is saved, which an
import always is.

**The body weight load** (`20261019113048_workout_body_weight_load.sql`)
replaces `workout_set_values` and `workout_set_details` in place, appending
`load_kg`, so nothing that reads them is dropped and no column an older app
reads moves. An older app reads the new volume like the new one does; its own
live total, before the save, still counts an assisted set as nothing and a
weighted one as the plate alone, and the saved workout then shows the bigger
figure. `db diff` wanted to drop and recreate both views, `workout_summaries`
and `workout_history`, whose grants it does not restate; the migration was cut
back to the two replaces, and diffing again reports nothing.

Additive end to end. One migration (`20261016025548_workouts.sql`) adds the
workout enums, tables, views and functions, three `user_settings` columns with
defaults, and workout posts: a `social_post_kind` enum, two nullable
`social_posts` columns plus `workout_records`, `profiles.auto_post_workouts`,
and a `p_kinds` argument on the post reads that defaults to food. An older
binary is never handed a workout post, and the profile's `post_count` still
counts meals only, since 1.0 draws it over a grid of meals; this app adds the
workouts its viewer can see. One thing it cannot hide: a like or comment on a
workout post notifies its author, and on 1.0 that row opens "unavailable".
Existing feed members get `auto_post_workouts` on with everyone else.
`db diff` left out the revokes that keep new functions from `PUBLIC` and
`anon`, and the client-table revokes, so the migration restates both at its
foot. The `social` function now reviews a workout post's name, not just its
caption, reading it from `social_post_details` because the author is not granted
`source_workout_id`; it ships with the merge like every function. Deploy the migrations
before the app, as always. The five analytics events are in the
canonical table under Analytics; sharing and exporting send none.

---

## Photos

**Images live in Cloudflare R2, behind the `photos` function.** Postgres used to
own this too: Supabase Storage let the client talk to the bucket and let eight
RLS policies over `storage.objects` decide whether it was allowed to. R2 has no
notion of a user, so that check is now `ownsKey` in `functions/_shared/r2.ts`:
one line of TypeScript where there were eight policies, and the only thing
standing between two users' diaries. Reads have one extension: a photo attached
to a recipe the caller can see may be signed for them. That lookup runs under the
caller's recipe RLS, and the owner encoded in the key has to be the recipe owner,
so private, pending, reported and blocked cooking grants nothing.

The client holds no credential. It asks for a signed URL and gets one that
expires. Uploads still go phone → R2 directly, so only the signature is a round
trip, and `data/photos.ts` batches the read signatures a screenful at a time
because a list of plates would otherwise be a list of cold starts. A meal or
avatar upload asks for its URL while the photo is still being encoded, since
the size the function checks is declared rather than signed: it declares the
kind's ceiling (`UPLOAD_MAX_BYTES`, mirroring `MAX_UPLOAD_BYTES`) and the app
checks the encoded size itself before the PUT. In turn a scan waited on the
encode and then on that round trip (238 ms median in production). A chat photo
still encodes first, because it may need a second, smaller encode to fit.

The signature is also the only part of a photograph that is ever fetched twice.
The bytes are cached on the device under the key rather than under the URL, so
`resolveStoredImage` asks expo-image where a picture already is before it asks
the server to name it. A launch into a familiar diary draws off the disk and
invokes the function not at all. An upload seeds that cache with what it just
sent, so the phone never downloads back a plate it photographed.

Social lists authorize photos for two nearby rows in each direction, counting
all columns as one row on a profile grid. Only that window asks for signatures,
and leaving the screen stops signing, but a picture that has drawn stays drawn:
unmounting it when its row left the window made every fling flash skeletons
over pictures already in memory. The feed and the profile grid fetch their next
page two viewports from the end so the rows after it can fill the same window.

Social bytes are cached in memory and on disk under the object's key and ETag,
so a profile seen yesterday costs one signing call and no downloads. The cache
is only a copy: a picture is drawn only behind a signature granted within the
last half hour, a refusal hides it, and nothing polls. Within that half hour a
revisit draws at once while a fresh signature re-checks access behind it.

A profile grid tile must not be `flex-1`. Inside a list cell of no fixed height
its flex basis of zero made Yoga settle some cells at 3 points tall, the list
averaged those into its spacer estimates, and a fling collapsed the content to
a third of its height: the screen went blank or jumped back to the header.

Diary and recipe images keep both disk bytes and decoded memory copies. Meal
photos appear without a fade, including cache hits whose query still holds a
signed URL. Keep `enforceEarlyResizing` off for cropped photos:
iOS fits that early thumbnail inside the box, then `cover` enlarges it again.
A 1024 × 256 photo decoded to 367 × 92 pixels before filling a square recipe
tile, blurring it. The native view's normal downscaling preserves enough pixels
for the crop instead.
Avatars upload with a 256-pixel longest edge, enough for the largest 64-point
avatar at four pixels per point. Meal uploads stay at 1024 pixels for the model
and the detail view.

**The cap is applied while decoding, never after.** `uploadImage` passes it as
`maxWidth` and `maxHeight` to `ImageManipulator.manipulate`, which downsamples
as it decodes on both platforms. The deprecated `manipulateAsync` cannot: it
decodes at full size and resizes the bitmap afterwards, and on Android Glide
then holds every pixel. Measured on the Pixel 10 emulator with a 200 megapixel
album photo, a meal upload went from 0.79 GB to 1.59 GB of memory the old way
and grew by 30 MB this way. A phone with less to spare kills the app at that
size, and a crash Android picks has nothing for the `catch` to see.

The profile photo still peaks near that figure on Android, and not because of
this code: `allowsEditing` runs expo-image-picker's crop screen inside the app,
and it builds the crop at the photo's full size before handing it over.

On 30 September 2026, the iPhone 18 Pro simulator was tested with 64 distinct
1024-pixel JPEGs (42 KB on average), local Supabase and MinIO. A local media proxy
added 200 ms before each response and delivered about 400 KB/s. Three runs of
14 controlled swipes measured each newly visible photo against its native display
event. Before these changes, 29 photos waited a median 669 ms and p95 734 ms.
After the first screen loaded, all 30 newly revealed photos in three verification
runs were ready before entering view, including the next-page boundary. This
measures scrolling on the simulator, not production latency. A first visit to
an unseen photo still needs authorization and a download.

Deleting an account is the one operation that goes at the folder rather than at
a key: `deleteUserObjects` lists `meals/<id>/`, `avatars/<id>/` and `chats/<id>/`
and empties all three. See [Deleting an account](#deleting-an-account) for why it lists rather
than reading the rows, and why it runs before anything is deleted in Postgres.

Two things the Supabase buckets used to enforce for free are worth knowing about.
The mime allowlist survives as a **signed header**, so an upload sending a
different content type fails R2's own signature check. The size ceiling
(`MAX_UPLOAD_BYTES`) is checked against the size the client declares when it asks
for the URL, which stops a photo that skipped the resize. Released apps ask for a
meal's URL while the photo is still encoding and declare the ceiling, so the
declared size is a bound and not a byte count.

**An account gets 120 upload URLs an hour**, all three kinds together. The photos
function takes one with `claim_photo_upload` before it signs, and answers 429
(`upload_limit`) past that. It is far above what a day of meals needs. A claim the database could not make lets
the upload through uncounted, as a scan's and a barcode's do: the cost of that is
a stored photo, against losing somebody's meal. `healthcheck` says whether an
upload could be signed and never returns the URL.

**A chat photo is held to its ceiling for real**, because it is the one upload
anyone can make as often as they can send a message. The ceilings live in
`functions/_shared/upload-limits.ts`, apart from the signer, so the jobs Worker
can import them: 1 MB for a chat photo, against 10 MB for a meal and 5 MB for
an avatar. The app sends a 1600-pixel JPEG at 0.7, a few hundred kilobytes,
and encodes again at 1080 pixels and 0.5 in the rare case that is still over;
past that it says the photo is too large and asks for no URL
(`uploadChatPhoto`). Three things stand behind the declared size:

- The signer reads the object's size back with the same HEAD that fetches its
  ETag, and never signs a chat photo over the line; it deletes it instead.
  Once the upload URL has lapsed the ETag is recorded on the message
  (`record_social_photo_etags`), so later signatures skip the HEAD, and the
  If-Match binds every read to the bytes that passed.
- The jobs Worker's `chat-photos` job lists `chats/` every hour and deletes any
  object over the line, whatever names it, and any object a day old that no
  message names (`group_chat_photos_in_use`, asked 200 keys at a time so a
  PostgREST row cap cannot cut the answer short, and anything but a list of
  keys fails the run rather than deleting): a send that never landed, a
  deleted message, a deleted group. No row owns a chat photo, so this is the
  only thing that deletes one's bytes; a deleted message stops being signed at
  once and its bytes go within the day.
- `chat` accepts `image/jpeg` only, and `group_messages_photo_key` takes only a
  key in the author's own `chats/` folder.

---

## Money: free and Pro

**Entitlement is the store's to decide and RevenueCat's to report.**
`subscriptions` is a read-only mirror with no client write grant at all, filled
by the `revenuecat` edge function. `data/purchases.ts` buys and restores but can
never grant. Every SDK in `lib/startup.ts` is gated on its key being real.

Three products on both stores and in RevenueCat: monthly, yearly, and a one-off
lifetime. The subscription products can carry free trials and lifetime does
not. Both full paywalls use the same select-then-purchase offer: the three plans
come first, one is selected, and one footer button buys that plan. The comparison
follows as supporting detail under its own title. The subscription assurance sits
under the plan heading in muted text. A compact RiceCal Pro wordmark, with Pro in
an inverse rounded-rectangle badge, replaces the logo-and-tagline hero on both.
The selected plan's price and terms sit in the sticky footer immediately above
the purchase button. Both finish with the same purchase button and Maybe later
action; the route only decides whether Maybe later enters the app or returns to
the previous screen. A sticky wordmark and close control remain at the top while
the comparison scrolls;
close performs the same route-specific action as Maybe later.

Trial copy follows the current store account's eligibility and the selected
product's free period: iOS uses RevenueCat's introductory offer and eligibility
result, and Android uses the free phase on the default subscription option Google
returned. Each plan is checked independently. Until the store returns a price
the card shows a dash and the footer shows no terms. An unreadable period does
not become a seven-day promise. The store's purchase sheet remains the final
authority on what that account will receive. The purchase receipt keeps the
period shown at checkout even if eligibility changes afterward. The trial
progress bar follows the purchased period's start and end dates rather than
today's offer duration.

**A plan with a trial shows what happens after the button, by date.** Under the
plans, `TrialTimeline` draws three steps for the selected plan: today everything
unlocks, a reminder lands three days before the trial ends (fewer on a trial
too short for that, none on a one-day trial), and on the last day the plan's
price is charged unless it was cancelled. Each step is headed by its date alone,
written as the Today title writes a day ("Tue 1 Dec"; a trial-day count in front
of it, "Day 4, 1 Dec", read as two answers to one question), computed from the store's period and the plan's store
price, so a plan without a trial for this account, or a store that has not
answered, shows no timeline at all. This is the pattern Blinkist made standard:
the charge people dispute is the one they did not see coming, and saying when it
lands is what makes starting the trial feel safe.

**Between the plans and the comparison, what other people thought.**
`PaywallSocialProof` (`src/features/paywall/SocialProof.tsx`) draws the store
rating and user count in kaya laurels, then real App Store reviews in an
edge-to-edge carousel, the card in front centred with a neighbour peeking in
on each side. It moves on every five seconds, unless the reader asked for less
motion, and loops without a rewind (the list is tripled and the reader kept in
the middle copy, as Money2Time's paywall does). It sits first in `ProDetails`,
so on iPhone Duo it opens the pane beside the plans. The figures and quotes
are in `reviews.ts`: the quotes stay in English in every language, since a
review is quoted as it was written, and the website and the App Studio's brand
panel show the same two figures, so the three change together. The laurel is
rasterised to `assets/paywall/laurel.png` and tinted, because the app has no SVG
renderer.

**The reminder is a promise, so the app keeps it.** `useTrialReminderSync`
(mounted with the tabs) books one local notification, `trial-reminder`, from the
store's receipt rather than from the purchase button: the trial's real end,
whether the store will renew it (`willRenew` on the store entitlement, which a
cancelled trial turns off and so unbooks the reminder), and the start for the
lead time. It books from the store alone. The `subscriptions` mirror cannot say
whether a trial was cancelled (the webhook keeps a cancelled trial at `trial`
until it runs out), so with no store answer nothing is booked or taken back.
It is checked again whenever the app comes to the front or a permission ask
ends in a yes. It is not cancelled on sign out the way the meal reminders are,
and an account only ever takes back the reminder it booked itself (the
booking carries its user id): it is about money leaving the phone's store
account, which signing out of RiceCal, or in as somebody else, does not stop.
The one gap left is a trial cancelled while its account is signed out, whose
reminder still fires. Bookings run one after another, so a launch that books
from the persisted receipt and unbooks from the fresh one a moment later
cannot leave the first schedule standing. The welcome screen after a trial
purchase asks for notification permission, the one place outside the reminder
settings that asks, because that is the moment the reminder was promised; it
asks on the Continue tap too if somebody leaves before the ask has come up.
Tapping the reminder opens **Me, RiceCal Pro**. Its copy is written when it is
booked, so it fires in the language the app was in that day.

**Somebody on a trial with notifications off is asked once per trial.**
`TrialReminderOffer`, a sheet on Today beside the Locations offer, catches
everybody the welcome screen did not: a trial started on an older version, on
another phone, before a reinstall, or somebody who tapped past the ask. It goes
up when the store says the trial will renew, the reminder's moment is still
ahead, notifications are off, and this account has not been asked about this
trial on this phone (`trialReminderOffered`, keyed by the trial's end day; the
welcome screen marks it too when it asks). It asks in the app first, because
iOS shows its own prompt once and a prompt with no reason in front of it is the
one people refuse; after a refusal the system never asks again, so the button
becomes **Open Settings**. It takes turns like the Locations offer: not while a
news card has the floor, not while the rating ask is booked or another sheet
holds the floor (`lib/floor.ts`), and only while Today is on top. The answer is
stored before the sheet is on screen, so a kill while it is up never brings it
back. Returning from Settings or the prompt books the reminder through
`useTrialReminderSync`.

**A screen that can charge somebody says what it charges, and links the two
documents.** Guideline 3.1.2: title, length, price, and functional links to the
terms of use and the privacy policy. `PurchaseTerms` renders Terms and Privacy in
one compact row, with Restore Purchase at the front on both paywalls.
There are two screens that can charge somebody: `paywall/intro` and
`paywall/index`. A third, the trial-ended screen at `paywall/ended`, once sold a
year with one tap and had no price, period or renewal anywhere on it at all. It
and the `paywall/reminder` sheet were never linked from anywhere and have been
deleted. `lib/legal.ts` holds the two addresses, and the same pair
is on **Me, Edit** for everybody who never reaches a paywall.

### What each tier gets

| | Free | Pro |
|---|---|---|
| photographed plate | 2 a day (3 for an account made before the free-scan experiment ended, except its `two` arm) | 100 a day, sold as unlimited |
| barcode, search, quick add, logging a saved recipe | yes | yes |
| a meal typed in words | no | yes |
| a meal corrected in words | no | yes |
| a recipe read out of a photograph | no | yes |
| a recipe imported from a cooking video | 5 a month | 200 a month, sold as unlimited |
| recipes kept (imported ones do not count) | 3 | unlimited |
| workout routines kept | 3 | unlimited |
| groups led at once (joining is never limited) | 2 | unlimited |
| group icons | 7 drawings | 34 drawings, or an uploaded picture |
| gold ring round your face | no | yes |
| avatar on Today, a profile and the chat | guy or girl, and the first row of each wardrobe slot (4 tiles) | the whole wardrobe |
| trends | 7 days | 7d / 30d / a year |
| workout progress chart | 3 months | a year, all time |
| reviews | the newest week | every week and month |
| meal photographs kept | 30 days, or 60 past a lapsed subscription, with a warning a few days before | for good |
| home screen widgets | calories and water | all of them |
| budget, health sync, reminders, the whole catalogue | yes | yes |

Six of those numbers live in `packages/shared` for the copy to interpolate,
and all six are enforced in Postgres: `free_daily_scans()` (through
`free_daily_scans_for(user)`, which keeps three for the older accounts the
experiment below describes),
`free_recipe_limit()`, `free_monthly_imports()`, `free_routine_limit()`,
`free_group_limit()`, `free_photo_retention_days()`.
A seventh,
`lapsed_photo_grace_days()`, is Postgres-only, because the grace period is not
advertised and a promise about it would be one more thing that cannot be
narrowed later.

The client's copy makes the buttons read honestly; the database's is what
refuses. The trend ranges, the workout progress ranges, the older reviews and the
widgets are gated in the **client alone** and deliberately: they are reads of the user's own data, so the worst a
modified client buys is somebody seeing their own year.

### The scan meter

**The unit is a scan, not a request to OpenRouter.** `scan_usage` is one row per
account per local day, and `claim_scan` does the check and the increment in one
statement, because a hard limit two concurrent scans can both walk through is
not one. It reads `is_entitled(user)` itself, so the ceiling is a property of
the tier rather than of the table.

The old unit is why the old ceiling could never be sold: one photographed plate
is a vision call, often a verifier call, sometimes an estimate, and a retried
429 is another. "3,000 model requests a month" is not a number anybody can hold
against their own week.

One scan is one user-initiated pass at the model, claimed **once**, at the top
of the endpoint, before the photo is read and before the first model call.
`Meter` is still threaded down to `chatJSON` and still required, but it only
counts: what it records is what a scan cost us.

**The free-scan experiment: two scans a day against three. Over; two won.**
Accounts created inside its window were split in half by the parity of their
id's last hex digit: `two` got two free scans a day, `control` kept three. Two
is now the free tier for new accounts. The results are kept outside this
repository.

- **Nobody's ceiling went down.** `free_daily_scans()` is two, the figure for an
  account made today. `free_daily_scans_for(user)` keeps three for accounts
  made before the window opened (that instant is written into the function,
  not read from the row, so a lost row cannot take it away) and for `control`.
  `two` keeps two. `claim_scan` and `scan_usage_today` both read it, so the
  meter, the refusal and the limit agree.
- **The window row stays.** `scan_experiment_window` holds one row
  (`starts_at`, `ends_at`, `stopped`), server only. The migration that made it
  opened it on the database's own clock, and the one that ended the experiment
  set `ends_at` the same way, so accounts made since have no arm. Deleting the
  row would give `control` no arm and drop it to two. `stopped` no longer moves
  any ceiling.
- **Postgres decides, not a feature flag or an edge function.** Every path that
  spends a scan already goes through `claim_scan`, and the app reads
  `scan_usage_today` straight from PostgREST, so an edge function would be a
  second place to keep in step. A flag on the phone could not set a ceiling the
  server enforces, is not read by the builds already in the stores, and has not
  loaded on the first launch, when a new account first scans.
- **Nothing is stored per account.** The arm follows from the account's
  creation time, its id and the window. Anyone holding the id can repeat it:
  PostHog's distinct id and RevenueCat's app user id are the same uuid.
- **The app is told** by `scan_experiment()`, which answers the caller's arm and
  free ceiling. `useFreeDailyScans` puts the figure in the plan table and the
  subscription screen, as a dash until the server answers; the refusal toast
  and the camera's meter already used the server's. Signed out it prints
  `FREE_DAILY_SCANS`, two. Builds from before the experiment print three in the
  plan table for every account, and a new account on one is refused at two. The
  website says two.
- **The readout still splits by arm**: the `scan_experiment` person property in
  PostHog (set only for enrolled accounts) and, for money, `subscriptions`
  joined to `scan_experiment_arm` in SQL. Read paid conversions only once the
  trials started in the window have ended.
- **One account's ceiling, for support**, is a row in `free_scan_overrides`
  (`user_id`, `daily_scans`, `reason`), server only and written through the
  Management API. `free_daily_scans_for` answers the row's figure first. The
  account keeps its arm, because PostHog was told the arm once and is never
  told again; leave these accounts out of a readout by joining the table. Pro
  ignores it. Delete the row to put the account back.

### The webhook

**It is the load-bearing part, and it depends on the client.** `app_user_id` is
the only thing tying a purchase to a row, and it is whatever the app told
RevenueCat, so `identifyPurchaser` has to run on sign-in or every purchase
arrives as `$RCAnonymousID:...` with no account to credit.

**`CANCELLATION` and `TRANSFER` are settled by asking RevenueCat.** A
`CANCELLATION` is either "auto-renew turned off", where the user keeps what they
paid for until the period ends, or a refund (`cancel_reason: CUSTOMER_SUPPORT`).
RevenueCat's docs promise no `EXPIRATION` after a refunded one-off purchase, and
a lifetime row has no end date to run out, so while the webhook ignored the
event every refunded lifetime purchase kept Pro for good. A `TRANSFER` moves a
purchase between accounts and names them only in `transferred_from` and
`transferred_to`; ignored, every account it left stayed Pro, so one lifetime
purchase restored onto account after account made each of them Pro.

The webhook therefore reads neither event. It calls `syncFromStore`
(`_shared/entitlement.ts`) for the account, or for both ends of a transfer,
which asks RevenueCat's v1 `/subscribers` and writes the answer: entitled keeps
or grants the row, not entitled expires an existing one. An unsubscribed renewal
is still live there until its period ends, so it keeps Pro; a refund or a
transfer's old owner does not, and a row at billing retry is expired too, with
the end date of its last paid period kept for retention. RevenueCat unreachable,
or `REVENUECAT_API_KEY` missing, answers 500, so the event is delivered again
rather than lost, and `last_event_at` only ever moves forward, including on a
row that was already expired. With no row at all, the event still writes an
`expired` one carrying its time, since a refund can arrive before the purchase
it refunds, which would otherwise not look stale. The sandbox rule applies to
every grant here, lifetime included: a one-off purchase's sandbox flag is read
from its `non_subscriptions` entry, since it has no `subscriptions` one. This is the one place, with the lifetime re-check below, that downgrades
from RevenueCat's answer, and both downgrade only on a definite "not entitled".

**Out-of-order delivery is ordered by when the event happened**
(`subscriptions.last_event_at`). Comparing the event's expiry against the stored
`current_period_end` is the same test only while every ending is the natural
one, and it is not: a refund, a support cancellation and a revoked promotional
grant all end a subscription inside the period it had already paid for, so every
one of them looked stale and was dropped. Two promotional grants revoked in the
dashboard went exactly that way, and the log line saying why was the only trace.

**That bug is also a lesson about where to look.** It presented as RevenueCat
having said nothing: the customer-events API showed no events at all for either
revoked account. That endpoint reflects the transactions a customer *currently*
has rather than what was delivered, so a revoked grant leaves nothing in it. The
edge function's own logs had both events, received on time.

**Nothing pulls from RevenueCat on a schedule**, and that is a decision. The
expiry rule bounds a lost delivery to the period somebody paid for rather than
for ever, which is a small enough exposure not to be worth a second source of
truth and a schedule to forget about. **Lifetime is the exception**, because it
has no period to bound anything: a row written from RevenueCat
(`rc_app_user_id` set) with no end date is re-checked with RevenueCat when it
was last written more than a week ago (`lifetimeDueForCheck`, through
`stillEntitled`). RevenueCat sends no expiry only for a one-off purchase, so
that catches a lifetime product whose name `planOf` cannot read, and a Pro row
made by hand, which has no RevenueCat id, is never asked about. Every path that
hands out Pro asks: `isEntitled`, `claimScan` in the background once the claim
says the account is Pro (photographing a plate never reaches `isEntitled`; the
scan does not wait, and a refund found applies from the next one), and the
app's `entitlement` function. A Pro gate that reads the row only in SQL
(`is_entitled`) still trusts it until one of those has run, which a lifetime
account using the app does within its next scan or sync. It expires the row only if RevenueCat says it is not
entitled. RevenueCat unreachable leaves it standing, and that function instance
waits an hour before asking about the account again, so an outage does not put
RevenueCat's timeout on every request.

Every write from RevenueCat's answer, the miss path included, lands only over
the row as it was read (`updated_at` unchanged), so a webhook event applied in
between is not overwritten with an older answer. If it ever comes back, the one thing it
must keep is downgrading **only on a positive answer**: a job reading "RevenueCat
did not answer" as "they have nothing" would cancel every paying customer the
first time the API had a bad night.

An event for an account that has already been deleted is acknowledged and
ignored. The webhook matches both SQLSTATE `23503` and the
`subscriptions_user_id_fkey` constraint: answering 500 only makes RevenueCat
retry an account that can never exist again, while any other foreign-key failure
still asks for a retry rather than silently dropping a purchase.

### Identity

**The id is the Supabase uuid and must never become the email.** An address is
wrong on three counts: it changes, and a changed one logs the SDK in as a
different customer whose `app_user_id` matches no row, so a paying user silently
stops being entitled; not every way in supplies one; and it is guessable, which
with a public SDK key is enough to ask about somebody else's purchases. The
address travels as an **attribute** instead, set right after the log in, never
before, or it is filed against the anonymous customer.

**Two platforms are told who this is, and they have to agree.** RevenueCat
forwards its purchase events into PostHog under `$posthogUserId`, falling back
to `app_user_id` when nothing set it, and PostHog knows the person by whatever
`identifyUser` registered. Both are the user's uuid, so the fallback
lands correctly by coincidence rather than by design. That is why `identifyUser`
**returns** its distinct id and `SessionProvider` hands that same string to
`identifyPurchaser`.

Wrong, it is invisible from both dashboards: the subscription attaches to a
profile with no behaviour and the behaviour to a profile that never paid, and
the paywall funnel reads as zero conversions.

### Prices

**Prices come from the store, never from this repo.** `usePlanPrices` reads the
current offering and uses RevenueCat's localised `priceString`, so a Malaysian
user sees ringgit because that is what they will be charged.

As strings in the copy bundle they were wrong three ways at once: dollars shown
to somebody billed in ringgit, Apple and Play disagreeing on lifetime because
Apple does not offer every price point for a one-time purchase, and every repricing
needing an app release before the paywall stopped lying.

Until the store answers, a price is a dash. A plausible wrong number is worse
than an obviously absent one. The saving on the yearly badge is computed from
those two prices for the same reason: it is the one figure on that screen a user
can check.

**Lifetime is a fixed multiple of yearly, in every territory's own currency.** It
is a manual price everywhere on both stores, picked as the price in that
territory's local style closest to the multiple, so neither store converts it
from the US figure. Repricing yearly anywhere means repricing lifetime there
too, and then the snapshot in `apps/web/src/lib/pricing.ts`.

### The mirror is a cache, not the record

`subscriptions` is written by one thing, the `revenuecat` webhook, so anything
that stops a single delivery used to leave an account that had paid being
refused for ever, with nothing that would ever notice.

So `isEntitled` no longer believes a "no". On a miss it calls
`reconcileEntitlement`, which asks RevenueCat's v1 `/subscribers` endpoint and
writes the row if the answer is yes. Three things make that safe:

- **Only on the miss.** An entitled account never pays for the extra call.
- **It heals upward only.** RevenueCat saying active writes the row; RevenueCat
  saying nothing writes nothing. A reconcile that could downgrade would make
  every timeout a cancellation. (The webhook's `CANCELLATION` / `TRANSFER`
  handling and the weekly lifetime re-check do downgrade, through
  `syncFromStore`, and only on a definite "not entitled", never on silence.)
- **`last_event_at` is not stamped.** A reconcile is a statement about *now*
  rather than an event with a place in the sequence, so leaving the column alone
  keeps the ordering guard able to judge the delivery that arrives a moment
  later.

The key it uses is the **public SDK key**. `GET /v1/subscribers/{id}` is the
same call the app's own SDK makes and accepts it by design; it can grant
nothing, and the id comes from a verified JWT.

**`functions/entitlement` is the same repair, reachable by the app.** The server
heals inside a Pro-gated request, which is the wrong moment for the two things
the client reads straight out of Postgres: the scans-left line under the
viewfinder and the plan on Me. `useEntitlementSync` calls that endpoint the
moment it sees the store and the mirror disagree.

### The purchase gap

**A purchase confirms before our mirror knows about it, so the client reads two
sources.** The store answers, then RevenueCat, then the webhook writes
`subscriptions`. Read as the only source, that gap is a user shown the paywall
again one tap after paying, and in a sandbox it never arrives at all.

So `useEntitlement` also reads what the store told this device, through
RevenueCat's own SDK. That is not the client granting itself anything: it is the
receipt the SDK has already validated, cached on the handset, and it unlocks
*buttons* while the server goes on deciding what it serves.

**Either source saying yes is enough.** Three states, not two: `null` from the
SDK means "no store to ask" and must not read as a no.

`useAwaitEntitlement` asks the store first and returns the moment it says yes,
so a purchase leaves the paywall in the same frame.

The corollary is a state that can exist on screen: the store says paid and the
server has not heard. `announceRefusal` handles it by name. A `not_entitled` or
a free-tier `scan_limit` arriving while the store says paid is answered with
"your purchase is going through", never with a paywall.

### Refusals

**A refusal names what it refused.** `proFeatureTitle` in `data/refusals.ts`
holds one sentence per `ProFeature` and both gates read it, so the same button
refused in the app or by an edge function reads identically. One line for all of
them holds for the *screen* and fails for the toast, which is the only thing on
screen that can say which of the buttons under a thumb declined to work.

**A free account's refusal opens the paywall; a Pro account's does not.**
`claim_scan` returns `entitled` alongside the numbers, and `announceRefusal` is
the one place that decides. Showing a paywall to somebody who has already paid
is the worst thing this app can do with a refusal.

**Pro is also offered without being asked for, at most every two days.**
`useProNudge` on Today, a beat after the diary appears, shows a free account the
paywall whenever the two-day clock is due: the standing offer (`nudge`). A
milestone takes its place on the launch it falls on, once per account each,
with a toast naming it: a seven day logging streak (`STREAK_MILESTONE_DAYS`),
and a weigh-in first reaching the goal weight from the side the oldest reading
started on. Both read queries Today and the widgets already hold, so it asks the
server for nothing. Every paywall resets the clock, so the rule the user
experiences is "at most one paywall every two days", and a milestone reached
inside it is offered on a later launch if it still holds. Both marks live in
MMKV; on a full disk a failed write is kept for that run only (a throw there
closed the app on the paywall after onboarding), so until there is room the
clock and the milestones start again on each launch.

The milestones ran alone for a while (#257), on the argument that people who
have just built the habit convert better. They did not replace the standing
offer, so it came back beside them. Every other route waits to be refused, and without it a free account that never
presses a gated button is never told the app has a paid tier.

### Photo retention

**Free photographs are swept after thirty days, and only the photographs.** The
entry stays for ever: its name, its macros and its place in the diary are the
history somebody came for.

The sweep is a job rather than a statement in Postgres, because Postgres cannot
reach R2 and the **order** is the whole problem. Delete the object, then clear
the column. A crash between the two is picked up by the next run, since deleting
a key that is already gone is a no-op; the other order strands the bytes for
ever, the key being their only name. The clear also matches the key it deleted,
so a photo replaced while R2 is answering is left alone. Only a bounded,
well-formed meal key inside that row owner's folder can reach the bucket
credential. The row keeps a drawing where the plate was, or a swept month would
be a column of grey tiles.

Most rows now reach the sweep already carrying one, in `item_icon_*`, which the
scan writes (see "Every entry carries the dish's own drawing"). The match
`clear_meal_photos` makes on the entry's name is the fallback for everything
logged before that, and it writes only where the row would otherwise draw
nothing.

**A former subscriber gets sixty days before any of it starts.** A subscription
ends for reasons that are not a decision (a card expires, a renewal webhook is
lost, a support cancellation lands early) and the account reads as free the same
day whichever it was, so the first thing that happens to a former subscriber
must not be the deletion of their photographs.

It stacks with the paid-era rule rather than replacing it: what they logged
*while paying* is kept for ever regardless. The cliff at expiry plus sixty is
real and bounded, at most a month of post-expiry plates in one batch.

**Somebody is told a few days before their photos go.** `photo_removal_schedule`
is `expired_meal_photos` turned round: the same key boundary and dates, saying
when each photo of one account will be due rather than whether it is (pgTAP
checks that what it calls past due is exactly what the sweep takes). Two things
read it, on the same six day window, so each photo is warned about once:

- **A push**, from the `photo-warnings` job in the jobs Worker, daily at 03:07
  UTC. `photo_removal_push_targets` picks free accounts with a device and
  photos due in six days that have not been warned in six days, marks them in
  `photo_removal_warnings` in the same statement, and returns their devices in
  their language. "14 meal photos will be removed by Friday", in the account's
  zone, and nothing more: no Pro pitch, because a promotional push needs its
  own opt-in on the App Store, and the list it opens carries the offer. A tap
  opens that list (`data.kind: 'photos'`, which 1.0 ignores). Accounts are
  walked in id order with a cursor, and a transaction lock makes overlapping
  calls take turns. The Worker posts to Expo itself, so it needs no endpoint
  and no second credential. A post Expo refuses is not retried.
- **A toast on Today**, the same sentence with Show, once per six days per
  account (MMKV) and three seconds in, so it never lands on a milestone
  paywall. `upcoming_photo_removals(14)` is asked only once the account is
  known to be free, and is half a day fresh.

Show opens `app/settings/photos.tsx`, the photos by the day each goes, which
says the meals stay, and Keep them with Pro (`photo_retention`).

### Share and Earn

**There is a second way to get Pro, and no code behind it.**
`app/settings/share.tsx` offers a month for a post that reaches 30 likes, a year
at 100 and lifetime at 500, claimed by bringing the link to the Discord server
that already carries support.

The whole of it is manual: no referral code, no attribution, no table, no deep
link. A referral system buys automatic credit and costs a claimed-by column, a
fraud story and a support thread for every code that did not register. It is
also why the threshold is *likes* rather than installs: installs need
attribution to count at all, while likes are on the post itself, where both
sides can see them.

**Free accounts only.** Its card sits under the Pro row on Me, beside a card
for Money2Time (the mirror of the RiceCal card Money2Time shows its own free
users), and both stay hidden until the entitlement answers no, so a
subscriber never sees them. The Money2Time card opens a sheet before the store,
so a stray tap on it does not leave the app. Its store links are in
`src/features/settings/money2time.ts`.

**The studio card** (`src/features/settings/StudioCard.tsx`) is separate and
shown to everybody, Pro or not: it ends the Version page, says Hello Tinkers makes
RiceCal, opens hellotinkers.com and lists Money2Time and Kete. It wears RiceCal's
colours, and the studio's peeker is the rice in the bowl (`assets/studio/bowl.png`). Kete opens its website
until it is in the stores.

The card carries no "Ad" badge, and the App Store age rating answers No to
Advertising: it points to our own other app and nobody pays to appear there.
1.6.0 was rejected under guideline 2.3.6 because an automated check saw an ad
while the rating said No; the review notes now say what the card is. Keep the
two in step: if the card ever shows somebody else's app, or the badge comes
back, the Advertising answer becomes Yes.

### Reminders

**All local.** (Group nudges, invites and chat messages are pushed by a server; see
[Groups](#groups).) A meal reminder is "every day at 08:00 in the user's own
timezone", using Expo's `DAILY` trigger on both platforms. `CALENDAR` is
iOS-only: Android rejects it and stops scheduling the remaining reminders. No
server, no push token, nothing to deliver if the phone is offline at breakfast.

---

## Asking for a rating

A star rating is the single cheapest thing that moves an app up a store listing,
and the app has exactly one lever on it: `StoreReview.requestReview()`. Fired
carelessly it is worse than not firing at all, so the whole feature is a gate in
front of one call.

**The OS allows about three a year per device**, counts them itself, and tells
the app nothing. Over the limit `requestReview` draws nothing and resolves
successfully, so there is no way to find out from inside the app that an ask was
wasted. Everything below exists because that budget cannot be replenished or
inspected.

**So the app asks its own question first.** A sheet says "Enjoying RiceCal?" with
two answers. "I like it" stamps the cooldown and hands over to the OS. "Not
really" stamps the same cooldown and offers the Discord instead, which is where
support already lives. The store therefore only ever hears from people who have
just said they like the app, and the people who do not get a conversation rather
than a five-star field they were going to answer with one star.

**The browser is never opened for somebody who is unhappy.** The second screen
asks; a tap is what opens Discord. Throwing an annoyed user into another app is
the same mistake as the review dialog, one step further along.

**Every way out stamps the cooldown**, including the scrim, the back gesture and
"Maybe later". They mean the same thing as "not really" as far as the next sixty
days are concerned: the question has been put.

### The gate

`src/lib/rating/state.ts` is pure arithmetic over a stored object with the clock
passed in, and `state.test.ts` is where it is actually checked. The thresholds,
and what each is for:

| Gate | Value | What it excludes |
| --- | --- | --- |
| Days since the account was first seen | 5 | Somebody still deciding whether to keep the app |
| Days since the app version changed | 2 | A release whose first days are its worst, rated by somebody who has not used it |
| Meals logged | a multiple of 15 | An account the app has not yet done anything for |
| Distinct days with activity | 3 | The person who logged a fortnight in one sitting to see what it did |
| Days since the last ask | 60 | Everything the OS budget cannot afford |
| Asked on this version | never twice | A second ask on a build that has not changed |

The active-days floor is **three rather than two**, and the reason is worth
knowing before anybody lowers it. The stored state is created by the first
counted action, so `installedAt` is that day; a fifteenth meal that clears the
five-day gate has by definition been logged on a second day already. At two the
gate could never turn anything down.

### What sets it off

Two automatic triggers and one row.

**A meal that crosses a multiple of fifteen.** A crossing rather than
`meals % 15 === 0`, so a counter that ever moves by more than one cannot step
over a checkpoint and wait silently for the next.

The counter moves in two places, and the *scan* path is the interesting one. It
is recorded when the cascade comes back, not at the commit where `Meal Logged`
fires: the commit is the moment a scan STARTS, with the banner up and a
placeholder row spinning, and a question about the app over the top of that is
the app interrupting itself. A photograph with nothing edible in it never
counts, because it never became a meal.

**A weekly or monthly review that was actually read.** The second one, then every
fifth. `Review Opened` fires as soon as the period resolves, which is *before*
the entitlement check has decided whether to send a free account to the paywall,
so the rating counter waits for every answer the lock waits for. A sheet asking
whether somebody is enjoying the app, over a page telling them to pay for it, is
the worst pairing available.

**A settled purchase is deliberately not a trigger.** It is the strongest signal
of goodwill in the app and still the wrong moment: `paywall/welcome` is already a
celebration, and a favour asked in the same breath as taking somebody's money
reads as exactly that. Their next meal is a few hours away.

**And a row in Me**, which skips every threshold because the user went looking
for it, and stamps the cooldown anyway because what follows is the same
once-a-year dialog.

**An automatic ask waits 1.2 seconds; the row does not.** The same reasoning as
`useProNudge`'s 1.4: a trigger fires when a write lands, and the dish screen
navigates away in the same breath as it calls `mutate`, so the sheet would
otherwise present a native modal window into the middle of a dismissal. Only one
ask is ever booked at a time, since two sheets racing for one answer would stamp
the cooldown twice. The row answers a tap and so answers at once.

### Where the pieces live

`src/lib/rating/` holds the state, the gate and the store call. It is in `lib`
rather than in `features` because `src/data` calls the counters where a meal is
written, and the data layer does not import a feature.

`src/features/rating/RatePromptSheet.tsx` is the only screen, mounted once at the
root beside the renderless syncs. The moment it appears belongs to whichever
screen the user was already on, three pushes deep or on the diary, so it cannot
belong to any of them. A module-level bridge carries the request, and it reports
how many listeners took it: **nothing is stamped or tracked unless a sheet
actually received it**, or a trigger firing before the root had mounted would
spend the account's ask on a dialog nobody saw.

The state is MMKV, keyed by user, for the reason `features/paywall/nudge.ts`
gives about the standing offer: it is a question about this handset answered
before anything can be shown, and a phone two people sign into in turn must not
ask the second person a question the first one answered.

**No store URL is configured, and that is a decision to revisit at launch.**
`expo-store-review` falls back to opening `ios.appStoreUrl` / `android.playStoreUrl`
when the native module is missing, and neither is set in `app.json`: the iOS one
needs an App Store id this repo does not have yet. The fallback only runs on a
build without the module linked, which ours always have, so today it costs
nothing. Fill both in once the listings exist.

**Nothing counts what the store did.** There is no "Rating Submitted" event
anywhere, because `requestReview` reports neither whether it drew anything nor
what the user did with it. The four events in the plan stop at the app's own
question. `Rating Prompt Skipped` carries the first gate that refused, and it is
the only way to see a silent gate from outside: without it a threshold that is
too tight looks exactly like a feature nobody uses.

---

## News announcements

A card over Today announces a change to the app, once per account, and a
**News** row under Me lists every announcement since, newest first. The
catalogue is code (`src/features/news/announcements.ts`): each entry has an id, a
release date, a title for the list and one or more pages. A page has a picture
drawn from the app's own components, a title, a body and an optional button,
with the copy under the `news` namespace in all thirteen languages. Adding one
is an entry there, its copy, and a picture for each new page in
`AnnouncementCard`'s `PICTURES`.

A card with several pages is swiped, or stepped with **Next**; a page's own
button, where it has one, sits beside Next, and the last page's Next is
**Got it**. Most pages need no button: give one only where there is a switch or
a screen worth going to. Each showing
starts on the first page. A release with several changes is one card of pages
rather than several cards, since only the newest is ever put up (below). A page
can have a different body on iOS (`IOS_BODIES`), which is how the workouts page
names the Apple Watch there and nowhere else: the watch app is iOS only.

### The rules

- **Once per account, not per phone.** `profiles.seen_announcements` holds the
  ids an account has been shown. It is on the account because showing a card can
  change a setting, and a per-install flag would show it again after a
  reinstall or on a second phone and switch the setting back on.
- **Seen when it is on screen, and not before.** The card records itself from
  the native modal's `onShow`, through `see_announcements`
  (`98_announcements.sql`), which appends the id and applies what the
  announcement enables in one statement and returns nothing when the id was
  already there. iOS refuses to present a modal over another one and says
  nothing; anything written before `onShow` would switch a setting on behind a
  card nobody saw. A write that fails leaves the card due, so it comes back.
- **The client cannot write the list.** There is no column grant, only the
  function, so two phones on builds that know different announcements append
  rather than overwrite each other, and the ids are checked on the server.
- **The first showing anywhere claims.** From the launch or from the list under
  Me, whichever comes first. Every later showing finds it seen and changes
  nothing, or reading old news would undo a choice made since.
- **Only the newest.** Somebody who missed several releases sees one card. The
  older ones are in the list; once the newest is seen, nothing older appears on
  its own. So an announcement that switches something on must not be followed
  by a newer one while it is still reaching people: a slow updater would get
  the newer card and never the change. Fold the message into the newer card.
- **Not for new accounts.** Onboarding marks every id this build knows as seen,
  before `onboarded_at`, so somebody who has just joined is not told about
  changes to an app they never used. Onboarding also sets the new default
  itself. An account made by an older build has none of the ids, and sees the
  newest the first time it opens a build that has it.
- **Not on a launch the tour is offered on.** Whether the tour had been offered
  is read once per run of the app, not live: the tour's toast marks itself
  offered a second in, and a live read let the card cover it a tab switch
  later. A fresh sign-in on a new phone is such a launch.
- **Never on top of the Pro nudge.** The Pro offer stands aside on any launch
  where an announcement is due or up (`announcementHasTheFloor`): an
  announcement is once per account, the standing offer has its two-day clock,
  and a milestone stays owed.
- **Only while Today is on top, online, after a fresh read.** Leaving Today
  cancels the wait and focus is asked again after the read; the read is the
  profile within 30 seconds, so a card another phone has shown is not shown
  again from a persisted cache.

### Widgets

`widgets_2026_12` is three pages, and every picture is the widgets themselves
(`WidgetsPreview.tsx`), drawn by the native code the home screen runs over the
sample day and shrunk to fit: three of the new ones (button: Widgets), the bowl in
four looks (button: Widgets), and the two free ones. The last page is there because
Weight, Day, Quick log and Today were free until then. Somebody with one on their
home screen is told in words, not by a lock.

It folds the 1.1.0 card for 1.4.0's reason. 1.4.0 switches nothing and stays in
the list under Me.

### 1.4.0

`update_1_4_0_2026_12` is three pages, each picture drawn in
`Update140Preview.tsx`: the reader's own avatar, standing still in Today's
summary card over a sample figure (1,027 kcal left), in the outfit Today would
draw (a free account's plain one) (button:
Personalisation, where its switch and Customise avatar are, since the avatar is
on for everyone once this ships); two food photos in a group chat, the bundled
onboarding nasi lemak and laksa, with reactions under the first (button:
Groups); and the add-activity page in miniature, a game of badminton yesterday
with its length and calories (button: Add activity, which opens
`/activity/add` for today).

It folds the 1.1.0 card, as 1.3.0 did and for the same reason: only the
newest card is put up, so an account that has still never been shown 1.1.0
needs its pages and its Auto post foods switch to come with this one. 1.3.0
switches nothing and stays in the list under Me.

### 1.3.0

`update_1_3_0_2026_11` is four pages, one per change in the release, each
picture drawn in `Update130Preview.tsx`: a cooking video becoming a recipe, with
the TikTok, Instagram and Rednote logos on the video (button: Recipes); the
Social tab in miniature, group pills over the group's day over the feed
(button: Social); a meal's place on a drawn map, wearing the food map's pin
(button: Turn on Locations); and the food page's unit picker with cups chosen
(no button). The map is drawn rather than a real `AppMap`, so a card swiped past
loads no tiles. The place on it follows the phone's region (`examplePlace.ts`):
Jalan Alor in Malaysia, Maxwell Food Centre in Singapore and everywhere else.

**The places page turns Locations on.** Locations is new and off until turned
on (see "Meal locations"), so its button does what the one-time offer's does:
`setLocationsEnabled` for this phone, `Locations Toggled` with `source:
announcement`, and the system's location prompt only once the card has gone,
since iOS presents nothing over a modal on its way down. It is per phone, like
the switch, so it is a tap and never part of `see_announcements`. With
Locations already on, the page has no button.

It folds the 1.1.0 card, not the Groups card. Many onboarded accounts had never
been shown 1.1.0 when this shipped, so its
pages and its Auto post foods switch still need a way to reach them (see the
fold under Groups below). Every one of them had also missed Groups, but Groups
switches nothing and the Social page carries its news, so it stays in the list
under Me rather than adding two more pages to a seven-page card.

### Groups

`groups_2026_10` is two pages: the board (a picture of a day of meals with a
nudge, and a Groups button that opens Social) and the chat (a shared meal with
reactions). The pictures carry no words in their bubbles, so they read the
same in every language.

It folds the 1.1.0 card (`folds` in `announcements.ts`, `withMissed`). When it
shipped, many onboarded accounts had never been shown 1.1.0, and only the newest card is put up, so without the fold they
would never meet its pages or have Auto post foods switched on. An account that
missed 1.1.0 gets the Groups pages and then the 1.1.0 pages in one card. The
card claims each announcement in its own `see_announcements` call, in order,
each with its own switch: the server applies a switch only when that call's id
is new to the account, so somebody who saw 1.1.0 on another phone and has
since turned auto post off is not switched back on. The fold is fixed when the
card appears, since claiming it changes the profile mid-read. With no profile
loaded nothing is folded.

### 1.1.0, the first announcement

`feed_auto_share_2026_10` is three pages: workouts (no button; on iOS the body
adds the Apple Watch), meals posting to the feed,
and the full-size camera with its question after a photo (its button opens
Personalisation, where that question's switch is). It is named for its first
draft, the feed page alone, which reached TestFlight builds of 1.0.15 but no
store release before the other pages joined it, so it kept the id. A TestFlight
account that saw the draft does not see the pages.

### Auto post foods

The announcement switches `auto_post_foods` on when it is first on screen,
telling an existing account that meals now post to the feed. The feed page's
button opens Edit profile, where the switch is. New accounts get the same default
from onboarding instead (`autoPostFoods: true` in the profile write) and no
card. Neither path touches the column default, which stays false: a binary
already in the stores that onboards somebody has no announcement to tell them,
so it keeps the old opt-in behaviour.

The first automatic meal joins the account to the feed, and workouts post for
anyone on the feed (see "Workouts on the feed"), so the card says workouts post
too. It cannot tell an account that never touched the switch from one that
turned it off in an earlier build: both are false, and both are switched on.

It grows the database by one post for every meal, about a kilobyte each, against
the plan's size ceiling (see
"Running SQL against the hosted database" in `AGENTS.md`). Check
`pg_database_size` after the release reaches most accounts.

## Periodic jobs

`apps/cloudflare/workers/jobs` is the whole scheduler. One Worker, one job per
file, woken by Cloudflare Cron Triggers.

```
src/
  index.ts        the dispatcher: scheduled() → the jobs whose cron just fired
  job.ts          what a job is, and the claim → run → record wrapper
  postgres.ts     the only way a job talks to Postgres
  expo.ts         posting pushes to Expo, for every job that sends any
  env.ts          bindings, vars and the one secret
  jobs/
    index.ts      the registry
    retention.ts  the photograph sweep
    photo-warnings.ts the push a few days before it
    activity-hours.ts the hourly health-data sweep
    group-updates.ts  the food and workout update pushes, every minute
    chat-photos.ts    deletes chat photos over the size limit or that no message names, hourly
scripts/
  check-crons.mjs the registry and wrangler.jsonc must agree
```

### Why this is not a Supabase edge function

Because an edge function is a public URL and a scheduled job does not need one.

The retention sweep has been three things, and each move fixed what killed the
last one.

It was a **GitHub Action** first, and died of a rule nobody would think to look
for: a scheduled workflow is disabled after sixty days of repository inactivity.
The sweep would simply stop, free accounts would keep their photographs for ever,
and the first sign of it would be a storage bill.

Then **`pg_cron` calling an edge function over `pg_net`**, which fixed that and
cost a public endpoint. The sweep runs across every account and so has no user to
authenticate, which meant `verify_jwt = false` and a shared secret as the only
gate. Everything else about that arrangement was scaffolding for it: the secret
lived in `vault.decrypted_secrets` because `cron.job.command` is plain text
readable by anything holding `service_role`; `retention_runs` existed because
`pg_net` is fire and forget, so a run could not know its own outcome and the
*next* run had to write down what the last one came back as; and the drain loop
was abandoned for the same reason.

A `scheduled()` handler has no route. With `workers_dev` and `preview_urls` both
off and no `routes`, that Worker has no hostname at all, so the endpoint, the
token, its vault copy and the whole question go together. R2 is a **binding**
rather than four credentials, which also makes a batch of deletes one call
instead of five hundred signed round trips. And a job knows its own outcome, so
`job_runs` is written by the run it describes.

**What it costs** is that the Worker holds a Supabase service-role key, which is
broader than the token it replaced and now lives in a second place.
`src/postgres.ts` is what narrows it: a job gets `rpc()` and no table access, so
a job's SQL has to be a `service_role` function in `schemas/` where it is granted
deliberately and tested by pgTAP.

### Adding a job

Three things, and the tooling shouts if you forget the third.

**1. A file in `src/jobs/`.**

```ts
import type { Job } from '../job.ts'

export const digest: Job = {
  name: 'weekly-digest',      // stable: it is the key in job_runs.job
  cron: '0 2 * * MON',        // UTC
  async run({ rpc, log, scheduledAt }) {
    const sent = await rpc<number>('send_weekly_digests', { p_asof: scheduledAt })
    log('sent', { sent })
    return { sent }           // lands in job_runs.detail
  },
}
```

**2. A line in `src/jobs/index.ts`:** `export const JOBS: Job[] = [retention, activityHours, digest]`

**3. The cron in `wrangler.jsonc`:** `"triggers": { "crons": ["17 * * * *", "37 * * * *", "0 2 * * MON"] }`

No new package, no new secret, no workflow edit. `cloudflare.yml` discovers
Workers by globbing `apps/cloudflare/workers/*`.

### The three rules

**A job reaches Postgres through `service_role` RPCs, and nothing else.** It also
keeps the division the project already draws: Postgres owns the numbers and the
rules, and a job is the part that has to reach something Postgres cannot.

**A job must be idempotent.** Cron delivery is at-least-once, and Cloudflare
retries an invocation that threw. `claim_job_run` is a guard in front of that,
not a replacement for it: a lease can expire while a run is genuinely still
going. Ask "what happens if this runs twice" before writing anything down.

**A job's cron must be in `wrangler.jsonc`.** The silent failure of this whole
design is a job that is never delivered to: no error, no log, no run, for ever.
`check-crons.mjs` runs inside `pnpm typecheck` and compares the registry against
the config in both directions.

### What the runtime does for you

`runJob` in `job.ts` wraps every job:

1. `claim_job_run(name, leaseSeconds)`, which returns null if a run is already in
   flight, in which case this delivery does nothing and says so.
2. the job runs, with `{ env, rpc, log, scheduledAt }`.
3. `finish_job_run(id, ok, detail, error)`.

A job that runs every minute sets `record: 'hourly'`. It claims nothing, so its
own work must be atomic and safe to overlap (`group_update_digests` takes a
non-blocking advisory lock and a run that finds it held does nothing), and
`leaseSeconds` does not apply. Each run is added by `record_job_run` into one
closed row per job, hour and outcome, numeric detail summed with a `runs`
count: at most 48 rows a day where a row a minute would be 1,440, and still a
row every hour, so a missing hour means the job stopped.

A failure is recorded **and rethrown**. Thrown, it also marks the invocation
failed in Cloudflare's Cron Events, so a broken job shows up in two independent
places rather than only in a table it may have been unable to write to.

Prefer `scheduledAt` over `Date.now()`. A retried invocation carries the original
scheduled time, so a job reading the clock will disagree with itself about which
run it is.

### Limits worth knowing

| | |
|---|---|
| CPU, cron interval ≥ 1 hour | 15 min |
| CPU, cron interval < 1 hour | 30 s |
| Wall clock | 15 min |
| Subrequests per invocation (paid) | 10,000. **Binding calls count**, so each `R2.delete()` and D1 query is one |
| Cron triggers | 250 per account on paid, 5 on free |
| Propagation after a deploy | up to 15 min |

Two traps in there. Moving a job from hourly to half-hourly cuts its CPU ceiling
by thirty times. And `R2.delete()` takes an **array**: one subrequest for up to
1,000 keys, against one per key if you loop.

`placement: { mode: "smart" }` means something different on a cron Worker than on
the catalogue's. It enables Green Compute, which may delay a run by up to 24
hours. Do not copy that block across.

### Running one locally

```sh
cd apps/cloudflare/workers/jobs
pnpm exec wrangler dev
curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=17+*+*+*+*"
```

Spaces in the cron are `+`. `wrangler dev` binds a **simulated** R2 bucket, so a
local run cannot touch real objects. Point it at the local Supabase stack with a
gitignored `.dev.vars`:

```
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_SERVICE_ROLE_KEY=<the local service role key from `supabase status`>
```

### Monitoring

One query, and it is the whole of it:

```sql
select job, started_at, finished_at, ok, error, detail
  from public.job_runs
 order by started_at desc
 limit 24;
```

Worth looking at: `ok = false`; a null `finished_at` on anything but the newest
row, which is a run that died without closing its own record; or a gap wider than
the job's own interval (an hour, for `group-updates`, whose rows are hourly).
Workers Logs and the Cron Events tab are the second signal, and they are
independent of Postgres being reachable at all. Cron Events keeps only the last
100 invocations per Worker, and `group-updates` makes sixty an hour, so an hourly
or daily job's failed invocation leaves that tab within a couple of hours; its
`job_runs` row stays.

The one secret is set by hand, once per environment:
`pnpm exec wrangler secret put SUPABASE_SERVICE_ROLE_KEY`. `SUPABASE_URL` is a
`var` in `wrangler.jsonc`, because it is public.

---

## Analytics

PostHog and GA4. The canonical tables below are the source of truth for RiceCal's
tracking, including provider settings and revenue ownership. The typed plan in
`src/lib/analytics/events.ts` enforces app event names and their properties, and
`track` accepts nothing else. Both providers receive that same plan. PostHog
replaced Mixpanel (product analytics) and Sentry (error tracking) on 2026-10-12;
see [Retired: Mixpanel and Sentry](#retired-mixpanel-and-sentry).

PostHog is one project, **RiceCal** (id `659954`, US Cloud) in the RiceCal
organization, shared by the app, the website and the edge functions' AI
observability. It does five jobs: product analytics, error tracking, session
replay, feature flags and AI observability. GA4 also records the Firebase SDK's
own lifecycle events, such as first open, session start and app update. Those
are kept separate from RiceCal's namespaced custom events.

Meta and TikTok are not analytics providers. [Meta app events](#meta-app-events)
sends Meta only its SDK's automatic install and app-launch events, and
RevenueCat sends it trials and purchases, so Ads Manager can count what our
Facebook and Instagram ads bring in. [TikTok app events](#tiktok-app-events)
sends TikTok its SDK's install and launch events, a hashed account id, and
TikTok's standard `StartTrial`, `Subscribe` and `Purchase` from the app when a
purchase succeeds; the ad-conversions Worker adds a trial turning paid. No
custom event, property or diary data in this section goes to either.

```
client.ts      the seam. No native imports, so anything may track.
events.ts      the plan, as a type. A typo does not compile.
engagement.ts  First App Open and Daily App Open, the two handset facts.
ga4.ts         GA4 names, value conversion, limits and PII exclusions.
providers.ts   the ordered fan-out to PostHog and Firebase Analytics.
props.ts       the two derived properties more than one call site needs.
../posthog.ts         the PostHog client, its adapter, replay sampling. Native.
../posthog-config.ts  the public project token and the replay rates.
../errors.ts          the error-reporting seam (`reportError`, `reportMessage`).
../feature-flags.ts   the feature-flag seam (`useFeatureFlag`).
```

`startup.ts` builds the PostHog client and the Firebase bridge, then hands one
combined client to `registerAnalytics`. Nothing else touches either SDK, for the
same reason the RevenueCat lifecycle is in its own file: a native import in a
module that tracking is fired from would drag an untransformable dependency into
most of the test suite. Errors and flags have their own seams for the same
reason. PostHog itself is created at the root layout's module scope
(`initErrorTracking`), before anything renders, so error autocapture covers
startup. Firebase Analytics is loaded lazily, so an OTA bundle stays safe on a
native binary built before the module existed.

Events fired before the SDKs finish starting are queued and drained on
registration. Each provider has its own serial queue. Identification finishes before profiles
and events; failed identity writes retry before later work. Work is dropped if
identity still cannot be confirmed, so it cannot use the preceding account.
Switching directly between accounts resets PostHog's identity and super
properties before identifying the new account and clears every app-owned
Firebase user property before its next event. Re-identifying the same account,
including an email update, preserves its state. Profile and reminder
deduplication includes the account UUID, so identical answers on two accounts
still reach both profiles.
[PostHog identify](https://posthog.com/docs/product-analytics/identify),
[Firebase persisted user properties](https://firebase.google.com/docs/reference/android/com/google/firebase/analytics/FirebaseAnalytics#setUserProperty(java.lang.String,%20java.lang.String)).

No product analytics is sent to PostHog or GA4 in development or from an
internal release build: one made by hand to try something (an update on the
`ota-test` channel, a purchase walk), which keeps the release identifiers so
store prices work and sets `EXPO_PUBLIC_ANALYTICS_ENABLED=false` and
`EXPO_PUBLIC_GA4_ENABLED=false` in its `.env.local`. Such a build still
reports its crashes to PostHog error tracking, tagged `app_variant: preview`
(the value any release build with analytics switched off carries; the EAS
`preview` profile that used to make these builds is gone) so the test-account
filter keeps them out of production reports; it sends no events and records no
replays.
A development build sends to PostHog only with `EXPO_PUBLIC_POSTHOG_DEV=1`, for
verifying a change end to end; those events carry `app_variant: development`,
which the project's test-account filter hides. Firebase remembers runtime
collection settings across launches, so JavaScript writes both the disabled and
enabled states at startup. Collection is disabled before clearing the user ID
and native revenue marker, then enabled for production. If cleanup fails,
collection stays disabled and the failure is reported to error tracking.
Production omits the flag and enables collection. An over-the-air update is
bundled in CI from the EAS `production` environment, so it carries exactly the
store build's values, and the deploy refuses an environment that turns either
flag off (see [Over-the-air updates](#over-the-air-updates)).

The Firebase project is the existing `ricecal` Google Cloud project. It is linked
to GA4 property **RiceCal** (`553863111`) in Analytics account
`350740029`. Firebase holds four app registrations: release and `.dev` variants
for both Android and iOS. The Android config contains both packages; dynamic Expo
config selects the matching iOS plist. These client config files contain public
project identifiers, not service-account credentials.

Native collection starts disabled. Shipping JavaScript enables it after startup;
development leaves it disabled. Automatic screen reporting is off because a
React Native route is not a native activity or view controller, and this plan does
not count renders as decisions. The app instance id and Supabase user id are
enough for these reports. IDFA, IDFV, Android Advertising ID, SSAID, SKAdNetwork
registration, ad storage, ad user data and ad personalisation signals are
disabled. iOS builds the Analytics pod without AdSupport. PostHog collects no
advertising identifier. Meta's SDK registers for SKAdNetwork itself and never
reads an advertising identifier either; see [Meta app events](#meta-app-events).
TikTok's turns advertising-ID collection off on Android, and on iOS reads an IDFA
that is all zeros without ATT; see [TikTok app events](#tiktok-app-events).

The live GA4 property keeps event and user data for 14 months, reports in MYR,
has Google Signals off, and disallows ads personalisation in every region. Its 45
custom dimensions and 11 custom metrics include app and website parameters.
`Onboarding Completed` and `Meal Logged` are key events, and saved funnel
explorations cover onboarding, meal logging and purchase conversion. The
independent Google Play revenue import was removed on 2026-10-02 so it cannot
count a second copy of RevenueCat purchases or renewals. The unused
internal-traffic filter is inactive because internal builds never send to this
property.

The public privacy policy (`apps/web`, `/privacy`) names PostHog and Google Analytics,
session replay and the AI request records, and states the 14-month retention
period (30 days for recordings). It also has an Ad measurement section for
Meta and TikTok. The App Store privacy label and Google Play's Data safety form
must cover the same linked identifiers, product interactions, diagnostics and
crash data; session replay adds screen content to diagnostics, and Meta and
TikTok add the answers listed under [Meta app events](#meta-app-events) and
[TikTok app events](#tiktok-app-events).

GA4 custom events are the PostHog display name converted to lowercase snake case
under the `ricecal_` namespace. Booleans become 1 or 0, unsupported values are
dropped, `Entry Updated`'s field-name array becomes one comma-separated value,
and names, values and counts are capped at GA4's documented limits. Person and
super properties become GA4 user properties. A null clears the old value instead
of leaving stale state behind.

### PostHog project and event budget

| Setting | Value |
| --- | --- |
| Organization / plan | RiceCal, free plan with no payment method: every product's billing limit is its free allowance, so spend is fixed at $0 and ingestion stops for the rest of the month if an allowance runs out. Adding a card removes those limits; set every product's limit to $0 first if that ever happens |
| Project | RiceCal `659954`, US Cloud, timezone `Asia/Kuala_Lumpur`, week starts Monday |
| Ingestion | Public project token `phc_oTQVxP…` checked into `src/lib/posthog-config.ts`, `apps/web/src/lib/analytics.ts` and `functions/_shared/posthog.ts`; host `https://us.i.posthog.com` |
| Privacy | IPs discarded after GeoIP (`anonymize_ips`); web autocapture, heatmaps, console-log and performance capture off; exception autocapture on |
| Replay | Recording on; web sample 100%, minimum 5 s, inputs masked, no network headers or bodies. The app samples itself (below) |
| Authorized URLs | `https://ricecal.app`, `https://www.ricecal.app` |
| Test-account filter (default on) | Internal / Test users cohort (person `$internal_or_test_user`, or an `@ricecal.app` email), `app_variant` not `development`/`preview`, `$host` not localhost |

The free tier is **1,000,000 product-analytics events a month**, with separate
allowances for exceptions, recordings, AI events and flag requests. The estimate
for each source, and the traffic it is worked out from, are kept outside this
repository. What decides each one:

| Source | What it scales with |
| --- | --- |
| The decision events | Use of the app. `Log Sheet Opened`, `Food Searched`, `Meal Logged` and `Food Picked` are most of it |
| Workout events (`Workout Started`, `Finished`, `Discarded`, `Routine Saved`, `Workouts Imported`) | A start and an end for each workout, plus routine saves. An import is one event however many workouts it brings |
| Groups (`Group Created`, `Joined`, `Invite Sent`, `Nudge Sent`, `Reaction Set`, `Message Sent`, and `Notification Opened` for a group push) | Reactions and messages, plus rare creates, joins, invites and nudges (a nudge is capped by its hourly cooldown per meal). Chat messages push every other member with notifications on, so allow about one tapped chat push per member per day on top |
| News (`Announcement Shown`, `CTA Tapped`, `Dismissed`, `Auto Post Toggled`) | One launch card per account per announcement (a shown and a close each), plus the News list and the rare switch on Edit profile |
| Money2Time ad (`Money2Time Ad Opened`, `Store Opened`) | Free accounts tapping a card under Me |
| Photo removal warnings (`Notification Opened` with `photo_removals`, and the `Paywall Shown` its list opens) | At most one push and one Today notice per free account per six days, only while photos are due; a tap is a fraction of those |
| `Widget Customised` | At most one per visit to a widget's page, and only when its look changed |
| `Daily App Open` | One per active install per day |
| `First App Open` | One per install |
| Prompt fetches (`$llm_prompt_fetched`) | Logged by PostHog for each read of a hosted prompt. An isolate takes a prompt from `hosted_prompt_cache` and asks PostHog only once the stored copy is 30 minutes old, so a fetch is about one per prompt per half hour of traffic (twelve prompts, under 18,000 a month even with traffic every half hour) rather than one per model call |
| `$identify` and `$set` | One identify per sign-in; person properties only when a value changes (persisted diff in `posthog.ts`) |
| RevenueCat server events | Subscription lifecycle events |
| Website (`$pageview` and five decisions) | Visits |
| Meal locations (`Locations Toggled`, `Meal Location Set`, `Food Map Opened`, `Locations Offer Shown`) | The offer once per account, a toggle after it or from the 1.3.0 news card's Turn on Locations (once per phone), a map visit or two a week by those who turn Locations on, and hand-picked places. The automatic tag adds no event (`Meal Logged`'s `located`) |
| Video imports (`Recipe Imported`) | One event per import attempt. Free accounts are capped at five recipes a month and failures are a fraction of that |
| Photo saves (`Meal Photo Saved`) | One per Save tap on a meal photo |

| Other PostHog product | Free allowance / month | Expected use |
| --- | --- | --- |
| Error tracking (`$exception`) | 100,000 exceptions | Autocaptured crashes and errors, plus the app's caught `reportError` calls |
| Session replay | 2,500 mobile + 5,000 web recordings | App: 20% of first-day launches, 4% of later ones. Website: every session, while that fits |
| AI observability (`$ai_generation`) | 100,000 events | One per OpenRouter request: a scan makes 1 to 4, a correction 1, a recipe 1 to 2, and a failed Ember call adds one for Haiku and at most one transient retry |
| Feature flags | 1,000,000 requests | Zero while no flag is active; then about one request per launch |

Rules that keep it there: no `$screen` events, lifecycle events, autocapture or
rage taps; a `before_send` backstop drops any `$` event other than `$identify`,
`$set`, `$exception` and `$feature_flag_called`; person properties are written
only when they change. A new PostHog event needs a row here, and an estimate
against the allowance, before it ships. Never sample custom events; a frequent per-use event that answers nothing
belongs in GA4 only, and RiceCal has none yet.

### Product analytics coverage

Audited 2026-10-16 against the mobile tracking plan and call sites. This is the
full mobile product tracking reference. The website section records the separate
acquisition surface and links its own repository contract. A defined event is
eligible for delivery; its presence here is not proof of ingestion or billing.

| Surface / operation | Definitions | Destinations / counting rule |
| --- | --- | --- |
| Native app custom events | 74 | All 74 go to PostHog and GA4 in production; no GA4-only app group and no sampling |
| Website decisions | 6 | Same PostHog project (page views as `$pageview`); five namespaced GA4 events plus manually managed `page_view` in the shared property |
| Native screen views | 0 | No `$screen` or `screen_view` emitter; Firebase automatic screen reporting is disabled. Session replay shows navigation |
| SDK lifecycle and server subscription events | Separate inventory below | Additional event volume; excluded from the 74 custom app definitions |
| Profile and super-property updates | State operations | Not app custom events; never add profile lifetime spend to charge events |
| Per-install engagement events | 2 | `First App Open` once per install and `Daily App Open` once per local day; every other event is repeatable product use |

### Canonical app event table

This table is the source of truth for the tracking contract. Update it in the same change as the typed plan, call sites, provider mapping, or dashboard setup. `events.ts` enforces the names and property types in code; this table records the names that reports use and where each is sent. All rows go to both providers in production. GA4 changes boolean values to 1/0, drops null event values, and joins `changed` into a comma-separated string. Union aliases are defined beside `Events` in the typed plan.

<!-- analytics-app-events:start -->

| PostHog event | GA4 event | Allowed app properties | Source (relative to apps/mobile) | Trigger and frequency |
| --- | --- | --- | --- | --- |
| First App Open | ricecal_first_app_open | none | `src/lib/analytics/engagement.ts`<br>`src/lib/startup.ts` | First launch of a fresh install, decided at process start from empty local stores; once per install, never for an existing install updating. Sent only once the open is written to the phone, so a launch that cannot write (a full disk) sends it on the first launch or foreground that can. |
| Daily App Open | ricecal_daily_app_open | active_days: number; days_since_last_open: number &#124; null | `src/lib/analytics/engagement.ts`<br>`src/lib/startup.ts` | Launch or return to the foreground on a local calendar day with no earlier one; at most once per install per day. Sent only once the day is written to the phone; a full disk holds it back. |
| Onboarding Started | ricecal_onboarding_started | none | `app/(onboarding)/welcome.tsx` | Get started on welcome; each tap that starts the flow, not a welcome-screen render. |
| Onboarding Step Completed | ricecal_onboarding_step_completed | step: string; step_number: number | `src/features/onboarding/OnboardingStep.tsx`<br>`app/(onboarding)/target.tsx` | Primary advance on a named step, plus target submission; each advance. Secondary skips and the timed calculating step are not counted. |
| Onboarding Completed | ricecal_onboarding_completed | plan_direction: PlanDirection; referral_source: string | `app/(onboarding)/finish.tsx` | Onboarding profile save succeeds; each successful completion, before health/notification permission steps. |
| Login Link Requested | ricecal_login_link_requested | none | `src/data/auth.ts` | Email login-code/link request is accepted; each successful request, before the user returns to sign in. |
| Password Reset Requested | ricecal_password_reset_requested | none | `src/data/auth.ts` | Password-reset request returns, from sign-in's "Forgot your password?" or the same link in Settings' change-password sheet; each request, without revealing whether an account exists. |
| Signed In | ricecal_signed_in | method: SignInMethod; is_new_account: boolean | `src/data/auth.ts` | An explicit Apple, Google, email-link/code or password sign-in succeeds; each success. Restored sessions/token refreshes are not acquisitions. |
| Sign In Failed | ricecal_sign_in_failed | method: SignInMethod; reason: 'cancelled' &#124; 'unavailable' &#124; 'error' | `src/data/auth.ts` | Instrumented Apple/Google sign-in rejection or cancellation; each reported result. Email/password failures are not covered by this event. |
| Signed Out | ricecal_signed_out | none | `src/data/auth.ts`<br>`src/lib/analytics/client.ts` | Explicit sign-out completes; each completion, before resetting analytics identity. |
| Account Deleted | ricecal_account_deleted | none | `src/data/auth.ts` | Server confirms account deletion; each success, before clearing the PostHog person and signing out. |
| Log Sheet Opened | ricecal_log_sheet_opened | panel: string; date_offset: number | `app/log/index.tsx` | Log sheet opens; once per presentation using its actual initial panel (explicit link, remembered choice, then camera) and selected date, not on panel changes. |
| Meal Logged | ricecal_meal_logged | method: LogMethod; date_offset: number; with_note?: boolean; located?: boolean | `src/data/entries.ts`<br>`src/data/snap.ts` | Local insert succeeds, or camera/describe starts its optimistic row; once per logging action, not per decomposed food component. `with_note` only on camera. `located` only when the meal is tagged with a place or the automatic tag was asked for. |
| Meal Scan Completed | ricecal_meal_scan_completed | method: 'camera' &#124; 'describe'; outcome: ScanOutcome; duration_ms: number; tier: number &#124; null; components: number | `src/data/snap.ts` | Camera/describe request reaches a reported outcome; once per attempt, including refusals, empty food, failure and detached requests. A meal that could not be sent for want of a connection (offline at the shutter, or an upload with no answer) is queued and sends nothing then; it reports once when `SnapQueue` sends it, and `duration_ms` runs from that send, not the shutter. |
| Barcode Scanned | ricecal_barcode_scanned | outcome: 'found' &#124; 'not_found' &#124; 'error' | `app/log/food/[id].tsx` | Barcode lookup settles; once per barcode value on the mounted food route. Reopening the route can count again. |
| Entry Updated | ricecal_entry_updated | changed: string[] | `src/data/entries.ts` | Entry update succeeds; each successful save, with names of changed fields. |
| Locations Toggled | ricecal_locations_toggled | enabled: boolean; source: 'settings' &#124; 'offer' &#124; 'announcement' | `src/features/places/components/LocationsSettingsCard.tsx`<br>`src/features/places/components/LocationsOffer.tsx`<br>`src/features/news/AnnouncementCard.tsx` | The Locations switch in Personalisation changes, or Turn on Locations is tapped on the one-time offer or the 1.3.0 news card's places page; once per change. |
| Meal Location Set | ricecal_meal_location_set | source: 'current' &#124; 'nearby' &#124; 'recent' &#124; 'search' | `app/log/food/[id].tsx` | A place picked by hand in the picker is saved on an entry, or a composed entry carrying one is added; once per successful save. `current` is the pin left on an unlisted spot, `nearby` a place from the Nearby list or its pins, `recent` a recent-place chip, `search` a search result. The automatic tag is Meal Logged's `located`. |
| Food Map Opened | ricecal_food_map_opened | places: number | `src/features/places/FoodMapScreen.tsx` | The food map's tagged meals arrive; once per visit, with the places in the opening period. |
| Locations Offer Shown | ricecal_locations_offer_shown | none | `src/features/places/components/LocationsOffer.tsx` | The "Remember where you eat?" sheet is put up; at most once per phone and account. |
| Entry Deleted | ricecal_entry_deleted | source: string | `src/data/entries.ts` | Entry deletion succeeds; each successful deletion, with the calling source or unknown. |
| Entry Refined | ricecal_entry_refined | outcome: 'applied' &#124; 'not_applied' &#124; 'failed' &#124; 'limit_reached' &#124; 'not_entitled'; from_chip: boolean; duration_ms: number | `src/data/scan.ts` | Refinement attempt reaches its outcome; each attempt, including refusal/failure and no applied change. |
| Food Searched | ricecal_food_searched | results: number; query_length: number | `src/features/logging/FoodSearchPanel.tsx` | Catalogue query has a settled results/empty answer for 1,200 ms after the 140 ms input debounce; changed nonempty queries only. History/own-food filtering is excluded. |
| Food Picked | ricecal_food_picked | position: number; results: number; source?: 'history' &#124; 'recipe' | `src/features/logging/FoodSearchPanel.tsx` | Catalogue, own recipe or history result is opened; each selection. Opening a result does not prove it was logged. |
| Paywall Shown | ricecal_paywall_shown | screen: PaywallScreen; trigger: ProFeature &#124; ProOffer &#124; PaywallScreen | `src/data/refusals.ts`<br>`src/features/paywall/tracking.ts`<br>`src/features/paywall/useProNudge.ts`<br>`app/reviews/[id].tsx` | A Pro refusal/review redirect or the Pro offer requests navigation, or the intro paywall mounts; repeated visits count. The Pro offer is the standing offer (`nudge`) at most once per two-day per-account paywall clock, or in its place a milestone (`nudge_streak`, `nudge_goal`) once per account per milestone; account/entitlement changes cancel its pending timer and the clock is checked again before sending. |
| Plan Selected | ricecal_plan_selected | screen: PaywallScreen; plan: Plan | `src/features/paywall/PaywallOffer.tsx` | Paywall plan changes; each change. The default selected plan emits nothing until changed. |
| Purchase Started | ricecal_purchase_started | screen: PaywallScreen; plan: Plan | `src/features/paywall/tracking.ts` | An available checkout is requested; once per accepted attempt, before offering lookup/store call. A missing configuration warning emits nothing. |
| Purchase Abandoned | ricecal_purchase_abandoned | screen: PaywallScreen; plan: Plan; reason: 'cancelled' &#124; 'unavailable' &#124; 'error' | `src/features/paywall/tracking.ts` | Checkout/entitlement-wait path throws; once per caught attempt. A post-purchase entitlement-wait error can also reach this event. |
| Restore Requested | ricecal_restore_requested | outcome: 'restored' &#124; 'nothing' &#124; 'unavailable' | `src/features/paywall/PaywallOffer.tsx` | Restore returns restored/nothing, or configuration is unavailable; once per reported result. A thrown restore is shown as an error without this event. |
| Manage Subscription Opened | ricecal_manage_subscription_opened | intent: 'cancel' &#124; 'switch' &#124; 'manage'; source: 'subscription' &#124; 'account' | `src/data/purchases.ts` | Store subscription-management navigation is requested; each request, before the external page is opened. It does not confirm a cancellation or switch. |
| Share Platform Opened | ricecal_share_platform_opened | platform: string | `app/settings/share.tsx` | Share-and-earn platform shortcut is tapped; each tap, before the external handoff. |
| Share Claim Opened | ricecal_share_claim_opened | none | `app/settings/share.tsx` | Discord claim link is requested; each tap. It does not prove the claim or promotional grant was accepted. |
| Health Connected | ricecal_health_connected | provider: string; granted: boolean; days: number | `src/data/health-sync.ts` | Connection/permission flow returns; each successful flow result, including granted false. Background health sync is excluded. |
| Health Disconnected | ricecal_health_disconnected | provider: string | `src/data/activity.ts` | Health disconnect mutation succeeds; each success. |
| Reminder Toggled | ricecal_reminder_toggled | meal: string; enabled: boolean | `src/data/settings.ts` | Meal reminder setting mutation succeeds; each successful write. |
| Notification Opened | ricecal_notification_opened | kind: 'weekly' &#124; 'monthly' &#124; 'group_nudge' &#124; 'group_invite' &#124; 'group_message' &#124; 'photo_removals' | `src/features/settings/useReportLinks.ts` | Recognized weekly/monthly report, group push or photo removal warning response is handled; each tap. A chat push (`data.chat`) is `group_message`, and so is a food and workout update digest, which carries the same payload; the jobs Worker's warning (`data.kind: 'photos'`) is `photo_removals`. Cold-launch response is cleared after reading; meal reminders are excluded. |
| Weight Logged | ricecal_weight_logged | none | `src/data/weight.ts` | Manual weight-log write succeeds; each success, without its value. Health-imported readings are excluded. |
| Recipe Saved | ricecal_recipe_saved | is_new: boolean; ingredients: number; servings: number | `src/data/recipes.ts` | Recipe save succeeds; once per form, with the ingredient/serving counts of its first write. What was typed while that one was out is saved but not counted. |
| Recipe Drafted | ricecal_recipe_drafted | source: 'photo' &#124; 'text'; outcome: 'drafted' &#124; 'empty' &#124; 'failed' &#124; 'limit_reached' &#124; 'not_entitled' | `src/data/recipes.ts` | Photo/text drafting reaches its outcome; each attempt, including refusals, empty and failure. It does not prove a recipe was saved. |
| Recipe Published | ricecal_recipe_published | outcome: 'approved' &#124; 'rejected' &#124; 'pending' | `src/data/recipes.ts` | Turning a recipe public; once per publish, with the status `set_recipe_public` returns, which is always `approved` since the publish review was removed. `rejected` and `pending`, and an event on saving an edit to a public recipe, come only from older builds. Unpublishing emits nothing. |
| Recipe Imported | ricecal_recipe_imported | platform: string; outcome: ImportOutcome | `src/data/recipes.ts` | An import of a cooking video answers; each attempt, once, including refusals and failures. `imported` and `existing` mean a recipe is on the user's shelf (written by the server); the link itself is never sent. A request lost within five seconds is sent again inside the same attempt, so `offline` means two lost requests, or one slow one. |
| Recipe Copied | ricecal_recipe_copied | none | `src/data/recipes.ts` | Copying a community recipe succeeds; each successful copy. |
| Recipe Reported | ricecal_recipe_reported | reason: ReportReason | `src/data/moderation.ts` | Moderation report write succeeds; each successful report, with its controlled reason only. |
| Author Blocked | ricecal_author_blocked | none | `src/data/moderation.ts` | Blocking an author succeeds; each success, without the author identity. |
| Review Opened | ricecal_review_opened | kind: 'week' &#124; 'month' | `app/reviews/[id].tsx` | Review period resolves; once per resolved period in a mounted route. Locked reviews count before redirecting; this is not a read-completion event. |
| Review Card Shared | ricecal_review_card_shared | kind: 'week' &#124; 'month' | `app/reviews/[id].tsx` | Card share helper reports sent; each card send. Android share intent cannot confirm completion. |
| Group Created | ricecal_group_created | visibility: 'private' &#124; 'public' | `src/features/groups/Home.tsx` | `create_group` returned a group id; each group made. |
| Group Joined | ricecal_group_joined | via: 'invite' &#124; 'public' | `src/features/groups/Home.tsx` | `respond_to_group_invite` with accept, or `join_group` from the public list, returned; each join. Declines send nothing. |
| Group Invite Sent | ricecal_group_invite_sent | by: 'handle' &#124; 'email' | `src/features/groups/InviteSheet.tsx` | `invite_to_group` answered; each invite, typed or tapped from Suggested (always `handle`). An email counts whether or not it found an account, since the app cannot tell; a handle that finds nobody sends nothing; the push is separate and best effort. |
| Group Nudge Sent | ricecal_group_nudge_sent | meal: 'breakfast' &#124; 'lunch' &#124; 'dinner' | `src/features/groups/Board.tsx` | `nudge_group_member` accepted the nudge; each nudge. A nudge refused for the hourly cooldown sends nothing. |
| Group Reaction Set | ricecal_group_reaction_set | reaction: 'like' &#124; 'dislike' | `src/features/groups/MealSheet.tsx` | A like or dislike tapped on a member's food, in the meal sheet or on a food card in the chat (`Thumbs`); each set, before the write settles. Clearing a reaction sends nothing. |
| Group Message Sent | ricecal_group_message_sent | none | `src/features/groups/Chat.tsx` | `send_group_message` returned; each message. Never carries the text. |
| Meal Shared | ricecal_meal_shared | picture: 'photo' &#124; 'drawing' | `app/log/food/[id].tsx` | Meal picture share helper reports sent; each send. Android share intent cannot confirm completion. |
| Meal Photo Saved | ricecal_meal_photo_saved | outcome: 'saved' &#124; 'denied' &#124; 'failed' | `src/features/shared/PhotoViewer.tsx` | Save on the full-screen photo of an entry settles; each tap that finishes, whatever its outcome. A binary without the photo library module shows no Save and sends nothing. |
| Workout Started | ricecal_workout_started | source: WorkoutSource; exercises: number | `src/features/workouts/start.tsx`<br>`src/features/workouts/StartWorkoutSheet.tsx` | A workout is opened on the logger from empty, a routine, a template, a past workout repeated, or Today's add button (its sheet starts a routine or an empty workout); once per start, including one that is later discarded. `source: past` appears only in data from builds that still had "Log a past workout". |
| Workout Finished | ricecal_workout_finished | exercises: number; sets: number; duration_min: number; from_routine: boolean; saved_to_health: boolean; queued: boolean | `src/features/workouts/WorkoutForm.tsx`<br>`app/workout/finish.tsx` | Save of a finished workout returns, either from the server or into the phone's outbox (`queued: true`); once per save. Editing a saved workout later emits nothing, and a queued save landing later is not a second event. |
| Workout Discarded | ricecal_workout_discarded | sets: number; minutes: number | `src/features/workouts/start.tsx` | A running workout is thrown away from the logger, the "still training?" prompt, or by starting another over it; once per discard, with its ticked sets and minutes. |
| Routine Saved | ricecal_routine_saved | is_new: boolean; exercises: number; from_template: boolean | `src/data/workouts.ts` | A routine insert or update succeeds, including a template added to the user's routines, a workout saved as one, or a finished workout updating the routine it started from; each success, with counts only. |
| Workouts Imported | ricecal_workouts_imported | source: 'strong' &#124; 'hevy'; workouts: number; existing: number; failed: number; custom_exercises: number | `app/workout/import.tsx` | A Strong or Hevy CSV import finishes, whether every workout saved or some were refused; once per finished run, with counts only. `custom_exercises` is how many the run created. A run stopped by a lost connection sends nothing; a retry that finishes sends its own. |
| Widget Added | ricecal_widget_added | widget: WidgetKind | `src/features/widgets/adoption.ts` | Foreground poll detects a widget kind absent from the previous stored set; one per newly observed kind. The first poll is a silent baseline. A poll that cannot store the new set (a full disk) reports nothing, and the first poll that can reports the change. |
| Widget Removed | ricecal_widget_removed | widget: WidgetKind | `src/features/widgets/adoption.ts` | Foreground poll detects a previously stored widget kind absent now; one per removed kind. Intermediate add/remove changes between polls can be missed. Held back like Widget Added while the new set cannot be stored. |
| Widget Opened | ricecal_widget_opened | widget: WidgetKind; target: WidgetTarget | `app/widget/[action].tsx` | Supported widget deep link is handled; once per handled widget route. Legacy recipes target remains a valid reported value. |
| Widget Water Added | ricecal_widget_water_added | preset: number | `src/features/widgets/WidgetSync.tsx` | Queued home-screen water action successfully syncs on app foreground; one per successful queued action, recorded at sync time. Completion after the owning account leaves is not attributed to its successor. |
| Widget Customised | ricecal_widget_customised | widget: WidgetKind; finish: WidgetFinish; accent: WidgetAccent | `app/settings/widgets/[kind].tsx` | A widget's page is left with a look other than the one it opened on; at most once per visit, with the look it ended on. Trying several is one event, and putting it back is none. A free account customising a locked Pro widget counts. |
| Rating Prompt Shown | ricecal_rating_prompt_shown | trigger: RatingTrigger | `src/lib/rating/prompt.ts` | App rating question is delivered to a listener; each delivery, including manual requests. It does not prove the store review dialog appeared. |
| Rating Prompt Skipped | ricecal_rating_prompt_skipped | trigger: RatingTrigger; reason: RatingSkipReason | `src/lib/rating/prompt.ts` | Automatic meal/review checkpoint fails a gate; once per tested checkpoint, with the first failing reason. Not every logged meal. |
| Rating Prompt Answered | ricecal_rating_prompt_answered | trigger: RatingTrigger; answer: 'liked' &#124; 'disliked' &#124; 'dismissed' | `src/lib/rating/prompt.ts` | App rating question receives liked/disliked/dismissed; each answer. It does not report a store rating. |
| Rating Feedback Opened | ricecal_rating_feedback_opened | trigger: RatingTrigger | `src/lib/rating/prompt.ts` | Feedback link after disliking is requested; each request, without claiming a message was sent. |
| Announcement Shown | ricecal_announcement_shown | announcement: string; source: AnnouncementSource | `src/features/news/AnnouncementCard.tsx` | The native modal reports the card on screen (`onShow`): `launch` at most once per account per run of the app, `settings` each time one is opened from the News list. A card iOS refuses to present is not counted. |
| Announcement CTA Tapped | ricecal_announcement_cta_tapped | announcement: string; source: AnnouncementSource; cta: AnnouncementCta; page: number | `src/features/news/AnnouncementCard.tsx` | A page's button is tapped; each tap, before the destination screen opens, with the page it was on. It does not prove anything was changed there. |
| Announcement Dismissed | ricecal_announcement_dismissed | announcement: string; source: AnnouncementSource; via: 'done' &#124; 'close'; page: number | `src/features/news/AnnouncementCard.tsx` | The card closes without a page's button: "Got it" on the last page (`done`), or the cross, scrim or back gesture on any (`close`); once per close, with the page it closed on. Next and swiping between pages send nothing. |
| Auto Post Toggled | ricecal_auto_post_toggled | kind: 'foods' &#124; 'workouts'; enabled: boolean | `app/settings/account.tsx` | An Auto post foods or workouts switch on Edit profile is saved; each successful write. Onboarding's default and an announcement switching it on send nothing. |
| Money2Time Ad Opened | ricecal_money2_time_ad_opened | none | `app/(tabs)/me.tsx` | The Money2Time card under Me is tapped and its sheet opens; each tap. Only free accounts see the card, once the entitlement has answered. |
| Money2Time Store Opened | ricecal_money2_time_store_opened | none | `src/features/settings/Money2TimeSheet.tsx`, `src/features/settings/StudioCard.tsx` | The sheet's button, or the Money2Time row on the Version page, hands over to the App Store, Google Play or the website; each tap, before the store opens. It does not prove an install. |
<!-- analytics-app-events:end -->

### Common context and provider conversion

The app event table lists custom payload keys. PostHog also adds its SDK-managed
platform, device, app version, `$session_id` and identity, and the app registers
`app_variant` (`production`, `preview`, `simulator` or `development`) on every
event, re-registered after every identity reset, beside `ota_bundle_id` and,
while an update is running, `ota_release` (the JavaScript this launch runs; see
[Over-the-air updates](#over-the-air-updates)). Those
SDK fields are not extra permitted diary fields. Firebase adds its own
app/device/session context. `entitled` is a PostHog super property and a GA4
user property after a known entitlement answer; early events can lack it. It is
the last reported state, not proof that the customer had a settled charge at
that instant.

| Contract | PostHog | GA4 |
| --- | --- | --- |
| Event name | Exact Title Case name in the app table | `ricecal_` + snake_case, maximum 40 characters; all 74 mappings are tested for uniqueness |
| Event keys | Typed keys as written | Normalized snake_case, maximum 40 characters; reserved/invalid prefixes handled in `ga4.ts` |
| String values | Typed payload as supplied | Maximum 100 characters |
| Booleans | `true` / `false` | Numeric `1` / `0`; website booleans use separate `yes` / `no` mappings |
| `changed` array | Array of changed field names | Comma-separated string, maximum 100 characters |
| Null, undefined or unsupported event values | SDK behavior applies to typed payload | Omitted; non-finite numbers are also dropped. A null scan `tier` is absent in GA4 |
| Custom event parameter limit | No extra app-side sampling or parameter cap | First 25 accepted parameters per call, before Firebase's own context |
| User property keys/values | Person properties preserve typed values, written only when changed | Keys maximum 24 characters; values stringified and limited to 36 characters; first 25 per call |
| Clearing user properties | Explicit null where supplied; account deletion unsets every app property | Null clears; undefined is omitted. Both `email` and `$email` are excluded |
| `date_offset` | Calendar-day offset computed on the phone | Same numeric value: 0 today, positive for past dates, negative for future dates; invalid date inputs fall back to 0 |
| Event timing | Client time at capture; PostHog batches every 30 s or 20 events and keeps its queue on disk | Client/SDK timing. Widget water events are recorded when queued actions sync, not at the original home-screen tap |

The converter is `apps/mobile/src/lib/analytics/ga4.ts`; shared derivations are
in `props.ts`. GA4 dimensions and metrics are report configuration, not additional
producers. Registration does not backfill historical custom definitions.

### Property vocabulary and interpretation

Inline unions are shown in the app table. These shared aliases and derived fields
complete that contract; a field typed `string` is not permission to send arbitrary
user text. Extend the source type and these tables together when its domain changes.

| Property / alias | Current values or meaning | Source / reporting limit |
| --- | --- | --- |
| `method` / `LogMethod` | `camera`, `describe`, `search`, `barcode`, `recipe`, `quick_add`, `history` | `events.ts`; compare logging actions, not individual food components |
| `method` / `SignInMethod` | `apple`, `google`, `email`, `password` | `email` means code/link. Failure coverage currently covers Apple/Google only |
| `screen` / `PaywallScreen` | `hard`, `intro` | Paywall surfaces below; no generic screen-view event. `reminder` and `ended` appear only in data from app versions released before those two screens were deleted; no build ever navigated to them |
| `trigger` / `ProFeature` | `camera`, `describe`, `refine`, `read_recipe`, `new_recipe`, `video_import`, `new_routine`, `new_group`, `group_icon`, `widgets`, `photo_retention`, `trend_range`, `workout_range`, `review`, `avatar`, `nudge_streak`, `nudge_goal` | Refused capability or milestone offer; trial expiration is a paywall screen value, not a feature. `suggest` appears only from versions released before "what to eat next" was removed |
| `trigger` / `ProOffer` | `nudge` | The standing two-day offer, which refused nothing and so has no toast sentence. Sent by builds before the milestone offers and again from the build that restored it; the versions between send none |
| `plan` / `Plan` | `monthly`, `yearly`, `lifetime` | Offered choice, not a price or proof of purchase |
| `outcome` / `ScanOutcome` | `logged`, `no_food`, `failed`, `detached`, `limit_reached`, `not_entitled` | `detached` stops client observation while the backend can still complete; do not classify it as definite failure |
| `outcome` / `ImportOutcome` | `imported`, `existing`, `limit_reached`, `unsupported_link`, `unreadable`, `not_recipe`, `too_long`, `failed`, `busy`, `offline` | `data/recipes.ts` (`Recipe Imported`); `imported` and `existing` mean the server wrote a recipe to the shelf, the rest are its refusal codes, and `offline` is a request with no answer (after one quick retry, see `Recipe Imported`) |
| `meal` / `Meal` | `breakfast`, `lunch`, `dinner`, `snack` | `data/types.ts` / database enum; reminder category only |
| `plan_direction` | `lose`, `gain`, `maintain` | Locally derived; a missing target or absolute target/current weight difference below 0.5 kg means maintain. Body values never leave the app through analytics |
| `activity_level` | `sedentary`, `light`, `onFeet`, `veryActive` | Client vocabulary; normalized from database spellings |
| `step`, `step_number` | `how` 1, `setup` 2, `about` 3, `activity` 4, `workouts` 5, `social` 6, `source` 7, `calculating` 8, `target` 9, `account` 10, `health` 11, `notifications` 12 | `features/onboarding/steps.ts`; calculating has no completion event, and secondary skips do not emit one. `how`, `workouts` and `social` exist since the onboarding revamp; before it `setup` was 1 and the rest followed in the same order, so a funnel keyed on `step` rather than `step_number` reads across the change |
| `referral_source` | `xiaohongshu`, `instagram`, `tiktok`, `youtube`, `threads`, `facebook`, `reddit`, `friend`, `other`, `appStore`, `googlePlay` | `app/(onboarding)/source.tsx`; selected answer, not verified acquisition attribution |
| Log-sheet `panel` | `camera`, `describe`, `search` | `app/log/index.tsx`; legacy `barcode`/`label` map to camera and `recipes` maps to search. Initial panel only |
| Camera `with_note` | `true` when words were added after the shutter; `false` for Skip, an empty note, the setting switched off, the packet-label handoff, or a device with no camera (no photo, so no note is sent) | `data/snap.ts`; camera `Meal Logged` only, absent on every other method. The note's text is diary content and is never sent |
| Entry `changed` | Any supplied patch fields among `when`, `quantity`, `plate`, `serving`, `name`, `note`, `icon`, `photo`, `overrides`, `location` | `data/entries.ts`; field names only, never edited values |
| Share `platform` | `instagram`, `tiktok`, `xiaohongshu`, `facebook`, `threads`, `x` | `features/settings/social.ts`; requested external shortcut, not verified sharing |
| Import `platform` | `instagram`, `tiktok`, `youtube`, `x`, `threads`, `facebook`, `rednote`, or `unknown` | `data/recipes.ts` (`Recipe Imported`); the platform the server read the link as, never the link or the post |
| Entry deletion `source` | Calling source string, or `unknown` when absent | `data/entries.ts`; not an unrestricted note or an automatic screen name |
| Health `provider` | Production providers `apple_health`, `health_connect`; database also declares `demo` for demo data | `lib/health/index.ts`, `database.types.ts`; count connection decisions separately from imported readings |
| `widget` / `WidgetKind` | `kcal`, `water`, `weight`, `day`, `quick_log`, `today`; and in builds after 1.7.1 `bowl`, `macros`, `streak`, `rhythm`, `plate`, `calendar`, and `lock` on iOS | Native widget module; installed count measures kinds, not the number of widget instances |
| Widget `target` | `open`, `camera`, `search`, `barcode`, `recipes`, `water`, `weight`, `pro` | Legacy recipes deep links still report recipes while opening My recipes. `pro` is a locked widget tapped on a free account; it opens that widget's page |
| Widget `finish`, `accent` | `plain`, `soft`, `bold`; `pandan`, `hibiscus`, `kaya`, `water`, `teh` | `features/widgets/look.ts`; a chosen look, nothing from the diary |
| Moderation `reason` / `ReportReason` | `inappropriate`, `spam`, `dangerous`, `stolen` | Controlled report category; no recipe, author or report text |
| Rating `trigger` / `RatingTrigger` | `meal_milestone`, `review_opened`, `manual` | App rating question, not a store review result |
| Rating skip `reason` / `RatingSkipReason` | `too_soon_after_install`, `too_soon_after_update`, `too_few_meals`, `too_few_active_days`, `asked_recently`, `asked_on_this_version` | `lib/rating/state.ts`; first failing gate at a checkpoint |
| Counts and durations | `results`, `position`, `ingredients`, `servings`, `components`, `count`, `days`, `duration_ms`, `tier` | Shape/operation diagnostics. Search result counts/positions describe the answer or selected result, not diary nutrition |
| Widget water `preset` | Home-screen action preset volume | Widget action choice; no daily water total or diary history |
| `announcement` | An id from `features/news/announcements.ts`, lowercase letters, digits and underscores (checked by `see_announcements`); currently `widgets_2026_12`, `update_1_4_0_2026_12`, `update_1_3_0_2026_11`, `groups_2026_10` and `feed_auto_share_2026_10` | Never free text; a renamed id is a new announcement |
| Workout `source` / `WorkoutSource` | `empty`, `routine`, `template`, `repeat`, `today` | `empty` is the Workouts page's start button and the exercise page; `today` is an empty workout from Today's add button, in builds after 1.4.1 (a routine picked there is `routine`); `past` only in data from builds that still had "Log a past workout" |
| `source` / `AnnouncementSource` | `launch`, `settings` | `launch` is the card the app puts over Today; `settings` is one opened from the News list under Me |
| `cta` / `AnnouncementCta` | `edit_profile`, `personalisation`, `groups`, `recipes`, `social`, `locations`, `add_activity`, `widgets` | Where a page's button leads, named for analytics; a tap, not a changed setting |
| Announcement `via` | `done` ("Got it" on the last page), `close` (cross, scrim or back gesture) | Closing without a page's button |
| Announcement `page` | The page, from 1, that the button was tapped or the card closed on | How far people read is `Dismissed` broken down by `page`; `done` is always the last page |
| Group `visibility`, `via`, `by`, `meal`, `reaction` | `private`/`public`; `invite`/`public`; `handle`/`email` (an email address typed into the invite field); `breakfast`/`lunch`/`dinner` (the board column, not the diary's `Meal`); `like`/`dislike` | `src/lib/analytics/events.ts`; never a group name, a handle, an address, a food or a message |
| Auto post `kind`, `enabled` | `foods` or `workouts`; the new switch value | Edit profile switches only; onboarding's default and the announcement's switch-on send nothing |

### Instrumented surfaces, paywalls and frequency gates

| Surface / source | Instrumented decision | Gate / implication |
| --- | --- | --- |
| Installs and active days | `First App Open` once per install, `Daily App Open` once per local day | Handset facts, not account facts: an install shared by two accounts sends one a day. An existing install updating never sends `First App Open` |
| Welcome and onboarding | Start, primary step advance, successful profile completion | Repeated starts/advances count. Completion precedes permission steps, so requiring every step as a conversion prerequisite excludes valid users |
| Account and sign-in | Explicit login requests/results, sign-out and deletion | Restored sessions are not Signed In. No complete email/password failure funnel exists |
| Log sheet, food route and data mutations | Sheet entry, catalogue answer/selection, logging, scan/refinement outcome, entry edits/deletes | Search debounces; mutations distinguish intent/optimistic inserts from confirmed success as listed above |
| Recipes | Draft/save/publish/copy/report/block | Public moderation outcomes count separately; a draft is not a meal or a saved recipe. `Suggestions Shown` appears only in data from app versions released before "what to eat next" was removed |
| Activity, reminders and reports | Health connection/disconnection, reminder writes, report notification taps and review opens/shares | No background health-import events. Locked review opens count before the paywall redirect |
| Workouts | Workout started (by source), finished, discarded; routine saved | Started counts discarded workouts too, so finished over started is the completion rate. Finished fires on the save returning, queued saves included (`queued: true`); a queued save that lands later and edits to a saved workout send nothing. Rest timers, sets and records are not tracked |
| Home-screen widgets | Observed kind additions/removals, supported deep links and queued water actions | First observation is a silent baseline; later foreground diffs can miss intermediate changes. Stored baseline belongs to the handset, not reset on account switches. Each account gets the current count without fabricated add/remove events; results from a cancelled account's poll are discarded even if it returns |
| Share and subscription management | External handoff request or share helper result | A browser/store/share-sheet handoff does not prove a message, claim, cancellation or store review was completed |
| Hard paywall `/paywall` | `Paywall Shown` with `screen: hard` and refused `ProFeature` | `data/refusals.ts` records before navigation; review redirects also record. Free camera allowance is two scans/day (three on accounts made before the free-scan experiment ended); a further refusal can reach camera trigger |
| Intro paywall | `Paywall Shown` with `intro` as screen and trigger | `useTrackPaywallShown` records once per mounted presentation; revisits count again |
| Standing Pro offer | `Paywall Shown`, `screen: hard`, `trigger: nudge` | At timer scheduling: no milestone due, the streak loaded, known free entitlement, tutorial already offered, profile loaded with no announcement due or claimed this launch, due per-account clock and not offered in this mounted launch. No toast. Account/entitlement changes cancel the timer; a newly eligible account schedules its own. Any recorded paywall restarts the two-day clock, which is rechecked when the timer fires |
| Milestone Pro offer | `Paywall Shown`, `screen: hard`, `trigger: nudge_streak` or `nudge_goal` | At timer scheduling: a milestone not yet offered to this account (a 7 day logging streak, or the newest weigh-in reaching the goal weight from the side the oldest started on), known free entitlement, tutorial already offered, profile loaded with no announcement due or claimed this launch, due per-account clock and not offered in this mounted launch. Account/entitlement changes cancel the timer; a newly eligible account schedules its own. Any recorded paywall restarts the two-day clock, which is rechecked when the timer fires; a milestone reached inside it stays owed |
| Checkout | Optional plan change, checkout attempt and caught cancellation/error | Default selection sends no Plan Selected. Purchase Started precedes offering lookup. Purchase Abandoned can include a post-purchase entitlement-wait error |
| Restore | Returned restored/nothing or unavailable result | Restore Requested is a result event; thrown restores have no row. Restoration never adds settled revenue |
| Automatic rating checkpoints | Crossing each 15-meal boundary; second unlocked review read, then each fifth read | Gates require five days since install, two since version change, at least 15 meals, three active days, 60 days since last ask and no ask on this version |
| Manual rating request | App rating question requested manually | Bypasses automatic gates. Answers still update the cooldown; shown/answered is not a published store rating |
| News announcements | `Announcement Shown`, then `CTA Tapped` or `Dismissed`, by `source` | Counted from `onShow`. `launch` is the newest card, once per account unless its seen write fails (then it is shown again on a later launch); `settings` repeats per open. The launch card skips the launch the tour is offered on, and the Pro nudge skips any launch with one due |
| Groups | Created, joined, invite sent, nudge sent, reaction set, message sent | Each fires after the server accepted the write, except Reaction Set, which fires on the tap. Board views, day swipes and chat reads are not tracked |
| Auto post switches | `Auto Post Toggled` by `kind` and `enabled` | Only the Edit profile switches. The onboarding default and the announcement's switch-on are writes, not events |
| Meal locations | `Locations Toggled` by `source`, `Meal Location Set` by `source`, `Food Map Opened`, `Locations Offer Shown` | No coordinate, place name, address or search text is ever sent. The automatic tag is `Meal Logged`'s `located`, which on the camera and describe paths says the scan asked for a place, not that one landed |

### Product reports and funnel definitions

| Product question | Events / segmentation | Interpretation |
| --- | --- | --- |
| How many people use the app, and do they come back? | `Daily App Open` unique users (DAU/WAU/MAU, stickiness); retention from `First App Open` or `Onboarding Completed` to `Daily App Open`; `days_since_last_open` for resurrection | One event per install per local day, so counts are users, not sessions. Starts at 1.0.14; older versions send nothing until updated |
| Do new users finish setup? | First App Open → Onboarding Started → Onboarding Completed; inspect step/step_number and referral_source | Count unique users as well as total starts. Permission steps happen after completion; skips/calculating make a twelve-event mandatory funnel invalid |
| Do they keep logging? | Retention from `Onboarding Completed` to `Meal Logged`; `Meal Logged` by method | The logging habit is the core retention metric for a diary |
| Which logging method is used? | Meal Logged by method, date_offset and last known entitled | One logging action can yield several component rows. Camera/describe includes optimistic work; use scan outcomes and database completion to measure successful persisted meals |
| Is catalogue search useful? | Food Searched → Food Picked, then Meal Logged with matching method | Catalogue only; counts describe settled answers. Picked is not saved. Keep mobile/web streams separate before comparing result positions or query behavior |
| Are scans/refinements reliable? | Meal Scan Completed or Entry Refined by outcome, duration_ms and entitled; `$ai_generation` latency, errors and cost by span | Refusals are product limits, not service failures; detached scans can complete later. The AI trace and the app event share the session when the app sent its header |
| Which feature creates purchase intent? | Paywall Shown → Purchase Started; break down trigger, screen and plan | Plan Selected is optional, so a funnel through it measures the plan-changing cohort, not all checkout conversion |
| Which attempts become paid charges? | App intent alongside positive RevenueCat initial/trial-converted/renewal/non-subscription events | Use RevenueCat for settled charges. Trial starts, restore, ordinary cancellation and Purchase Abandoned are not definitive paid/unpaid evidence |
| Do people adopt widgets? | Widget Added/Removed, Widget Opened and Widget Customised; `widgets_installed` person property | Widget baseline is not lifetime first-use; kinds are not instances |
| Are reports/reminders useful? | Notification Opened, Review Opened and Review Card Shared by kind | Notification taps exclude meal reminders; locked review opens count. Open/share does not prove the full report was read |
| Why did they drop off or crash? | Session replays linked from a funnel step or an exception; `$exception` by issue | Replays are sampled; absence of a replay is not absence of the problem |
| Does the public site drive demand? | Website `$pageview` → App Download Clicked, by placement/target/live and region | Clicks are acquisition intent; no browser-to-account installation or purchase join is implemented |
| Do announcements land? | Announcement Shown (`source: launch`) → Announcement CTA Tapped or Dismissed, by announcement and `page`; Auto Post Toggled with `enabled: false` afterwards | A tap is intent, not a change. For the 1.1.0 announcement, opting out of auto post after it is the toggle event; auto post was already on when the card appeared |
| Are rating prompts timely? | Rating Prompt Skipped/Shown/Answered, by trigger/reason | Skips are checkpoint results. Liked/disliked/dismissed is the app question; no star rating or store review completion is collected |

Use unique users for adoption/conversion and event totals for operation volume.
Order funnels with the product's actual optional steps. Use `Daily App Open` for
retention and RevenueCat for finance; neither is the count of custom app events.

### Website product analytics

The public acquisition site is `apps/web` (see [The website](#the-website)).
Its emitter, `apps/web/src/lib/analytics.ts`, declares every event in `EVENTS`,
and this section is its contract. `apps/web/scripts/analytics-inventory.test.mjs`
checks that every name in `EVENTS` has a row in the table below and that each
row's source files exist in `apps/web`; the Web workflow runs it, so a website
pull request is checked without the app's. The payloads, mappings and gates are
still read by hand, so update this section in the same change as the code.

The website reports to the same PostHog project (`659954`) as the app. GA4
shares RiceCal property `553863111` through web stream `15786444693`, public
measurement ID `G-5Q45RV0KMX`, and Firebase web app
`1:829952813471:web:3af4db99307026f954b5aa`. Website code does not identify a
Supabase account or send RevenueCat attributes/charges, so its events are
anonymous and create no PostHog person. Shared names (`Food Searched`) and GA4
names require a platform or `$lib` filter in mobile reports.

<!-- analytics-website-events:start -->

| Website decision / frequency | PostHog name and custom properties | GA4 name and custom mapping | Source in apps/web |
| --- | --- | --- | --- |
| Public page entry/client path change; explicitly managed page view | `$pageview`: query-free `$current_url`, `path`, `page_type` | `page_view`: `content_group`, query-free `page_location`, `page_title`, safe `page_referrer` | `src/components/analytics.tsx` |
| Region selection changes | `Region Changed`: `from`, `to`, `fromLocalisedPage` | `ricecal_region_changed`: `region_from`, `region_to`, `from_localised_page` (`yes`/`no`) | `src/components/region-picker.tsx` |
| Search answer/error settles, not each keystroke or aborted request | `Food Searched`: `query`, `results`, `failed`, `source` | `ricecal_food_searched`: `query_length` (Unicode code points), `results`, `search_failed` (`yes`/`no`), `source`; no query text | `src/lib/use-food-search.ts` |
| Search/seeded result is chosen | `Search Result Clicked`: `query`, `rank`, `results`, `seeded`, `slug`, `source` | `ricecal_food_picked`: public `content_id`, `content_type: food`, `position`, `results`, `source`; no query text or separate seeded boolean | `src/lib/use-food-search.ts` |
| Download/store call to action is pressed, before navigation | `App Download Clicked`: `placement`, `target`, `live`, optional `plan` | `ricecal_app_download_clicked`: `placement`, `target`, `link_live` (`yes`/`no`), optional `plan`; configured website key event | `src/components/download-link.tsx`, `src/components/store-buttons.tsx` |
| Contact form message is sent | `Contact Submitted`: `topic` only | `ricecal_contact_submitted`: `topic` only; no name, address or message | `src/app/contact/contact-form.tsx` |
<!-- analytics-website-events:end -->

| Website context / domain | Contract |
| --- | --- |
| `pageType` | `contact`, `country-dishes`, `country-home`, `dish`, `home`, `legal`, `other`; grouped page shape rather than tens of thousands of food paths |
| Download `placement` | `country-dishes`, `dish`, `final-cta`, `header`, `hero`, `pricing` |
| Download `target`, `plan` | `app_store`, `play_store`, `none`; optional `free` / `pro`. `live: false` means no live store handoff, including unresolved desktop/iPad detection; clicks are not installs |
| Contact `topic` | `Something is broken`, `Trouble logging a meal`, `A calorie figure looks wrong`, `Billing or subscription`, `Delete my account`, `Something else`; selected form category only |
| Search `source` | `chip` / `typed`; result clicks additionally use `seeded` |
| Search text | PostHog-only, normalized/capped at 80 characters; separate from mobile's no-search-text policy. GA4 receives length and counts only |
| Region / RegionSlug | `asia`, `china`, `hong-kong`, `india`, `indonesia`, `japan`, `malaysia`, `myanmar`, `pakistan`, `philippines`, `singapore`, `south-korea`, `sri-lanka`, `taiwan`, `thailand`, `vietnam`; PostHog `region` super property and GA4 `site_region` event parameter, not account identity |
| Campaign attribution | Six explicitly allowed `utm_campaign`, `utm_content`, `utm_id`, `utm_medium`, `utm_source`, `utm_term` values mapped to GA4 campaign fields, capped at 100 characters; PostHog records its own campaign/referrer context, with URLs cut to origin + path |
| URLs/referrers | GA4 location/referrer omit query strings; external referrer reduced to origin, internal referrer retains public path. Arbitrary URL parameters are not forwarded as page dimensions |
| Private recipe links | `/r/<token>` excluded before provider loading and checked again when tracking; never send the bearer token as a page URL |
| Production/preview gates | Both providers only on `ricecal.app` / `www.ricecal.app`; previews and localhost never report |
| Browser opt-out | Do Not Track `1` or `yes` prevents starting either provider |
| Automatic capture | PostHog autocapture, automatic page views, heatmaps and flags off; uncaught errors captured; replay at the project's sample rate with inputs masked, stopped on private recipe links. GA4 automatic pageview and Enhanced Measurement off; SDK session lifecycle remains separate |
| Delivery | Dynamic PostHog load queues at most 20 calls while starting. Leaving-page calls use immediate sendBeacon; GA4 manages its own transport. Neither guarantees delivery or delays navigation |
| Handoff success | Contact submission proves validation and a requested mail handoff, not delivered email; store click proves intent, not an installation |


#### How the website's tracking is set up

Both providers start only on `ricecal.app` and `www.ricecal.app`, and their
public identifiers (PostHog's project token, GA4's measurement ID) live in
`apps/web/src/lib/analytics.ts`. The site has no account and no cart; it has one
job, and only the six decisions above are worth the weight of an event. Adding
one means arguing it is worth that weight.

PostHog, beyond the six events:

- **Error tracking.** `capture_exceptions` sends uncaught errors and unhandled
  rejections as `$exception`, against the free tier's separate exception
  allowance.
- **Session replay.** Recorded at the project's sample rate (100% while that
  stays inside the free 5,000 web recordings a month),
  with every input masked and no network headers or bodies. A client navigation
  into a private recipe link stops the recording.
- **No feature flags here.** `advanced_disable_feature_flags` keeps page loads
  from counting as flag requests; flags are an app feature.
- **The URLs PostHog records itself** (`$current_url`, `$initial_current_url`,
  `$session_entry_url`) are cut to origin + path, external referrers to their
  origin, and ad click IDs (`gclid`, `fbclid`, …) dropped by
  `sanitizePostHogEvent`, so PostHog keeps the same URL and campaign context GA4
  does. Anything recorded on a private recipe link is dropped there too.
- **Settings live in the project.** IPs are discarded after GeoIP; web
  autocapture, heatmaps, console and performance capture are off; the
  authorized URLs are the two production hosts.

Analytics from before 12 October 2026 are in Mixpanel project `4054271`; they
were not migrated, and nothing sends to Mixpanel now.

The Google side belongs to the existing Firebase project and GA4 property,
because the website is the acquisition surface for the same app rather than a
second product:

- Firebase project `ricecal`, linked to GA4 account `350740029` and property
  **RiceCal** (`553863111`);
- Firebase web app **RiceCal Web**
  (`1:829952813471:web:3af4db99307026f954b5aa`), whose GA4 web stream is
  `15786444693`, points to `https://ricecal.app`, and has public measurement ID
  `G-5Q45RV0KMX`;
- verified Search Console domain `ricecal.app` linked to that web stream;
- Enhanced Measurement off. Page views are sent by this code, so history
  changes are not counted twice and GA never starts watching scrolls, outbound
  links or form interactions;
- Google Signals and advertising personalisation off at property level and in
  the tag; this is product measurement, not an advertising profile;
- `ricecal_app_download_clicked` marked as a key event;
- email redaction on, event and user-data retention at 14 months, and the
  activity-based retention reset off so the stated limit really is a limit;
- event-scoped custom dimensions for `site_region`, `placement`, `link_live`,
  `search_failed`, `region_from`, `region_to`, `from_localised_page` and `topic`.
  `search_failed` separates an unavailable catalogue from a valid zero-result
  answer. A seeded result already has `source: seeded`, so it does not consume a
  duplicate dimension. The website reuses the mobile plan's
  existing `source`, `target` and `plan` dimensions and its `query_length`,
  `results` and `position` metrics instead of consuming duplicate quota. GA's
  built-in content and page dimensions need no duplicate.

**One event for every download.** `placement` (`header`, `hero`, `pricing`,
`final-cta`, `dish`, `country-dishes`) is what makes the site one funnel, and it
is also why there is no scroll-depth tracking: the badges sit at the top of the
page, at the bottom of it and beside a dish, so where somebody converted already
says how far they read. `target` names the store either way, so a badge press
and a header press from the same device are one row; `live` is false whenever a
click reached no store, which today means a desktop or an iPad.

- **Campaign attribution is built in.** PostHog records `utm_*`,
  `$initial_referrer` and `$initial_referring_domain`. GA4 receives the six
  conventional `utm_*` campaign fields separately. Its page location and
  referrer omit every query string, so arbitrary URL parameters do not become
  page dimensions.
- **No production host, no analytics.** Local development and previews fetch
  neither the Google tag nor PostHog.
- **Both clients load after hydration.** PostHog is a dynamic import, keeping
  it out of the first load. GA4 is a `next/script` fetch. Calls made
  while either client is arriving are queued by its own loader.
- **No interaction is autocaptured.** PostHog autocapture and GA4 Enhanced
  Measurement are off. GA4 still produces its standard session lifecycle
  events, but clicks, searches, scrolls and forms only become product events
  when this code explicitly chooses them in `EVENTS`.
- **Nothing typed into the contact form reaches analytics.** Not the name, the address or
  the message, only which of six fixed topics was chosen. The search box is the
  one free-text field PostHog receives, capped at 80 characters. GA4 receives
  its length, source and result count instead; a free-text box cannot
  guarantee that somebody did not type identifying information.
- **A search is one event per answer, not per keystroke.** It is sent where the
  request resolves, so the three of four runs that `nasi` starts and aborts
  never count.
- **Clicks that leave the page use `trackLeaving`.** PostHog sends immediately
  over `sendBeacon`; GA's tag manages its own delivery. Neither call delays the
  store or mail-client navigation.
- **No RiceCal identity.** The site never calls either provider's identify or
  user-ID API. PostHog's project discards IPs after GeoIP; GA4 has its normal pseudonymous browser
  client ID but receives no account identifier, name or email from this site.
- **Do Not Track is honoured before loading.** A reader who has it set fetches
  neither PostHog nor the Google tag and sends no event to either provider.
- **The region is provider-level context, not a call-site argument.** It is a
  PostHog super property and a GA4 global event parameter. It resolves a beat
  after hydration, so page views wait one tick and are not double-counted while
  that answer settles.

### Delivery limits and uninstrumented behavior

The mobile startup queue holds **50 operations**, not 50 guaranteed events: an
identify plus email profile write consumes two slots. It exists in memory and
is not a durable offline ledger. Disabled development and internal builds do not queue
production tracking. Once registered, each provider serializes its own work.
An identity failure retries before later work, which is dropped if the account
cannot be confirmed. SDK completion is not a destination ingestion receipt.
PostHog keeps its own queue on disk and retries on the next flush or launch.

| Not in the custom product inventory | Current owner / limit |
| --- | --- |
| Generic app screen views, tab/render/scroll/keystroke events | No active emitter; important surfaces have explicit decisions and session replay shows navigation. Automatic Firebase screen reporting is off |
| Errors and stack traces | PostHog error tracking; only controlled product outcomes are sent as analytics events |
| Raw mobile food names, search/describe text, calorie totals, weight values, photos or private recipe/report text | Database/domain flows, never custom product analytics or AI events. Session replay can show them on screen, except weights and anything from Apple Health or Health Connect, which `ReplayMask` blanks (see *Session replay*); that is its purpose, and the privacy policy says so. Email is the explicit exception above |
| Scan pipeline quality and catalogue misses | Database scan-item/miss records and the model eval; distinct from user behavior tracking |
| Session restoration and background health imports | Session/health state, not acquisitions or manual logging |
| Proof of an external share, email, claim, installation or published rating | No completion confirmation in the listed handoff events |
| Settled app-side purchase/refund revenue | RevenueCat server feed below; no manual price/revenue logger |

### Error tracking

PostHog error tracking replaced Sentry on 2026-10-12. Every exception is a
`$exception` event (its own 100,000-a-month allowance, not the product budget),
attributed to the identified account and linked to the session replay when one
is recording.

| Source | Captured by | Notes |
| --- | --- | --- |
| Uncaught JavaScript errors and unhandled rejections | `errorTracking.autocapture` in `posthog.ts` | Fatal errors are handed to the native SDK, which persists them before the process dies |
| Native crashes | `nativeCrashes` (iOS signals and Mach exceptions; Android Java/Kotlin), `androidNdkCrashes` | Through `@posthog/react-native-plugin`, reported on the next launch. These reports carry no `app_variant` (the native layer sends them before JavaScript registers it), so tell an internal build's native crash apart by `$app_version` and `$app_build` |
| Caught errors | `reportError(error, context)` from `src/lib/errors.ts` | Analytics provider failures (`analytics_provider`, `analytics_operation`); a health sync's workout reconcile refused by the server (`scope: health_reconcile`, `provider`), which leaves that pass's duplicates in place, except a token that expired on the way (401 "JWT expired"), a request sent with no signed-in token (401 `42501`) or one sent for an account the phone has since left (403 `42501` "Health account changed"); announcement seen-marks (`scope: announcement_seen`, `id`), except a request that never arrived (`neverArrived`: no code and a message that starts with the fetch's "fetch failed"); an update check, download or stage that failed (`scope: ota`, and for a failed native download or install HotUpdater's own codes: `ota_stage`, `ota_reason`, `ota_resource`, `ota_transport`, `ota_http_status`), at most one a launch, never for a check that finds the network down, and for a download that lost its connection only when its retry fails too (`src/lib/ota.ts`); context is short scalars only |
| Warnings | `reportMessage(text)` | The captcha diagnostics in `features/auth/turnstile.tsx`, sent with `$exception_level: warning`; `[ota] an update crashed at launch and was rolled back` (`scope: ota`, `ota_failed_bundle`, `ota_restored_bundle`), once on the launch after HotUpdater put the previous bundle back |
| A host that stays silent while the phone says it is online | `reportNetworkFailure` in `src/lib/network.ts`, called from the Supabase client's `guardedFetch` | Warning `[network] could not reach <host>`, filed when a request sent after a lost one is lost too, with no answer from that host in between (`noteResponse`) and within five minutes. Once per host per launch, never while offline. Context: `network_path` (first three segments, no query string), `network_reason` (the platform's own text from the error Expo's `fetch` threw, native frame removed), `network_type`, `network_reachable`, `network_down_ms` (since the first lost request) |
| Edge functions | Their own logs | The functions are not instrumented for errors; their model calls are, as AI events |

A `before_send` hook sends an identical exception once per five minutes and no
more than 25 distinct ones in that window, so a render loop cannot spend the
month's allowance. Internal release builds report exceptions too (tagged
`app_variant: preview`). Console output and request URLs are never captured: the catalogue query string
carries the typed search and the photos URLs carry R2 signatures, which is why
Sentry's breadcrumb filter existed. PostHog captures no network breadcrumbs at all.
The network warning above sends a host and a path cut to three segments
(`/rest/v1/<table>`), never a full URL.

**Why the network warning exists.** On 2026-10-13 a user on mobile data could
reach PostHog but not Supabase for a whole morning. Nothing arrived in the
Supabase logs, not even the token refresh supabase-js sends on every launch, and
nothing on the phone recorded why. Expo's `fetch` puts the platform's reason in
the error it throws (`fetch failed: UnexpectedException: Could not connect to the
server.` on iOS for a refused connection), so the phone knew whether it was DNS,
TLS, a refused connection or a timeout; the warning keeps that answer.

**Why one lost request is not enough.** Filed on the first lost request, the
warning reached about one phone in six a day on 1.1.0, and in the sessions
checked the app went on talking to Supabase straight after. iOS keeps
connections open between requests, and after the app has sat idle or spent a
while in the background it can send the next one down a connection the other
end has dropped (`The network connection was lost.`); a request the app was
suspended in the middle of fails the same way when it wakes. Requests that
shared the dead connection fail together and confirm nothing, so the confirming
request has to be one sent after the first failure.

**Readable stacks need uploaded symbols.** `metro.config.js` uses
`getPostHogExpoConfig`, which injects debug IDs into every bundle. The
`posthog-react-native/expo` config plugin (Hermes source maps, iOS dSYMs, Android
R8 mappings and NDK symbols) is applied by `app.config.ts` **only when
`POSTHOG_CLI_API_KEY` is set** at build time, and `eas-build-post-install`
installs `@posthog/cli` under the same condition. The key is in the EAS
`production` environment with **sensitive** visibility (a PostHog personal API
key, "RiceCal EAS symbol upload", scoped to error tracking: write and
organization: read), beside `POSTHOG_CLI_PROJECT_ID=659954`. Sensitive rather
than secret because production builds run `eas build --local` on GitHub
Actions, where secret variables are not readable during config resolution.
Development, simulator and internal builds have no key and skip the upload; a
local `pnpm ios` is unchanged. Check a release build's log for `Upload summary`
and `dSYM upload complete`.

**An over-the-air update uploads its own maps.** HotUpdater's source map
plugins cover Sentry, Datadog and BugSnag, not PostHog, so
`withPostHogSourceMaps` in `apps/mobile/hot-updater.config.ts` does what the
Xcode and Gradle steps do: after each platform's bundle is built and before
anything is uploaded, `posthog-cli hermes clone` copies the debug id from the
packager map onto the Hermes map. Only the composed map goes into a temporary
upload directory. The CLI rejects the raw Metro map because it has no Hermes
function offsets. `posthog-cli hermes upload` sends the composed map as
release `com.nelsongan.ricecal` and the newest store build's version (Plan
passes it as `APP_VERSION`; `version.json`'s without it), the coordinates the
store build uses. It runs where `POSTHOG_CLI_API_KEY` is set, which is the
CI deploy (it pulls the EAS `production` environment); a failed upload fails
the deploy. The maps never go to R2. Check the update job's log for `Upload
summary` per platform.

### Session replay

Recordings come from `@posthog/react-native-plugin` (native screenshots, not a
DOM), so they need a native build. The app decides once per launch, after the
engagement check, whether to record: **20%** of launches on an install's first
day (the local day `First App Open` was sent, kept in the engagement store) (onboarding and the first scans, where replays teach the most) and **4%** of
later launches, chosen to stay inside the free tier's 2,500 mobile recordings a
month (`posthog-config.ts`). Recordings under 5 seconds are dropped.

Replays are not masked, except for health data: the diary and food photos are
what a replay is for. **Anything read from Apple Health or Health Connect, and
any weight, is wrapped in `ReplayMask`** (`src/lib/replay-mask.tsx`), which
blanks it in the recording: the step count on Today, health workout rows and
their detail screen, the heart-rate card, the logger's live heart rate and,
when the watch supplies it, its live burn, the
weight card, the Me tab's weight tile, the weigh-in history and sheet, the
current and target weights in Goals and onboarding, and the weight in a
review. Replays go to
PostHog, a third party, and App Review 5.1.3 and Google's Health Connect policy
forbid passing health data to one for analytics; the privacy policy says health
data is used only to show the user their activity. A new screen or component
that shows a health reading or a weight wraps it the same way, around the
reading rather than the screen. The calorie ring stays visible: its goal
includes the day's active energy, but only as part of a total.

`maskAllTextInputs` is off because on iOS it masks every label as well as every
field, which blacked out the whole app in the first test recording. Password
fields are secure text entries, which both native SDKs always mask; an email
typed at sign-in is visible, and is already the account's PostHog `email`.
System pickers are masked, network telemetry and logcat are off, and taps are
recorded. Replays answer "what did the
user see and do" next to an exception or a funnel drop-off; they link through
`$session_id`. The website records at the project's rate with inputs masked.

### Feature flags

`src/lib/feature-flags.ts` wraps PostHog flags for future rollouts and
experiments: create the flag in PostHog, register its key in `FEATURE_FLAGS`
with a comment saying what it gates and when it can go, read it with
`useFeatureFlag(key)` in components or `getFeatureFlag(key)` elsewhere, and
treat `undefined` (not loaded, development, a build that does not send) as off.
Flags load at launch and on identify; person-property writes never trigger a
reload. Each read sends `$feature_flag_called` once per flag per session for
experiment exposure; add those to the budget when a flag ships, and archive a
flag once its rollout is complete. Flag requests are billed only while a flag is
active. The website never evaluates flags.

### AI observability

Every OpenRouter request the edge functions make becomes one `$ai_generation`
event in the same PostHog project (100,000 free a month). `chatJSON` in
`functions/_shared/llm.ts` is the one place a model is called, and it takes the
invocation's `Meter`, which now also reports: `createMeter(aiContext)` names the
account, the function and the app's session, and every request (retries
included) is sent in the background through `EdgeRuntime.waitUntil`
(`_shared/posthog.ts`). Requests from one invocation share `$ai_trace_id`, so a
scan's vision call, catalogue pick and nutrition estimate read as one trace.

| Property | Value |
| --- | --- |
| `$ai_span_name` | What the call is for: `analyse_photo`, `describe_meal`, `pick_candidate`, `estimate_nutrition`, `interpret_instruction`, `read_recipe_photo`, `describe_recipe`, `suggest_meals`, `moderate_submission`, `import_video_recipe`, `translate_recipe`. `review_recipe` appears only in events from before November 2026, when the recipe publish review was removed |
| `$ai_model`, `$ai_provider`, `$ai_base_url` | The OpenRouter model the request named: `meta/muse-ember-1.1` (`OPENROUTER_PRIMARY_MODEL`) or `anthropic/claude-haiku-5.5` (`OPENROUTER_FALLBACK_MODEL`), `openrouter`, `https://openrouter.ai/api/v1` |
| `$ai_input_tokens`, `$ai_output_tokens`, `$ai_cache_read_input_tokens`, `$ai_cache_creation_input_tokens` | From OpenRouter's `usage`: the cache pair is the system prompt read from or written to Anthropic's prompt cache (`prompt_tokens_details.cached_tokens` / `cache_write_tokens`) |
| `$ai_total_cost_usd`, `$ai_cost_passthrough` | What the call cost us, not re-priced: OpenRouter's charge (`usage.cost`), plus, when our own key paid, what Anthropic bills directly (`usage.cost_details.upstream_inference_cost`), since under BYOK `cost` is only OpenRouter's fee |
| `byok` | `usage.is_byok`: `true` when our Anthropic key paid. An `anthropic/` event with `false` means OpenRouter credits were spent on it |
| `$ai_latency`, `$ai_http_status`, `$ai_is_error`, `$ai_error`, `finish_reason` | Seconds, status and a short error; a JSON parse failure is recorded as `model answer was not valid JSON` so the answer is never quoted |
| `feature`, `attempt`, `is_backup_model`, `$ai_max_tokens`, `$ai_temperature` | The edge function and zero-based attempt. Haiku and its retry count as backups when Ember failed, including on video and translation calls. Haiku alone starts at 0 with `is_backup_model=false` when Ember is off. The ceiling includes Ember's extra 1,024 tokens. Haiku omits temperature |
| `$ai_prompt_name`, `$ai_prompt_version`, `prompt_source`, `prompt_parts`, `prompt_fallback` | Which hosted prompt the system message was and which PostHog version (see [Hosted prompts](#hosted-prompts)). `prompt_source` is `posthog`, `bundled` (the code's copy: no key, or PostHog did not answer; no version is sent) or `mixed`. A photo with a note is two prompts, so it also carries `prompt_parts`, e.g. `analyse-photo@2+analyse-photo-note@1`. `prompt_fallback` is sent only when a part went out as the code's copy, and says why, from the first such part: `no_key` (`POSTHOG_PROMPTS_API_KEY` unset), `not_found` (404: no such prompt, or no version labelled `production`), `refused` (401 or 403), `http_error`, `timeout`, `network` or `invalid` (not JSON, no text or no version). Events sent before ricecal#357 deployed (25 November 2026) have no `prompt_fallback` |
| `$geoip_disable` | Always `true`: the request comes from Supabase's servers, whose location would otherwise overwrite the person's |
| `distinct_id`, `$session_id`, `$ai_session_id` | The Supabase uuid the app identifies PostHog with, and the app's session from the `X-POSTHOG-SESSION-ID` header the SDK adds to Supabase requests (`addTracingHeaders`). Moderation runs as `ricecal-moderation` and creates no person |

`$ai_input` and `$ai_output_choices` carry fixed placeholders. A prompt holds the
person's meal description, photo or recipe and the answer is their diary entry;
the privacy policy promises that analytics holds no diary content and that
deleting an account deletes its diary, which a copy in PostHog would break. Scan
quality is judged from `food_scan_items` and the model eval, as before. Capture
is off on a local stack (`SUPABASE_URL` is not an https production URL). The
functions bundle `_shared`, so a change there needs every function that imports
it redeployed.

### Hosted prompts

Every model call's system prompt lives in PostHog prompt management (RiceCal
project → AI observability → Prompts), one prompt per call, and the functions
send whichever version the `production` label points at. A prompt can be
changed, compared against its own `$ai_generation` events and rolled back
without a deploy.

| Prompt | Call (`$ai_span_name`) | Code copy |
| --- | --- | --- |
| `analyse-photo` | `analyse_photo` | `ANALYSE_PHOTO_PROMPT`, `_shared/llm.ts` |
| `analyse-photo-note` | `analyse_photo`, appended when the person typed a note | `PHOTO_NOTE_RULES`, `_shared/llm.ts` |
| `describe-meal` | `describe_meal` | `DESCRIBE_MEAL_PROMPT`, `_shared/llm.ts` |
| `pick-candidate` | `pick_candidate` | `PICK_CANDIDATE_PROMPT`, `_shared/llm.ts` |
| `estimate-nutrition` | `estimate_nutrition` | `ESTIMATE_NUTRITION_PROMPT`, `_shared/llm.ts` |
| `interpret-instruction` | `interpret_instruction` | `INTERPRET_INSTRUCTION_PROMPT`, `_shared/llm.ts` |
| `read-recipe-photo` | `read_recipe_photo` | `READ_RECIPE_PROMPT`, `_shared/recipe.ts` |
| `describe-recipe` | `describe_recipe` | `DESCRIBE_RECIPE_PROMPT`, `_shared/recipe.ts` |
| `suggest-meals` | `suggest_meals` | `SUGGEST_MEAL_PROMPT`, `_shared/suggest.ts` |
| `moderate-submission` | `moderate_submission` | `REVIEW_PROMPT`, `social/review.ts` |
| `import-video-recipe` | `import_video_recipe` | `IMPORT_VIDEO_RECIPE_PROMPT`, `_shared/video-recipe.ts` |
| `translate-recipe` | `translate_recipe` | `TRANSLATE_RECIPE_PROMPT`, `_shared/recipe-translation.ts` |

- `_shared/prompts.ts` fetches each prompt with `POSTHOG_PROMPTS_API_KEY`
  ([Function secrets](#function-secrets)) and keeps it in the isolate's memory
  and in `public.hosted_prompt_cache` (`schemas/99_hosted_prompt_cache.sql`),
  which every isolate shares. Supabase recycles an isolate within minutes, so
  memory alone was empty for most calls, and each of those first waited
  on PostHog in the US: 0.8 to 1 s from Malaysia on a new connection, 2.5 s for
  a scan's three prompts. A new isolate now reads the table once (a few
  milliseconds, started by `scan-meal` and `scan-refine` before their own
  checks so it overlaps them) and sends what it finds; a read that fails is
  tried again a minute later rather than never. A copy older than 30 minutes still
  goes out, and PostHog is asked behind it (`EdgeRuntime.waitUntil`), so a
  label move reaches every call within 30 minutes and one more call. With
  nothing stored and no key, no answer within 3 seconds, an error, an empty
  prompt or an answer without a version, the call sends the code's copy, and
  PostHog is not asked about that prompt again for a minute; a failed refresh
  keeps the copy for a minute the same way. The generation records why in
  `prompt_fallback`. PostHog being down degrades a scan to the last stored
  version or the prompt this deploy shipped with, never to a failure. Calls
  that start together share one fetch. The table is a copy: emptying it costs
  one slow call per isolate, and PostHog's label stays the record.
- The one variable is `{{icon_instruction}}`, the list of icon ids from
  `icons.ts`. It is generated from the icon files, so it is filled in by the
  code rather than kept as text in PostHog, where it would go stale the day an
  icon is added. `suggest-meals` says "exactly 7 picks" in its text, which is
  `PICK_COUNT` in `suggest.ts`: change both together.
- After resolving the hosted text, `requestBody` appends the JSON instruction
  and, on Ember, extra guidance for recipe length, ingredient swaps and meal
  suggestions. The prompt eval uses the same feature and route settings.
- Each call names its prompt where it is made (`hostedSystem(...)`), so a
  prompt is never matched by its text.

**Checking it is live.** Hosted prompts only take effect with the key set as a
function secret and a `production` label on every prompt, and neither failure
breaks anything, so both are easy to miss: for the feature's first weeks every
call in production sent the code's copy, because the secret was never set and
only `translate-recipe` had a label. Filter `$ai_generation` to events where
`prompt_fallback` is set, which covers `bundled` and `mixed` (a photo whose note
part fell back), and break it down by `prompt_fallback`: `no_key` is the secret,
`not_found` is a missing label or a prompt never uploaded, `refused` is a bad
key. With no key, a deployed function
also logs `POSTHOG_PROMPTS_API_KEY is not set` once per isolate. Before setting
the key, run `pnpm prompts:check`: once it is set, whatever `production` points
at is what every call sends.

**Changing a prompt.** Make the change in the code copy first, since that is
what the eval (`pnpm eval:prompts`, `pnpm eval:scan`), the tests and an outage
use. Then `pnpm prompts:export <name>` prints the template exactly as PostHog
should hold it. Publish it as a new version: paste it into the prompt in
PostHog, or use the PostHog MCP's `llma-prompt-update` (its `edits` mode takes
exact find-and-replace pairs against a `base_version`, which suits a one-line
change). Run `pnpm prompts:check --label=latest <name>` to prove the new
version matches the code, then move the `production` label to it
(`llma-prompt-label-set`, or the prompt's page). Roll back by moving the label back. A change made in
PostHog first is fine for a quick experiment, but copy it into the code before
calling it done: `pnpm prompts:check` (production label against the code) is
non-zero while the two differ. To see which version production is using, filter
`$ai_generation` by `$ai_prompt_name` and `prompt_source`.

### Canonical revenue and automatic event table

RevenueCat owns settled purchase revenue. App events describe purchase intent only
and never contain a price, currency or revenue value. Both integrations use gross
USD revenue; GA4 converts to the property's MYR reporting currency. Compare
matching dates, time zones, currency, store, production environment and
gross/net definitions. GA4 is not a financial ledger: RevenueCat's GA4
integration does not send negative refund revenue.
[RevenueCat GA4 setup](https://www.revenuecat.com/docs/integrations/third-party-integrations/firebase-integration),
[RevenueCat PostHog setup](https://www.revenuecat.com/docs/integrations/third-party-integrations/posthog).

| Producer / trigger | PostHog event | GA4 event | Revenue treatment |
| --- | --- | --- | --- |
| RevenueCat initial paid subscription | `rc_initial_purchase_event` | `purchase` | Settled gross charge |
| RevenueCat trial start | `rc_trial_started_event` | `rc_trial_start` | No sale yet |
| RevenueCat trial conversion | `rc_trial_converted_event` | `purchase` | First settled charge |
| RevenueCat renewal | `rc_renewal_event` | `purchase` | Settled recurring charge |
| RevenueCat lifetime / non-renewing purchase | `rc_non_subscription_purchase_event` | `purchase` | Settled one-time charge |
| RevenueCat trial cancellation | `rc_trial_cancelled_event` | `rc_cancellation` | No new sale |
| RevenueCat paid cancellation | `rc_cancellation_event` | `rc_cancellation` | No new sale |
| RevenueCat auto-renew enabled again | `rc_uncancellation_event` | `rc_uncancellation` | No new sale |
| RevenueCat pause | `rc_subscription_paused_event` | `rc_subscription_paused` | No new sale |
| RevenueCat expiration | `rc_expiration_event` | `rc_expiration` | No new sale |
| RevenueCat billing issue | `rc_billing_issue_event` | `rc_billing_issue` | No new sale |
| RevenueCat product change | `rc_product_change_event` | `rc_product_change` | Intent; charge belongs to purchase/renewal |
| RevenueCat entitlement transfer | Not sent | `rc_transfer_event` | Two identity events; no sale |
| Firebase native lifecycle | Not forwarded | `first_open`, `session_start`, `app_update`, `user_engagement` and SDK lifecycle | Automatic production-only usage; screen reporting disabled |
| Firebase native purchase / App Store lifecycle | Not forwarded | `in_app_purchase`, `app_store_*` | Legacy fallback only; conditional rules rename linked native revenue to `ricecal_store_revenue_observed` |
| Separate GA4 Google Play import | Not forwarded | Disabled | Removed 2026-10-02 to avoid a second purchase/renewal feed |
| RevenueCat paywall UI and web funnel events | Disabled | No separate app custom producer | Custom RiceCal paywalls already own intent; additional funnel purchase events would overlap |
| RevenueCat → Meta Ads (Conversions API): trial start, subscription purchase, trial conversion, renewal, lifetime purchase | Not forwarded | Not sent; Meta receives `StartTrial`, `Subscribe` and `fb_mobile_purchase` | Ad measurement only, gross price and currency; only for customers with `$fbAnonId`. Not a ledger. See [Meta app events](#meta-app-events) |
| Meta SDK automatic install and launch | Not forwarded | Not sent; Meta receives `MOBILE_APP_INSTALL`, `fb_mobile_activate_app` | No revenue. Meta's automatic in-app purchase logging is off, so RevenueCat is Meta's one purchase producer |
| TikTok SDK automatic install and launch, and `Identify` | Not forwarded | Not sent; TikTok receives `InstallApp`, `LaunchAPP`, `Identify` | No revenue. One `Identify` per launch with the SHA-256 of the Supabase uuid. See [TikTok app events](#tiktok-app-events) |
| TikTok SDK in-app purchase events (`src/data/purchases.ts` → `reportTikTokPurchase`) | Not forwarded | Not sent; TikTok receives `StartTrial` (free trial, no value), `Subscribe` + `Purchase` (paid subscription), `Purchase` (lifetime) | Ad measurement only: the store's price and currency for the package bought (the intro price for a paid intro), event ID = store transaction ID. Sent once, when `purchasePackage` resolves; restores and sandbox purchases never (sandbox only from a debug-mode dev build). Trial or paid, and sandbox, from the bought product's own RevenueCat record; nothing when there is none. The SDK's own automatic purchase tracking is held off locally. Not a ledger |
| RevenueCat webhook → ad-conversions Worker → TikTok Events API: trial conversion | Not forwarded | Not sent; TikTok receives `Subscribe` + `Purchase` | Only `RENEWAL` with `is_trial_conversion` and an `app_user_id`, gross price in the purchased currency, `event_id` = RevenueCat event id; only for customers with `tiktok_app_id`, never sandbox (unless a test code is set) or EEA/UK/CH store countries. Inert until TikTok enables Events API app events for the ad account |

Each RevenueCat event also updates the `rc_subscription_status` person property
(`active`, `trial`, `cancelled`, `grace_period`, `expired`, `paused`); events
with revenue carry `revenue` (USD) and `currency`. PostHog revenue analytics
reads the four charge events above (`revenue`, USD, `product_id`). GA4 app
streams do not promise transaction-ID deduplication across producers; use one
revenue owner.
[GA4 transaction IDs](https://support.google.com/analytics/answer/12313109?hl=en).

### Canonical identity and profile table

| Property / identifier | PostHog | GA4 / RevenueCat | Source and send condition |
| --- | --- | --- | --- |
| Supabase account UUID | `distinct_id` | GA4 `user_id`; RevenueCat App User ID | `data/session.tsx`; identify before profiles/events and before checkout or restore. Direct account switches reset PostHog and clear app-owned Firebase user properties before identifying the successor |
| Account email | Person `email` | RevenueCat `$email`; excluded from GA4 | `identifyUser` / `identifyPurchaser`; support lookup only. Unset on account deletion |
| Firebase installation ID | Not used | RevenueCat `$firebaseAppInstanceId` | Native Firebase `getAppInstanceId`; never a UUID, email, fabricated value or Firebase app ID |
| PostHog account ID | Same Supabase UUID | RevenueCat `$posthogUserId` | Identified production account, uploaded with the other analytics attributes through RevenueCat's attributes endpoint (the SDK has no setter) |
| TikTok marker | Not used | RevenueCat custom attribute `tiktok_app_id`; not sent to GA4 | `getTikTokAttribution` in `src/lib/tiktok-app-events.ts`, uploaded in the same attributes request. The TikTok App ID, set where TikTok app events started and identified the account (the SDK sends `Identify` with the SHA-256 of the uuid), deleted (`null`) in a consent region, left alone in development, internal release builds, Play pre-launch and builds without the App Secret. The ad-conversions Worker relays only for customers with it. On iOS it also triggers `collectDeviceIdentifiers` (`$ip`, `$idfv`), once per launch together with Meta's |
| Meta anonymous install ID | Not used | RevenueCat `$fbAnonId`; not sent to GA4 | `getMetaAttribution` in `src/lib/meta-app-events.ts`, uploaded in the same attributes request, never through the SDK setter. Set where Meta app events started, deleted (`null`) in a consent region, left alone in development, internal release builds and Play pre-launch. Write-once in RevenueCat: a resend answers 400 with code 8215 for that key, counted as delivered. On iOS `collectDeviceIdentifiers` adds `$ip` and `$idfv`; never on Android |
| `onboarded` | Person boolean | GA4 user-property string | Onboarding success, then profile sync; whether an onboarding timestamp exists. Profile deduplication includes account UUID |
| `onboarded_at` | Person timestamp string | GA4 user-property string | Onboarding success/profile sync; undefined values are omitted, not cleared within the same account. Firebase clears the previous account's value at a switch |
| `plan_direction` | Person `lose`, `gain`, `maintain` | GA4 user-property string | Onboarding success only; inferred locally from weights with a 0.5 kg neutral band. Not refreshed when goals/weight change later |
| `activity_level` | Person `sedentary`, `light`, `onFeet`, `veryActive` | GA4 user-property string | Onboarding success/profile sync; database spellings normalized to the client vocabulary |
| `referral_source` | Person controlled source | GA4 user-property string | Onboarding success/profile sync; also present on Onboarding Completed |
| `health_provider` | Person provider or null | GA4 string or null | Successful granted connection; null clears it on disconnect. Background imports are not connection decisions |
| `meal_reminders` | Person count | GA4 user-property string | Number of enabled meal reminders; hook writes on mount, account change or changed count, not every refetch |
| `widgets_installed` | Person count | GA4 user-property string | Current handset widget-kind count; first valid poll for each signed-in account and detected changes, including zero |
| `scan_experiment` | Person `two` or `control` | GA4 user-property string; not sent to RevenueCat | `useAnalyticsIdentity`, from `scan_experiment()` (the server's arm). Sent once per account and install, only for accounts in the free-scan experiment, so its presence means enrolled. The experiment closed on 2 December 2026, so no account made since has it. A support override (`free_scan_overrides`) leaves it as it was. Firebase clears it at an account switch |
| `entitled` | Super property on every custom event | GA4 user property | After a real entitlement answer for the current account; account switches clear the preceding answer. No false value while offline with unknown status |
| `app_variant` | Super property | Not sent | Registered at client start and after every reset, from the build (`production`, `preview`, `simulator`, `development`) |
| `ota_bundle_id` | Super property, on events and exceptions | Not sent | The HotUpdater bundle this launch runs, read once at launch before any check (`src/lib/ota-identity.ts`): an update's ID as `hot-updater bundle show` takes it, or the store build's own built-in bundle ID. Registered with `app_variant` at start and after every reset |
| `ota_release` | Super property, on events and exceptions | Not sent | That update's label (`12` for `v12`); absent on the built-in bundle |
| `revenuecat_revenue_enabled` | Not sent | Firebase default event parameter, 0 or 1 | Starts at 0; set to 1 only after HTTP 200 acknowledges this account's current installation attribute |
| `rc_subscription_status` | RevenueCat-managed person property | Integration-owned parameters | Updated by every RevenueCat server event; never written by the app |

Person properties are written only when their value changes, compared against
the last write stored on the handset per account (`ricecal-posthog-person`);
each write is a billable `$set`. Identity changes invalidate pending revenue
acknowledgement. Attribute delivery retries on startup, app foreground and
checkout. A five-second budget keeps analytics from holding checkout
indefinitely; RevenueCat login must still finish successfully before a purchase.
Failed uploads leave native fallback enabled. A new account or logout clears the
native revenue marker. Firebase starts with a cleared user ID before collection
is enabled. No raw foods, search terms, calorie totals, weights, photos or error
messages are allowed in mobile product analytics. The website has a separate,
explicitly documented PostHog-only search-text policy.

### Canonical live integration settings

Verified 2026-10-12; credentials remain in the dashboards and local ignored files.

| Setting | Live value |
| --- | --- |
| RevenueCat project | RiceCal `projeb2883d3`, dashboard `eb2883d3` |
| Store apps | iOS `app14d94549cb`; Android `app8b52836439`; Test Store `app36022b58af` |
| PostHog destination | RiceCal project `659954`, US Cloud, timezone `Asia/Kuala_Lumpur`; app and website share it |
| Native PostHog transport | `@posthog/react-native-plugin` minimum `2.12.7`, with `posthog-android` `3.72.9` and OkHttp `4.12.1` to block the eight compromised eMudhra intermediate certificates. Requires a new Android binary and a user update; an OTA update cannot replace OkHttp |
| RevenueCat → PostHog | RevenueCat's PostHog integration: US region, gross USD, default `rc_*` event names, subscriber attributes not sent as person properties (each would be a billable `$set`), paywall and web-funnel events off, no sandbox key. Its API key is the public project token. The Mixpanel integration was deleted |
| GA4 destination | RiceCal property `553863111`, account `350740029`, Firebase project `ricecal`; property reports MYR |
| GA4 reporting controls | 14-month event and user retention; Google Signals off; ads personalization allowed in 0 of 307 regions; 45 custom dimensions and 11 custom metrics, including website definitions |
| iOS production stream | `15763208820`; Firebase app ID `1:829952813471:ios:c27979f69fbc022a54b5aa` |
| Android production stream | `15763216343`; Firebase app ID `1:829952813471:android:f6d8a81a4b134ff254b5aa` |
| GA4 credentials | Separate `RevenueCat iOS production` and `RevenueCat Android production` Measurement Protocol secrets |
| RevenueCat GA4 reporting | Gross USD; sandbox off; hashed email off; web fields empty; Firebase Extension unused (Supabase owns accounts/entitlements) |
| iOS native revenue rules | `in_app_purchase` and prefix `app_store_`, each AND `revenuecat_revenue_enabled = 1`; preserve original name in `legacy_event_name`, rename to `ricecal_store_revenue_observed` |
| Android native revenue rule | `in_app_purchase` AND `revenuecat_revenue_enabled = 1`; same preserve/rename action; separate Google Play import removed |
| EAS environment | `production`: `POSTHOG_CLI_API_KEY` (sensitive) and `POSTHOG_CLI_PROJECT_ID`. `EXPO_PUBLIC_MIXPANEL_TOKEN`, `EXPO_PUBLIC_SENTRY_DSN` and `SENTRY_AUTH_TOKEN` are deleted from every environment once this migration is on `main` (code before it requires them) |
| Dev / internal builds | Product analytics disabled by `EXPO_PUBLIC_ANALYTICS_ENABLED=false`; GA4 additionally disabled by its existing flag. Internal release builds keep PostHog error tracking, tagged `app_variant: preview` |
| Backend entitlement webhook | Existing Supabase `revenuecat` function preserved; sandbox entitlements follow `REVENUECAT_SANDBOX_SUBSCRIBERS` policy independently of analytics sandbox exclusion |
| Meta app | `RiceCal` (app ID `1630451268851565`) in business portfolio `RiceCal` (`1168453825764086`). Automatic in-app purchase logging off on both platforms; see [Meta app events](#meta-app-events) |
| RevenueCat → Meta Ads | Conversions API to dataset `RiceCal App` (`2130055047647256`); "Send events when ATT consent is not authorized" on; default event names; gross revenue; funnel events off; token stored only in RevenueCat |
| TikTok app data sources | Ad account `7715057548025675828` (shared with Money2Time). iOS: App Store ID `6795558595`, TikTok App ID `7715056534060859393`; Android: `com.nelsongan.ricecal`, TikTok App ID `7715056634166247476`. App Secrets in EAS `production` as `EXPO_PUBLIC_TIKTOK_IOS_APP_SECRET` and `EXPO_PUBLIC_TIKTOK_ANDROID_APP_SECRET` (Sensitive); see [TikTok app events](#tiktok-app-events) |
| RevenueCat → ad-conversions Worker | Pending: a RevenueCat webhook to `https://ad-conversions.ricecal.app/revenuecat` with the Authorization header the Worker's `REVENUECAT_WEBHOOK_AUTH` holds. Useful only once TikTok enables Events API app events (allowlist) |

The native rename rules affect incoming client events, not RevenueCat's Measurement
Protocol `purchase` events. Historical revenue is not backfilled by enabling an
integration. Keep RevenueCat as the financial source, and reconcile GA4
`purchase` events by store and transaction against RevenueCat. Changes to event
rules may need an hour to propagate.
[Google's event modification behavior](https://support.google.com/analytics/answer/10085872?hl=en),
[Play import behavior](https://support.google.com/analytics/answer/11548051?hl=en).

### Meta app events

Meta's SDK lets Ads Manager count the installs and app launches our Facebook and
Instagram ads bring in, so a campaign shows a real cost per install and an App
promotion campaign can optimise for installs. It is ad measurement, not a third
analytics provider: the SDK sends only its own automatic install and app-launch
events, and no custom event, property or diary data goes to Meta. Trials and
purchases reach Meta from RevenueCat's servers (below), so Ads Manager can show
what each ad earns. It ships in 1.4.2; older builds send Meta nothing, so
installs and purchases reach Meta only from users on 1.4.2 or later. Ported
from Money2Time, which has run it since 1.9.1.

- **Meta app.** `RiceCal` (app ID `1630451268851565`) on developers.facebook.com,
  in the `RiceCal` business portfolio (`1168453825764086`), with the iOS bundle ID
  and App Store ID, and the Android package and `MainActivity`. The Android
  settings' "Install Referrer Decryption Key" is one Meta generates for a
  third-party attribution service (Branch, Adjust, AppsFlyer) to read Meta's
  referrer data; RiceCal uses none, so it goes nowhere, and Meta's own SDK
  reads the Play install referrer without it. The Money2Time ad account is an authorized ad account, and the
  `RiceCal` Page is the app's Page. The app is Live. The client token in
  `app.json` is a public client key, like the PostHog token; the app secret is
  never used.
- **SDK.** A local Expo module, `apps/mobile/modules/meta-app-events`, wraps
  Meta's core SDK only (`FBSDKCoreKit` 19 on iOS, `facebook-core` 19 on Android),
  so the app does not ship Facebook Login, Share or Gaming. That is why it is
  not `react-native-fbsdk-next`, which pulls in all of them. In Money2Time it
  added three dynamic frameworks on iOS (about 5 MB of arm64 code before
  stripping) and a 1.1 MB library on Android before R8.
- **Native configuration.** `plugins/withMetaAppEvents.js` writes the app ID and
  client token with automatic logging and advertising-ID collection off on both
  platforms. On Android it also turns off auto-init, automatic advanced matching
  (which reads typed fields) and product-improvement logging, removes the SDK's
  startup provider (`FacebookInitProvider`, so the SDK loads only when the
  module's `start()` initializes it), and declares the Facebook app packages
  (`com.facebook.katana`, `com.facebook.wakizashi`) in `<queries>`. The SDK
  reads the Facebook app's attribution ID from them, which is how Meta matches
  an Android install to an ad without the advertising ID. `app.json` blocks the
  AD_ID and Privacy Sandbox permissions that `facebook-core`'s manifest adds.
- **When it starts.** `startMetaAppEvents()` (`src/lib/meta-app-events.ts`) runs
  once at the root layout's module scope, right after `initErrorTracking()`. It
  starts the SDK unless (the rule lives in `src/lib/ad-measurement.ts`, shared
  with [TikTok app events](#tiktok-app-events)):
  - the bundle is a development one (set `EXPO_PUBLIC_META_APP_EVENTS_DEV=1` to
    send from one, with the SDK's request logging on);
  - the build is any release build other than the store's (`app_variant:
    preview`, any `APP_VARIANT` other than `production`), which only testers
    install;
  - the device is a Google Play pre-launch test device (Firebase Test Lab,
    read from `@react-native-firebase/app`; a failed check counts as a real
    device);
  - the device is in the EEA, the UK or Switzerland, where ad measurement
    needs consent the app does not ask for. Any one signal is enough: on iOS
    the region setting, on Android the SIM's or the mobile network's country
    (the locale only when there is neither, because an Android locale's
    country is the language's: "English (United Kingdom)" is common in
    Malaysia, and a German may run "English (United States)"), and on both the
    time zone (every `Europe/` zone, which also skips Russia, Ukraine and
    Turkey, plus the outermost regions' and Atlantic islands' zones). The
    country list also has the places a device reports under their own code
    while the GDPR or an equivalent law applies: the EU's outermost regions
    and Åland (including CLDR's `IC` and `EA`), the Crown Dependencies and
    Gibraltar.

  Neither platform's SDK loads on its own, so a launch that does not start sends
  Meta nothing, and a device that moves into a consent region stops sending
  from that launch. The Android module's started flag is per process, so a
  JavaScript reload cannot start it twice and report the launch again. On Android the startup provider is removed: with it the SDK
  would load and fetch its settings from Meta at every launch, and after one
  start it would remember its switches and send launches before JavaScript
  decides. On iOS the SDK initializes only in `start()`; a launch that does not
  start still calls `disable()`, which turns off the automatic logging an
  earlier start remembered. Never call `AppEventsLogger.activateApp` on Android
  as well: the SDK calls it after its settings fetch, and both would send the
  install twice. The decision uses the device's region setting, not its
  location.
- **iOS and ATT.** The app never asks for App Tracking Transparency (there is no
  `NSUserTrackingUsageDescription`). FBSDK reads the ATT status itself, so every
  event goes out with `advertiser_tracking_enabled = 0` and no IDFA. Meta then
  measures iOS through SKAdNetwork (installs from App promotion campaigns,
  aggregated and delayed by Apple) and Aggregated Event Measurement (in-app
  events). The module passes opened URLs to the SDK, so AEM can read an ad's
  deep-link parameters; a cold-launch URL is held until `start()`. It never
  claims a URL, so expo-router still handles every `ricecal://` link.
- **Android.** Meta matches installs through the Facebook app's attribution ID
  and the Google Play install referrer. Without the advertising ID, a user who
  has neither a logged-in Facebook app nor a click from one may not be
  attributed.
- **What Meta receives.** `MOBILE_APP_INSTALL` (first start on a device),
  `fb_mobile_activate_app` (each launch and return to the foreground) and
  `fb_mobile_deactivate_app` (time in app, Android), plus the SDK's own
  housekeeping such as `fb_mobile_ate_status`. With each request come device
  information (model, OS version, locale, time zone, screen size, carrier), the
  IP address, and the SDK's own `anon_id`. Nothing the user typed or logged.
- **Meta-side settings.** In the app's dataset in Events Manager, automatic
  advanced matching and Event suggestions (codeless button events) are off. In
  the app dashboard, automatic in-app purchase and subscription logging stay off
  on both platforms: RevenueCat sends the purchases, and Meta's SDK and
  RevenueCat share no event ID, so both on would count each purchase twice.
- **RevenueCat Meta Ads (trials and purchases).** RevenueCat's Meta Ads
  integration (Conversions API) sends Meta each trial start (`StartTrial`),
  subscription purchase, trial conversion and renewal (`Subscribe`) and lifetime
  purchase (`fb_mobile_purchase`) from its servers, using what the stores
  report.
  - It sends only for customers with a `$fbAnonId`. `getMetaAttribution()`
    decides it each launch: where Meta app events started it is the module's
    `getAnonymousId()`; in the EEA, UK and Switzerland it is deleted (`null`),
    so somebody who moved there stops reaching Meta from their next signed-in
    launch there; in development, internal and Play pre-launch builds it is left
    alone. The deletion needs that launch: renewals RevenueCat reports from its
    servers before it (someone who moved and never opens the app) still reach
    Meta, and `$ip` and `$idfv` already collected stay on the customer. The
    privacy policy says exactly this much.
  - `src/lib/revenuecat.ts` sends it only in the explicit attributes request
    (`deliverRevenueAttributes`), never through the SDK's `setFBAnonymousID`.
    RevenueCat makes `$fbAnonId` write-once: while it exists, sending it again,
    even with the same value, answers 400 with error 8215 for that key, and the
    request's other attributes still save. The app sends it on each launch
    (what was delivered is kept in memory), so it counts that answer as
    delivered; any other error retries. A reinstall gets a new Meta ID, and
    RevenueCat keeps the first one, so purchases after a reinstall are matched
    to the first install's ID; a known limitation, as in Money2Time. Deleting
    with `null` works.
  - On iOS, `collectDeviceIdentifiers` adds the IP and IDFV for Meta's match
    (and a zeroed `$idfa`, which RevenueCat treats as missing). Android skips
    it, because there it also collects the Android ID; Meta matches Android on
    `anon_id`. The IP and IDFV ride on the SDK's own attribute sync, so the
    first event after an install can reach Meta without them.
  - The Meta lookup is bounded at 1.5 s inside the upload's 5 s budget and never
    throws, and the device-identifier call is not awaited, so a stalled Meta SDK
    cannot hold up `$posthogUserId`, `$firebaseAppInstanceId` or a purchase for
    more than that. A failed device-identifier call is tried again on the next
    sync.
  - In a development bundle the upload runs only with
    `EXPO_PUBLIC_META_APP_EVENTS_DEV=1`, and then carries `$fbAnonId` alone: no
    product analytics identifiers leave a development build.
  - Meta side: dataset `RiceCal App` (`2130055047647256`) in the `RiceCal` business
    portfolio, linked to the Meta app and shared with the ad account. Its
    Conversions API token is stored only in RevenueCat.
  - RevenueCat side: Integrations → Meta Ads, Conversions API with that dataset,
    "Send events when ATT consent is not authorized" on (the app never asks for
    ATT), default event names, gross revenue, no sandbox dataset. Meta receives
    the event, price, currency and product, `anon_id`, the IP, the IDFV and a
    hashed app user ID (`external_id`, the hashed Supabase UUID).
  - Apple's ATT rules: RevenueCat marks these iOS events as sent without
    tracking consent, and Meta then limits them to aggregated measurement, as
    it does for its own SDK's events. Joining purchases with the IDFV, IP and a
    hashed user ID for ad measurement is close to Apple's definition of
    tracking, though. If App Review or a privacy audit questions it, turn off
    "Send events when ATT consent is not authorized" (iOS purchases then stop
    reaching Meta) rather than answer "used to track" without an ATT prompt.
- **Privacy statements.** The website's privacy policy (`/privacy`: Ad
  measurement, plus the short version, Purchases, What we collect, How we use
  it, the legal bases, Who else touches it and retention) and the Data Deletion
  page describe this. Both store declarations were updated to match on
  2026-12-03:
  - App Store privacy (set with `asc web privacy apply`, then published): Device
    ID and Product Interaction gain Developer's Advertising or Marketing and
    Third-Party Advertising; Purchase History is added, linked, for App
    Functionality, Analytics and both advertising purposes; Advertising Data
    (which ad led to the install) and Coarse Location (Meta derives it from the
    IP address) are added, not linked, for both advertising purposes. "Used to
    track": no, because ATT is never granted, so Meta limits the events to AEM
    and SKAdNetwork.
  - Google Play Data safety (exported to CSV, edited, imported, sent for
    review): Device or other IDs and App activity → App interactions become
    collected and shared, with Advertising or marketing added; Financial info →
    Purchase history is added, collected and shared, required, for App
    functionality, Analytics and Advertising or marketing. The Advertising ID
    declaration stays "No": the AD_ID permission is blocked.
- **Verification.** Set `EXPO_PUBLIC_META_APP_EVENTS_DEV=1` in `.env.local`,
  restart Metro with `--clear` and launch the app. The SDK logs every request:
  on iOS, `FBSDKLog:` lines in the simulator log
  (`xcrun simctl --set ~/.simlock/devices/ios spawn "$(simlock-udid <id>)" log show --last 2m --predicate 'process == "RiceCal"'`);
  on Android, the `FacebookSDK` tag in `adb logcat` (with
  `ANDROID_ADB_SERVER_PORT=5038`). Check for `event: MOBILE_APP_INSTALL` on a
  fresh install, one `fb_mobile_activate_app` per launch, `success = 1` from
  `/activities`, and `advertiser_id_collection_enabled: 0`. Meta's App Ads
  Helper (developers.facebook.com/tools/app-ads-helper, app `1630451268851565`)
  shows "Last iOS Install" and "Last Android Install" within a minute. Events
  Manager's Test events only shows a device it can tie to a Facebook account, so
  a pool simulator does not appear there. Sign in and check the RevenueCat
  customer for `$fbAnonId` (and `$ip`, `$idfv` on iOS). The module is native,
  so a dev client needs `simlock-build` before any of this works.
- **Campaigns.** Installs are attributed to Meta ads whose destination is the
  app, meaning App promotion campaigns. A Traffic campaign that links to
  ricecal.app/download goes through the website and the store, so Meta cannot
  match its installs.

### TikTok app events

TikTok's SDK lets TikTok Ads Manager count the installs, app launches, free
trials and purchases our TikTok ads bring in, so a campaign shows a real cost
per install and per trial, and an App promotion campaign can optimise for them.
Like Meta's, it is ad measurement, not an analytics provider: no custom event,
property or diary data goes to TikTok. It ships in 1.4.2 (the version in
preparation when it landed, so 1.4.2 build 349 in TestFlight predates it);
earlier builds send TikTok nothing. Ported from Money2Time (its PR #832): the event names, the
purchase-to-event mapping, the relay's event and retry rules and the
purchase-tracking guard follow it, so both apps report alike. The start rule is
RiceCal's own, shared with Meta (`src/lib/ad-measurement.ts`), which also reads
the SIM, network and time zone.

- **TikTok side.** Ad account (advertiser) `7715057548025675828` in Business
  Center `7715057462168190996`, shared with Money2Time. Events Manager has one
  app data source per store app, connected with "TikTok SDK":
  - iOS: App Store ID `6795558595`, TikTok App ID `7715056534060859393`;
  - Android: `com.nelsongan.ricecal`, TikTok App ID `7715056634166247476`.
- **Configuration.** The TikTok App IDs are public and checked in
  (`TIKTOK_APPS` in `src/lib/tiktok-config.ts`). Each app's **App Secret**,
  which the SDK signs its requests with, comes from the build's environment, so
  it stays out of the repository:
  - `EXPO_PUBLIC_TIKTOK_IOS_APP_SECRET` and
    `EXPO_PUBLIC_TIKTOK_ANDROID_APP_SECRET`, as EAS environment variables in
    `production` (visibility Sensitive: an `EXPO_PUBLIC_` value is inlined into
    the bundle, so it cannot be Secret; set 2026-12-03), and in `.env.local` for
    a local build. Their values are in `~/.ricecal-secrets/tiktok.env` on the
    Mac mini.
  - A platform without its App Secret (unset, empty or `REPLACE_ME`) never
    starts the SDK, and the app runs as before. Store builds read the variables
    when they are built.
- **SDK.** A local Expo module, `apps/mobile/modules/tiktok-app-events`, wraps
  TikTok's open-source App Events SDK: `TikTokBusinessSDK` 1.7.2 on iOS
  (CocoaPods, built from source; it links AdSupport and weak-links
  AppTrackingTransparency) and `tiktok-business-android-sdk` 1.7.1 on Android
  (JitPack only, so the module adds `https://jitpack.io` to its repositories),
  plus the Play Install Referrer library, which the SDK reads but declares
  compile-only. There is no config plugin: the IDs reach the SDK from
  JavaScript, and the SDK has no startup provider or Info.plist keys. The AD_ID
  permission its Android manifest adds is already blocked in `app.json`.
- **What it starts.** `start()` initializes the SDK with automatic install
  (`InstallApp`) and launch (`LaunchAPP`) events on; day-two retention and
  enhanced data postback (screen and tap monitoring) off; automatic in-app
  purchase tracking off (`disablePaymentTracking` on iOS, `disableAutoIapTrack`
  on Android), because the app reports purchases itself; advertising-ID
  collection off on Android; SKAdNetwork support on (the SDK's default).
- **The SDK's own purchase tracking is held off locally.** Both SDKs only
  report the "off" choice to TikTok (`auto_iap_track_config: 2`), then obey the
  `auto_track_Payment_enable` TikTok answers with, and both treat a failed
  config fetch as "on": iOS 1.7.2 defaults the key to YES when its 2 s request
  fails and then starts a StoreKit observer that reports every transaction
  (renewals and restores too) as `Purchase` with no event ID; Android 1.7.1
  starts `TTInAppPurchaseWrapper.autoTrackPaymentEnable` at true and queries
  Play Billing's purchase history on every pause. So the module makes it a
  local guarantee before the SDK initializes (`PurchaseTrackingGuard` in each
  platform's module): on iOS it replaces `-[TikTokBusiness
  startStoreKitObserve]` and the two observers' start methods with no-ops; on
  Android it swaps the wrapper's billing proxy for one that does nothing (the
  SDK's consumer rules keep `com.tiktok.**` unobfuscated) and sets the switches
  off. If a future SDK renames what the guard replaces, `start()` answers false
  and the SDK never starts. TikTok currently answers `false` for both apps.
  The guard is tied to these SDK versions: re-check it when bumping either.
- **When it starts.** `startTikTokAppEvents()` runs once at the root layout's
  module scope, right after `startMetaAppEvents()`, under the same rule
  (`src/lib/ad-measurement.ts`): not in development bundles (unless
  `EXPO_PUBLIC_TIKTOK_APP_EVENTS_DEV=1`, which also turns on the SDK's debug
  mode, so TikTok files the events as test events), internal release builds, Play
  pre-launch devices, or where the device's region, SIM, network or time zone
  is in the EEA, the UK or Switzerland (the list under Meta app events). The
  SDK does nothing before `start()`: a launch that does not start sends TikTok
  nothing.
- **Identify.** When a signed-in account's RevenueCat attributes sync
  (`syncAnalyticsAttributes` in `src/lib/revenuecat.ts`: launch, foreground,
  checkout), `getTikTokAttribution()` calls `identify()` with the Supabase uuid,
  the RevenueCat app user ID. The SDK sends one `Identify` event with its
  SHA-256 as `external_id`, and later events carry it too. Another account on
  the same phone logs the SDK out first.
- **Trials and purchases from the app.** `purchasePlan` (`src/data/purchases.ts`)
  calls `reportTikTokPurchase` when `purchasePackage` resolves, not awaited, so
  it never holds up the paywall. `toTikTokPurchase` reads the `pro`
  entitlement's period after the purchase and the package bought:
  - a started free trial → `StartTrial`, with `content_id` and `contents` but
    no value, since nothing was charged. Trial or paid, and sandbox or not,
    come from the bought product's own record (its latest entry in
    `subscriptionsByProductIdentifier`, Play's `product:base-plan` matched on
    `product`; lifetime from its entitlement), never from `pro` as a whole, so
    someone in a monthly trial who buys yearly sends `Subscribe` + `Purchase`,
    not a second `StartTrial`. When RevenueCat's answer has no record for the
    product, nothing is reported;
  - a paid subscription → `Subscribe` and `Purchase`, with `value` and
    `currency` (the store price; a paid intro period's own price);
  - lifetime Pro → `Purchase`, likewise.

  Each event's ID is the store transaction ID, and the SDK flushes at once.
  Restores and cancelled sheets never reach this line. Sandbox purchases
  (TestFlight, App Review, Play license testers; RevenueCat's `isSandbox`) are
  never reported, except from a build in TikTok's debug mode, whose events are
  test events anyway. Any TikTok call that does not answer within 1.5 s marks
  the SDK stalled for the rest of the launch, so a stalled SDK costs one wait. The amounts are gross,
  in the store's currency, and only for ad measurement: RevenueCat stays the
  revenue owner.
- **Trial conversions: the ad-conversions Worker.** The app cannot see a free
  trial turning paid a week later, usually with the app closed, so
  `apps/cloudflare/workers/ad-conversions` (`ricecal-ad-conversions`, at
  `ad-conversions.ricecal.app`) receives RevenueCat's webhook at `POST
  /revenuecat` and sends TikTok's Events API `Subscribe` and `Purchase` for
  `RENEWAL` events with `is_trial_conversion`, with the price in the purchased
  currency (USD if missing) and RevenueCat's event id as `event_id`, so a
  retried webhook counts once. Everything else (trial starts, first purchases,
  lifetime, renewals, refunds, cancellations, transfers) is skipped with a 200:
  the app already sent the first three, and the rest are not an ad's doing. An
  event is not required to name an app user, because a `TRANSFER` names
  `transferred_from` and `transferred_to` instead; a trial conversion without
  one is skipped too (`no_user`), since nothing would tie it to a device.
  - It relays only customers whose `tiktok_app_id` attribute is set, which
    `syncAnalyticsAttributes` sets to the TikTok App ID where TikTok app events
    started and identified the account, deletes (`null`) in a consent region,
    and leaves alone in development, internal, Play pre-launch and builds
    without the App Secret. The store country is checked again against a copy
    of the consent list (`src/consent-regions.ts`; `ad-measurement.test.ts`
    keeps the two equal), and family sharing is skipped.
  - **Matching.** `external_id` is the SHA-256 of the same uuid the SDK
    identified. On iOS it adds `$idfv` and `$ip` from RevenueCat (collected by
    `collectDeviceIdentifiers` where Meta or TikTok runs) and `att_status:
    NOT_DETERMINED`. On Android the match rests on `external_id`.
  - **Sandbox.** Sandbox events are sent only while `TIKTOK_TEST_EVENT_CODE` is
    set, and then as test events.
  - **Secrets.** `REVENUECAT_WEBHOOK_AUTH` (the exact Authorization header set
    in RevenueCat) and `TIKTOK_ACCESS_TOKEN` (or per platform
    `TIKTOK_IOS_ACCESS_TOKEN`, `TIKTOK_ANDROID_ACCESS_TOKEN`). Without the
    first, every request answers 503; without a token, 503 too, and RevenueCat
    retries for about 2.5 hours.
  - **TikTok's answer.** No answer, an HTTP 5xx or 429, a partial success
    (`20001`: one of the two events failed), a rate limit (`40016`, `40100`,
    `40132`, `40133`) or a `5xxxx`/`6xxxx` server code answer 502, so
    RevenueCat retries; TikTok drops the copies of what did arrive by
    `event_id` (`TIKTOK_RETRY_CODES` in `src/tiktok.ts`, Money2Time's list).
    Any other refusal (a bad token, no permission such as the missing
    allowlist, a rejected field) fails the same way every time, so it answers
    200 with `error: upstream_rejected` and TikTok's code, and is logged with
    the outcome `upstream_rejected`.
  - **Limits.** TikTok's Events API for app events is allowlist-only: until
    TikTok enables it for the ad account, TikTok refuses the Worker's requests
    and trial conversions are not counted. Everything else works without it.
    A merge deploys the Worker (`cloudflare.yml`), inert until its secrets,
    DNS record and the RevenueCat webhook exist.
- **iOS and ATT.** The app never asks for App Tracking Transparency, and SDK
  1.7 never shows the prompt itself. It reads the IDFA on every request, which
  iOS returns as zeros without ATT, and sends `att_status: NOT_DETERMINED`.
  TikTok attributes iOS installs from its ads through SKAdNetwork (aggregated
  and delayed by Apple). The SDK calls `registerAppForAdNetworkAttribution` on
  first start and updates conversion values from the events that match the
  SKAN schema in Events Manager (SKAN 4 fine and coarse values on iOS 16.1+;
  [TikTok's SKAN guide](https://business-api.tiktok.com/portal/docs/skadnetwork-reporting-and-schema-mapping/v1.3)).
  - **No `SKAdNetworkItems`.** Ad-network IDs belong in a *source* app, the one
    that shows ads; Apple's [Configuring an advertised app](https://developer.apple.com/documentation/storekit/configuring-an-advertised-app)
    says an advertised app "doesn't require any configuration to participate in
    install validation", only the conversion-value calls, and TikTok's iOS SDK
    docs list no ID either. `NSAdvertisingAttributionReportEndpoint` (copies of
    winning postbacks to our own domain) is optional and not set.
  - **Open question: one conversion-value owner.** TikTok's guide says only one
    SDK should update SKAN conversion values. Meta's SDK may update them too
    (its own SKAN/AEM configuration), as in Money2Time. Until a SKAN schema is
    uploaded in Events Manager, TikTok's SDK only registers the install; decide
    which network owns conversion values before uploading one, and call
    `disableSKAdNetworkSupport()` on the other.
  - **Privacy manifest.** The pod's `PrivacyInfo.xcprivacy` declares one
    collected-data entry with an empty type and purpose. App Store Connect may
    warn about it on upload; our own privacy answers (below) are what count.
- **What TikTok receives.** From the SDK: `InstallApp`, `LaunchAPP`, `Identify`,
  `StartTrial`, `Subscribe` and `Purchase`, plus the SDK's own config,
  monitoring and crash-report requests (to `analytics.us.tiktok.com`). With
  them come the SDK's anonymous install ID, the hashed uuid, the app version,
  device information (model, OS version, locale, screen size, local network
  address, web user agent), the IDFV on iOS, and the Play install referrer and
  installer package on Android; for purchases, the product ID, price, currency
  and transaction ID. TikTok sees the public IP address of each request. From
  the Worker: the trial conversion with the hashed uuid, price, currency,
  product and order ID, and on iOS the IDFV and IP. Nothing a user typed or
  logged, no advertising ID.
- **Privacy statements.** The website's privacy policy (`/privacy`: the short
  version, Purchases, What we collect, the legal bases, Ad measurement, Who
  else touches it and retention) and the Data Deletion page describe this
  beside Meta. The store answers it implies are Meta's with TikTok added as a
  recipient:
  - App Store privacy: Identifiers → Device ID (the SDK's anonymous ID and the
    IDFV) and **User ID** (the hashed uuid), Usage Data → Product Interaction
    and Advertising Data, Purchases → Purchase History, and Location → Coarse
    Location (TikTok derives it from the IP), for Developer's Advertising or
    Marketing and Third-Party Advertising. The hashed uuid is an assigned user
    ID that ties purchases to the install, so the cautious answer is "linked to
    the user" for these. "Used to track": no, because ATT is never granted. If
    App Review questions joining the IDFV and a hashed ID with TikTok's data,
    remove `EXPO_PUBLIC_TIKTOK_IOS_APP_SECRET` from EAS (iOS then sends TikTok
    nothing from the next build) and clear the Worker's `TIKTOK_IOS_APP_ID`.
  - Google Play Data safety: Device or other IDs, User IDs, App activity → App
    interactions, and Financial info → Purchase history, collected and shared
    with TikTok for Advertising or marketing and Analytics, not processed
    ephemerally, required, encrypted in transit. The Advertising ID declaration
    stays "No".
- **Verification.** Put the App Secrets and `EXPO_PUBLIC_TIKTOK_APP_EVENTS_DEV=1`
  in `.env.local`, build a dev client with `simlock-build` (the module is
  native), start Metro with `simlock-metro`, and launch. The SDK logs
  verbosely: on iOS `[TikTokBusinessSDK]` lines in the simulator log
  (`xcrun simctl --set ~/.simlock/devices/ios spawn "$(simlock-udid <id>)" log show --last 5m --predicate 'process == "RiceCal"'`),
  on Android the `TTSDK`/`TikTok` tags in `adb logcat` (with
  `ANDROID_ADB_SERVER_PORT=5038`). Check the config answer's
  `auto_track_Payment_enable`, an `InstallApp` on a fresh install, one
  `LaunchAPP` per launch, the `Identify` after sign-in, and `StartTrial` or
  `Subscribe` + `Purchase` after a purchase (with no store on a simulator, call
  `reportTikTokPurchase` from the debugger). Debug-mode events appear in Events
  Manager → the app → Test events. The Worker's suite runs with
  `pnpm --filter @ricecal/ad-conversions-worker test`.
- **Campaigns.** Installs are attributed to TikTok App promotion campaigns
  whose destination is the store app. A campaign that links to
  ricecal.app/download goes through the website, so TikTok cannot match its
  installs to the SDK.

### Live PostHog dashboards

| Dashboard | Insight | Verified configuration |
| --- | --- | --- |
| [App: Activation & Retention](https://us.posthog.com/project/659954/dashboard/2200226) | [Daily new users by source](https://us.posthog.com/project/659954/insights/EJJjjN3e) | Verified 2026-10-30: daily line chart with source legend, unique users (`dau`) of `Onboarding Completed`, event breakdown `referral_source`, last 30 days, timezone `Asia/Kuala_Lumpur`, internal/test users excluded. Sources are self-reported onboarding answers; counts represent onboarding completions rather than installs. The current day is partial. |

### Monitoring usage and verification

Check the Quality dashboard's event-volume insight against the budget table in
the first week after a release, and whenever a new event ships. Events fire on
user decisions, not renders or every keystroke. `Food Searched` fires after
typing settles; `Rating Prompt Skipped` is bounded by meal checkpoint crossings.
Widget changes and offline sync may arrive when the app next opens. `Meal Logged`
includes the optimistic camera/describe insert; it is not a persisted-meal total.
Investigate a new name, a sharp volume change, unexpected free-text properties,
missing identity, or purchase events from a second producer.

Automated checks: the inventory test (`inventory.test.ts`) checks all 74 names,
exact GA4 mappings, typed payloads, source-file existence and a nonempty
trigger column, and forbids app-side settled revenue fields; `engagement.test.ts`
covers install detection and the once-a-day claim; `posthog.test.ts` covers the
person-property diff, the event backstop and replay sampling; `providers.test.ts`
and `analytics.test.ts` cover identity ordering, account switches and the queue;
`functions/_shared/posthog.test.ts` covers the AI event shape and that no content
leaves; `ad-measurement.test.ts`, `meta-app-events.test.ts`,
`tiktok-app-events.test.ts`, `revenuecat.test.ts`, `revenuecat-attributes.test.ts`,
`purchases.test.ts` and `__tests__/plugins/withMetaAppEvents.test.ts` cover when
ad measurement starts, `$fbAnonId` and `tiktok_app_id` delivery, TikTok's
purchase events and the Meta native configuration; the ad-conversions Worker's
own `node --test` suite covers the relay. `pnpm check` runs them; the edge functions run under `deno test`.

On a device, set `EXPO_PUBLIC_POSTHOG_DEV=1`, restart Metro with `--clear`, and
check PostHog's Activity view (filter `app_variant = development`) for
`$identify`, `Daily App Open` and the events exercised. Force a replay from the
debugger with the client's `startSessionRecording()`; the launch's sampling
decision is made once.

### Retired: Mixpanel and Sentry

Retired 2026-10-12. The app, the website and RevenueCat moved from Mixpanel to
PostHog, and crash reporting from Sentry to PostHog error tracking. Nothing was
migrated: history stays in Mixpanel projects `4054270` (app) and `4054271`
(website) and Sentry project `nelsons-project/ricecal-mobile` until it ages out.
Releases up to 1.0.13 keep sending to Mixpanel and Sentry until users update;
deleting the EAS variables does not change a shipped binary. Mixpanel's automatic
`$ae_first_open` / `$ae_session` / `$ae_updated` are replaced by `First App Open`
and `Daily App Open`; `$ae_iap` (an SDK purchase diagnostic) has no successor.
RevenueCat's and Mixpanel's gross revenue agreed in the last reconciliation before
the move, which is the baseline for comparing PostHog's revenue analytics. RevenueCat's Mixpanel delayed-event
secret is no longer needed. Earlier report names: `Suggestions Shown` and the
`suggest` trigger come from versions before "what to eat next" was removed;
paywall screens `reminder` and `ended` never shipped a navigation.

### The rules this plan was written against

**One event per decision, not per render.** A screen appearing is not a fact
about anybody; a button being pressed is.

**Every event answers a question somebody would actually ask.** If the answer
would not change what gets built next, the event is not here.

**No raw mobile diary values.** No calorie totals, no weights, no dish names, no
search text. They are health data, they answer none of the questions, and
Postgres already holds every one of them next to the arithmetic that produced it.
Where a number is genuinely wanted, its *shape* is sent instead: which way a
calorie plan runs rather than the two weights, how many days back an entry was
logged rather than which day.

**Errors belong to error tracking.** A failure that is also a product fact (a
scan that found no food, a barcode nothing knows, a request refused for want of
budget) travels as an `outcome` property on the event it belongs to; an
exception goes to PostHog error tracking (`lib/errors.ts`).

**Scan quality belongs to Postgres.** `food_scan_items` records what the model
claimed and where it landed, and `food_scan_misses` is the catalogue-widening
backlog. Product analytics measures behaviour; those two measure the pipeline.
Both are written after the scan answers (`_shared/background.ts`), since
nothing the app shows reads them; a failed insert is logged, as it was never
checked before either.

### The one identifier that names a person

`email`, on the PostHog person only, and it is an exception made on purpose
rather than a hole in the rule. The address is what a support conversation starts
from, and a profile that cannot be found by it is a profile nobody can act on. It
is set from `identifyUser` alone, from the address on the session, and it is the
same address RevenueCat is given, so both support dashboards answer the same
search. GA4 gets the Supabase uuid as its pseudonymous user id and its property
mapper rejects both `$email` and `email`. Account deletion unsets it
(`forgetPerson`) before the identity reset.

Nothing else about the person follows it: no name, no body figures, and the diary
half of the rule is unchanged.

It is sent **after** the identify. A person property is filed against whichever
distinct id the SDK is holding at the time, so an email sent first lands on the
anonymous device and the real account stays blank.

`Signed In` is deliberately **not** fired from `SessionProvider`. Supabase
announces `SIGNED_IN` on every launch that finds a usable token in the keychain,
so counting it as a sign-in would report a returning user's every cold start as
an acquisition. The three call sites in `data/auth.ts` are the moments a person
signed in.

**One super property**, `entitled`, stamped on every PostHog event and mirrored
as a GA4 user property (beside `app_variant`, which describes the build). It is
the cut every other report wants. It waits for a real answer: offline with
nothing cached, registering `false` would mark a paying user's whole session as
free.

### Adding an event

1. Declare it in `events.ts`, with its properties and a comment saying what
   question it answers. If that comment is hard to write, the event is probably
   not worth having.
2. Track it at the point of **decision**, not the point of render.
3. Prefer a property on an existing event to a new event. `Meal Logged` with a
   `method` is one thing to reason about; separate method events multiply the inventory.
4. If the property is a number off somebody's diary, send its shape instead.
5. Add what it scales with to the PostHog event budget, and check its expected
   volume against the allowance. The volume itself stays out of this repository.
6. Update every affected canonical table in the same change, including properties,
   vocabulary, sources, triggers/frequency, funnel interpretation, provider settings,
   dashboards and verification evidence. Apply the `maintain-analytics-tracking`
   skill and run the inventory consistency test; for a website event, also
   `pnpm --filter @ricecal/web test`. A change without analytics impact needs no
   artificial table edit.

Keep both copies of the analytics maintenance skill synchronized. Documentation
and live verification dates must describe observed evidence, never a planned
release or HTTP response as proven report ingestion.

---

## The design system

`src/ui` is the design system and knows nothing about RiceCal. `src/features/*`
knows about meals, foods and targets. `app/*` is routes. A `FoodRow` could not go
in the design system without dragging the domain in with it.

```
src/theme/tokens.ts        colour roles, spacing, radius, motion
src/theme/ThemeProvider    publishes the active palette as CSS variables
tailwind.config.js         maps roles to utilities (bg-surface, text-muted, …)
src/ui/cn.ts               class composition where later utilities win
src/ui/Squish.tsx          the press mechanic every control shares
src/ui/*.tsx               the components
```

`app/gallery.tsx` renders every component in every state, in both modes, on a
real device. Nothing links to it: open `/gallery` directly.

### The look: flat, hairlines, one green

Since December 2026. Everything used to stand on a solid slab inside a 3px
outline with extra-bold type, and a screen of that read as heavy. The palette,
the two typefaces, the illustrations and the layouts are the same; these are the
rules that make it light:

- **No slabs and no shadows on the page.** A card is a white fill inside a 1px
  `line`, in both modes. Only what floats over the page (the tab bar, the add
  button) has a shadow, `FLOAT_SHADOW`.
- **1px for an outline, 1.5px for a choice** whose outline is what says it is
  chosen (a plan, an onboarding answer). 2px only for the ring that cuts a badge
  or a photo out of what is behind it, in that ground's colour.
- **A press gives.** `Squish` scales the surface down a little while held; a wide
  one passes a `pressedScale` nearer 1.
- **One filled button.** `primary` is solid pandan, `secondary` is its tint,
  `neutral` is a hairline.
- **Four faces**: Baloo 2 700 for numbers, headings and buttons, Nunito 400, 600
  and 700 for the rest. No 800.
- **Illustrations are for content, line glyphs for controls** (see *Icons*).

### Conventions

**Import from `@/ui`**, never from a file inside it. The barrel is what lets a
component be split or renamed without touching every screen.

**`className` targets the outer box** (layout, flex, margins) because that is
what the parent measures. `contentClassName` targets the inner surface and is
rarely needed: appearance belongs to `variant` and `tone`.

**Everything that does something is felt.** Every press goes through
`Tappable`, which gives a light impact on press-in, and a long press a medium
one when it lands, even on a row that keeps its press-in quiet so a scroll over
it stays silent. That covers cards with an `onPress` and segmented controls,
which both used to opt out and left the groups list, the workout cards, the
Workouts tile on Today and every segmented choice dead in the hand. A `Wheel`
ticks once per row while it is being turned, as the platform's own do, and not
when it parks itself on a value. `haptics={false}` is for a scrim or a surface
that only swallows a press, and for a row that answers nothing but a long press.

**Everything interactive is controlled.** No component owns the value it
displays. That is what lets an optimistic update be rolled back when the server
rejects it.

**Every word is a required prop.** `src/ui` owns no copy, and the way that is
enforced is the type: a label a component draws is required rather than
defaulted. Nine of them used to have English defaults — `cancelLabel = 'Keep'`,
`centerCaption = 'kcal left'`, `placeholder = 'Select'` — and twelve call sites
relied on one, which shipped an English "Keep" under a Chinese question. A
default is a word the design system has no business having; a missing label is
now a compile error. `ConfirmSheet` passes its own `cancelLabel` down as the
sheet's `closeLabel` rather than asking for a third, because the drag handle
does what the neutral button does.

**Text does not scale.** Nothing follows the phone's text size setting:
`TEXT_SCALES` in `src/ui/textScale.ts` is off, `Text` and every `TextInput`
pass it as `allowFontScaling`, and `useFontScale()` reads 1, so the layouts that
used to change shape for large text keep their designed one. Each screen had
answered large text its own way (capped, stacked or clipped), which made a
different app at every setting; with it off there is one app, the one in the
designs. A new `TextInput` passes `allowFontScaling={TEXT_SCALES}`, and a layout
reads `useFontScale()`, never `fontScale` off the window.
`src/ui/__tests__/text-scale.test.tsx` reads the source for both. The widgets
and the watch app are SwiftUI and still follow the setting.

**Never write a colour literal.** Use a role (`bg-pandan`, `text-muted`). Roles
resolve per mode automatically; a hex does not. For Skia, charts and other
imperative surfaces, read `useThemeColors()`.

**A number is typed on the app's own pad.** Any `keyboardType` that means a
number opens `Numpad` instead of the system keyboard, and `TextField` arranges
that for you. A bare `TextInput` asks for it with `useNumpadField`, whose result
is spread onto the input **last**: it composes `onFocus` and `onBlur` with the
ones you passed in, and the composed pair has to be the one that reaches the
field.

**A field can carry an action on its label's line.** `labelAction` puts one at
the right edge, level with the label ("Forgot your password?" over the password
box). It is for the action that belongs *to* a field rather than one that comes
after it, which under the field would compete with the primary button.

**A secure field draws its own placeholder.** `TextField` does it whenever
`secureTextEntry` is set and the value is empty, because iOS restyles the native
placeholder of an AutoFill target and there is no prop that stops it.

### iPhone Duo and iPad: the side column, the rail and two panes

Every layout decision that depends on the shape of the device is made in
`src/ui/adaptive.ts`, and nowhere else. Every iPhone but one gets the answer it
always got: the floating tab bar along the bottom and one column. The exceptions
are iPhone Duo, Apple's foldable, recognised by the space iOS gives the app and
never by its model name, and the iPad, recognised by `Platform.isPad`.

| Device | Window (pt) | What iOS reserves | Tab bar | Panes |
|---|---|---|---|---|
| iPhone Duo closed (outer display) | 466 × 678 | 84pt column on the right | rail in that column | one |
| iPhone Duo open on its side, flat or book | 951 × 669 | 84pt column on the right | rail in that column | two, meeting at the fold |
| iPhone Duo open and upright | 669 × 951 | nothing at the sides | bottom | one |
| iPad, 600pt wide or more | 744 to 1376 wide | nothing at the sides | rail in an 88pt column of its own, leading edge, at the top | two from 760pt (past the rail, on a tab page); else one readable column |
| iPad window under 600pt | | nothing at the sides | bottom | one |
| Any other iPhone, Android | | nothing at the sides | bottom | one |

- **The side column** is the clock and the camera's, and Apple's own tab bars
  stand in it. `NavBar` turns into a vertical rail there (`NavRail`), same items,
  same order. `Screen` keeps every page inside the side insets, which are zero on
  every other phone, so the camera never covers a header action.
- **Two panes.** A screen wraps the part that can stand beside the rest in
  `<Aside>`. On a phone the marker renders its children where they stand, so the
  phone layout is the code as written. With room for two (content 760pt or
  wider), `Screen` moves the marked parts into a second pane that scrolls on its
  own. On iPhone Duo the panes meet at the window's centre, which is the fold,
  so nothing tappable sits in the crease. A `footer` CTA stands under the second pane, with
  the content it acts on. The tabs use it: Today (summary | diary, or month |
  the chosen day's diary), Trends (eating and training | weight, water and reviews), Me (account |
  settings) and Social (the groups and Following | Discover). So do
  the pushed pages with more than one card, reflowed into two phone-width
  columns: the paywall (what Pro adds | plans over Subscribe), the meal page
  (picture and portion | nutrition), the recipe page and its editor (what it is
  | ingredients and method), a post (the post | its comments, with the composer
  under them), the groups list (yours | public ones), the settings pages and the
  workout pages.
  A page that is one card or one list keeps one pane.
- **Overlays** (sheets, dialogs, toasts, the running workout's bar, the food
  map's panel) take `useOverlayInsets()`: clear of the column, and on iPhone Duo
  in the trailing pane when there are two, even over a one-pane page, because
  centred they would rest in the fold. On an iPad they are centred and no wider
  than 600pt, so a sheet reads as a sheet rather than a band across the glass.
  The number pad spans the page, or the sheet it types into; on an iPad it takes
  an overlay's width.
- **Anything sized by arithmetic** rather than flex (a pager, a grid of tiles)
  reads `usePaneWidth()`, not the window. A pager keyed to its width must also
  survive the width changing under it: opening the device kept the closed
  display's offset and showed a week two weeks back (`WeekPicker`, the board).
  A sheet provides its panel's width to what is inside it.
- **The iPad.** Its tabs are the Duo's rail, stood in a column of its own down
  the leading edge (`NavColumnProvider`, which `Screen` keeps a tab's page clear
  of; pushed pages have no rail and no column). Two panes need 760pt past the
  rail, so an 11-inch iPad upright keeps one column on its tabs. They share the
  width equally, each at most 560pt, the pair centred, so landscape is not two
  640pt phones. A page of one pane keeps to a readable 680pt column, centred, with its
  app bar still across the top, because a settings row 1,000pt wide is mostly
  the gap between a label and its value.
- **Grids** take `wide` on `Screen`, which gives one pane the whole width, and
  size their columns with `gridColumns`: two on a phone, three or more on an
  iPad (the recipes shelf, a profile's posts). On iPhone Duo open, `wide` lays
  the page symmetric about the fold and `even` keeps the count even, so the fold
  runs between two cards rather than through one.

Rules: an `Aside` counts only among `Screen`'s own children (fragments and
arrays are looked through, components are not), so a page whose body is a
component splits that component in two. Fields work in either pane; the number
pad scrolls whichever one holds the field. React Native gets no hinge or fold
signal, so nothing here moves when the device is half-folded: the pane split is
what keeps controls off the crease. The Duo simulator is iOS 27.1 only, and
`agent-device fold` moves its hinge.

**None of this reaches users unless the store build is linked against the iOS
27.1 SDK.** iOS decides what an app supports from the SDK it was built with, and
a binary from an older one runs in compatibility mode on the open Duo: a
phone-sized window centred on the display, with no side column or panes. That is
why the iOS deploy in `.github/workflows/deploy.yml` runs on GitHub's `xcode-27`
image with Xcode 27.1 pinned; every `macos-*` image stops at Xcode 26. A local
Xcode 27.1 build looks right on the simulator either way, so check which Xcode
CI used before blaming the layout.

**The iOS deploy fetches React Native's prebuilt frameworks itself.**
`pod install` downloads about 200 MB of them with a bare `curl` (no retry, no
stall timeout), and one crawled at 7 KB/s for 21 minutes and failed the
2026-10-28 release with "Failed to download reactnative-core-…". React Native
reads `~/Library/Caches/ReactNative` first, so
`.github/scripts/prefetch-react-native-ios.sh` fills it before the build, with
retries, a stall timeout, both Maven mirrors and a SHA-1 check, and the job
keeps that folder in the Actions cache keyed on the React Native version. A
"Cache hit" for both `reactnative-core` tarballs in the pod install log is that
working.

### Icons

882 illustrated icons across six sets (`ui`, `system`, `body`, `food`, `dishes`,
`scenes`) in `assets/icons`, with a generated require map in
`icons.generated.ts`.

`scenes` is the odd one out and is nine drawings rather than a library: a desk,
sneakers, an apron, a dumbbell, a ring, capsules, a plate, an alarm clock and a
phone. They are whole little scenes rather than single objects, cut from one
sheet, and they exist for onboarding, where a screen has room for a picture that
says what a question is about. Six of them are placed there; `ring` and `plate`
lost their place when the welcome screen's perk cards went, and `capsules` was
never used. All three are kept because the set was drawn as a set.

```tsx
<Icon set="dishes" name="nasi-lemak" size={44} />
```

`set` narrows `name`, so a typo is a type error rather than a blank square. They
are full-colour illustrations and are not tinted by default.

**Controls are drawn as line glyphs instead.** At 32pt or less, every `ui` icon,
and any other icon given a `tintColor`, uses its monoline version from
`assets/icons/line` when it has one. An illustration flattened to one colour is a
blob, which is what every chevron and tab used to be. An untinted glyph takes the
colour in `LINE_TINT` (`Icon.tsx`), or `muted`. The shapes are Lucide's, under
the ISC licence beside them. To add one, name it in
`scripts/sync-line-icons.mjs` and run that; the PNGs are committed.

**The app icon files at the top of `assets/` are not part of this.**
`app-icon-source` is the transparent master. `generate-app-icons.py` turns it
into `icon`, `icon-dark`, `icon-tinted`, `favicon`, the two `android-icon-*`
layers and the two `splash-banner*` lockups (the icon tile, then "RiceCal" in
Baloo 2, set as the Play feature graphic sets them, in each theme's surface and
heading colours), which feed the native pipelines through
`app.json`, plus `app-mark`, the 416 px copy the app draws on screens and share
cards. Preview framing with `python3 scripts/generate-app-icons.py --preview <file>`;
regenerate the chosen balanced framing with
`python3 scripts/generate-app-icons.py --write balanced`, or only the banners
with `--splash-banner` (it reads the font from `node_modules`). The banner is
260 pt wide on iOS but 192 dp on Android: Android 12 and later draw the splash
image in a 192 dp circle and cut off whatever falls outside it, so a wider
banner loses the ends of the name. The script prints the widest Android size
that still fits. `sync-icons.mjs`
never touches these files. Store them losslessly: do not quantise them to match
the icon set. It turns softly shaded artwork into palette PNGs and can make the
output larger.

**"made by hellotinkers" on the splash** is `assets/studio/splash.png` and
`splash-dark.png`, 200 x 80 points drawn at four times that, the size Android
gives a branding image. `expo-splash-screen` has no option for a second image, so
`plugins/withMadeBy.js` adds it after every other mod: to the launch storyboard on
iOS, and as the system splash's branding image on Android 12 and later (older
versions show the splash without it). Money2Time and Kete have the same plugin.
Changing it needs a store build.

To re-import them after the source set changes: `node scripts/sync-icons.mjs`.
That script downscales, quantises and then repacks with `oxipng` (38 MB → 7.6 MB
→ 6.3 MB) and needs the design system checked out at
`.secrets/RiceCal Design System`, and `oxipng` on the PATH
(`brew install oxipng`). The last step is lossless, so it changes no pixel and
is safe to run over the committed files again; `slice-icon-sheet.py` runs it
with the same flags. The processed PNGs are committed, so CI and EAS never run
either script.

**Adding one is three steps, and the third is the one people forget.** Slice the
sheet (`slice-icon-sheet.py`, or `sync-icons.mjs` for a single file), then
`sync-icons.mjs --registry-only`, then a phrase in
`functions/_shared/icon-match.ts` pointing at it. An icon nothing points at is a
file nothing draws. The third step is only for `dishes` and `food`, which are
the two sets a model is allowed to pick from; an icon a screen names directly
needs the first two.

**A sheet with drop shadows needs `slice-icon-sheet.py --shadows`.** The default
fill spreads through whatever is within a tolerance of the background colour,
and a shadow is not a colour that can be given one — on the `scenes` sheet the
shadow under the plate is darker than the rice beside it. The flag fills by
continuity instead: a shadow fades smoothly out to paper, so a fill that may
only step a little at a time follows it out and cannot cross an edge to get back
in.

Naming follows the set already in `assets/icons`: kebab-case, with `dishes` for
prepared Malaysian and regional food and `food` for ingredients, packaged goods
and drinks.

**275 of the `food` drawings are cooking ingredients, drawn for recipe lines**
(November 2026): shallots and galangal, star anise and candlenuts, belacan,
oyster sauce, a carton of stock, raw cuts of meat, fish and vegetables. They were
generated as eleven 5 x 5 sheets in the existing clay style, with existing icons
as the style reference, and cut with `slice-icon-sheet.py`, so they share the
192 px canvas and the 172 px content edge with the rest of the set.
`_shared/ingredient-icons.ts` lists each one with the phrases that name it
(`INGREDIENT_DRAWINGS`), in English, Malay and Indonesian. Two rules come with
them:

- **They are drawn for recipes only.** `ingredientIconFor` reads a recipe line:
  the recipe phrases laid over `icon-match.ts`'s `TABLE`, longest phrase first,
  then `iconFor` for anything they do not know (another script, a catalogue
  name). Two phrases of the same length are settled by the name's own word
  order, the later one winning, since an English name ends on what the thing
  is: "dried chilli paste" is a paste, not dried chillies. It also reads some existing drawings differently, because a pot is not
  a plate: `rice` is the raw grain, `salt` the shaker, `water` a glass.
  `iconFor` itself is unchanged, so a scan, a barcode and the retention sweep
  draw what they drew before. Pointing the catalogue at the new drawings is a
  separate change, with its own check that no catalogue row's drawing gets worse.
- **They are not in the model's list.** `icons.ts` leaves `INGREDIENT_DRAWINGS`
  out of `ICON_LIST`, which is paid for on every typed meal, and a raw
  ingredient is never what a plate should be drawn as.

The app loads `ingredient-icons.ts` straight out of `apps/supabase` (mobile's
`tsconfig` allows the `.ts` extensions Deno needs), as the jobs Worker imports
`icon-match.ts`, so there is one table. It is required on the first recipe line
rather than at launch, and builds its phrase list on that first lookup, so a
launch that never opens a recipe pays nothing for it. Adding a recipe drawing is the sheet,
`sync-icons.mjs --registry-only`, and an entry in `INGREDIENT_DRAWINGS`;
`ingredient-icons.test.ts` fails on a drawing no phrase reaches.

**Coverage is 73.5%**, 35,259 of 47,940 catalogue rows, after a round of 100
icons in August 2026 took it from 61.1%. The 12,681 rows with no drawing mostly
never will have one: they are brands, flavours and pack sizes that no
illustration answers. "Kellogg's Corn Flakes Original 500g" is a name, not a
food.

What is left worth drawing is a long tail rather than another hundred. The
biggest remaining clusters are protein drinks, cooking oils, squash and
cordials, and cheeses by variety, each worth tens of rows rather than hundreds.
Size the next round by what a person would actually notice missing rather than by
what closes the most rows.

### Adding a colour role

1. Add it to **both** maps in `src/theme/tokens.ts`.
2. `pnpm theme:gen` to refresh the `:root` fallback in `global.css`.
3. Map it in `tailwind.config.js`.

`src/theme/__tests__/tokens.test.ts` fails if any of the three drift.

---

## The website

The marketing site and legal pages for **RiceCal: Asian Calorie Tracker**, at
[ricecal.app](https://ricecal.app), in `apps/web` (package `@ricecal/web`).

The code is written against the Next.js 16 App Router API and is built and
served by [vinext](https://github.com/cloudflare/vinext), Cloudflare's
reimplementation of that API on Vite. Tailwind v4, TypeScript. It runs as one
Cloudflare Worker, `ricecal-web`. Almost every page is prerendered; the dish
pages are a hybrid (about 3,100 built, the other ~49,000 rendered per request),
and `/download` is a dynamic redirect. The site owns no database: the catalogue
lives behind `catalogue.ricecal.app` (the catalogue Worker in
`apps/cloudflare/workers/catalogue`) and is baked in at build time, and the
contact form is emailed to support and not kept (`src/app/api/contact/route.ts`).

Paths in this section are relative to `apps/web` unless they start with `apps/`
or a dot folder. The site is linted with ESLint rather than Biome: the root
Biome pass skips `apps/web`, and `eslint.config.mjs` assembles the rules
`eslint-config-next` would apply.

### Services and resources

Everything the site depends on, by the name it has in that service. The
Cloudflare resources are all in the owner's one Cloudflare account.

| Service | Name / ID | What it does for the site |
|---|---|---|
| Cloudflare Worker | `ricecal-web` | Serves the whole site. Configured by `cloudflare.config.ts` |
| Cloudflare custom domains | `ricecal.app`, `www.ricecal.app` | Attached to `ricecal-web`. `www` exists only to 308 to the apex |
| Cloudflare zone | `ricecal.app` (Free plan) | DNS, the custom domains, Email Routing |
| Cloudflare Workers Static Assets | part of `ricecal-web` | Build output, plus the ~3,130 prerendered pages under `/_vinext/static-cache/` |
| Cloudflare KV namespace | `ricecal-web-data-cache` (`45328c0270bd48ee9ee81287acb84d3f`), binding `VINEXT_KV_CACHE` | vinext's data cache: catalogue responses for dishes rendered on demand |
| Cloudflare API token | `ricecal-web-github-actions` (account token), stored as the repo secret `CLOUDFLARE_WEB_API_TOKEN` | Lets `web.yml` upload and deploy `ricecal-web`: Workers Scripts and Account Settings (read) on the account; Zone (read), Workers Routes, DNS and SSL and Certificates on `ricecal.app`. See *Deployment* |
| Cloudflare Workers plan | Workers Paid, on the account | Sets the limits below: 100,000 asset files per version, and KV's included 10 million reads, 1 million writes and 1 GB a month |
| Cloudflare Worker secret | `WEB_CATALOGUE_TOKEN` on `ricecal-web` | Optional. Exempts dish renders from the catalogue's per-IP rate limit. Currently not set |
| Cloudflare Worker | `ricecal-catalogue`, on `catalogue.ricecal.app` | The catalogue API: dish lookups and the hero search. Lives at `apps/cloudflare/workers/catalogue` |
| Cloudflare D1 database | `ricecal-d1-food-catalogue` | The catalogue itself, served by `ricecal-catalogue`. The site reads it directly only in `apps/web/scripts/catalogue.mjs`, at generation time |
| Cloudflare Email Routing | `support@ricecal.app` on zone `ricecal.app` | The support address the site and legal pages name |
| GitHub | `NelsonGan/ricecal`, `apps/web` | Source. `main` is production. Until November 2026 it was its own repository, `NelsonGan/ricecal-web` |
| PostHog | project **RiceCal** (`659954`, US Cloud) | Product analytics, error tracking, session replay. Shared with the app |
| Google Analytics 4 | property **RiceCal** (`553863111`), web stream `15786444693`, measurement ID `G-5Q45RV0KMX` | Acquisition analytics. Part of Firebase project `ricecal` |
| Google Search Console | `sc-domain:ricecal.app` | Indexing and search data, read by the SEO loop through the `gsc` MCP server |
| App Store | id `6795558595` | Where `/download` sends iPhones |
| Google Play | `com.nelsongan.ricecal` | Where `/download` sends Android |

### Commands

From the repo root:

```
pnpm web:dev                              # http://localhost:3000, the server running in workerd
pnpm web:build                            # prerender every page, including ~3,100 dish pages
pnpm --filter @ricecal/web preview        # build, then serve that build locally as the real Worker
pnpm --filter @ricecal/web start          # serve the last build without rebuilding
pnpm --filter @ricecal/web lint           # ESLint; also part of pnpm check
pnpm --filter @ricecal/web typecheck      # route types, binding types, then tsc; also part of pnpm check
pnpm --filter @ricecal/web run deploy     # build and deploy from a laptop (see Deployment)
```

One check, run after any visible change, against a running `pnpm web:dev` by
default, or a URL passed as the first argument:

```
node apps/web/scripts/links.mjs    # every internal link and #anchor, on every page
```

A markdown-only or comment-only change needs no check. See *Checks* for what it
reports.

### How a request is served

`vite.config.ts` sets `prerender: { routes: "*" }`, so every page that can be
rendered at build time is: the home page, the fifteen country pages and dish
tables, the legal pages and the baked dishes from `generateStaticParams`: the
3,000 most popular plus every dish a country table shows, 3,096 today. That is
about 3,130 pages. `staticAssetsAdapter()` packages each as an HTML file
and an RSC file in the Worker version's Static Assets, under
`/_vinext/static-cache/`, and serves them read-only (`x-vinext-cache: HIT`).

- **Prerendered pages are frozen until the next deploy.** `revalidate`,
  `revalidatePath` and `revalidateTag` do not refresh them. Because they belong
  to the Worker version, a deploy replaces every page at once, a rollback
  restores the pages with the chunks they name, and nothing is left behind to
  clean up.
- **Dishes that were not prerendered** render on each request on the same
  `/food/{slug}` route; `dynamicParams` allows that. Their rendered pages are
  never stored. Their catalogue response is, for a day (`FOOD_REVALIDATE` in
  `src/lib/food.ts`), in the KV data cache that `kvDataAdapter()` backs. KV is
  eventually consistent, which is fine for data that changes only when a
  catalogue import runs. A dish the catalogue does not have 404s and an
  unreachable catalogue 500s; neither response is cached.
- **Metadata routes render per request.** vinext does not prerender
  `/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest` or `/opengraph-image`.
  The OG card loads its fonts and pictures with
  `fetch(new URL(..., import.meta.url)).then((res) => res.arrayBuffer())`, a
  shape vinext recognises and inlines into the bundle at build time, because a
  Worker has no filesystem to read `public/` from.
- **`/r/{slug}` and `/download` render per request** and are never stored.
  `/r/{slug}` 404s unless the slug is 32 hex characters.
- **What each response tells caches.** Prerendered pages send
  `s-maxage=31536000, stale-while-revalidate`, which only shared caches read
  and none sits in front of this Worker; on-demand dishes and 404s send
  `no-store`; metadata routes send `max-age=0, must-revalidate`.
- **Every request reaches the Worker first** except `/_next/static/*`,
  `/fonts/*` and `/dishes/*` (`runWorkerFirst` in `cloudflare.config.ts`). So
  the raw cache files under `/_vinext/static-cache/` 404, and `next.config.ts`'s
  redirects and headers apply to cached pages as much as rendered ones. The
  excluded paths come straight from Static Assets with `public/_headers`
  applied, which gives the hashed build output and the fonts a year-long
  immutable cache, and the pictures of the food, whose names do not change when
  they are taken again, a day.

**Deploy size bounds the baked dish count.** Each prerendered page is two asset
files; the build makes about 6,700 files, ~600 MB. A Worker version holds at
most 100,000 asset files on Workers Paid (20,000 on Free). The cache keys include the build ID, so every
deploy uploads the pages afresh.
`STATIC_LIMIT` in `scripts/catalogue.mjs` sets the count, and
`src/lib/food.ts` explains why it stops there.

### The Worker

`cloudflare.config.ts` is the Worker's whole configuration; there is no
`wrangler.jsonc`. `wrangler` is still installed, because `scripts/catalogue.mjs`
reads D1 through it and it is the simplest way to set a secret.

- **Runtime flags.** `nodejs_compat` gives the server the Node built-ins it
  expects and `process.env`. `global_fetch_strictly_public` makes the `fetch()`
  to `catalogue.ricecal.app` leave for the public internet and reach that
  Worker as a real request, rather than short-circuiting inside the zone,
  which is what lets the catalogue see the token header.
- **One host serves the site.** The apex is the site; every canonical, the
  sitemap and every hreflang alternate name it. `www` is attached only so the
  Worker can 308 it to the apex (`redirects()` in `next.config.ts`).
- **No `workers.dev` copy and no preview URLs.** Either would publish a second,
  complete copy of the site under a name no canonical mentions, so
  `workersDev` and `previewUrls` are both off. `headers()` in `next.config.ts`
  also sends `X-Robots-Tag: noindex, nofollow` to every host but the apex, so a
  host turned on later stays out of the index.
- **The contact form.** `EMAIL` (Cloudflare Email Service) can only write to
  support@ricecal.app, from that same address, with the visitor as the one to
  reply to. `CONTACT_LIMITER` allows five messages a minute from one address on
  the network, and a field nobody sees catches programs. That field's name and
  label (`TRAP`) must be nothing a browser's autofill knows, or it drops real
  messages. `vite dev` writes the email to a local file instead of sending it.
- **One secret, optional.** `WEB_CATALOGUE_TOKEN` exempts on-demand dish renders
  from the catalogue Worker's public rate limit; without it they share the
  anonymous limit, since they all leave from Cloudflare's network. It is not
  declared in `cloudflare.config.ts`, because `cf` refuses to upload a version
  while a declared secret has no value. The same value must be set on both
  Workers:
  `pnpm --filter @ricecal/web exec wrangler secret put WEB_CATALOGUE_TOKEN --name ricecal-web`, and the same
  on `ricecal-catalogue`. If Wrangler refuses because a Worker's latest
  uploaded version is not deployed, deploy or discard that version first. For
  local runs, put the token in `.env.local` (see `.env.example`).
- **The `DOQueueHandler` tombstone.** `exports.durableObject({ state:
  "deleted" })` records that the Worker once exported a Durable Object of that
  name. Its deletion is already applied; the entry stays because Cloudflare
  keeps the Worker's migration history, and removing it would not bring the
  class back.
- **No image optimizer.** Every picture in `public/` is exported at the size it
  is drawn, so `next.config.ts` sets `images.unoptimized` and there is no
  Images binding.
- **Logs.** `observability` is on, so the Worker's request logs and errors are
  in the dashboard under Workers & Pages → `ricecal-web` → Observability.
- **Fonts are checked in.** They live in `public/fonts/` with their SIL Open Font
  Licenses; the OG card's TTF copies are in `src/app/fonts/`. `src/app/fonts.css`
  holds the WOFF2 subsets and fallback metrics, and the root layout preloads the
  one the site is set in. Neither the build nor a browser fetches fonts from
  Google, so a font CDN cannot fail a release.

The `typecheck` script runs `vinext typegen` and `cf workers types` first. The
first writes the route types `next-env.d.ts` imports, which otherwise exist only
after a dev or build run, so a clean checkout (CI) could not typecheck. The
second writes the binding and runtime types to `.cloudflare/types`. Only
`src/app/api/contact/route.ts` reads bindings directly; vinext's adapters read the rest.

#### The fonts

One family sets the site and two more set the phone screens. All are SIL Open
Font License 1.1, and `src/app/fonts.css` says which file answers for which
letters.

| Family | Sets | Files, copyright and license |
|---|---|---|
| Hanken Grotesk | The site: headlines, numbers, text and dish names | `hanken-grotesk-*`, 2021 The Hanken Grotesk Project Authors, `hanken-grotesk-OFL.txt` |
| Baloo 2 | The RiceCal wordmark, and the phones' headings | `baloo-2-*`, 2019 The Baloo 2 Project Authors, `baloo2-OFL.txt` |
| Nunito | The phones' text | `nunito-*`, 2014 The Nunito Project Authors, `nunito-OFL.txt` |

- **Hanken Grotesk because it stays out of the way of the food.** It is quiet at
  70px and clear at 15px, and it has the Vietnamese letters, so "Phở Bò Tái" is
  set in one font rather than half in Arial.
- **How its files were cut.** From the font on Google Fonts with `fonttools`:
  subset to the same Latin, Latin extended and Vietnamese ranges as the other
  two, hinting dropped, and its weight limited to 400–700. The OG card's
  `hanken-grotesk-500.ttf` is one weight and only the letters the card draws.
- Baloo 2 and Nunito are the unmodified files Next.js 16.3.1 emitted on 2 October
  2026. Nothing preloads them, and Nunito is not fetched until the phones are
  near, because they are not laid out before then (`content-visibility` on
  `.phone` in `globals.css`).
- The filename suffix is a fingerprint of the content. A changed font needs a new
  one, because these are cached for a year, and `fonts.css` and the preload in
  `layout.tsx` name it.

#### vinext, not Next.js

The `next` package is not installed. vinext supplies every `next/*` import and
writes the `PageProps` route types to `.next/types` and `next-env.d.ts` on every
dev and build (both gitignored). It reads `next.config.ts` for redirects,
headers and `images`; webpack and Turbopack settings do nothing. Before relying
on a Next.js feature, check vinext's *API coverage* and *Known gaps* in
`apps/web/node_modules/vinext/README.md`.

`eslint.config.mjs` assembles the rules `eslint-config-next` would apply (core
web vitals and TypeScript) from the same plugins, because that package needs
the `next` package's Babel parser.

Two packages are betas and pinned exactly: `@cloudflare/vite-plugin` 2.0 and
`cf` 1.0, the toolchain `vinext init` sets up for Cloudflare. Upgrade them on
purpose, and run the checks when you do.

### Deployment

GitHub Actions deploys the site: `.github/workflows/web.yml` (the **Web**
workflow), which runs only when `apps/web/**`, the lockfile or the workflow
itself changes. It checks out `apps/web` and `patches/` alone, shallow, plus
the root files that cone mode always keeps (the test step reads `README.md`),
and installs only the website's part of the workspace.

| Event | Job | What it does |
|---|---|---|
| pull request | `Web · Check, build and upload` | lint, test (the website events table against the root `README.md`, which the sparse checkout keeps as a root file), typecheck, build, then `pnpm run upload`: the build becomes a version of `ricecal-web` that gets no traffic, which proves it uploads and binds |
| push to `main` | `Web · Check, build and deploy` | the same checks and build, then `pnpm run deploy:prebuilt` |

It authenticates with the `CLOUDFLARE_WEB_API_TOKEN` secret, the account token
`ricecal-web-github-actions`, which can do nothing but deploy this Worker and
its two domains (*Services and resources* lists its permissions), plus the
`CLOUDFLARE_ACCOUNT_ID` secret the Workers share. A pull request from a fork
gets no secrets, so it skips the upload; `main` without the token fails rather
than skipping. Roll the token in the dashboard (Manage account → Account API
tokens) and store the new value with `gh secret set CLOUDFLARE_WEB_API_TOKEN`.

- `deploy:prebuilt` is `vinext-cloudflare deploy --skip-build`: it deploys the
  build the job has just made, with `cf deploy`, and applies the custom domains.
- `upload` is `cf workers versions create --prebuilt`. It calls `cf` directly
  because `vinext-cloudflare deploy --no-promote` (in `@vinext/cloudflare`
  1.2.1) looks for the version ID on `cf`'s stdout, and `cf` 1.0 beta prints it
  to stderr, so that command fails after a successful upload.
- Production deploys queue rather than cancel, so each merge deploys in order.

Until November 2026 Cloudflare Workers Builds deployed the site from
`NelsonGan/ricecal-web`. It is disconnected, so nothing deploys from that
repository any more.

Every change lands through a pull request, and merging to `main` is the deploy.
A website-only pull request skips `deploy.yml` (its `pull_request` filter), and a
website-only merge sends no OTA update (`NON_APP_PATHS`), though the merge
still runs its Test job. `pnpm --filter @ricecal/web run deploy`
does the same as the production job from a laptop, for when Actions is
unavailable; it uses your `cf` login (`pnpm --filter @ricecal/web exec cf auth
login`) or `CLOUDFLARE_API_TOKEN`.

### Routes

| Route | What it is |
|---|---|
| `/` | the landing page, for a reader we have no country for |
| `/{code}` | the same landing page, localised — `/my`, `/sg`, `/jp` … |
| `/{code}/food` | that country's dish table, calorie figures and FAQ |
| `/food/{slug}` | one dish, its calories and macros — 52,000 of them |
| `/r/{slug}` | opens one private food share in the app, without exposing its contents on the web |
| `/download` | redirects to the App Store or Play, by user agent |
| `/privacy` | Privacy Policy |
| `/terms` | Terms of Use |
| `/data-deletion` | account and data deletion, the route Google Play asks for |
| `/contact` | support routes, and a form that `/api/contact` emails to support |

`{code}` is the ISO 3166-1 alpha-2 code, lowercased. Dish pages are hybrid: the
first ~3,100 are prerendered and the rest render per request — see
`src/lib/food.ts`. None of them is in the sitemap, and every one says `noindex,
follow`: they are for readers, not for Google's index. See *Why the dish pages
are not indexed*. The legal pages are
deliberately *not* prefixed: their text is identical in every market, so
fifteen copies of each would be near-duplicates rather than localisations.

`/r/{slug}` is also deliberately absent from the sitemap. The slug is a bearer
credential for one private food in the app, so the page does not fetch or render
the food, does not start analytics, and tells crawlers not to index it. Its one
job is to open `ricecal:///recipe/{slug}` after a person taps, with `/download`
beside it when the app is not installed.

`/opengraph-image`, `/sitemap.xml`, `/robots.txt` and `/manifest.webmanifest`
are generated from `src/app`, per request.

### Where the design comes from

The site makes one claim, that RiceCal already knows this food, so it opens on a
table laid with a country's dishes, each with its calories, and a search of the
real catalogue in the middle of it. Everything after that is the app, in plain
words.

The rules that keep it that way:

- **The page is a table, seen from above.** `.table-top` in
  `src/app/globals.css` is one end of it, `.table-end` the other, and everything
  between them stands on it. The floor shows only past the ends: under the
  header, and under the footer.
- **The food is the only colour on it.** The rest is greys: `--page` is the
  table, `--floor` what it stands on, `--panel` a card or a field laid on it.
  `--accent` is for a tick, a saving and the focus ring. `--carbs`, `--protein`
  and `--fat` appear only beside their names and in the ring round a dish.
- **Every dish is seen from straight above, in one light, near its real size.**
  Every picture fills its frame alike, so beside others a dish is drawn at
  `scaleOf` its own: a glass of tea is not as wide as a plate of rice.
- **Nothing is cut.** Nothing may crop a picture, because the frame outside the
  crockery is its shadow. No dish is cut by the side of the screen. No food is
  cut by its plate (*The food*, below). A long name takes a second line rather
  than an ellipsis.
- **Quiet type.** One family; 450 for text, 500 for a heading or a large number,
  550 to 600 for a name. Space and hairlines separate things. A box is for what
  is laid on the table: the prices, the search and its answers.
- **Motion is the table's, and it answers somebody.** It turns by hand, with the
  focus, or to bring round what a search found, and food on the plate grows with
  its portion. It also comes to rest once as a page opens, and at the far end as
  that is scrolled to. No carousels, marquees or counters, nothing is hidden
  until it is scrolled to, and `prefers-reduced-motion` turns all of it off.
- **Say the thing.** A heading names what is under it ("Pricing", "Page not
  found"). No slogans, puns or jokes, and no sentence that would fit any other
  app.
- **Two sets of tokens, never mixed.** The first in `src/app/globals.css` is the
  site's. The second is the app's own (`--canvas`, `--surface`, `--pandan`, with
  Baloo 2 and Nunito) and draws the phone screens and nothing else, so a phone
  looks like the app rather than like the page round it.

`RoundTable` (`src/components/home/round-table.tsx`) is the table's dishes. Where
one stands is worked out in CSS from `--at` and `--turn`, both counted in dishes,
so the component only ever says which one is in front. Three can be seen on a
phone and five on anything wider. How far apart they stand (`--reach`) follows
from where the outermost has to be to stay whole, and below 1024 px the ones
beside the front are smaller and have no names. While the table turns, one that
goes round moves down the side and not past it, and fades there. A browser from
before 2023 cannot do that sum and shows the one in front alone (the
`@supports not` rules in `globals.css`).

Until somebody touches it, only the dishes that can be seen are there to be
fetched, and its links do not prefetch their pages. A search lays it again with
what was found, and the same answers are listed under the box, which is the copy
a screen reader hears.

"Every item on the plate, counted" (`src/components/home/plate-log.tsx`) is the
one part of the app a sentence cannot show, so it works: put something on the
plate, take half a scoop off, and the picture and the total follow. The plate and
each thing on it are separate pictures in one frame, laid over each other. Its
rows are the catalogue's, by slug, and a slug the catalogue drops fails the build.

`DishList` is the table every list of dishes is, and `MacroRing` draws where a
dish's calories come from round its picture, on its own page.

The phone screens (`src/components/home/screens.tsx`, drawn with the furniture in
`phone.tsx`) are HTML rather than pictures, so they stay sharp, follow the colour
scheme, show the reader's own country's food, and cost nothing to correct when a
screen changes. From 1280 px all five are in view, in a row. Redraw them when the
app's tabs or its log sheet change: they are a claim about what the reader is
about to install.

#### The food

The site takes its own pictures, in Blender. `apps/web/scripts/dishes` holds a
studio (`kit.py`), crockery and food to put in it (`food.py`) and a book of
recipes (`recipes.py`): a plate of pad thai is noodles, two prawns, bean sprouts,
peanuts and a wedge of lime. `render.py` photographs them, all from straight above
in the light of one window, and says at the top how it is run. It writes three
sizes of each to `public/dishes`, the plate on the home page a layer at a time
(`public/dishes/plate`), the share card's dish (`src/app/og-dish.jpg`), and the
list of them with how many centimetres wide each is (`src/lib/pictures.ts`). The
same recipe always gives the same picture. All of it is committed: change a recipe
and take the picture again rather than editing one. Run no more than two at once,
because three run a Mac mini out of GPU memory.

A recipe is written as if a plate were flat. It is not, and it would come up
through an egg at its edge and hide it, so before a picture is taken `settle`
raises everything on the slope by as much as the plate has risen there. What lies
on other food goes inside `over`, which does the same with a height it is given
(an egg on a mound of rice), or inside `atop`, which finds the height itself
(leaves on pieces of chicken). `apart` and `off` keep solid things from running
through each other. Look at a new picture at full size for a straight or a torn
edge where there should be a whole one.

They are not the app's icons because those are 192 px, and enlarged to half a
screen they are soft. The phone screens keep the icons: they are pictures of the
app.

`src/lib/plates.ts` decides which picture a dish gets: by slug for every dish a
country page shows, then by the app's icon, then a plate of home cooking. **It
changes the picture and never the number.** `scripts/catalogue.mjs` does not know
about it, so after regenerating the catalogue, look at any dish that is new to a
country's page.

`DishPhoto` (`src/components/dish-photo.tsx`) writes the `srcset`, since
`next/image` has no optimizer to write one for. It puts a `priority` picture in a
`picture` element, because React preloads any other eager one in a page that is
only being prefetched.

#### Store reviews

`src/components/home/reviews.tsx` sets them as plain text before "Counted across
Asia" on `/` and every `/{code}`, two to a row, and in one row to scroll on a
phone. The header links to `/#reviews`.

The eight selected reviews in `reviews-data.ts` were read on 27 November 2026:
the App Store's through App Store Connect (`asc reviews list --app
6795558595`, which sees every storefront, where Apple's public RSS feed had
gone empty), Google Play's from the listing (the Play API returns only the
last week's reviews). Bodies are the reviewers' own words with light
punctuation and grammar edits and emoji dropped; the cards carry no excerpt
label. App Store titles keep their original wording with capitalisation
tidied; Play reviews have no title. Reviewer names, individual stars and dates
(the review's UTC day) are preserved. An App Store review links to its source
storefront and names that country; a Play review links to the Play listing. The
store's review IDs stay in the data for checking the originals. The reviews are
baked in, so a visit makes no new request to either store.

The **4.8 rating** was supplied by the owner on the same date, and the **8K
users** figure on 30 December 2026. The 4.8 is the Google Play listing's rating that day; the App Store's
was 4.5 across 37 ratings. The app's paywall (`src/features/paywall/reviews.ts`)
and the App Studio's brand panel show the same two figures, so change all three
together, and reconfirm both with the owner when refreshing the snapshot.
Selected five-star reviews are not an overall rating.
The section adds no `aggregateRating` structured data.

### Country pages, and how the SEO is arranged

Each market gets two pages, both generated from `src/lib/countries.ts`
(editorial) plus `src/lib/catalogue.ts` (generated out of the catalogue's own D1
by `scripts/catalogue.mjs`, so a figure printed here is the figure the app will
give you):

| | `/{code}` | `/{code}/food` |
|---|---|---|
| answers | what is this app | what does this dish cost me |
| H1 | `country.title` | "{adjective} dishes and their calories" |
| body | `country.intro`, the places to eat (`contexts`) under "Wherever you eat" | the dish table, `dishNote`, the FAQ |
| linked from | the footer picker, hreflang | "Counted across Asia" on every home page |

The rules that shaped it:

- **The URL is the ISO 3166-1 alpha-2 code, and it is derived, not stored.**
  `countryCode()` reads it off `hreflang`, so `en-MY` and `/my` cannot drift
  apart. `slug` stays the editorial key — `catalogue.ts` is generated and keyed
  by it, and the region store persists it. The old full-name paths
  (`/malaysia`) 308 to the codes from `RENAMED_COUNTRY_PATHS` in
  `next.config.ts`; that table is a record of URLs that once existed, so it is
  written out rather than derived from `COUNTRIES`. The same list redirects
  `/food-render/{slug}`, a retired internal route, to `/food/{slug}`.
- **The two pages per market must not answer the same question.** Two pages
  about Malaysia competing for one result is worse than one page. That is why
  the H1, the title and the opening paragraph are different on each, and why
  `country.intro` appears on `/{code}` only — the food page opens on its table.
- **Country pages must not be one template with the name swapped in.** Google
  calls that a doorway page. Every page has its own dish table, its own places
  to eat, its own keywords and its own FAQ. If you add a country, write those
  four things rather than copying a neighbour's.
- **hreflang is a cluster, and every page in it links to every other page AND
  to itself.** A missing self-reference breaks the chain and Google drops the
  whole cluster. There are *two* clusters in `src/lib/seo.ts` — `HREFLANG_HOME`
  for `/` and the fifteen `/{code}`, `HREFLANG_FOOD` for the fifteen
  `/{code}/food` — and they must not bleed into each other: `/my` and
  `/my/food` are different pages about one market, not alternates of one
  another. `cluster: "home" | "food"` picks; the legal pages pass neither,
  because they have no regional variants and must not claim any.
- **Only the home cluster has `x-default`.** `/` is what to serve somebody the
  set has no country for; there is no country-less dish table, so the food
  cluster nominates nothing.
- **Prices are the store's own, per market.** `src/lib/pricing.ts` holds App
  Store Connect's territory prices, so `/jp` quotes yen and `/my` ringgit: a
  page targeting Indonesia showing ringgit is worse than showing nothing. It
  is a snapshot: the app reads the store's live `priceString` through
  RevenueCat and is always right, this file goes stale the moment prices
  change in App Store Connect. Re-read it there rather than editing a figure
  on a hunch.
- **Structured data matches what is actually on the page**: `MobileApplication`,
  `BreadcrumbList`, `FAQPage` for the questions that are really rendered, and
  `ItemList` of `MenuItem` + `NutritionInformation` for the dish table. No
  `aggregateRating`: the reviews section's worldwide score is a snapshot the
  owner confirmed, not data the page can back up, and invented or unsupported
  ratings are the structured-data mistake that earns a manual action.
- **The country pages are linked from the home page** (`Counted across Asia`),
  not just from the sitemap. A page reachable only from a sitemap is an orphan.

To regenerate the dish tables after the catalogue changes, run `node
scripts/catalogue.mjs` from `apps/web`. It reads D1 through wrangler and rewrites both
`src/lib/catalogue.ts` (the per-market tables) and `src/lib/catalogue-static.ts`
(the prerendered dish pages). Which dishes appear is editorial and lives in
`TERMS` in that script; every figure comes out of the database, and a name that
no longer resolves stops the run rather than becoming a wrong calorie count. Do
not hand-edit either file.

### The catalogue on the site

The site shows the catalogue in three places, and only one of them talks to the
network:

- **The country pages' lists, and the dishes the home page's table opens with,**
  come from `src/lib/catalogue.ts`, baked in at build time, so landing on a page
  costs no query. D1 bills rows read and one search reads about 1,500 of them.
- **The dish pages** at `/food/{slug}` are 52,000 pages. About 3,100 are
  built from `src/lib/catalogue-static.ts` and stay cached for the build's life.
  The rest render per request; `src/lib/food.ts` caches their catalogue response
  for a day and, when `WEB_CATALOGUE_TOKEN` is set, sends it to exempt them
  from the catalogue's per-IP cap. A missing dish returns `null` and 404s, but
  an unreachable catalogue throws and 500s — a 404 would tell Google to drop a
  page that is really there.
- **The home page's search** queries the Worker live, debounced, once
  somebody types (`src/lib/use-food-search.ts`). It is the one claim on the site a
  reader can check rather than take. The browser owns the text in the box, not
  React: a controlled input empties itself when the scripts arrive, and on a slow
  phone somebody has already typed by then.

Every dish page links on to eight others in its own `place`, as successors in a
ring rather than as "most popular": that way every dish is linked to and a
crawler starting anywhere reaches all of them.

#### Why the dish pages are not indexed

They were, until the September 2026 spam update. Each one is a name, a portion
and four numbers in a shared template, and there are 52,000 of them. Google had
already left 2,988 of the 3,096 in the sitemap as "discovered, not indexed".
From 27 September the whole site stopped appearing in results, its own name
included, while Search Console still showed every page indexed, crawled and
canonical. No deploy, removal request or manual action lines up with that
date; the update does. That is what an algorithmic scaled-content demotion
looks like, and it scores the site, not the page.

So the dish pages carry `noindex, follow` through `pageMetadata({ indexable:
false })`, and the sitemap lists only the home page, the fifteen country pages,
the fifteen dish tables and the legal pages. They are still crawlable — a
robots.txt block would hide the `noindex` — and their links still count.
`apps/web/scripts/seo-check.mjs` fails a dish route on its `noindex`, which is the point: do not
pass it one.

Do not undo this to win back long-tail queries. If dish pages are ever indexed
again, it should be a few hundred that each say something the template does not.

### How a page decides whose food it shows

`/` and every `/{code}` are the same component, `HomeMain`. What differs is who
answers the question "which country", and there are exactly two answers, in
`src/lib/use-region.tsx`:

- **The URL, on `/my` and the rest.** `RegionLock` is context, not a
  client-side swap, so `/my` is *prerendered* with Malaysian food in its HTML:
  the dishes on the table, all five phones and the prices. A crawler is served the page a reader in Kuala
  Lumpur is served, which is the only thing that makes the URL worth having.
- **The browser, on `/`.** `useSyncExternalStore` over `localStorage` plus the
  time zone, with the server snapshot fixed at `asia` — so the HTML served from
  `/` is the pan-Asian set no matter who asks, which is what `x-default`
  requires. The swap happens on the next paint.

Around that:

- **Detection is by IANA time zone**, not IP or `navigator.language`. Language
  says what someone reads, not where they eat, and an IP lookup would make a
  static page dynamic for a guess we are happy to be wrong about.
- **The footer picker navigates, and keeps the reader where they were.**
  Malaysia is `/my`; from `/my/food` picking Japan is `/jp/food`, because the
  path after the country code is carried across. "All of Asia" is always `/` —
  there is no country-less dish table. From an unprefixed page like `/privacy`
  nothing is carried, because there is no `/my/privacy` to carry it to.
- **The picker shows `useRegion`'s answer**, which means the URL on a page that
  has a country in it and the reader's own choice everywhere else, so the
  control never disagrees with the page around it.
- **`/` opens with nasi lemak in front**, not its first dish: it is the picture
  the whole site is judged by, so it is chosen (`OPENS_ON` in `food-search.tsx`).
  Every country opens on its own first dish.
- **The phones use the small icons** in `src/lib/dish-icons.ts`, named for what
  they look like rather than what they are. At 26px an icon is a shape and a
  colour, so a bowl of laksa can stand in for a bowl of phở. The table cannot
  borrow like that; see *The food*. What a phone draws is a WebP copy in
  `public/dishes/phone`, sized for a 3x screen by `scripts/phone-icons.mjs`.

The five phone screens follow the same region, from
`src/lib/region-preview.ts`. Being HTML rather than screenshots is what makes
that possible — a picture of the app logging nasi lemak would have to be reshot
fifteen times. Two rules there:

- **Finished dishes carry the catalogue's own kcal**, copied from
  `catalogue.ts`. A screen that disagrees with the country page two scrolls down
  is worse than one with no numbers on it.
- **The describe card's per-serving figure is computed**, not written down, so
  the arithmetic on screen is arithmetic that holds.

### `/download`, and how it picks a store

Every "get the app" call to action — the header button and the pricing buttons
— points at `/download`, which reads the user agent and redirects: the App
Store on iPhone, Play on Android, and `/#get` for everybody else — a desktop,
an iPad, an unrecognised user agent — where both badges are and the reader
decides.

- **User-agent sniffing is right here and almost nowhere else.** The question
  is literally "which store can this device install from", which is a property
  of the device and has no feature to detect instead.
- **iPadOS is deliberately not detected.** It reports itself as `Macintosh`, so
  guessing would send every desktop Safari reader to the App Store. The
  fallback costs an iPad reader one tap and costs a Mac reader nothing.
- **307, not 308.** The right answer depends on who is asking, so it must never
  be cached as permanent for everybody.
- **`STORE_LIVE` gates it, one store at a time.** Both keys are on now, so
  every device we can place reaches a store. A store switched off goes back to
  a "Coming soon" badge, and that device goes to `/#get` instead. One key per store in `src/lib/site.ts` turns
  the redirect, the badge, `operatingSystem` and the JSON-LD on together, so
  launching or pulling a store is a one-line change.

`/download` is a route handler, like `/api/contact`, and is not in the sitemap:
it is a redirector, not a page.

### Analytics

The website's plan is in [Website product analytics](#website-product-analytics),
under *Analytics*, beside the app's: the two share one PostHog project and one
GA4 property.

### Base styles live in `@layer base`

An unlayered CSS rule beats every layered one, so a bare `h2 { color: … }`
silently wins against any Tailwind colour utility on a heading, and a heading
in the dark section comes out dark green on dark. Keep element defaults inside
`@layer base`.

### Things that go stale on their own

- `src/lib/pricing.ts` whenever either store reprices. It is a snapshot of App
  Store Connect's territory prices, read through RevenueCat; the app never
  hard-codes a price (it takes the store's own localised `priceString`), a
  marketing page cannot, so the snapshot has to be re-read by hand.
- The reviews snapshot in `src/components/home/reviews-data.ts`, and the user
  count and rating beside it. Refresh them together from App Store Connect and
  the Play listing, with the paywall's and the App Studio's copies.
- `LEGAL_LAST_UPDATED`: bump it whenever a legal page changes.
- `src/lib/catalogue.ts` and `src/lib/catalogue-static.ts` when the catalogue
  changes: rerun `node scripts/catalogue.mjs` from `apps/web`.

### Checks

`scripts/links.mjs` takes its routes from the sitemap, plus every dish page a
sitemap route links to, and checks that every internal link and `#anchor`
resolves. It reads the HTML each route serves over plain `fetch` and runs none
of its JavaScript, which is enough because every page is rendered on the
server. Because no script runs, it sends nothing to analytics, even against
production.

The site has no browser automation. Look at visible changes, both themes and a
phone width, in a real browser.

### Copy

The voice is the app's: warm, plain, and it never scolds. UI text is English;
food names stay in their own language (nasi lemak, char kuey teow, teh tarik).
No long dashes in site copy.

Claims on this site are checked against how the app actually works. The legal
pages describe the real data flow: photos in private object storage behind
signed per-account links, meal photos and descriptions processed by a model
with no account identifier attached, health readings only after you connect a
store, RevenueCat for entitlement, PostHog and Google Analytics for
diagnostics, session replay and product analytics, and no advertising SDK on either platform.

---

## The App Studio

`apps/app-studio` (package `@ricecal/app-studio`) is a Next.js studio that
builds RiceCal's localized App Store and Play Store assets and pushes them
straight to App Store Connect and Google Play. It runs only on a laptop: nothing
deploys it, and `deploy.yml` counts `apps/app-studio/**` as outside the app
(`NON_APP_PATHS`), so a studio-only merge sends no OTA update. Until November 2026 it was its own repository,
`NelsonGan/ricecal-screenshots-creator`. Paths in this section are relative to
`apps/app-studio` unless they start with `apps/`.

Scenes are React components rasterized in the browser, so every asset is
regenerated from source rather than hand-edited in a design tool. Change a
sentence, re-export 26 languages.

`pnpm check` runs its typecheck and its tests, which check the captures and
creatives against their recorded checksums. Biome skips it. Every PNG it holds
was recompressed losslessly with `oxipng` on 9 November 2026 when it moved into
this repo (same pixels, channels and palette, about a fifth smaller), and the
checksums in `capture.json`, `photo-provenance.json`, `catalog.json` and
`artwork-provenance.json` were updated to match. Recompress a new capture the
same way before recording its checksum: `oxipng -o 4 --nc --strip safe <file>`.

### Assets it produces

| View            | Dimensions  | Count      | Locales |
| --------------- | ----------- | ---------- | ------- |
| iPhone 6.9"     | 1290 × 2796 | 7 scenes   | all 26  |
| iPhone Duo      | 2853 × 2007 | 6 scenes   | all 26  |
| App Store Header | 3840 × 1646 | 1          | all 26  |
| Search Results   | 1920 × 1280 MP4 | 1          | all 26  |
| iPad 12.9"      | 2732 × 2048 | 6 scenes   | all 26  |
| Apple Watch     | 416 × 496   | 5 captures | English |
| Feature Graphic | 1024 × 500  | 1          | all 26  |
| Landing Card    | 1200 × 1200 | 1          | all 26  |
| App Icon        | 512 × 512   | 1          | Play    |
| Descriptions    | —           | 1 per loc. | all 25  |

Uploads pass `IPHONE_69`, which `asc` resolves to the API display type
`APP_IPHONE_67` — Apple files 6.7" and 6.9" iPhones under one slot and accepts
1290 × 2796 there. `asc screenshots validate` confirms the size before anything
is sent. iPhone Duo uploads pass `IPHONE_DUO` (`APP_IPHONE_DUO`), App Store only.

### Getting started

```bash
pnpm install         # once, from the repo root
pnpm studio:dev      # http://localhost:3001
pnpm --filter @ricecal/app-studio test
```

Then open <http://localhost:3001>. It runs on 3001 so it can sit beside the
website's dev server on 3000.

**It answers this Mac only.** The upload routes write files and push to the
live listings, so the server listens on `127.0.0.1`, and `src/middleware.ts`
refuses any API request from another host (a LAN address, or a DNS-rebound
name), another origin or site (any other page open in the browser), and any
write that is not JSON (the only kind a cross-site page can send without a
CORS preflight). `stageLocale` accepts only locale and PNG names of the shapes
the studio sends, since both become a path it deletes and rewrites. Keep all
three when adding a route. Next cuts the body of any request the middleware
sees at `middlewareClientMaxBodySize` in `next.config.ts` (200 MB here, 10 MB
by default) and hands the route only the first part, so a route that takes
more than a locale of screenshots needs that raised too. Pick a view and a language on the left,
preview the scenes, and export one asset, the whole set, or every locale at
once. Device and language controls stay locked while an export runs. Missing
images or incomplete scene sets report an error instead of creating a partial ZIP.

> Export needs a **visible, foreground tab**. Rasterization waits on
> `requestAnimationFrame`, which a hidden or backgrounded tab never fires, so an
> export in a background window sits there forever. Keep the tab in front.

### Where the content lives

| What | Where |
| --- | --- |
| Scene layout, screenshot order, corner planting | [`src/scenes/sceneData.tsx`](apps/app-studio/src/scenes/sceneData.tsx) |
| iPad scenes | [`src/scenes/ipadSceneData.tsx`](apps/app-studio/src/scenes/ipadSceneData.tsx) |
| iPhone Duo scenes | [`src/scenes/duoSceneData.tsx`](apps/app-studio/src/scenes/duoSceneData.tsx) |
| Headlines and panel copy, 26 languages | [`src/scenes/locales/`](apps/app-studio/src/scenes/locales) |
| Store descriptions and release notes | [`src/data/appDescriptions.ts`](apps/app-studio/src/data/appDescriptions.ts) |
| Names, subtitles, keywords, Play short descriptions | [`src/data/listingCopy.mjs`](apps/app-studio/src/data/listingCopy.mjs) |
| Listing URLs | [`src/components/DescriptionsView.tsx`](apps/app-studio/src/components/DescriptionsView.tsx) |
| The palette, lifted from the app's own tokens | [`src/components/tokens.ts`](apps/app-studio/src/components/tokens.ts) |
| The Play listing icon, copied from `apps/mobile` | [`public/assets/icons/play_store_512.png`](apps/app-studio/public/assets/icons/play_store_512.png) |

English is the source. Existing gallery copy lives in `src/scenes/locales/en.ts`.
Header and search messages have separate localized copy in
`src/scenes/appStoreCopy.ts`. The first gallery frame now names the category:
a calorie diary for Asian food. The opening sequence shows Today, the brand
panel and the workout logger, followed by portion details, Feed, saved foods
and trends. The iPhone Duo and iPad galleries have no brand panel and put the
workout second. Numbered export filenames preserve that order when the store
uploader sorts the files. Neither gallery has a frame for describing a meal
in words or for exercise added to the day.

The brand panel (scene 02, [`BrandPanel`](apps/app-studio/src/components/BrandPanel.tsx))
is the one frame without a phone, laid out like Money2Time's second frame: the
headline beside the app's rice bowl, the store rating and user count in
laurels, and a card for each of the five ways to log. The two figures are
`SOCIAL_PROOF` in `decorations.tsx`; the website's reviews section and the
app's paywall show the same ones, so change all three together. The user
count's label is translated (`panel.stats.usersChoice`) with the number inside
it, so each language keeps its own word order. RiceCal has no mascot; do not
bring one into a frame.

Price and trial length are absent: the store prints both on the same page,
and a listing that repeats them is wrong the day either changes.

### Design

The frames follow the RiceCal design system, so a screenshot and the frame
around it read as one picture:

- **Palette** — canvas `#F6F8F7`, surface white, and colour only from pandan,
  kaya, hibiscus, water and teh. No hue outside the app's own tokens.
- **Type** — Baloo 2 (800) for headlines and figures, Nunito for body. Both are
  self-hosted under `public/fonts`; scripts they do not cover (CJK, Thai,
  Korean) fall back to the system face, which rasterizes correctly because the
  capture happens in this browser.
- **Shape** — radius 14 / 20 / 28 / 999, and cards carry a solid unblurred slab
  rather than a blurred drop shadow.
- **Copy** — plain sentences, no long dashes, no jargon, and never a telling
  off.

A phone scene is a headline and a phone, and nothing else. There is no
supporting line: the gallery is read at a glance, and a second line was saying
the headline again in more words.

Every headline is authored as two lines split with a `\n`, and the scenes are
laid out around that: the block ends where the phone begins. German and Russian
do not fit in the space English does, so
[`useFitText`](apps/app-studio/src/components/useFitText.ts) measures the widest authored line
with wrapping switched off and scales the type by whatever ratio makes it fit,
rather than letting a translation soft-wrap into a third line and run into the
device. The landing card does keep a supporting line, and `useFitLines` caps it
at two. All of it is checked across the 26 frame languages
before a copy change ships.

Every phone sits at the same crop, so the six phone frames read as one set.

Scenes 01 to 03 share one continuous 3870 × 2796 panorama cut into three
panels ([`src/components/triptych.tsx`](apps/app-studio/src/components/triptych.tsx)), so the
wash and the pandan blades line up across the cuts when the three sit side by
side in a store gallery. Each opening frame works independently: Today, the
brand panel and the workout logger.

### App Store header and search creative

The new **App Store Header** and **App Store Search** views create dedicated
creative assets using Apple's specifications checked on 6 October 2026.
These optional placements are available from iOS 27 and iPadOS 27. They are
separate from device screenshots and the Google Play feature graphic.

- Header: opaque 3840 × 1646 RGB JPEG, 21:9.
- Search: silent 1920 × 1280 H.264 MP4, 3:2, 30 fps, 7.2 seconds.
  The scan completes two seamless cycles; Apple loops the video in Search.
- **App Store preview** is the default, matching Money2Time's phone preview and
  Studio controls. Header appears above RiceCal's listing and the first two
  localized gallery scenes; Search appears beneath the listing in a 353 × 235
  result card. The phone scales down to fit the available Studio width.
- **Full image** shows the whole artwork. Header also offers **Safe area crop**
  for an enlarged central crop; Search offers **Search card** at phone size.
- **Show Apple safe area**, below Header's full-image preview, uses the rectangle
  read from Apple's official Photoshop template. The overlay is a sibling of
  the export surface and cannot appear in the exported image. The checkbox is
  disabled in the crop and hidden in the phone preview.
- **Export JPEG** saves Header; **Export MP4** saves the animated Search creative.
  **Export All Locales** produces 26 files and generation provenance in one ZIP.
  Preview framing and guides do not appear in the exported files.
- Search has one canonical creative per locale, defined in
  [`food-camera/catalog.json`](apps/app-studio/public/assets/app-store/food-camera/catalog.json).
  It contains each locale’s country, headline, camera labels and food ID, plus
  each generated food’s prompt, dimensions, checksum and authenticity review.
  Food reviews check ingredients, geometry, texture, lighting and the actual
  camera crop. Replacements favor ordinary portions and natural phone photography.
  Each food has one active photo; earlier revisions are archived outside public assets.
  English keeps
  “Count calories / the asian way” and Nasi Lemak. Other languages use a local
  favorite and their representative country’s way of counting calories.
  English and Malay share Nasi Lemak; there is no variation picker.
- The Search phone shows a simulated camera with the generated meal, scan
  brackets and a moving beam. Search artwork has no RiceCal name or app icon.
  The original park background is retained. The Header keeps its RiceCal wordmark.
- Preview and video encoding share [`searchAnimation.json`](apps/app-studio/src/data/searchAnimation.json)
  and the same scan graphic. The encoder uses the actual captured creative and
  measured camera geometry, so preview layout changes also reach downloads and uploads.
- **Upload to Store** sends Header as an opaque PNG with identical decoded pixels,
  or Search as the same animated MP4 produced by Export MP4. It waits for Asset
  Library processing, then assigns the correct image or video placement on the
  editable iOS version. Choose the current language or all 25 App Store languages
  (31 store localizations). Filipino remains exportable but has no App Store locale.
- Upload needs **asc 5.14.1 or later**, **FFmpeg** (`ffmpeg` and `ffprobe`), existing
  stored App Store credentials and `ASC_APP_ID`. Use `brew upgrade asc` and
  `brew install ffmpeg` as needed. Read-only destination checks run before upload.
- Existing placements stay in place unless **Replace existing asset** is selected.
  Videos are checked for duration, frame rate, resolution, codec and audio before
  any Store command. Failed assignment attempts to restore the previous image or
  video; partial failures retain the uploaded asset ID. Review and release stay
  in App Store Connect.
- The live Studio phone previews use the selected language's artwork and native
  app captures. Store chrome stays outside the export/upload canvas, and the
  canvas has its own line height so preview typography cannot shift the artwork.
  These previews approximate the supplied App Store Connect examples; use
  Apple's Preview to confirm final placement.
- The earlier [phone-size sizing reference](apps/app-studio/public/app-store-sizing-preview.html) shows the
  Header at a 393-pixel phone width and Search at a 353-pixel card width,
  calibrated to the supplied App Store previews.
- The built-in image-generation tool created the outdoor backgrounds from
  the selected concept. The current compositions, exact prompts, original
  dimensions and checksums are recorded under `currentRevision` in
  [`artwork-provenance.json`](apps/app-studio/public/assets/app-store/artwork-provenance.json).
  Generated food provenance is recorded in the canonical food catalog. The Search
  camera is simulated; the screenshot gallery continues to use native captures.

Read the complete [design and production plan](apps/app-studio/public/app-store-design-plan.html)
for the analysis, composition, safe-area bounds, localization, screenshot story
and release experiment. It also opens from the studio's creative-asset views.

Use **Upload to Store** from either creative view, or export the files and add
them in **App Store Connect → Product Page Information → Header and Search
Results**. Creative uploads use the Asset Library and placement commands,
separately from the screenshot gallery uploader. They target an editable version;
updating a live version with approved assets stays in App Store Connect.
Check the final crops in App Store Connect Preview for iPhone and iPad
before submission; local template previews do not establish final store
placement or review approval.

Sources: [Apple design guidance](https://developer.apple.com/app-store/asset-best-practices/),
[creative specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/creative-assets-specifications),
[asset workflow](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-your-app-store-assets).

Apple's published OpenAPI 4.5 does not yet list the new Asset Library and
placement resources. The implementation uses the uploader's verified public-API
[image upload](https://github.com/rorkai/App-Store-Connect-CLI/blob/main/docs/design/asset-library-image-upload.md)
and [placement assignment](https://github.com/rorkai/App-Store-Connect-CLI/blob/main/docs/design/creative-placement-writes.md)
contracts, authenticated with the existing API key.

### Replacing the screenshots

The phone captures live in `public/assets/screenshots-iphone/<app-code>/`.
All 13 app languages have six native captures: `en`, `zh-Hans`, `zh-Hant`, `ms`,
`id`, `th`, `vi`, `fil`, `ja`, `ko`, `hi`, `ta` and `bn`. English, Malay and
both Chinese scripts show Malaysian dishes. Other supported languages show
representative local food. Store locales without an app translation keep English
app screens with translated marketing frames.

Keep these filenames in each folder: `01-today.png`, `02-workout.png`,
`03-dish.png`, `04-trends.png`, `05-feed.png`, `06-recipes.png`. Captures are
1320 x 2868; `DeviceFrame` fits them to the store canvas. The creator's `zh`
code maps to the app's `zh-Hans` folder. Traditional Chinese has its own frame
copy, captures and store mappings. Tamil and Bengali also have separate frames
and map to `ta-IN` and `bn-BD` for store uploads. Store descriptions and release
notes include both languages in their 25-language set.

Refresh these screens with the `update-app-studio-screenshots` skill. It runs
the [`app-studio-seed-data`](https://github.com/NelsonGan/ricecal/tree/app-studio-seed-data)
branch (`main` plus the screenshot tooling, never merged), which seeds one
fictional account per app language on the local Supabase stack, with eight
weeks of workout history for the logger's PREVIOUS column and record trophies,
and captures the six screens on Simlock pool devices (`iPhone 18 Pro Max` for
the iPhone set). Each account is in one group with the two cooks it follows,
so Social opens on that group's day above the feed, and has seen every news
card, so none covers Today. The workout capture starts a session part way through in the
app's own store, with a heart rate reading as a paired Apple Watch would stream
it, and clears it once captured. That branch's README section "Localized
screenshot fixtures" covers the scripts. The current sets were captured on 27 November 2026. `capture.json` records the language, market, screen,
date, app source revision, verified route and simulator for each set's 78 images
(234 across the iPhone, iPhone Duo and iPad sets),
without account details. Run `pnpm check:screenshots` after replacing a capture set; it checks
every file's dimensions, recorded checksum, duplicate captures, image provenance and store mappings.
A recapture comes from a Simlock pool lease, which `capture.json` records by its
`simlock-<uuid>` name. The checker accepts those as well as the retired fixed simulator that
took each current set. A lease name says nothing about the model, and the exact image size only
pins the form (an iPhone Pro Max size or the open iPhone Duo), so lease the model the skill names.

The 60 food photos were generated with OpenAI image generation in ten batches,
then cropped into close food portraits. Each batch matches the Malaysian sheet's
camera angle, plain ceramics, background and lighting. Exact prompts, batch
references, crop coordinates and checksums live in
[`photo-provenance.json`](apps/app-studio/public/assets/screenshots-iphone/photo-provenance.json).
ZIP exports include this manifest. Original sheets and the crop command live on
the seeder branch.


### The iPhone Duo set

The **iPhone Duo** view is the iPhone gallery for Apple's foldable: the same six
headlines, order and palette, around native captures of the open inner display
on its side, where RiceCal shows its side tab rail and two panes at the fold.

- 2853 × 2007, the open landscape size of the `APP_IPHONE_DUO` slot. The
  captures in `public/assets/screenshots-iphone-duo/<app-code>/` are that size
  too, with the same filenames as the iPhone set.
- App Store only. Play has no gallery for it, so Upload to Store offers iOS and
  nothing else:
  `pnpm upload:ios -- --dir ./ricecal-duo-all --device duo --dry-run`.
- Captured on a leased `iPhone Duo` with the same skill and branch. On a pool
  device `agent-device` can neither fold nor capture the Duo (Simlock's device
  set is invisible to CoreDevice), so the capture script unfolds it with
  `agent-device`'s fold helper through `simctl spawn` and takes the open inner
  display with `simctl io --display=3`, already upright. Feed shows Discover
  beside Following there, so each language also has an unfollowed cook whose
  posts lead Discover only while that language is captured.
- `pnpm check:screenshots` checks both sets, and that they share one food
  manifest.

### The Apple Watch set

The **Apple Watch** view holds five native captures from the watch simulator in
[`public/assets/screenshots-watch/en/`](apps/app-studio/public/assets/screenshots-watch/en):
the set page, rest, a routine, the exercises page and the routines list. They
are uploaded as they are. A frame and a headline do not fit on a watch screen,
and Apple shows watch screenshots bare.

- 416 × 496, the Series 10 and later 46 mm slot, which `asc` calls
  `WATCH_SERIES_10`. App Store Connect scales one watch set to the other sizes.
- English only. App Store Connect shows the primary language's watch
  screenshots in any localization without its own, so one upload covers every
  listing. Upload sends them to the four English App Store locales; there is no
  Play side, since RiceCal has no Wear OS app.
- **Export ZIP** saves `ricecal-watch-all/en/`, the shape the CLI reads:
  `pnpm upload:ios -- --dir ./ricecal-watch-all --device watch --dry-run`.
- [`capture.json`](apps/app-studio/public/assets/screenshots-watch/capture.json) records the
  simulator, the app commit and each file's checksum. It sits above `en/`
  because `asc` uploads every file in that folder and refuses one that is not
  an image. The heart rate on screen is the simulator's made-up pulse, since
  the watchOS simulator measures none. `pnpm test` checks the files against the
  record.
- Upload them to the first version whose build contains the watch app. An
  earlier version has no watch app to show them for.

### The iPad set

The **iPad 12.9"** view is the iPhone Duo gallery for the iPad: the same six
headlines, order and planting, each over an iPad Pro on its side showing a
native capture, where RiceCal shows its tab rail and two panes.

- The scenes are 2732 × 2048, the landscape size of the `APP_IPAD_PRO_3GEN_129`
  slot; the same scenes go to Play's tablet gallery. The captures in
  `public/assets/screenshots-ipad/<app-code>/` are a 13-inch iPad Pro's own
  2752 × 2064, with the iPhone set's filenames, and the frame keeps that aspect.
- Captured on a leased 13-inch iPad Pro with the same skill and branch: the
  pool's `iPad Pro 13-inch (M5)`, or the M4 (same 2752 × 2064 screen) while the
  M5 seed will not clone, as on 2026-11-27.
  The capture script turns it on its side, and the simulator is set to Full
  Screen Apps first (Settings, Multitasking & Gestures), or iPadOS draws its
  window grip in a corner of every shot. Social shows Discover beside the
  group and Following, so it relies on the same per-language cook as the Duo.
- `pnpm check:screenshots` checks it with the other two sets.

### Store uploads

Uploads run through two CLIs rather than through the store APIs directly, so
**no credential lives in the studio**: no `.p8`, no service-account JSON, no
issuer id.

| | Holds | Set up with | Check with |
| --- | --- | --- | --- |
| [`asc`](https://github.com/rork-app/asc) | App Store Connect key, in the macOS keychain | `asc auth login` | `asc doctor` |
| [`gplay`](https://github.com/rork-app/gplay) | Play service account, under `~/.gplay` | `gplay setup` | `gplay doctor` |

All the studio needs is which app to write to:

```bash
cp apps/app-studio/.env.local.example apps/app-studio/.env.local
```

| Variable | Value |
| --- | --- |
| `ASC_APP_ID` | `6795558595`, the numeric App ID, not the bundle id |
| `ANDROID_PACKAGE_NAME` | `com.nelsongan.ricecal` |

`GET /api/status` reports whether each CLI is authenticated and names the
profile it would use; the sidebar's status dot reads it.

#### Store permissions

**App Store Connect** — the API key needs the **App Manager** role (Admin also
works). Developer can upload builds but cannot edit App Store metadata, which
is what screenshots and descriptions are. If the key was created with limited
app access, RiceCal has to be ticked.

**Google Play** — the Google Play Android Developer API enabled in the service
account's Cloud project, and in Play Console under Users and permissions, app
access to the package with:

- **View app information and download bulk reports**
- **Manage store presence** — covers listing text and graphics
- **Release to testing tracks**, or the production equivalent — only needed for
  What's New, which on Play is a note on a release rather than on the listing

Financial and order permissions are not needed.

#### Running an upload

Use **Upload to Store** in the sidebar, or the CLI, from `apps/app-studio`. Both share
[`src/data/storeUpload.mjs`](apps/app-studio/src/data/storeUpload.mjs), so the button and the
command line cannot drift.

```bash
pnpm upload:ios -- --dir ./ricecal-screenshots-all --device phone --dry-run
```

```bash
pnpm upload:android -- --dir ./ricecal-screenshots-all --device phone --dry-run
```

The icon takes no `--dir`, because there is nothing per locale to walk:

```bash
pnpm upload:android -- --device icon --dry-run
```

Drop `--dry-run` to write for real. `--dir` holds one folder per locale, which
is what **Export All Locales** unzips to — the zip unpacks to
`ricecal-screenshots-all/en/`, `…/ms/`, so point `--dir` at that folder. The
single-locale **Export ZIP** has a different shape and is for eyeballing a set,
not for feeding the scripts.

A dry run is genuinely read-only on both sides. On iOS it resolves the version
and reports what would upload without creating anything, including the
localizations a real run would add. On Play, where `gplay images` has no dry
run of its own, it uploads into an edit and then discards it — an uncommitted
edit never reaches the store.

An iOS upload needs a version in an editable state (`PREPARE_FOR_SUBMISSION`,
or one of the rejected states); create it in App Store Connect first. A Play
upload puts every locale into one edit and commits once, so a failure part-way
through discards the whole edit rather than leaving half a listing behind.

Captured PNGs are staged under `.upload-staging/` before a CLI sees them, and
left there afterwards, so when something goes wrong you can look at exactly
what was sent. It is gitignored.

One iPad set goes to two Play galleries. Play keeps 7-inch and 10-inch tablet
screenshots separately and wants both before it treats an app as tablet-ready,
so `--device tablet` writes the same images to `sevenInchScreenshots` and
`tenInchScreenshots`. Each is cleared and rewritten on its own, so the 8 image
cap applies per gallery rather than across them.

Two limits are enforced rather than discovered mid-upload: Play accepts 8
screenshots per gallery, and Filipino has no App Store Connect localization, so
`fil` is skipped on that side and uploaded on Play.

##### Play keeps the icon per listing

Play's store icon is a listing asset, like a screenshot. Nothing derives it
from the app: the launcher icon inside the AAB never becomes the store icon,
and Play holds a separate copy of it against every locale.

Which means changing it in Play Console changes the default listing and
nothing else. RiceCal had drifted exactly that way — `en-US` on the current
sketched bowl, all 28 other listings still serving the clay bowl in a
viewfinder from two designs ago:

```
$ gplay images list --package com.nelsongan.ricecal --edit $EDIT --locale en-US --type icon
  sha1 b97aa5fa…      # the sketched bowl
$ ... --locale de-DE   # and ja-JP, fr-FR, en-GB, …
  sha1 30f6f0fd…      # the old viewfinder icon
```

So **App Icon → Upload to Store** writes
[`public/assets/icons/play_store_512.png`](apps/app-studio/public/assets/icons/play_store_512.png)
to every listing Play holds, read from Play rather than from
`ANDROID_LOCALE_MAP`: a locale opened once in Play Console is a listing the map
has never written to, and those are precisely the ones stuck on old art.

Two things about Play's API shape this. It keeps a single edit per app, and
opening a second silently invalidates the first, so the listing locales are
read from inside the edit the run already opened — which is also why this does
not use `gplay listings locales`, a command that opens its own. And `icon` is a
single slot, so each listing is cleared before it is written.

There is no App Store half to this. Apple reads an app's icon out of the
binary, so there is no listing asset to send and the view is Android only.

```bash
pnpm upload:android -- --device icon --dry-run
```

**What's New** goes to both, but they keep it in different places. On the App
Store it is a field on the version. On Play it is a release note on a release
inside a track, so the Descriptions view asks which track first, and lists only
the tracks that actually have a release — an empty track has nothing to write a
note on. The note is written to every release in the chosen track, in every
locale, and Play truncates past 500 characters so the text is cut there.

Writing to a track uses `gplay tracks patch` rather than `update`: a release
carries its version codes and rollout state, and a PUT assembled from release
notes alone would drop them.

#### Copy that differs inside one language

One language fans out to several store locales, so by default `en` writes the
same keywords to `en-US`, `en-GB`, `en-AU` and `en-CA`, and `zh` writes the
same Simplified text to `zh-Hans`, `zh-Hant`, `zh-TW` and `zh-HK`.
`IOS_STORE_OVERRIDES` and `ANDROID_STORE_OVERRIDES` in
[`listingCopy.mjs`](apps/app-studio/src/data/listingCopy.mjs) name the store
locales that get their own fields, and the upload lays them over the language's
copy (`copyForStoreLocale`). The Descriptions view does not show them as
editable fields, because they are not translations of the field above them.

- **`en-GB` is Southeast Asia's English listing.** Malaysia, Singapore and Hong
  Kong search it, so its keywords name the region and its dishes.
- **`ms` carries Chinese keywords.** Malaysia's storefront searches only the
  Malay and English (U.K.) fields, never Simplified Chinese, so a Malaysian
  searching 卡路里 could not find the app (it did not rank at all there, against
  #60 in Singapore). Almost no phone displays the Malay listing, so its keyword
  field costs nothing to spend on them.
- **Traditional Chinese gets its own subtitle, keywords, Play title and short
  description.** It used to get the Simplified ones, so 熱量 matched nothing.
- **Play's short description is separate from the App Store subtitle**
  (`PLAY_SHORT_DESCRIPTIONS`). Play has no keyword field, so after the title it
  is the text Play search reads most, and a 30 character subtitle left 50 of its
  80 characters unused. A language without one still falls back to its subtitle.

`scripts/listing-copy.test.mjs` holds the limits, the long-dash rule and, for
the Southeast Asian listings, the rule that a keyword never repeats a word from
the name or subtitle. App Store keywords change only with a new App Store
version; Play listing text changes when it is published.

The 25 source languages map to 31 locales on each store, including English
variants and the shared Chinese translation. Filipino goes to Play only.
App Store Connect requires What's New in every localization on an update:
leaving Tamil or Bangla blank prevents adding the version for review. Keep the
listing copy, language picker and metadata maps together; `pnpm test` checks
that every supported language has an upload mapping and a complete release note.

### Stack

Next.js 15 · React 19 · TypeScript · Tailwind v4 · `html-to-image` for
rasterization · the `asc` and `gplay` CLIs for the stores.

---

## Deploying

### Deploy the schema first, then the code that reads it

**Always.** The chain is:

```
D1 schema  →  the Worker  →  the Supabase edge functions  →  the app
```

Each arrow means "is read by", and it has to be extended from the end nothing is
pointing at yet. Deployed in that order, every intermediate state has something
existing that nobody asks for, which is invisible. Deployed against it, every
intermediate state has something asked for that does not exist, which is an error
on a live request.

- A **column** added before the Worker that selects it is simply unread. A Worker
  deployed first answers *every* request with a D1 error, including requests that
  have nothing to do with the new column.
- A **field** the Worker starts returning before the edge functions read it is
  ignored. The other way round, `undefined` reaches the cascade and a scan
  silently prices a meal off a missing number.
- The same again for the app: a shape the server has not started returning yet is
  a crash on a screen somebody is already looking at.

CI does the first arrow: `cloudflare.yml` runs the schema job before the deploy
job and stops if it fails. The Supabase half happens on merge as well, through
the Supabase GitHub integration rather than a workflow in this repo: production's
default branch tracks git `main`, so a merge applies new migrations and then
redeploys every edge function, within a minute or so. The app ships from the same
merge as a store build, which takes far longer than that. An over-the-air update is dispatched by hand, and is minutes, so it
waits for this commit's Cloudflare deploy and the
Supabase integration's check before it goes out (`wait-for-backend.sh`; see
[Over-the-air updates](#over-the-air-updates)). `supabase functions deploy` is
for a hotfix between merges. Make
every step backwards compatible so the window is survivable rather than merely
short.

**Removing runs backwards**: stop reading it everywhere, ship that, then drop the
column. Now that the app is in a store, "ship that" means a release people have
actually taken, which is the next section.

### The store holds copies of the app you cannot recall

The app is live. Every binary that has shipped goes on calling this backend, and
nothing in the repo can stop it or fix it in place:

- An over-the-air update reaches only store builds with its native
  fingerprint (see [Over-the-air updates](#over-the-air-updates)), and nothing
  built before HotUpdater: every binary up to the last `expo-updates` one runs
  the JavaScript it shipped with for ever. A user still on 1.0.0 cannot be
  patched over the air. They get the fix when they update from the store, if
  they ever do, and a phone can sit on an old update or skip one.
- Nothing checks who is asking. There is no minimum-version gate, no version
  header, no kill switch, so the server cannot refuse an old client or tell it
  to go and update.

The Worker's routes, the edge functions' request and response shapes, and the
tables both of them share are therefore a contract with clients that have already
shipped. Deploy order, above, makes the gap between two of our own deploys
survivable. This is the other half of it: the client on the far side may never
move at all, and "the app was changed to match" is not a fix for the person who
has not taken that app.

**A backend change is additive, or it is a bug.** Concretely, on Supabase and on
Cloudflare both:

- **Add a key, never repurpose one.** Changing what an existing field *means*
  passes every typecheck here and is wrong on every phone that has not updated.
- **Keep returning what the old app reads**, long after nothing new reads it. A
  response the client destructures is part of the contract even when the value is
  now ignored.
- **New inputs are optional, or the server fills them in.** An edge function that
  starts requiring a field 400s the release that shipped before it, and a scan
  that 400s reads as a broken pipeline rather than as a version skew.
- **Do not narrow what an old client may send**: an enum, a status string, a
  validated range, an RLS policy, a check constraint. Widening is safe; narrowing
  rejects traffic that is already in the wild.
- **A new column the app writes to needs a default**, or `not null` turns every
  insert from an old binary into an error. `food_logs`, `daily_goals`,
  `weight_logs`, `activity_days`, `activity_hours`, `health_connections`,
  `recipes`, `user_settings` and the rest are written through PostgREST
  directly, with no function in between to paper over a change.
- **Renaming is deleting.** A renamed route, edge function or column is gone as
  far as a shipped binary is concerned, whatever the new name does.

**Removal runs backwards, on the store's clock.** Stop reading it in the app,
ship *that* through review, wait for the release to be adopted, and only then
drop the column or the route. The wait is adoption by users, which is weeks, not
the minute between two deploys.

When a change genuinely cannot be made compatible, the shape is a second thing
beside the first: a new route, a new field, a new function name, with the old one
still answering until the binaries that call it are gone. Say so in the PR rather
than deciding it quietly.

### Where each piece deploys

**Cloudflare production** is `.github/workflows/cloudflare.yml`. It runs on
nothing but changes under `apps/cloudflare`, and only on a merge to `main`:
schema first, then `wrangler deploy`. Every statement in a `schema.sql` is
`if not exists`, so re-applying it is a no-op.

**A pull request deploys nothing to Cloudflare.** It gets `cloudflare.yml`'s
typecheck and dry-run bundle and `deploy.yml`'s Test job, and no Worker version is
uploaded for it. To try a Worker change against the real catalogue before
merge, upload a version by hand (see [By hand](#by-hand)).

`deploy.yml` counts `apps/cloudflare` as outside the app (`NON_APP_PATHS`), so
a Worker change cannot archive and submit a new binary for a change the app
never sees.

**Everything shares one D1 database**, including any version uploaded by hand.
There is one copy of the catalogue, it is 257 MB, and callers cannot submit
arbitrary writes over HTTP. `/public/search` performs one internal increment of
the aggregate search counter, while the existing service routes remain the only
caller-directed write path. A version pointed at a stub would prove nothing
about a change to how 3.2 million packets are queried. What makes that safe is
the route policy rather than the database.

The one thing this costs: **the schema is applied on merge only.** A version
uploaded from a branch reads the database production is serving, so a
migration on that branch is not in effect until it merges.

### The catalogue hostname

One: `https://catalogue.ricecal.app`.

It is a **route** in `wrangler.jsonc`, not a custom domain. The difference is
which credential can create it: a custom domain writes the zone's DNS itself and
so needs a token holding both DNS edit and Workers edit, where a route needs only
Workers edit and sits on a DNS record made separately. That record is a proxied
`AAAA` to the discard prefix `100::`. Nothing is listening there and nothing
needs to be, because the route answers the request before an origin is chosen. If
the hostname ever starts returning a Cloudflare error page rather than this
Worker's JSON, that record being unproxied is the first thing to check.

**`preview_urls` has to stay, and has to stay explicit**, because it defaults to
whatever `workers_dev` is. Turning one off silently takes the other with it, and
preview URLs are where `versions upload --preview-alias` serves a version (the
`me-ricecal-catalogue.<subdomain>.workers.dev` address under
[By hand](#by-hand)). Wrangler mentions that default only in a warning printed
*after* the upload has landed, which is how both halves were learnt.

**The token needs Workers Routes edit on the zone, and the failure names
neither.** A route is applied at deploy time like any other trigger, so an
account-scoped Workers Scripts token uploads the script happily and then fails on
the trigger with a bare "a request to `/zones/<id>/workers/routes` failed", after
the upload, so the Worker is live and the deploy is red. The fix is
Zone → Workers Routes → Edit on `ricecal.app`. Zone *read* is not enough and is
what makes this confusing: wrangler resolves the zone name to an id, so it gets
far enough to look as though the permission is there.

### Adding a second Worker or database

A **Worker** is a directory under `workers/` with a `package.json` (needs a
`typecheck` script) and a `wrangler.jsonc`. The CI matrix for typecheck and the
production deploy is discovered from the filesystem, so there is no workflow to
edit.

A **database** is a directory under `d1/` holding `schema.sql` and a `d1.json`
naming it. The schema job iterates the directory, so that is the whole change.
The name lives in `d1.json` rather than being derived from the folder so the
folder can read as English while what is sent to Cloudflare stays literal.

### By hand

```bash
cd apps/cloudflare/workers/catalogue
pnpm exec wrangler deploy                              # production, 100% traffic
pnpm exec wrangler versions upload --preview-alias me  # 0%, at me-ricecal-catalogue.<subdomain>.workers.dev
pnpm exec wrangler d1 execute ricecal-d1-food-catalogue --remote \
  --file ../../d1/food-catalogue/schema.sql
```

To point the app at an uploaded version, its URL has to be in place when the
bundle is built: Babel inlines `EXPO_PUBLIC_CATALOGUE_URL` into the bundle at
that moment, so the device and the native build have no say. Put it in
`apps/mobile/.env.local` and run a dev client against your own Metro (`pnpm
start`), which is the way to try a branch on a device. A release build on the
`ota-test` channel (see [Over-the-air updates](#over-the-air-updates), "Trying
an update on a device") takes the same file, with
`EXPO_PUBLIC_ANALYTICS_ENABLED=false` and `EXPO_PUBLIC_GA4_ENABLED=false` beside
it so test traffic never reaches PostHog and GA4 as production.

---

### What a merge to main deploys

The paths a push to `main` changes decide what it deploys. Only one that changes the app builds and uploads both mobile apps.

| Path changed | What runs | Where it is described |
|---|---|---|
| `apps/mobile`, `apps/supabase/functions/_shared`, `packages/` or anything else not listed below | `deploy.yml`: `pnpm check`, both store builds, and an update to `beta` (TestFlight) and, an hour later, `production`. | [Over-the-air updates](#over-the-air-updates) |
| `apps/supabase/**` | the Supabase GitHub integration: migrations, then every edge function. Outside `functions/_shared`, no store build and no update | this section |
| `apps/cloudflare/**` | `cloudflare.yml`: D1 schema, then the Workers | [The food catalogue](#the-food-catalogue) |
| `apps/web/**` | `web.yml` (**Web**): checks, builds and deploys `ricecal-web` | [The website, Deployment](#the-website) |
| `apps/app-studio/**` | `app-studio.yml` (**App Studio**) tests and builds it; nothing deploys | [The App Studio](#the-app-studio) |

Pull requests run the same split. **CI / CD** (`deploy.yml`) runs `pnpm check`,
which covers every package, the website and the studio included, as three jobs
side by side: Test, and App tests (the app's jest, in two halves);
and, beside it, its Bundle job (the app's JavaScript through Metro for both
platforms) unless the PR touches only `apps/web` or `apps/app-studio`. **Web**,
**App Studio** and **Cloudflare** run when their own folder changes. No check is
required on `main`.

## Over-the-air updates

The app's JavaScript and assets reach phones without a store release, through
[HotUpdater](https://hot-updater.dev) 1.2.5 self-hosted on Cloudflare. It
replaced `expo-updates` and EAS Update on 2026-12-17. EAS still builds and
submits the binaries.

**The rule that comes first: an agent never pushes a hot update unasked.**
Unless the person it works for asks in that conversation, it does not run
`hot-updater deploy`, change a bundle's rollout, enable, promote or force-update
a bundle, or dispatch `deploy.yml` with `ota` or `production`, or `ota.yml`
(AGENTS.md). A merge to `main` sends an update to TestFlight at once and to
every store install an hour later, so merging stays the person's decision too.

### What a merge ships

Every push to `main` that changes the app builds both platforms and follows the independent update process below. Any other push does neither: its store build would be the same app under a new build number.

| When | What ships | Who it reaches |
|---|---|---|
| A merge to `main` that changes the app | An update on the `beta` channel, minutes after the merge (**Beta · Update**) | TestFlight installs |
| An hour later | The same bundle, promoted to `production` at 100% (`ota-promote.yml`: **Beta · Soak an hour**, then **Production · Promote**) | Every App Store and Play install |
| A push to `main` that changes the app | Upload iOS to TestFlight and Android to Google Play production review | TestFlight testers and Play reviewers |
| `deploy.yml` with profile `production` | Build the selected platforms | Same |

```bash
gh workflow run deploy.yml -f profile=production -f platform=all   # request both store builds
gh workflow run deploy.yml -f profile=ota                          # send main as an update again, as a merge does
```

"Changes the app" means anything but `apps/cloudflare`, `apps/web`,
`apps/app-studio`, Markdown, the repository's tooling (`.github`,
`.githooks`, `.agents`, `.claude`, `.codex` and `scripts`), and what is under
`apps/supabase` but not in `functions/_shared`: `NON_APP_PATHS` in `deploy.yml`,
which `.github/scripts/push-changes-app.sh` checks against the push's own diff.
A diff it cannot read counts as an app change. `functions/_shared` stays an app
change because the app bundles its ingredient icon matcher from there
(`src/lib/ingredient-icon.ts`), and a repo rule fails when the app imports
anything `NON_APP_PATHS` lists. An app change that needs a migration still waits
for it: **Beta · Update** and the store build both wait for the backend (below).

If a store build fails, a later docs or database merge does not build it again:
re-run the failed job, or dispatch `production`. The exception is a build GitHub
had no machine for within 15 minutes ("not acquired by Runner"):
`retry-unstarted-builds.yml` starts that job again after the run ends, up to
seven times, only while no later commit on `main` changes the app, since an older
commit's build would take a higher build number than a newer one's.

**A merge:**

1. **Release · Plan** asks HotUpdater, per platform, whether a store build with
   this commit's native fingerprint is registered on `production`
   (`.github/scripts/release-plan.sh`, `hot-updater native-build find`). A
   platform without one gets no update: the commit changed native code, and
   ships with the next store build. It then compares the commit with the
   newest enabled update on `beta` (`.github/scripts/ota-pending.sh`, table
   below).
2. **Beta · Update** waits for Test, then for the backend
   (`.github/scripts/wait-for-backend.sh`: the **Supabase Preview** check on
   this commit, or on a newer one on `main`, since Supabase never finishes the
   check of a commit another merge overtook, and a successful `cloudflare.yml`
   run on `main` that includes the newest change to `apps/cloudflare`), so the
   deploy order holds even though an update is out in minutes; beta phones use
   the production backend.
   It pulls the EAS `production` environment into `.env.local` before
   bundling, because Babel inlines every `EXPO_PUBLIC_` value and an update has
   to carry exactly the store build's, and checks it first
   (`.github/scripts/check-ota-env.sh`, which the store build runs too): no
   `EXPO_PUBLIC_HOT_UPDATER_URL` override, no test channel, analytics on, and a
   well-formed client key the server accepts right now. It makes step 1's
   comparison again, then deploys a signed bundle of every platform in one
   `hot-updater deploy` to `beta`, its source maps in PostHog. The bundle's
   message ends in its commit, `(<sha7>)`, which is how the scripts read it
   back.
3. **Beta · Start the hour** starts `ota-promote.yml`, whose **Beta · Soak an
   hour** waits: the wait timer (60 minutes) of the GitHub environment
   `ota-soak`, so no runner is held. It is a run of its own because GitHub
   cannot re-run a job of a run that is still going, and a dropped store build
   (below) should not wait out the hour.
4. **Production · Promote** copies the beta bundle to `production` at 100%
   (`hot-updater bundle promote`: the same files, no new build), through
   `.github/scripts/ota-promote.sh`. It skips, with a notice, when:
   - production already had this commit's update (a re-run, or a rollback
     that stands);
   - the update was disabled on beta during the hour (how to stop it);
   - `main` has a newer app change on the same fingerprint. That merge's own
     run promotes an hour after it reaches beta, with this commit's code in
     it, or without it if it reverted this commit. So **two merges within an
     hour** send production one update, the newer one, an hour after it; **a
     merge reverted within the hour** never reaches production; and merges
     every few minutes all day hold production until an hour after the last.
     A newer native change does not count: it cannot reach these store builds;
   - production already has an update from a newer commit;
   - production's newest release is a disabled one: it was rolled back, and
     every newer merge may still hold that code unless it reverted it.
     Promotion stops until you promote a fix by hand (`ota.yml`, `promote`),
     which puts an enabled release on top and resumes it.

   The update must itself have been on beta for the hour: one the same
   commit sent again later waits its own hour, in its own run. Right before
   copying, Promote reads production and beta again, so a disable or rollback
   made meanwhile still stops it. A manual `promote` (`ota.yml`) waits in the
   same queue and refuses a disabled update.

| Newest enabled update on the channel | A merge's run | A dispatch |
|---|---|---|
| None, or from an older commit this one includes | Sends it | Sends it |
| This commit, at the same rollout | Skips it: already sent | Skips it: already sent |
| This commit, at another rollout | Fails: change it with `ota.yml` | Fails: change it with `ota.yml` |
| From a newer commit that includes this one | Skips it: runs can finish out of order | Fails: it would take phones back to older code. Dispatch the newest `main` |
| Not sent by CI (no commit in its message) | Fails: send by hand or disable it | Fails: send by hand or disable it |

HotUpdater creates a channel with its first deploy, so before the first
update `beta` does not exist; the scripts read a channel the server has not
got as empty. A disabled update does not count, so dispatching `ota` for a rolled back
commit sends it to beta again (its promotion still sees production had it,
and skips). Beta uploads, native imports and pruning share a queue.
Promotions have a separate queue and recheck eligibility when they start.
Every step is safe to re-run. A lookup that fails, or answers
anything but one build or none, fails the run; it never reads as "not found".
Before it, Plan waits for the newest D1 schema change to have migrated (the
same `cloudflare.yml` run), because HotUpdater refuses to read an older schema.

**Store builds** queue per platform on every push to `main` that changes the app, even when no OTA is possible. A manual `production` run can select one platform or both. Checks and backend deployment must pass before upload. Set the release version manually in `apps/mobile/version.json` before a new release. EAS increments only the internal iOS build number and Android version code. Keep the version out of `app.json` so it stays outside the native fingerprint.

Create the iOS release in App Store Connect. Android goes to Google Play's production track for review (`releaseStatus: completed`). Keep managed publishing enabled in Play Console to hold approved changes until you click Publish.

After each upload that succeeded, **Production · Register** runs
`native-build import` on that binary, so updates can reach it
and fails if the binary's version is not the one in `version.json`. The binary reaches
it sealed (`.github/scripts/store-build-handoff.sh`, with the public key in
`.github/keys/store-build-handoff.pem`): this repository is public, and anyone
signed in to GitHub can download its run artifacts. Only the `ota` environment
holds the key that opens it. If Register fails after a good upload, re-run it;
importing twice changes nothing. If a build is cancelled
during its upload, Register fails rather than guess whether the store got it;
check App Store Connect or Play. Once the sealed artifact has expired (three
days), import the uploaded binary by hand from `apps/mobile`, with the
fingerprint it was built with:
`HOT_UPDATER_IMPORT_FINGERPRINT=$(jq -r .ios.hash fingerprint.json) npx
hot-updater native-build import <ipa or aab> --channel production` (`.android.hash`
for Android).

A build counts once it is uploaded, not once it is released: until you release
it nobody runs it, and updates to its fingerprint wait for it. If a store
rejects it, cut a new one (profile `production`).

**Planning merges.** JavaScript-only changes can merge any time. A native
change (anything that changes `fingerprint.json`) stops updates of `main` from
reaching current store installs until the next store build is released. To pull something already in production, disable it
with `ota.yml` and merge the revert; once the revert is on beta, promote it
with `ota.yml`, which also resumes automatic promotion. If a newer merge's run
fails, re-run it: an older merge's promotion steps aside for it, so production
waits until it goes through.

### What needs a store build

The **fingerprint** (`apps/mobile/fingerprint.json`, committed) decides. It
hashes what JavaScript can call: React Native, every autolinked native package
by version, `patches/`, the native files of `modules/`, and
`fingerprint.extraSources` in `apps/mobile/hot-updater.config.ts`, which adds
the app config and its plugins, the widget, watch and share targets, the
Firebase files, the icons and the splash, and `eas.json`. A change to any of them
is a new fingerprint, which no binary in the store has, so it reaches phones
only through the next store build; its merge sends no update. So does raising
`fingerprint.nativeVersion`, which is how to mark a native change none of those
can see. The version does not: it lives in `version.json`, outside the
fingerprint.

`pnpm check` runs `pnpm fingerprint:check`, which fails when `fingerprint.json`
is stale and rewrites it: commit the new one. An update never reaches 1.0.0 or
any build from before HotUpdater; see
[The store holds copies of the app you cannot recall](#the-store-holds-copies-of-the-app-you-cannot-recall).
Apple's 2.5.2 and Play's device and network abuse policy still apply to what an
update changes ([HotUpdater's notes](https://hot-updater.dev/docs/policy/app-review)).

### What the app does

`src/lib/ota.ts`. **An update never stands between a person and the app.**

- A launch runs the JavaScript already on the phone: the store build's own, or
  the last update that started cleanly. Nothing waits on the network before the
  first screen, and there is no loading screen (`hotUpdater.wrap` is not used).
- After the root layout has committed and the thread is idle (at most 3 s
  later), the first check is due. Checks and downloads only start while the
  app is active. If it leaves before a transfer starts, it checks again on
  return. A network interruption during a native download gets one retry
  after 30 seconds or when the app is next active. Otherwise a return to the
  app checks again after 30 minutes. A staged update runs at the next cold start.
- Two things reload the running app sooner: an update deployed with `-f`
  (force), and a step back after `bundle disable`, which HotUpdater's protocol
  always marks forced. A reload loses whatever is only on screen, a meal half
  described for one, and an app brought back from the background still has
  it on screen. A forced update can reload only in the first 10 seconds of a
  cold launch, while the app is active and before it has been backgrounded.
  Otherwise it waits for the next cold start.
- The version line at the foot of Me opens a Version page
  (`app/settings/version.tsx`). It shows this session's update status, which
  `ota.ts` writes to `src/lib/ota-status.ts` as it works: not checked yet,
  checking, up to date, downloading with a percentage, ready, failed, or off in
  a development build. Two things on it are the person's own doing, outside
  the timing above: **Check now** (and **Try again**) checks at once, without
  waiting for the interval, and **Restart**, shown only once a newer bundle
  has been downloaded this session, runs it at once instead of at the next cold
  start. A step back and a newer Release of the bundle already running download
  nothing and stay off the page. A dot on the version line says an update is
  ready.
- A staged update starts on probation. If it crashes, or the app is killed
  before its first screen twice, the next start puts the previous bundle back
  and keeps that artifact in a crash history so it is not installed there
  again (automatic rollback). The history holds the last ten, so disable a
  release known to be bad as well, or an old one can come back once ten more
  have crashed. A crash after the first screen does not roll back; a native check
  on the next launch fetches whatever fix has been deployed.
- Every bundle is RSA-signed in CI, and the binary embeds the public key
  (`apps/mobile/keys/public-key.pem`, through the `@hot-updater/expo` config
  plugin), so a phone installs nothing the private key did not sign, whatever
  R2 or the Worker serves.
- The beta deploy preloads `.github/scripts/ota-store-base.mjs` to look up
  the matching store binary on production, where it was registered. The
  CLI still looks for earlier updates on beta. It picks one eligible store
  build, preferring the one marked as live and otherwise using the newest
  registration, which may still be in review. Promotion reuses the same
  files. Without a matching patch, phones download the full entry file
  and reuse unchanged assets.
- A TestFlight install follows `beta` instead of `production`. TestFlight and
  the App Store install the same binary, so the app decides at each check:
  the local module `modules/install-source` reads whether the App Store
  receipt is the sandbox one, and the check names `beta` in TestFlight and
  `production` everywhere else. The App Store version installed over a
  TestFlight one of the same build keeps the switch to `beta`, which
  HotUpdater will not leave by itself, so the app resets the channel first
  (`resetChannel`): it starts the store build's own bundle until the
  production update is downloaded. Android cannot tell a Play testing track
  from production, so every Android install follows `production`.
- Development builds ask nothing. A build without the client key
  (`EXPO_PUBLIC_HOT_UPDATER_API_KEY`) asks nothing; `app.config.ts` refuses a
  production EAS build without it, and refuses `HOT_UPDATER_CHANNEL` there.

PostHog gets `ota_bundle_id` and `ota_release` on every event and exception
(see [Canonical identity and profile table](#canonical-identity-and-profile-table)),
a warning when an update rolled back, and source maps for every update (see
[Error tracking](#error-tracking)). The update server's own Insights count
launches, downloads, applies and rollbacks per release, keyed by a random
install id; the app sends no user id.

### Rolling out and rolling back

From GitHub, with no credentials on the laptop (`ota.yml`, main only, the same
workflow Money2Time has). Every action but `list` changes what phones run, so
each is the rule at the top.

```bash
gh workflow run ota.yml -f action=list -f platform=ios -f channel=beta
gh workflow run ota.yml -f action=disable -f bundle_id=<id or v12> -f platform=ios -f channel=beta   # keep it from production
gh workflow run ota.yml -f action=promote -f bundle_id=<id or v12> -f platform=ios                  # beta to production now
gh workflow run ota.yml -f action=disable -f bundle_id=<id or v12> -f platform=ios                  # roll back production
gh workflow run ota.yml -f action=enable -f bundle_id=<id or v12> -f platform=ios
gh workflow run ota.yml -f action=rollout -f bundle_id=<id or v12> -f platform=ios -f percent=20
```

`channel` is `production` unless set. Every update goes out at 100%, on beta
and on production: one that crashes at startup rolls back on each phone by
itself, and the hour on TestFlight is the staged step.

The same from `apps/mobile`, with `.env.hotupdater` there (a copy of the main
checkout's `.secrets/ricecal-ota.env`):

```bash
npx hot-updater bundle list -c production          # reading is always fine
npx hot-updater bundle disable <id> -y              # roll back: phones step back at their next check
npx hot-updater bundle enable <id> -y               # undo a disable
npx hot-updater bundle update <id> --rollout-cohort-count 250 -y  # 25% (counts of 1000)
npx hot-updater insights failures -p ios -c production
```

After `bundle disable` the server answers with the new catalog within about 15
seconds (the cache below); a phone acts on it at its next check, which is its
next launch or its next return to the app after 30 minutes. It then moves to
the newest older enabled bundle, or to the store build's own bundle when none is
left, and reloads into it (a step back is always forced). A rollout lowered
with `ota.yml`'s `rollout` (or `bundle update`) is raised the same way on the
same ID; nothing raises it by itself.

**Each scope's catalog holds every enabled release and is capped at 256 KiB.**
A deploy that would pass it fails, naming the channel. The update job runs
`hot-updater doctor`, which warns (`RELEASE_CATALOG_NEAR_LIMIT`) at 80%; review the affected fingerprint if the warning persists after cleanup.

#### OTA storage and retention

Beta uses Brotli quality 7 for individual downloads and the full archive.
Hot Updater 1.2.5 hardcodes quality 11. The deploy command preloads
`ota-compression.mjs` in that process only, so Hot Updater still computes
hashes and signatures over the final files. On upgrade, check for a native
quality setting and replace the preload when available. A version mismatch
warns and uses the upstream defaults.

Beta caches Metro transforms by toolchain and public production variables.
A deploy lists R2's shared assets once and reuses exact content hashes. A
missing entry or failed listing falls back to checking the object directly.
The index dies with the deploy. Never run a local upload during pruning.

`ota-storage.yml` runs daily at 03:17 Kuala Lumpur time. A manual run
on main only previews every step. The schedule does the following.

1. Retire beta and production OTAs unchanged for 30 days only when five
   newer enabled, untargeted, 100% releases cover the same channel, platform,
   fingerprint and native compatibility key. Disable and delete by revision.
   A changed revision stops cleanup. An old device can still update, but
   may download a full file instead of a patch from a retired release.
2. Mark the store builds and delete their binaries, as `register` also
   does after each one (below).
3. Run Hot Updater's [reference-aware prune](https://hot-updater.dev/docs/guides/storage-cleanup)
   with seven days of object protection. This measures object age, not time
   since deletion. Promoted copies share files. Disabling alone frees no space.
   Uploads and pruning queue together so an unpublished asset cannot disappear.

Never expire the entire bucket by age. Registered native builds and their
built-in patch bases are separate from OTAs.

`register` imports every store build it submits (`native-build import`). That
stores two things: the build's own JS bundle, as a bundle with a one-file
manifest, and the whole .ipa (about 80 MB) or .aab (about 165 MB) under
`native-builds/`. OTAs reach phones without either. The JS bundle only lets a
deploy send a phone that has not taken an OTA since its store install a patch
against it instead of the whole bundle. A deploy makes that patch from one
build per channel, platform and fingerprint: the one marked as the store
build, or else the newest. It reads only the JS bundle. Only `native-build download`, `install`
and the build cache of `native-build ios|android` read the binary, and CI uses
none of them; TestFlight and Play Console keep every binary anyway. The update plan's fingerprint check and `store-builds.sh versions` read
the registered builds, which all stay.

`ota-native-builds.mjs` keeps this in step without anyone running it:

- **Marking.** Right before each OTA deploy, after each registration and
  daily, it marks the build most production installs ran in the last 14
  days, by each install's latest update report, once at least 10 did (testers
  and Play's test devices stay below that). That is the build the App Store or
  Play sells, so patches fit the phones that have it. When a new store release
  has more installs than the old one, it takes the mark; on a tie, the newer
  build does. `npx hot-updater native-build mark <id>` picks a build by hand only
  until the next run, which marks the most installed build again.
- **Binaries.** After each registration and daily, it deletes every binary
  under `native-builds/` except a sandbox build's, and one no build points at
  once it is a day old. Every registered build and its JS bundle stay, so a
  build released weeks after its upload can still be marked and patched from.
  A deleted binary can't be downloaded with `native-build download` any more,
  and the download URL `native-build find --json` prints for it returns 404.

Either step stops at the first unexpected row or object, and a failure only
warns, in the deploy, in `register` and in the daily job, which then still
prunes: a deploy then patches from the build marked before, or the newest.
Money2Time runs the same script.

### Trying an update on a device

Never on `production`, and only when asked. A release build on a channel no
store build uses takes updates nobody else gets:

```bash
cd apps/mobile   # .env.local: the local values, EXPO_PUBLIC_ANALYTICS_ENABLED=false,
                 # EXPO_PUBLIC_GA4_ENABLED=false, EXPO_PUBLIC_HOT_UPDATER_API_KEY
APP_VARIANT=simulator HOT_UPDATER_CHANNEL=ota-test npx expo prebuild -p ios --clean
(cd ios && pod install && xcodebuild -workspace RiceCal.xcworkspace -scheme RiceCal \
  -configuration Release -sdk iphonesimulator -derivedDataPath /tmp/ota-dd CODE_SIGNING_ALLOWED=NO build)
npx hot-updater native-build import /tmp/ota-dd/Build/Products/Release-iphonesimulator/RiceCal.app
npx hot-updater deploy -p ios -c ota-test -m "what this tries"
```

Android is the same with `HOT_UPDATER_CHANNEL=ota-test npx expo prebuild -p
android --clean`, `./gradlew :app:assembleRelease` in `android/`, and the import
given the fingerprint (see the patch under "Upgrading HotUpdater"):
`HOT_UPDATER_IMPORT_FINGERPRINT=$(npx hot-updater fingerprint hash -p android)
npx hot-updater native-build import android/app/build/outputs/apk/release/app-release.apk`.

A Debug build never updates. Afterwards disable and delete the bundles
(`bundle delete <id> -y` takes a disabled one) and the build (`native-build
delete <id>`), then `storage prune`.

### The server

| Resource | Name |
|---|---|
| Worker | `ricecal-ota` at `https://ota.ricecal.app` (`apps/cloudflare/workers/ota`), deployed by `cloudflare.yml` like the others |
| D1 | `ricecal-d1-ota` (APAC). Schema: HotUpdater's migrations in `apps/cloudflare/d1/ota/migrations`, applied by the schema job with `wrangler d1 migrations apply` |
| R2 | `ricecal-ota` (APAC): bundles, content-addressed assets, patches, and the registered store binaries |
| Worker secret | `FILE_URL_SECRET`, which signs download URLs |
| Client key | `ricecal-app-client`, in the EAS `production` environment as `EXPO_PUBLIC_HOT_UPDATER_API_KEY` (Sensitive) |
| CLI token | Account-owned API token `ricecal-ota-cli`: D1 Write and object read/write on `ricecal-ota`. The R2 key pair is its id and the SHA-256 of its value. GitHub secrets `HOT_UPDATER_CLOUDFLARE_API_TOKEN`, `_R2_ACCESS_KEY_ID`, `_R2_SECRET_ACCESS_KEY` in the `ota` environment (the update and register jobs and `ota.yml`); the account id is the repository secret `CLOUDFLARE_ACCOUNT_ID` |
| Read token | Account-owned API token `ricecal-ota CI: D1 read (deploy.yml plan)`: D1 Read only. Repository secret `OTA_D1_READ_TOKEN`, given to Plan on `main` only (an update looks up store builds, a store build their versions); the main checkout's `.secrets/ricecal-ota-d1-read.env` |
| Signing key | RSA 4096. GitHub secret `HOT_UPDATER_BUNDLE_SIGNING_KEY` in the `ota` environment, which only `main` can deploy from and only the update job uses; the main checkout's `.secrets/ricecal-ota-bundle-signing-key.pem` |
| Store-build hand-off key | RSA 4096. GitHub secret `STORE_BUILD_HANDOFF_KEY` in the `ota` environment, which opens the sealed binary Register imports; its public half is `.github/keys/store-build-handoff.pem`, its private half the main checkout's `.secrets/ricecal-store-build-handoff-key.pem` |

The Worker is HotUpdater's own server (`createHotUpdater` from
`@hot-updater/server`) with the plugins its managed Worker runs (`insights`,
`apiKeys`, `remoteConfig`), kept in the repo rather than deployed by
`hot-updater init`. Only the client handler is mounted, behind the client key;
the admin API is not reachable at all, and there is no hosted Console. The CLI
and a local `npx hot-updater console` reach D1 and R2 with the CLI token.

**Caching.** Workers Cache (`cache` in its wrangler.jsonc) answers in front of
the Worker, in two tiers:

- The update check is HotUpdater's `CDN-Cache-Control`: 5 seconds fresh, 5 more
  stale while it revalidates, varied on the client key, plus a 5-second memo in
  each isolate. The server answers with a deploy or a disable within about 15
  seconds with nothing to purge (phones see it at their next check), and a busy
  scope reads D1 a few times a minute. A
  scope with no updates yet is a cached 404 too.
- Downloads are this Worker's own `/files/<hmac>/<key>` URLs
  (`src/files.ts`), cached a year, `immutable`. HotUpdater's managed Worker hands
  out presigned R2 S3 URLs instead, which no Cloudflare cache sits in front of.
  Every object is written once under a content hash or a fresh UUIDv7 and never
  rewritten, which is what makes `immutable` true. The URL carries no expiry,
  because it is the cache key: an HMAC of the key that only the server can make,
  and only for files it is serving, so the store binaries in the same bucket
  cannot be fetched by guessing. `cross_version_cache` keeps the files cached
  across Worker deploys. A cached file is served without the Worker running,
  so rotating `FILE_URL_SECRET` does not take back a URL already cached: purge
  the Worker's cache too when that matters.
- Insights reports are written before the `204`, not in `waitUntil`: the app
  retries a report the server could not write, and a report written after the
  answer would be lost without anybody knowing. Nothing waits on them.

Measured from Kuala Lumpur on 2026-12-17:

| What | Result |
|---|---|
| Update check, warm (1 s apart) | p50 32 ms, p95 64 ms; 32 HIT, 7 UPDATING (stale while revalidating), 1 MISS of 40 |
| Update check, cold (16 s apart, past fresh and stale, so the Worker answers) | p50 78 ms, p95 85 ms; 14 EXPIRED (revalidated), 1 UPDATING of 15 |
| 20.7 MB archive, first fetch | 1.04 s, MISS |
| Same, cached | 0.31 to 0.52 s, HIT, 28 to 31 ms to first byte |
| Same from R2's S3 endpoint (the managed Worker's way) | 0.40 to 0.52 s, 57 to 70 ms to first byte |
| 0.76 MB patch | 50 to 62 ms, HIT, already cached by the phone's own download |

Next to the APAC bucket the two download paths are about equal; the edge cache
is for everyone farther from Singapore, and halves the time to first byte here.

**What it scales with.** Worker requests: a check per launch and per return after
30 minutes, cached ones included, a launch report a day, and a few per update
downloaded. D1 rows written: about 36 per active device a day by Insights, plus
about 40 per device per update. R2 egress is free. Compare those with the
account's Workers and R2 allowances before making checks more frequent.

### Upgrading HotUpdater

Every `hot-updater` and `@hot-updater/*` package is pinned to one exact version
(`apps/cloudflare/workers/ota/src/migrations.test.mjs` fails otherwise). To
upgrade: raise them together in `apps/mobile` and the Worker, copy
`@hot-updater/cloudflare/worker/migrations/*.sql` into
`apps/cloudflare/d1/ota/migrations` (the same test fails until you do), match
the Worker's `compatibility_date` to the package's `worker/wrangler.json`, and
read the release notes for native changes: a native change in
`@hot-updater/react-native` moves the fingerprint and ships as a store build. A
merge then migrates D1 before it deploys the Worker, as for every database.

The store base preload targets the 1.2.5 CLI. Check whether a new CLI can
choose the native build channel directly. The preload stops on a different
version or lookup shape so a change cannot silently drop the store patches.

**One patch to carry, `patches/@hot-updater__protocol@1.2.5.patch`.** `native-build
import` finds an Android build's fingerprint by collecting every 64-character
hex string in its dex, and refuses when there is more than one. This app's dex
has eleven others (certificate pins in its dependencies), so 1.2.5 refuses every
Android store build. The patch lets the caller name the fingerprint in
`HOT_UPDATER_IMPORT_FINGERPRINT`; when it does, that is the only fingerprint
import accepts, on either platform, and only when the binary contains it, so a
build made from other native inputs is refused rather than registered. CI's
Register job sets it from the committed `apps/mobile/fingerprint.json` (which
`pnpm check` keeps current, and which the native build embeds), and checks the
registered build carries it. On an upgrade, check whether the release
reads the fingerprint some other way, and drop the patch if it does; otherwise
`pnpm patch` it again, as pnpm refuses a patch that no longer applies.

### The switch from `expo-updates`

Production never received an EAS update (the `production` branch is empty; only
the old pull request previews published any), so the store builds made with
`expo-updates`, 1.5.0 and everything before it, lose nothing: they keep running
the JavaScript they shipped with until people update from the store. Every
store build registers its fingerprint when it is uploaded; from then on updates
reach it.

## Testing

`pnpm check` is typecheck + tests (the app's jest, and the website's, studio's
and Workers' node tests) + the website's ESLint + biome across the workspace,
and CI runs it on every push that can reach the app.

The website and the App Studio have their own workflows. **Web** (`web.yml`)
lints, tests, typechecks and builds the site and uploads it as an unused Worker
version on every PR, and deploys it from `main`. **App Studio**
(`app-studio.yml`) runs the studio's tests (with ffmpeg, for the search
creative's video), its screenshot check, its typecheck and a production build.

Two more workflows guard the database. `supabase-migrations` rebuilds a throwaway
Postgres from every migration, runs the pgTAP suite in `apps/supabase/tests`, and
deno-checks each edge function.

`supabase-drift` diffs the **deployed** schema against the committed migrations
nightly. It exists because there is no hosted toggle to make the dashboard
read-only: anything applied through the SQL editor, or through the Supabase MCP
server, bypasses migrations entirely, and this job is the only thing that
notices. A migration applied that way needs its file committed at the *same*
version, or the job goes red on a change that is genuinely in the repo.

### What CI keeps between runs

Every cache is named after what it depends on, and a cache is written once
under a name and never rewritten. Both halves have gone wrong here: a cache
named after files that do not exist is one name for ever (the Gradle cache was
saved once and restored unchanged for three months), and two jobs sharing a
name share whichever of them saved first. A name that leaves something out fails
as quietly: babel-jest puts the Node version in every entry's own key and the
jest cache's name did not have it, so from a runner update on 17 December 2026
until 25 December every run restored a cache it could not use.

| Cache | Named after | Used by |
|---|---|---|
| pnpm store, whole workspace | the lockfile and `pnpm-workspace.yaml` | `deploy.yml`, except App tests, which download only the app's packages: faster than restoring this |
| pnpm store, one package | the lockfile and that package's `package.json` | `web.yml`, `app-studio.yml`, `cloudflare.yml` |
| Turbo task results (`.turbo/cache`) | the Node version and the commit, falling back to the newest earlier commit | Test |
| jest transforms (`apps/mobile/node_modules/.cache/jest`) | the Node version, the lockfile and the half | App tests |
| Metro transforms (`apps/mobile/node_modules/.cache/metro`) | the lockfile | Bundle |
| EAS CLI | its version | the store build |
| EAS's local build plugin (`~/.npm/_npx`) | the EAS CLI's version | the store build |
| React Native's prebuilt iOS frameworks | the React Native version | the iOS store build |
| CocoaPods downloads, Gradle | the lockfile | the store build |
| Compiled C, C++ and Objective-C (ccache) | the run, falling back to the newest for the lockfile, then for the toolchain | the store build |
| Compiled Swift (Xcode's compilation cache) | the lockfile and Xcode's build number | the iOS store build |

A pull request can read a cache saved on `main`, and never one saved by another
pull request. So a cache is only worth having if a job on `main` saves it, which
is why Bundle runs on `main` as well, where nothing waits on it.

`ios/` and `android/` are prebuild output and are never in a CI checkout, so
nothing under them can name a cache.

**A version range must not send a warm Gradle cache to the network.** Gradle
lists the versions in a range again once its list is a day old, and the
restored cache always is.
expo-updates' Bouncy Castle asked for bcprov `[1.81,1.82)` (expo-updates is gone
since the switch to HotUpdater, but the plugin stays for the next range), so
every Android release fetched that one list from Maven Central. When the request failed,
Gradle switched Maven Central off for the rest of the build. Two of the three
Android releases on 27 and 28 November 2026 failed that way ("Could not
resolve org.bouncycastle:bcprov-jdk15to18:[1.81,1.82)"), and CI's log never
said why the request failed. `plugins/withTrustedVersionLists` tells Gradle to
trust a cached list for a year. A range then resolves as it did when the cache
was built, and a new lockfile builds a new cache with a fresh list. It covers
the app's and the libraries' dependencies, not Gradle plugins, and it applies on
a developer's machine too, where `~/.gradle` is not tied to the lockfile:
`--refresh-dependencies` lists everything again. If an SDK upgrade turns the
generated `android/build.gradle` into Kotlin, the plugin only prints a prebuild
warning and the failure can come back; port the block then.

**The compiler cache is most of what a store build no longer does.** With it
and the Swift cache below both warm, the build step went from about 30 minutes
to 9 on Android and from about 25 to 10 on iOS. On its own it takes about 5
minutes off the iOS one, because most of what Xcode compiles there is Swift.
ccache keeps each compiled C, C++ and
Objective-C file under a hash of its source, the headers it includes, the flags
and the compiler's version, and hands it back when all of them match. It does
nothing for Swift or Kotlin. Three things it depends on, each of which fails
without an error:

- **The build runs in the same directory every time**
  (`EAS_LOCAL_BUILD_WORKINGDIR`), because the paths in a compile command are
  part of the hash.
- **`CCACHE_BINARY` is in the environment on iOS.** React Native's compiler
  wrapper runs `$CCACHE_BINARY clang`, Xcode 27 does not pass the build setting
  that holds that name to a compile, and without it the wrapper runs plain
  `clang`.
- **Its settings are environment variables, not config files.** The same
  wrapper names React Native's own config file, and ccache then reads no other.

The "Compiler cache statistics" step in the job log says how many compiles were
hits. If it says none on a build whose lockfile did not change, start with
those three. A build that misses more than a twentieth of its compiles saves a
new cache; one that hits saves nothing. It is a cache with deliberate
looseness: React Native's settings for iOS skip the checks on system headers,
precompiled header defines and `__TIME__`, so if a store build ever misbehaves
in native code that did not change, rule both caches out by changing the number
in `COMPILER_CACHE` at the top of the build job, which starts them again from
nothing.

**Swift on iOS goes through Xcode's own compilation cache**, which is off unless
asked for. The workflow asks through `XCODE_XCCONFIG_FILE`, a file of build
settings that xcodebuild applies to every target, so the Podfile and the app's
config know nothing about it and a build on a laptop is unchanged. The two
caches do not overlap: Xcode leaves C, C++ and Objective-C out of its own cache
once the compiler is a wrapper script, which is what ccache makes it. What the
Swift pods compile to is most of that cache and changes only with the lockfile;
the app's own Swift is compiled on every release.

**The store build starts beside Test, not after it.** Test takes about two
minutes and the build about fifteen, so the build used to start two minutes
late on every release for a check it only needs before submitting. It now
starts at once and runs `.github/scripts/wait-for-jobs.sh Test` just before
`eas submit`, which reads Test's result from the GitHub API and fails the job
unless it passed. Test has always finished by then. A commit whose Test fails is
still built, and the binary is thrown away with the runner: it uses up a build
number and a runner for a quarter of an hour, and reaches neither store.

**Two things EAS did on every build no longer cost time.** `eas build
--local` starts its build through a second package,
`eas-cli-local-build-plugin`, with `npx -y`, which installed it and its few
hundred dependencies every time (19 seconds on Android, 45 on iOS); the
folder npx keeps it in is now cached. And EAS's `expo doctor` step is off
(`EAS_BUILD_DISABLE_EXPO_DOCTOR_STEP`): it took 19 to 30 seconds, and whatever
it finds only becomes a warning on the build, never a failure. Run `npx
expo-doctor` in `apps/mobile` after a dependency upgrade.

**A store build can be tried without releasing it.** Run **CI / CD** by hand
with `submit` off (`gh workflow run deploy.yml --ref <branch> -f platform=all
-f profile=production -f submit=false`): it builds and stops, from any branch.
It is a real production build in every other way. It takes the next build
number, since the production profile increments it when the build starts. It
runs with the production EAS environment, so it uploads its source maps and
debug symbols to PostHog like a release. It saves its own compiler caches,
which only that branch can read. And the binary is thrown away with the runner:
the repository is public, and so would an uploaded artifact be.

**Turbo replays a task whose inputs have not changed, on a pull request as on
your machine, so a file a task reads and Turbo does not know about is a check
that stops running.** A task's inputs are its own package's tracked files, the
lockfile, and the tasks it depends on. Anything else is named in `turbo.json`:
the root one lists the README and the SQL schemas the tests read, and makes
`test` depend on `^test` so an edit to `packages/shared` re-runs the app's
tests; the jobs Worker's own `turbo.json` lists the edge-function source it
imports. A new test or import that reaches outside its package needs the same
line. Test on `main` replays nothing (`TURBO_FORCE`), since it is what stands
between a merge and the stores, so a pull request that passed on a replay it
should not have had goes red there before anything is submitted.

**The app's jest config sets `maxWorkers` itself.** The `jest-expo` preset sets
it to 1 whenever Turbo is the caller, which here ran every suite in one process
and then left that process waiting five minutes on the timer react-query starts
for each query a test had seeded. That was most of what `pnpm check` took, in CI
and locally. `jest.setup.js` now tells Node not to wait for those timers, so a
single file or `jest -i` exits when its tests do.

### pgTAP

`apps/supabase/tests/*.test.sql`, run with `pnpm db:test`. Each file is one
transaction that is rolled back, including `create extension pgtap`, so running
the suite leaves nothing behind and pgTAP never reaches production.

Social fixtures block existing local profiles for their temporary readers.
Fixture setup reads `profiles` directly: the legacy `social_profiles` view needs
an authenticated user claim and cannot enumerate accounts before that claim is
set. Without isolation, simulator profiles fill the limited suggestion pages
and their posts interfere with pagination expectations.

`02_rls.test.sql` is the one that matters. It runs as the `authenticated` role
with a forged `request.jwt.claims`, which is what PostgREST does on every
request. Running RLS tests as `postgres` proves nothing: the table owner bypasses
RLS and every query passes.

### The catalogue

Not in Postgres, so pgTAP says nothing about it. `pnpm foods:gate` is what guards
it: thirty queries and, for each, the dish somebody typing it is after, read from
`search-gate.cases.json`.

There were two of these for a while, one grading Postgres and one grading the
Worker off the same file, which is what made the move answerable rather than
hopeful: D1 scored 28/30 top-1 against Postgres's 26/30 on identical work.

### The model paths

Three harnesses, and they answer different questions.

| | what it drives | what it grades |
|---|---|---|
| `pnpm eval:prompts` | the prompt alone, imported | the shape of one answer: which action, how many components, whether the band brackets something sane |
| `pnpm eval:scan` | the deployed functions, photographs and all | the row that lands in the diary. One scan per case (`scan-eval.cases.json`), with the cascade's `debug: true` trace on every call |
| `pnpm eval:recipe` | the deployed recipe reader | the arithmetic, and the writing (one action a step, imperative, a doneness cue) |

`eval:prompts` says nothing about the upload, the catalogue search, the verifier,
the ratio gate or the portion sizing, and most of what goes wrong with a scan
goes wrong in exactly those. It imports the prompts rather than copying them: a
harness with its own copy grades a prompt nobody ships.

The two that drive deployed functions need a session, which is why
`.secrets/eval.json` holds a password for a throwaway account rather than a
token. Setting that password revokes every refresh token the account holds, so a
simulator signed in as it lands back on the welcome screen.

**Use `--repeat` whenever you change something.** One pass over these cases is not
a measurement. The same sentence resolved to tier 1 at 657 kcal, tier 4 at 525
and tier 3 at 821 on three consecutive runs of identical code, which is wide
enough to credit a prompt change with an improvement it did not make.

---

## Rules you must not break

Break these and the feature is wrong in ways tests may not catch.

**An entry with a breakdown IS its breakdown.** `food_log_details` coalesces
three sources in order: what the user typed (`override_*`), what the parts add up
to times `plate_quantity` (how much of the plate was eaten, read only when there
are parts), what the dish costs at this portion. `lib/nutrition.ts`'s
`entryTotals` is the client's copy of that same rule, and they must agree down to
the rounding: the client rounds a true half up with `roundHalfUp`, as Postgres
does, because scaling a sum by a portion lands on halves all the time and a plain
`Math.round` put the screen a calorie below the day. Scaling one parent row
moves all four macros in lockstep, which is why editing an ingredient once
changed only the calories.

**An entry states its own numbers, and `food_id` is only a note about where they
came from.** It is nullable and unconstrained, and null is ordinary: a tier-4
estimate, a plate rebuilt from its own parts and a part somebody added by hand
are none of them catalogue rows. Anything that needs to exclude guesses filters on
`food_id is not null`. `serving_id` is text, not a uuid: D1 keys a portion
`(food_id, slug)` and the Worker names one `"<food id>:<slug>"`.

So **a screen editing a saved entry prices it from the entry, never from the
catalogue.** `app/log/food/[id].tsx` fetches the food anyway, but only for the
portions it can offer (`withCataloguePortions`, which declines a list that
disagrees with the entry about the size the entry is already at). Letting the
catalogue win showed a soy milk logged at 108 kcal off its own nutrition panel as
511, priced from an unrelated row while wearing the entry's own name and
photograph, with Today still showing 108.

**Changing a portion writes three columns, not one.** `serving_label` and
`serving_factor` are what the day counts; `serving_id` is a soft note that
nothing in Postgres can resolve. Writing the id alone changes what a row *claims*
its portion is and nothing about its arithmetic: switching a nasi lemak to Large
previewed 975 kcal, saved, and left a row labelled "1 serving" still counting
650. `snapshotColumns` writes all three on insert; `EntryPatch` carries all three
on update.

**`item_icon_*` moves with `item_name` wherever the food changes.** They are the
food's name and the food's drawing, and a write that rewrites one and leaves the
other puts a picture of the corrected-away dish under the new dish's name. Two
writers change the food: `writeEntry` and `scan-refine`'s redescribe, both
through `dishIcon`. `scan-refine`'s **adjust** is the deliberate exception, and
the reason is what separates the two branches: an adjust is the same plate
re-priced ("no sambal"), so its drawing is still the drawing of what is on it,
where a redescribe is a different food. `food_logs.icon_set` is a different
column answering a different question (the user's own picture of this plate) and
is left alone by all three.

**An LLM figure is never averaged with a catalogue figure**, and the nutrition
call is never told the vision call's guess. Anchored, the model answered 450 kcal
for a plate of apple slices, and 120 without.

**A scan that failed says so, and writes nothing.** There is no floor under the
cascade and there must not be one again. A guessed row is indistinguishable, on
the day and in every total built from it, from a row the app actually worked out
— so the failure the floor was hiding surfaced as real meals logged at 600 kcal
under the model's own labels for them. `resolveItem` returns null, `scan-meal`
answers `ok: false`, and the pending row on Today becomes "could not read this
one" with a way to log it by hand. The same rule downstream: `scan-refine`
declines rather than replacing a real entry with something generic.

**Every model call sends `reasoning: { enabled: false }`.** Reasoning tokens
come out of `max_tokens`, and a model that thinks past the ceiling answers
`finish_reason: length` with an empty body — which is a failure with no error
message in it, and every caller in `llm.ts` has somewhere quiet to put one. This
has been removed twice; see [Edge functions own the
model](#edge-functions-own-the-model).

**`StoreReview.requestReview()` is called from one place, on one branch.** It
lives behind "I like it" in `lib/rating/prompt.ts` and nowhere else. The OS
allows about three dialogs a year per device, counts them itself, and tells the
app nothing when it draws none, so a second call site cannot be tested into
existence and cannot be noticed once it ships. See
[Asking for a rating](#asking-for-a-rating).

**A breakdown must account for the meal.** The parts and the calorie band are two
answers from the same model to the same question, and when they contradict each
other the *list* is the one that is wrong, because the band is about the meal and
the list is about whatever the model chose to enumerate. A basket of wings came
back as celery and a pot of dip, and since the entry is priced from the parts, a
meal the model itself bounded at 780-900 kcal was logged at 160. A breakdown far
outside its own band is dropped, not repaired.

**The band is also what says whether the counts have been applied**, and that is
a comparison and not a tolerance. A component states what ONE of it costs and
`count` says how many, so two readings of the same answer exist: `sum(kcal x
count)` and `sum(kcal)`. `unfoldCounts` divides the counts back out when the
second lands in the band and the first does not, and does nothing when the first
lands in it (the parts really do multiply) or when neither does (the band cannot
referee anything). Measured against a fixed ceiling instead, it could not see the
case it exists for: a Filet-O-Fish with three nuggets read per unit at 830 and as
stated at 530 against the model's own 500-560 band, the ceiling was 1.8x the top
of that band, and 830 slipped under 1008. The meal was logged at 889.

**But the band cannot say which of the two was wrong, and Haiku's usually is
the band.** The same pair of readings comes back when the parts are right and
the band was added up one of each, without the counts. Graded on 80 real scans,
twice each (2026-12-08), the repair fired 26 times and every one divided a
correct part: five 30 g wontons became five of 6 g, eight 30 g karaage eight of
4 g and 10 kcal, three 55 g eggs three of 18 g. Not one answer had put a total
in a per-unit field. So a division also needs the weight to be impossible
(`MAX_COUNTED_GRAMS`, 500 g of one counted thing, which the tray it was written
for passes at 560 g of chicken and 900 g of wedges; a counted part with no
weight cannot clear itself and is divided as before). Only the parts that fail
are divided, and the rest stand while `bandFromParts` raises the band by the
counts it left out, since every check after this one reads the band. The Filet-O-Fish's 252 g of nuggets is believable, so
that plate now logs at 830: one known overcount, against one scan in seven losing
a counted part.

**A helping is capped and a measurement is converted.** They are different
questions and `namesAPortion` is what tells them apart. Nobody is served eleven
of a helping, so `clampQuantity` stops at three; a unit of measure has no such
ceiling, because the multiple is arithmetic and "100 g" of a dish against a
450 g plate is 4.5 servings whatever either party thinks it costs. Applying the
helping cap to a measurement is what turned a photographed latte into "Coffee,
Iced Latte x3" at 24 kcal, for a drink holding about 180: the row was published
per fluid ounce, the conversion was 11.7, and three was as far as the clamp
could count. Nothing downstream could see it, because the number was too small
to trip a calorie gate and the only strange thing on screen was a portion count.
The components tier already asked this question before capping a weight;
`measuredQuantity` is the dish tier asking it. The bound is still a bound at
twenty, since the numerator is the model's guess at a weight.

**A catalogue row that names one whole article already knows what it weighs.**
A helping varies with who served it, so `boundGramsToServing` lets the model's
weight run to half again the row's. An article does not vary: a Filet-O-Fish is
142 g because that is what one is. Priced by weight against a photograph guessed
at 180 g, the catalogue's own 330 kcal row charged 418 for it. `namesOneArticle`
holds the short list of words that mean one whole thing (burger, sandwich, can,
bar), and `piece`, `slice` and `fillet` are deliberately not on it: they are
countable but their size is whatever was cut. The dish tier never had this bug,
because `SAME_PORTION_LOW`/`HIGH` already let a row stand when the two weights
are within 0.7-1.4 of each other.

**Every way into the questions starts at the head of `ONBOARDING_STEPS`.** The
flow is a chain rather than a menu: `setup` collects the units the screen after
it is typed in, and `isComplete` — the check `finish` makes before the one write
— wants every answer the chain collects. `index.tsx` sent a signed-in account
with no draft to `about` instead, which was the first question until the language
and units screen went in front of it. Nothing then asked for `units`, so `finish`
refused to write and sent them back to `about`, which asked for everything except
the missing answer. Signing in through "I already have an account" and creating
the account there, which is what a social login does, meant onboarding could not
be finished at all. Both redirects name `ONBOARDING_STEPS[0]` now, and the tests
either side of the loop assert that rather than a path.

**A signup form never says an address is taken.** Supabase will not, because that
turns the form into an oracle for who uses this app.

**A wrong code and an expired one are one error.** Both come back 403
`otp_expired`, so there is one `code_invalid` reason and its copy covers both.

**A recovery code creates the session, so choosing a new password is one screen.**
`(auth)/_layout` redirects the moment a session appears, which is right for every
other way into that stack and wrong for this one. The layout exempts
`new-password` by name.

**Deleting an account sweeps the objects BEFORE it deletes the row.** The keys
are derived from the user id (`meals/<id>/`, `avatars/<id>/`, `chats/<id>/`), so the id is the
only thing that knows where the photographs are. Delete the account first and a
sweep that fails leaves every one of them in the bucket with nothing left in the
system that could ever name them. The other order is safe in both directions: a
failure deletes nothing at all, and a retry finishes what the last attempt
started. This is the opposite of the retention sweep's order, which deletes the
object first because there the ROW is the only record of the key.

**A screen that can start a purchase carries its own small print.** Price,
period, renewal, and the two links — `PurchaseTerms`. Guideline 3.1.2, and the
trap is that the screens that sell are not only the ones called "paywall": the
trial-ended screen bought a year off one button that named no figure.

**A permission screen leads to the permission.** Guideline 5.1.1(iv): a message
shown before a system sheet may not offer a way past it, and its button may not
be worded as the ask ("Connect Apple Health", "Enable notifications"). One
button, "Continue", and the answer is the system's own dialog. This app has been
rejected for both halves. There are three such screens — the two onboarding
steps and `ConnectPanel` — and a fourth would have to obey the same rule.

**The captcha fails open on the client and closed on the server.** Failing closed
in the app adds no protection the gate is not already providing, and does add a
way for a broken WebView to lock somebody out. The consequence is an ordering
rule: `security_captcha_enabled` must not be turned on until a build carrying the
site key is what people are running.

**A client may read the catalogue as itself, and may never write it.** The app
carries the user's own Supabase JWT and the Worker verifies it against a public
key. Nothing but our own server, holding the shared secret, reaches `/product`.
See `apps/cloudflare/workers/catalogue/src/auth.ts` for what a token has to
survive, including `alg` being pinned to ES256, without which `alg: none` and an
HMAC over the public key are both accepted forgeries.

**A barcode is a GTIN-14, at both ends.** Normalized where it is stored and where
it is asked for. The check digit is not validated, on purpose. Our own server
sends `/product` the code as a JSON number, which has lost its leading zeros, so
the Worker pads a number back (`productBarcode`) before the rule applies. Read as
a typed code, an EAN-8 such as 04963406 was seven digits and every packet with
one was refused.

**D1 takes at most 100 bound parameters in a statement.** The candidate list in
`search` is bound one id per parameter, so it is capped at that. Uncapped it
over-fetched `limit * 4` and every search above `limit` 25 failed, which the edge
function turned into an empty result and the app drew as "No dish by that name".
It looked perfect at the small limits it was tested with.

**An unreachable catalogue is not an empty one.** `data/catalogue.ts` throws for
anything that is not a clean answer, so react-query reaches its error state.
Answering `[]` for a Worker that is down tells somebody their dish does not
exist. The scan cascade keeps the same line: a search that got no answer is
never written to `food_scan_misses`, which is the list of dishes the catalogue
lacks. Before that, one bad minute put "spaghetti", "shrimp" and "steamed white
rice" on it.

**Anything a user can read that another user wrote needs a report and a block.**
Guideline 1.2, and the community shelf is the only such surface here. Both are
RLS rather than a query filter, so nothing that reads `recipes` has to remember
them. See [Reporting a recipe](#reporting-a-recipe-and-blocking-its-cook).

**Only `set_recipe_public` lists a recipe.** `is_public` and `review_status`
are outside the client's column grant, and the community query requires
`approved`. There is no review any more, but three reports park a recipe at
`pending`, and a client that could write the column could put it back.

**Adjust the amount, never the macros**, when a row is the right dish at the
wrong size.

**The gap between the current and target weights IS the calorie plan.** Its sign
says lose or gain, its size says how hard, and equal says neither. There was a
`weight_goal` enum with its own onboarding screen, and it could only agree with
those two numbers or disagree with them; disagreeing, it forced the formula to
pick which of the user's own answers to ignore.

**Every input to `compute_targets` is on the recompute trigger's column list.**
`profiles_sync_daily_goals` is `after update of <columns>`, so a column the
formula reads and the trigger does not name is one whose edits are silently
ignored.

**A hand-set budget is one the user actually set.** `daily_goals.is_custom` stops
the recompute permanently, so writing it for a save that merely passed through
the goals screen freezes a user's target for good. It is set when the numbers
differ from what the formula asks for, and not before — which is why "Use
recommended" fills the fields with the formula's answer rather than remembering
that they were touched, and why editing the target weight clears them outright.

The corollary is easy to miss: the blur that settles a field into range must stay
SILENT when the box already says what it means. Reported on every focus and blur,
it froze the budget of anybody who tapped a field and tapped out again — and an
account whose stored macros predate the adjusted protein basis opens this screen
with figures that differ from the recommendation, so it was one tap away from
permanent for most of them.

**All four targets are edited, and they are independent.** Calories, carbs,
protein and fat are four boxes on the goals screen and on the onboarding target
step, and nothing re-splits one when another moves. The alternative — re-deriving
the macros whenever the calorie total changes — silently overwrites a protein
target somebody set on purpose, and the four rings and bars around the app have
always been drawn against four independent numbers anyway. When the grams stop
adding up to the calorie figure the card says what they add up to; it reports the
difference rather than correcting a number the user just typed. The recommended
calorie total is the calorie box's own placeholder rather than a line under it,
which was printing the figure the box already held on every budget nobody had
touched.

**Onboarding's copy of the budget is written after the weigh-in.** The questions
come before the account, so an edited budget rides in the MMKV draft and
`useFinishOnboarding` upserts it as the last write. It has to be last: the
weigh-in is what fires the recompute trigger, and a custom row written before it
is overwritten by the trigger's own `on conflict do update`, which only skips
rows already flagged.

**A weigh-in the user typed is never overwritten by a synced one.**
`provider is null` means "typed", and `sync_weight_readings` refuses to update a
row that says so. It is a function rather than an `.upsert()` because that rule
is a `WHERE` on the `ON CONFLICT DO UPDATE` and PostgREST cannot express one.

The corollary lives on the client: `useLogWeight` writes `provider: null`
explicitly, because PostgREST updates only the columns a payload names, so
omitting it would leave a corrected weigh-in still marked as the scale's, and the
next foreground would put the scale's number back. The user would watch their own
correction undo itself and blame the text field.

**A synced weigh-in moves the calorie budget, and that is the point.** A scale
can change somebody's target with the app closed. Two consequences: anything that
writes weight has to invalidate `keys.goals` as well as `keys.weighIns`, and a
reading a health store rejects must be dropped rather than raised, because this
runs inside the same pass that writes activity. A reading that is already
stored is not written again: the window is re-sent on every foreground, and an
update that changes nothing still made a new row version and still fired the
budget trigger, once per reading. `sync_weight_readings` returns the number of
readings that changed something.

**Burned calories extend the budget; they never shrink what was eaten.** The
arithmetic is `goal + active - eaten`, written as an addition on screen. Every
app in this category has at some point shipped the subtraction, and it turns a
diary into a scoreboard people play by eating less.

**Only active energy reaches the budget.** The goal is already Mifflin-St Jeor
with an activity multiplier, so adding the store's resting figure would credit a
user about 1,500 kcal for being alive twice. An activity typed in by hand is
active energy too, and is added beside the store's (`burnedKcal`); see "Adding an
activity by hand".

**Null is not zero in `activity_days`.** Health Connect has no stand hours at
all, and a store reports only what its writers wrote; a confident zero there is a
claim about the user rather than about the provider. This is harder than it reads
on Android, because the aggregate API cannot say "nobody wrote this": the native
bridge coalesces a missing metric to `0.0`. `dataOrigins` on the result is the
only thing that tells the two apart, and believing the zero once filed a Samsung
user's entire daily burn as resting for a week.

**On Android, one app answers for a measurement, not all of them.** Health
Connect dedupes Activity by a priority list the user owns and can empty, so a
plain aggregate can return the same walk twice from two sources: read as 4,675
steps against the 2,808 Samsung Health showed the same user. The provider picks
one origin and re-reads with `dataOriginFilter`.

**A read that came back empty never writes a null over a stored reading.** The
rolling window re-reads the same seven days on every foreground, so a provider
that stops being able to answer erases history rather than merely failing. It
happened to heart rate: a fortnight of basketball and badminton lost its
averages, maxima and zone charts a day at a time, and no screen said why.
`sessionBatches` in `health-sync.ts` is where that rule lives: a session with no
reading carries no heart columns at all, so the upsert never names them and the
last good reading stays. Rows then go out one request per shape, because
PostgREST builds its column list from the payload and rejects a batch whose
objects disagree about their keys. A figure kept past its deletion is the
smaller wrong.

A figure the table's check would refuse is treated the same way. One request
carries every day, and one refused row failed it: a Health Connect account saved
no day for three weeks behind one day above 20,000 kcal, and an iPhone saved no
workout behind one longer than a day. `dayBatches` and `sessionBatches` leave an
impossible figure out of the row. A day or workout whose steps, duration or
energy is impossible is not sent at all, since a new row without them would
read a confident zero or be refused. Hours are a replacement, so an impossible
hour is not sent. The bounds are copied from `41_activity.sql` and must move
with it.

**A Nitro HybridObject's `name` is the name of its class.** `sourceRevision.source`
in `@kingstinct/react-native-healthkit` is one, so `source.name` type-checks,
compiles, and returns the string `"SourceProxy"` for every workout ever recorded.
Read a proxy through `toJSON()`. `device` beside it is a plain struct, which is
why the identical-looking line under it was right all along.

**A "no" from the mirror is checked with RevenueCat before it is believed.** Two
rules keep that from being a hole: it heals upward only, and the sandbox policy
applies to a reconcile exactly as it does to a webhook event.

**A paywall enforced only in the client is enforced only on people running the
client.** `useRequirePro` makes the buttons read honestly; `requireEntitlement`
in the edge functions is what stops the request, and it fails **shut**. The meter
fails the other way on purpose: a database blip while claiming budget lets the
request through uncounted, since telling somebody who has paid that they are cut
off is worse than losing a tally mark.

**The client asks two sources whether this account is Pro; the server asks one.**
The two can disagree for the seconds between a purchase settling and the webhook
landing, and that state has one correct answer on screen: say the purchase is
going through, never show a paywall.

**A plan is named from data or not named at all.** `profile:home.proActive` was
the literal string "Yearly plan, active" and was printed to every subscriber
there is, including everyone holding a promotional grant whose
`subscriptions.plan` is null by design. `usePlanSummary` returns null rather than
guessing, and a null plan means no plan name, no renewal price and "Manage in the
store".

**Nothing offers a plan switch during a trial.** A plan change out of a free
trial ends the trial and bills the new plan on the spot, so a switch offered to a
trial is a purchase wearing the clothes of plan admin. That is the store's rule
rather than this app's, and it is the store's page the switch opens. On
`settings/subscription` the switch was also the full-width footer button, one tap
from the same page as Cancel, so somebody meaning to cancel could be charged for
a switch instead. Cancelling is the
footer now; switching is a ghost button under the plan card, and `canSwitch`
hides it while `plan.state === 'trial'`. Lifetime and a promotional grant keep
"Manage in the store" and are offered no cancellation, having nothing to cancel.

That is the App Store's behaviour. Nothing here was measured against Play, and
Play's own answer depends on a replacement mode
nobody chooses from its subscriptions page. The rule does not need the
difference settled, since the app declines to offer the switch either way.

**Every hand-off to the store's own subscription page says what it was for.**
Cancelling, switching and plain management are one call apart in the app and the
same URL at the other end, and what opens is a list of the plans in the group
with the cancel action underneath: a tap on the wrong row is a charge with
nothing in the funnel behind it. `openManageSubscriptions` takes the intent
rather than defaulting one, and fires `Manage Subscription Opened` with it. It is
the last event before the app stops being able to see anything.

**An entitled status is not enough; the period has to be running too.**
`entitledBy` on the server and `isEntitledRow` on the client both read
`current_period_end`, and null means no expiry rather than an expired one:
lifetime renews never, which is why a lifetime row is re-checked with
RevenueCat once a week instead. Written on the status alone, every missed ending
is permanent instead of temporary. It does not replace the webhook and cannot, since
only RevenueCat knows a subscription ended early. It bounds the damage of never
hearing to the period that was actually paid for. The two copies cannot import
each other across the Deno / React Native line and have to be changed together.

**A suggestion is never written, and never becomes a row.** `suggest-meal`
writes nothing to `food_logs` or the catalogue. The app no longer asks for
suggestions, but released binaries do, and a guess about a meal nobody has eaten
is the last thing that should become a row other diaries are priced from.

**The quota counts scans, not requests to OpenRouter, and it is claimed once
before any of them.** Claimed afterwards, an account already at its ceiling would
still get to send the request that put it there.

**A scheduled job has no HTTP route.** Anything periodic is a Cron Trigger on
`apps/cloudflare/workers/jobs`, whose `scheduled()` handler is not addressable. A
job has no caller to authenticate, so the answer is to have no caller rather than
a better check. It follows that a job never gains a `fetch` handler to "make it
testable".

**The OpenRouter key never reaches the client**, and neither do the R2
credentials. A client that could name its own object key, or hold a key that does
not expire, is a client that can read someone else's plate.

**A plate is stored wider than it is shown.** The two readers of a photograph
want opposite things: the model judges a portion against what is around the food,
while the person wants back the picture they framed. So the viewfinder is already
a centre crop of what the shutter records, and every box that draws a stored
photo afterwards crops in by the same amount. One constant, `PHOTO_CROP` in
`lib/photo.ts`, because two of them is a diary framed differently from the
viewfinder that took it.

**A stored photo may be missing its last two bytes, and a model must never be
sent one as it is.** The app's base64 decoder (`decodeBase64` in
`data/photos.ts`) once subtracted the `=` padding after stripping it, so two iOS
photos in three were uploaded without the `FF D9` that ends a JPEG. Every image
viewer and Qwen shrug that off; Anthropic answers "Could not process image",
which sent half of all photo scans to the fallback on the day Haiku went live.
The decoder is fixed, but every binary already in a store keeps uploading
clipped photos and the bucket already holds them, so every path that reads a
photo for a model goes through `photoBase64` in `_shared/llm.ts`, which puts the
marker back (`completeJpeg`). A new path that reads a photo for a model uses it
too.

**An image column holds a key, never a URL.** That is what made a change of
storage provider a change of base URL rather than a migration over every row.

**The bucket is the authority on what a user has stored, not the rows.** A key
is minted before the row that will hold it exists, so an upload whose insert
failed is an object no column has ever named. Anything that has to account for
*everything* a user stored — account deletion is the one that does — lists the
prefix rather than selecting `photo_path`.

**A key names one object, for good.** `newKey` mints a UUID per upload and
nothing ever writes over an existing one. That is what lets the client cache the
picture under the key instead of under a signature that rotates hourly, and it is
what makes a correction invalidate itself. It has a price, and `clearImageCache`
is it: cached against a rotating URL those pictures aged off the device by
accident, and cached against a stable key they do not, so signing out has to say
so.

**The disk is asked before the network, and the disk copy is unkeyed.**
`resolveStoredImage` returns expo-image's own cache path when there is one. That
path *is* the cache entry, so `storedImageSource` hands it over with no
`cacheKey`.

**Nothing off the diary reaches RiceCal's product-event plan.**
`src/lib/analytics/events.ts` is the whole list of app decisions sent to PostHog
and GA4, and a call site cannot add to it without editing that file. GA4's
SDK-managed lifecycle events carry app and device context, not diary content.
`email` is the one PostHog-only exception, explained above. AI observability
(model-call text and answers, never photos) is a separate PostHog product; see
[AI observability](#ai-observability).

**No embeddings.**

---

## Traps

Things that will bite you.

### Database

**A trigger that fires inside the `auth.users` cascade runs as
`supabase_auth_admin`, which has no privileges in `public`.** GoTrue performs
the delete, so every `on delete cascade` and every trigger those deletes fire
happen under its role. `sync_daily_goals` is attached to `weight_logs` for
DELETE and its first statement reads `public.profiles`; invoker-rights, that was
`permission denied for table profiles`, which GoTrue reports as the wonderfully
unhelpful "Database error deleting user". The symptom is the shape to remember:
account deletion worked perfectly for an account with nothing in it and failed
for every account anyone had actually used. The fix is `security definer` (with
`set search_path = ''` and every name qualified, as ever), and
`tests/15_account_deletion.test.sql` asserts the property over every table the
cascade can reach rather than over the one function that had the bug.

**A migration that alters a table and then replaces a view over it can deadlock
with live reads.** A read through `food_log_details` locks the view, then
`food_logs`; the meal locations migration locked `food_logs` with its `ALTER`s,
then waited for the view. Production died with `deadlock detected`, the
integration skipped the migration and the functions, and the store builds from
the same merge shipped reading columns that did not exist. Previews never see it,
because nothing reads a preview. Start such a migration with
`DO $$ BEGIN LOCK TABLE <the view> IN ACCESS EXCLUSIVE MODE; END $$;`, which
takes the view and every table under it in the order a read does. The `DO` is
needed: the CLI applies migrations outside a transaction, where a bare `LOCK` is
an error. After a merge that touches the schema,
check the **Supabase Preview** check on the `main` commit, not just the PR's (or
on a newer `main` commit, when another merge overtook it).

**`supabase db diff` misses function grants.** Against the full local stack it
reports no changes for `revoke`/`grant` deltas; the CI `migrations` job catches
them. Five functions shipped executable by `PUBLIC` this way. After touching
grants, check that job or query `pg_proc.proacl` directly: a leading
`=X/postgres` means PUBLIC still has EXECUTE.

**A function's comments are part of its body, as far as the diff is concerned.**
Postgres stores `prosrc` exactly as written, so `db diff` compares the comment
text too. A migration that redefines a function with the prose trimmed declares a
function no migration produces, and the `migrations` job fails on a change that
is genuinely captured. When a hand-written migration has to restate a function,
copy the block out of `schemas/` verbatim. Only what is between the `$$` markers
counts; a note above the `create` is free.

**A join into a grouped view does not narrow the view.** `daily_nutrition`
groups `food_log_details` by user and day, and `left join daily_nutrition n on
n.user_id = p_user_id and n.log_date = c.at` filters the user inside the view
(a constant) but not the day (a join condition). So `day_marks`, the trend,
activity and review ranges each summed the user's whole diary and kept a week of
it: 49,000 buffers and 15 to 25 ms for three years of history, on the most
called function in the app. Each of them now repeats its range beside the join
(`and n.log_date between p_from and p_to`), which Postgres does push down, and
reads a few hundred buffers in about a millisecond. The bound has to come from
the arguments: one read from a CTE is a join condition again, and a `lateral`
subquery over the view is not pushed down either. The two named-range functions
take both the calendar and the bound from `private.range_start`, so they cannot
disagree. Anything new that joins `daily_nutrition` needs the same line, and
`08_reviews.test.sql` fails on a function body that joins it without one.

**A predicate has to match a partial or expression index exactly to use it.**
`record_social_photo_etags` matched `photo_path = key` while the only index on
it is limited to approved, unquarantined posts, and matched `avatar_path = key`
while the avatar index is on the `case` expression the social view returns. Both
updates read their whole table on every photo signature (7,500 buffers at
150,000 posts, 140 once each repeats the index's own predicate).

**`SELECT name FROM pg_timezone_names` near the top of the slow-query list is
PostgREST, and it is not ours to fix.** PostgREST runs it, at about 335 ms on
this project, each time it rebuilds its schema cache, along with three catalog
queries of 25 to 35 ms. Supabase's `pgrst_ddl_watch` event trigger asks for that
rebuild after any `CREATE TABLE` or `ALTER TABLE` outside `pg_temp`, and
Realtime's own maintenance makes one of each for every daily partition of
`realtime.messages`, every half hour or so. That was 191 rebuilds in two days
(October 2026) with no migration among them. The trigger belongs to
`supabase_admin` and `postgres` is not a superuser, so no migration can narrow
it. Turning the partitions off is not an option either: group chat broadcasts
from the database with `realtime.send`, which writes there. If it ever matters,
it goes to Supabase support, not into `schemas/`.

**The Supabase CLI's remote endpoints move.** On 2.111.0, `functions deploy` and
`gen types --project-id` both answer 404 when handed a project ref that does not
exist, which is indistinguishable from the endpoint being gone. Check the ref
against `apps/supabase/.temp/project-ref` before concluding the CLI is broken.
`pnpm db:apply` never has this problem, because it derives the ref from the app's
own `.env.local`.

**`supabase db push` and other networked CLI commands** block on an invisible
login prompt when `~/.supabase/` has no access token. The Supabase MCP tools work
regardless.

**A hosted Postgres does not fail a write when the disk fills. It stops accepting
them all.** Supabase puts a project over its plan's ceiling into read-only, and
the free plan's ceiling is 500 MB. This is what drove the catalogue out to D1:
loading three million packaged rows crossed it mid-statement, and the database
then refused every write including the `drop table` that would have freed the
space. The way out is `set default_transaction_read_only = off` on a session,
then drop whatever grew. The catalogue cannot do this again, but the diary shares
the ceiling.

### Edge functions

**Adding or renaming an edge function** needs a full stop and start of the local
stack; the running edge runtime does not pick it up.

**Edge functions are Deno and outside the pnpm workspace**, so the workspace
check does not see them. `deno check --no-lock --config <fn>/deno.json
<fn>/index.ts` is their typecheck, and CI runs it over every function.
`--no-lock` matters: a lockfile left in a function directory gets bundled and
triples the deployed script.

For real local AI testing, keep `OPENROUTER_API_KEY` in the gitignored
`apps/supabase/functions/.env` (owner read/write only). Supabase's secrets API
returns hashes, not recoverable values. Local auth and database keys must stay
local; only the AI provider credential is shared. Stop and start the local stack
after changing the env file, and leave `MOCK_AI` unset. The prompt suite can read
the same file with `deno run --env-file=apps/supabase/functions/.env -A
apps/supabase/scripts/eval-prompts.ts refine 3`. It grades Ember 1.1.
Set `EVAL_ROUTE=fallback` to grade Haiku 5.5 with the same cases. The key in that file is a
separate OpenRouter key on the same account, so Haiku uses the same
BYOK preference and credit fallback. `pnpm eval:refine --repeat=3`
seeds its own local Pro account, checks persisted ingredients and totals, then
deletes the account. It refuses a hosted API URL.

**Mock AI** is on whenever `OPENROUTER_API_KEY` is unset (or `MOCK_AI=true`), so
a local stack scans with no config and production can never mock silently.
Requests may steer it via `body.mock`, honoured in mock mode only.

**The free tier applies to a local stack too, so the third scan of the day fails
there.** Both gates run before the mock-AI branch on purpose, and `handle_new_user`
creates a profile, settings and meal times but no `subscriptions` row. So a fresh
local account is a **free** account: two photographed plates a day work (give
one more with a `free_scan_overrides` row), and
describe, fix-by-typing and the recipe reader all answer 402 `not_entitled`,
which reads as a broken pipeline if you are not expecting it. One row fixes all
of it:

```sql
insert into public.subscriptions (user_id, status, plan)
values ('<your uuid>', 'active', 'yearly')
on conflict (user_id) do update
  set status = 'active', plan = 'yearly', current_period_end = null, rc_app_user_id = null;
```

It clears the end date, or a lapsed row would stay lapsed whatever its status
says, and it clears `rc_app_user_id`. A row with one and no end date is taken
for a lifetime purchase and re-checked with RevenueCat once a week, and
RevenueCat has no purchase behind a hand-made one, so it would be expired.

Testing the other direction is the same row with `status = 'none'`, or no row at
all. `scan_usage` is where the day's count lives, and deleting the row is how you
get your three back without waiting for midnight.

The same applies to the account behind `.secrets/eval.json`: `pnpm eval:scan` and
`pnpm eval:recipe` drive the deployed functions, so that account needs a real
entitlement or every case fails identically at the first request. And it has a
ceiling too: Pro is a hundred scans a day and `eval:scan` spends one per case
(34 at the time of writing), so `--repeat=3` in one day runs into it and the
cases past 100 fail as 429s rather than as bad answers.

### React Native

**`instanceof` against a platform class is a test about the runtime, not about
the value.** `refusalFrom` in `data/refusals.ts` read a refusal off a failed
`functions.invoke` by checking `error.context instanceof Response`, and that was
**always false** in the app: Expo ships its own fetch, so what hangs off a
`FunctionsHttpError` is a `FetchResponse` that does not subclass the global
`Response`.

Every 402 and 429 the server has ever sent was therefore read as an ordinary
failure and shown as "could not read this one", with no toast and no paywall. The
server was refusing correctly the whole time and the client was mistranslating
it, which is exactly the shape of "the paywall never opens".

It survived because the **test was green**: jest runs on Node, where `Response`
is the global, so the suite exercised a runtime the app does not have. Duck-type
what you actually need (a `status`, a `json`) and write at least one case with a
foreign response object in it.

**Expo Router orders a navigator's screens by the length of their route names**,
and a tab navigator goes "back" to whichever it decides is first. Left to itself,
`me` is two characters and sorts ahead of `today`, so the Android back button on
any tab went to the profile. `unstable_settings = { anchor: 'today' }` in
`(tabs)/_layout.tsx` pins it.

**`router.back()` is offered to every navigator in the focused chain**, so a back
with nothing left to pop is answered by the tabs underneath, and answering it
means changing tab. `canGoBack()` asks the same chain and says yes for the same
reason, which is why a fallback guarded by it never ran. `useBack` pops instead:
POP is a stack's action, and a dismissal that arrives twice finds nothing to pop
rather than taking a bite out of the screen behind.

**A ref is an instance type, not the component.** Since React Native 0.88 the
strict types are the default: `useRef<TextInput>` no longer has `focus`, and a
`useRef<View>` will not go on a `View`. Write `TextInputInstance`,
`ViewInstance` or `ScrollViewInstance` (all exported by `react-native`), and
`ListViewToken` where `ViewToken` was. A list's `ListHeaderComponent` and
friends take `undefined`, not `null`, for "nothing".

**Gesture handler 3 still runs the `Gesture.Pan()` builder API, deprecated.**
Every gesture in the app uses it (`grep -rn "Gesture\." src app` in
`apps/mobile`), and v3's `GestureDetector` accepts it alongside the new hook
gestures (`usePanGesture` and friends). Move them before the next major drops
it.

**NativeWind only styles React Native's own components.** A third-party one takes
`className` as an ordinary prop and drops it silently. `Screen.tsx` registers
`cssInterop` for gesture-handler's ScrollView for exactly this.

**Changing `tailwind.config.js` needs a Metro cache clear.** NativeWind caches
the compiled stylesheet, and a stale cache produces an app with *no styling at
all* rather than an error. `npx expo start --clear`.

**Dark mode is not `dark:` variants.** `ThemeProvider` swaps the whole palette
via `vars()`, so the same `bg-surface` means white or `#1A2220` depending on the
mode. A `.dark:root` block in `global.css` does nothing.

**Following the OS needs `userInterfaceStyle: "automatic"` in app.json.** Set to
`"light"`, iOS pins the whole app and `Appearance` reports light on a device in
dark mode.

**`flex-1` names an axis you cannot see.** In a row it shares the width; in a
column it takes the leftover *height* from a basis of nothing, and collapses when
that height is bounded, which is what a keyboard does to a card. Let the caller
ask for it rather than baking it into a component.

**A `TextInput` crops to its line box where `Text` does not.** Copying a text
variant's `leading-*` onto an input slices tall glyphs. Let the font choose its
line box and pin the row's height instead.

**Baloo 2 needs at least 1.36x line height.** A browser lets glyphs overflow
their line box; React Native clips them. The shared `Text` component enforces
the font-face floor for variants, class-based overrides and inline styles.

**An Expo patch range can pull in a module built against a newer core.**
`expo-store-review@57.0.2` swapped its own scene lookup for
`SceneGeometry.foregroundScene()`, a helper that first ships in
`expo-modules-core@57.0.11`. SDK 57.0.8 pins core to `~57.0.7`, so the EAS build
stopped at `cannot find 'SceneGeometry' in scope` while compiling somebody
else's Swift.

Nothing catches it: the peer range is `expo: *`, the SDK's own
`bundledNativeModules` asks for `~57.0.1`, and `~` lets 57.0.2 through.
`expo-store-review` is therefore pinned **exactly**, at the version the SDK
bundles (`58.0.2` on SDK 58). Anything that widens the range back to `~` lets
the next patch in ahead of the core it was built for. The SDK itself lists it
as `~58.0.2`, so `expo install --fix` on the next upgrade can write a `~` range;
check `package.json` afterwards and put the exact pin back by hand.

**React Native Firebase makes Skia's missing iOS header paths visible.**
Firebase requires static frameworks, while Expo asks Skia to build from source.
Under that combination CocoaPods does not expand Skia's recursive header glob, so
the production archive fails on `third_party/base64.h` and then the Skia headers.
The pnpm patch adds the explicit `cpp/api` and `cpp/api/third_party` roots to
Skia's podspec. Skia 2.14.0 (SDK 58) still lists only `cpp`, `cpp/skia` and
`cpp/dawn/include`, so the patch moved to it; the patch file is named for the
version and pnpm refuses to install when it names one that is not in the tree.
Keep it until Expo's supported Skia version lists those roots itself.

**A screen that holds its own back cannot navigate while it holds it.**
`usePreventRemove` refuses every removal of the screen, its own included: a
save that ends in `router.dismissTo` was refused like a swipe. Sending the
refused action again from the hook's callback, the pattern React Navigation's
docs show, did nothing here either, so the finish screen stayed in the stack
under the saved workout and came back when that page was deleted. The workout
editors go through `useLeaveGuard` (`features/workouts/leaveGuard.tsx`), whose
`leave` stands the guard down first and navigates once that has rendered. Use it,
or the same order, for any screen that blocks leaving and then leaves itself.

### Bundle size

**Metro does not tree-shake here.** Importing one name from a package's index
bundles everything that index reaches, and a release bundle has no way to tell.
Expo's tree shaking (`EXPO_UNSTABLE_TREE_SHAKING`) is opt-in and documented as
very experimental, so it stays off; it would not have caught the fonts or
RevenueCat either, since both are `require` rather than `import`. Fixing these four in November 2026 took the Hermes bundle from 13.4 MB to
10.5 MB and the bundled assets from 17.6 MB to 13.9 MB:

- `date-fns` and `date-fns/locale`. The locale index is every locale date-fns
  ships, about 1 MB for the twelve the app uses. Import each function and each
  locale from its own path (`date-fns/format`, `date-fns/locale/ja`). Every
  subpath shares one `_lib/defaultOptions`, so `setDefaultOptions` still
  reaches every `format`.
- `@expo-google-fonts/*`. A family's index `require`s every weight it has, and
  each is bundled as an asset whether or not it is loaded: 21 TTFs, about 4 MB,
  for the five in `theme/fonts.ts`. Import each face from its own path.
- `zod`, 390 KB for thirteen string checks in `lib/env.ts`, which now checks by
  hand.
- RevenueCat's web SDK. `react-native-purchases` requires it at import for a
  "browser mode" it enters only when its native module is missing (Expo Go,
  web). No build of this app is either, so `metro.config.js` swaps it on iOS
  and Android for `stubs/purchases-js-hybrid-mappings.js`, which throws if
  anything calls it. Every use is inside a function, so nothing does on load,
  and `lib/__tests__/revenuecat-web-stub.test.ts` loads the installed package
  against the stub so an upgrade that changes that fails in jest, not at launch.

`noRestrictedImports` in `biome.json` refuses the first three, any font family
included, so they cannot come back through an autocomplete. Images the app draws itself should be the
size it draws them at: the welcome screen and the share cards loaded the
1024 px app icon (870 KB) for at most 104 points, and now load the 416 px
`assets/app-mark.png`, which `generate-app-icons.py` writes with the others.

**Lazy image registries measured no faster.** `icons.generated.ts`,
`exerciseArt.generated.ts` and the avatar layers put about 1,400 asset modules
in front of the first frame, so turning each `require` into a getter looked
like a launch win. In a Release build on the simulator (Hermes bytecode, nine
launches each) the first frame of Today came no sooner, and the bundle grew by
100 KB, one function per getter. They stay eager.

To see what a bundle is made of, export it as plain JavaScript with its map
(`npx expo export --platform ios --no-bytecode --source-maps`). The map has one
section per module, so the distance between one section's offset and the next is
that module's size.

### Sheets and the keyboard

**A bottom sheet with a text field in it is `fullHeight`, or, when it is short,
`behindKeyboard`.** This has been got wrong repeatedly, so it is a rule rather
than a judgement call. `behindKeyboard` keeps a short panel on the bottom edge
and raises only its content (the invite sheet, the recipe link field). A
capped panel is padded up off the bottom edge by `KeyboardAvoidingView` when the
keyboard opens, and the strip left behind shows the scrim through the curve of
the keyboard's top corners: the sheet stops reading as attached to the bottom of
the screen. `fullHeight` keeps the panel where it is and lets the scroll view
inset its own content instead. A `placement="center"` card is the exception: it
floats, so being lifted above the keyboard is what it should do, and its footer
rises with it. The routine editor's name and note card is one.

Two corollaries, both learnt the hard way. Such a sheet has **no `footer`**: a
footer sits outside the scroll view, so at full height it lands at the bottom of
the panel behind the keyboard. Put the button in the body, after the field. And
if the content is short (a field, some chips, a button, rather than a list) pass
`scrollable={false}` as well: a scroll view scrolls itself to reveal the first
responder when the keyboard opens, and on the first open, before the keyboard's
real height is known, it overshoots and carries the field clean off the top.

**Any other sheet is as tall as its content, up to just below the status bar.**
The wrapper, the panel and the scroll view all shrink, so a panel that would
pass the top of the screen (keyboard and number pad included) gives the
difference to its body, which scrolls. Do not cap the body at a fixed height.
It was a flat 440pt, and on a tall phone that cut the third card of the group
meal sheet in half above the home indicator with a third of the screen unused,
which reads as a sheet running off the bottom rather than one that scrolls.

**A toast fired over a sheet needs a host inside the sheet.** A native modal
window is above the app's root view, so the toast the provider draws in the tree
renders *underneath* it: it mounts, joins the accessibility tree, runs its timer
and dismisses itself, entirely invisible. `ToastHost` is the same fix
`NumpadHost` is, and `SheetSurface` renders one. It pins the placement to the
top, because the bottom of a sheet is the panel and its buttons.

Every toast can also be dismissed with a swipe left, right, up or down. The
gesture waits for a clear drag, so tapping an action such as Undo keeps its
normal touch behaviour.

**And the host has to go when the window does**, which is not the same as when
the component does. On iOS a `Modal` keeps its children mounted after `visible`
turns false, until the native `modalDismissed` event arrives a tick or more
later. So a sheet that has just been closed still held the topmost claim, and a
toast fired in the same handler as the close was drawn inside a window on its way
off the screen. `Sheet` passes its own `visible` to `SheetSurface` as `hosting`
for exactly this.

**`autoFocus` inside a `Modal` is dropped.** The field mounts with the window,
before the platform has presented it, and the keyboard never comes up. `Sheet`
takes an `onShow` for this: fire `ref.focus()` there. A route's `SheetSurface`
uses `onEntered` instead, after the panel finishes rising. Focusing a search
field while it is still below the screen makes the keyboard's reveal scroll a
long list past its own field. The logging sheet focuses after that callback
and whenever switching into Search or Describe after the entrance.

### The number pad

**A number is typed on the app's own pad, and that is not a flourish.** The
system number pad has no return key, so iOS 26 floats a "Done" pill above it,
inside the keyboard frame the app is told about while the keys are not.
Everything positioned against that frame therefore clears a control it cannot
see, and the strip left behind shows the diary through it. The height of that
pill is Apple's to change, so there is no number to correct by.

`src/ui/Numpad.tsx` is the answer. `showSoftInputOnFocus={false}` leaves the
caret and takes the keyboard away on both platforms, and what slides up instead
is a view whose height is a constant this app owns. Two consequences: a numeric
field needs a `NumpadHost` above it, which `Screen` and `Sheet` both provide, and
a `Sheet` provides its own because a native modal window cannot be drawn over
from below. `keyboardType` stays on every field regardless, as the fallback if a
platform ever declines to suppress the keyboard.

**One field is exempt, and it is the six digit code.** The pad types a quantity,
and a code is a string that happens to be digits: the pad refuses a leading zero,
because `07` is a typo in every figure this app holds and the first digit of one
code in six, and suppressing the keyboard suppresses `oneTimeCode` autofill with
it. `systemKeyboard` on `TextField` is the opt-out. Its callers are the code fields:
`(auth)/verify`, `(auth)/new-password` and the code field in
`settings/account`.

**A field on that pad never blurs when you leave the screen.** Taking the system
keyboard away also takes away the reason the platform had to resign first
responder, so a push, a replace or a tab change fires no `onBlur` at all. That is
survivable only because the pad's inset is scoped to the host *drawing* it
(`useNumpadZone`). Read straight off the provider, which holds one offset for the
whole app, a stale session lifted the footer and the floating action of every
screen by the pad's full height. Onboarding's weight field is the first numeric
field a new user meets, so a first app open showed the log button and the
paywall's button floating 280pt up the screen. It reads as a layout bug and is a
lifetime bug.

**A worklet freezes everything it closes over, and the pad's live value was
reachable from one.** The symptom was absurd: the app's own number pad could not
type a two-digit number. Press 1, then 2, and the field read "2".

`useNumpadField` writes the field's current value into a ref on every render and
the pad reads it back on every key. `NumpadSurface`'s slide animation was written
`useAnimatedStyle(() => ... context.height - context.offset.value)`, which
captures `context`, which holds the session, which holds that ref. Reanimated
freezes the whole graph so the UI thread can read it, so `field.current = {...}`
became a silent no-op and the pad went on appending to the value the field had
when it was first focused.

In dev Reanimated does say so ("Tried to modify key `current` of an object which
has been already passed to a worklet"), buried among warnings; in a release build
it is silent. The fix is one line of destructuring. **Never let a worklet close
over an object that owns mutable state.** Pull the primitives out first.

**A field subscribes to whether it is the one being edited, not to the pad.**
The provider's value changes on every open, close and Next, and a field reading
it re-rendered on each one, memoised or not: in a workout that was every set row
at every keypress of Next. Fields read a second context of stable actions and
`useSyncExternalStore` one boolean, so a move between two fields renders those
two.

**The keyboard's reported height is still not where the keys start.** `Screen`'s
footer skirts for it: canvas continuing below the footer for a screen's worth, so
a frame taller than what it covers reads as chrome rather than a hole. The
numeric case is fixed at the source now, but the class is not. Do not cap the
lift instead: a frame taller than its keys is usually taller for a reason, and
covering the difference puts Save under somebody else's control.

### Simulators and stores

**A current iOS simulator has a Health store with nothing in it.** It is widely
documented as having no Health app; that stopped being true. iOS 26 reports
`isHealthDataAvailable()` as true and shows the real permission sheet, then reads
a year and returns nothing, which looks like a broken feature rather than an
empty device. Settings, Health offers generated data once a connected store turns
out to have no days in it.

**Built with Xcode 27, the app must adopt the UIScene lifecycle or iOS 27 kills
it at launch** (`EXC_BREAKPOINT` in
`UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`, before any JS
runs). SDK 58's template does it: prebuild writes a `SceneDelegate.swift` and a
scene manifest, and React Native starts from the scene delegate rather than the
app delegate. SDK 57 needed `ios.enableSceneSupport` and a plugin to move
Firebase's line out of its way; both are gone.

**Built with Xcode 27, Nitro kills the app at launch on every iOS below 18**
unless `patches/react-native-nitro-modules@0.36.3.patch` is applied. Xcode 27's
libc++ compiles `std::make_exception_ptr` into a call to
`std::exception_ptr::__from_native_exception_pointer`, which only iOS 18's
system libc++ has, whatever the deployment target says. dyld refuses the binary
before any code runs (`Namespace DYLD, Code 4, Symbol missing`), so nothing
reaches PostHog or Supabase: 1.1.5, the first release built with Xcode 27.1,
was never opened on iOS 17, and an iOS 17 user saw only the splash for a
moment, every launch, even after reinstalling. The patch builds those exceptions
with `throw` and `std::current_exception()` instead, which is upstream's fix
(margelo/nitro#1652, #1824). Drop it once Nitro ships 0.37.2 or later, and check
any new Nitro version with `nm -u libNitroModules.a | grep
__from_native_exception_pointer` on a Release build: it must print nothing.

**SDK 58's AppDelegate loses `FirebaseApp.configure()` without saying so.**
@react-native-firebase/app 26.x anchors that line on `factory.startReactNative(`,
which the scene template no longer has, so prebuild prints "Unable to determine
correct Firebase insertion point" and the app starts with no Firebase at all.
`plugins/withFirebaseConfigure.js` writes it above `return super.application(…)`,
the anchor v27 adopted, and stands aside once Firebase's plugin writes it. v27
also drops the CocoaPods build (`disableSPM`), which is why this is a plugin and
not an upgrade. The warning still prints; the line in the generated
`AppDelegate.swift` is what to check. `plugins/withWatch.js` puts the watch's
Health handoff at the end of the same class, since the template's
`// Linking API` section is gone too.

**SDK 58 turns on R8 for Android release builds; this app turns it back off.**
`android.enableMinifyInReleaseBuilds: false` in expo-build-properties keeps
release builds as they were on SDK 57. R8 strips classes that are only reached
by reflection, and Firebase, RevenueCat and Health Connect all do some of that,
so turning it on needs keep rules and a tested release build on a device, not a
config flip in an SDK upgrade.

**`platforms` in app.json keeps web out.** SDK 58's router needs `react-dom`,
and Expo reads an installed `react-dom` as "this app has a web build". An
export (`eas update` then, the CI Bundle job and an OTA deploy now) bundles
every platform the app declares, so it then failed on a missing
`react-native-web`. `"platforms": ["ios", "android"]` says what the app is.

**A purchase cannot be tested with the real store, and the flow that could not be
run is the one that was broken.** Apple's sandbox wants a sandbox Apple ID on a
device, Play's wants a licensed tester on a phone, and an Xcode StoreKit
configuration file mints a receipt RevenueCat's backend will not validate.

What works is **RevenueCat's Test Store**: a `test_` SDK key, three products in
the project's "Test Store" app attached to the `pro` entitlement and to the three
packages. It sells, mints a real customer, grants the entitlement and delivers a
real webhook, all on a simulator with no store account.
`EXPO_PUBLIC_RC_TEST_STORE_KEY` in `.env.local` switches to it, and it is read
only under `__DEV__` so a release bundle cannot reach it.

Two things it costs: the periods are compressed (a "year" is an hour, a "month"
five minutes), which is a gift for testing expiry and a surprise otherwise; and
the products carry no introductory offer, so the purchase comes back `active`
rather than `trial`.

**`REVENUECAT_SANDBOX_SUBSCRIBERS` decides whose sandbox purchases count.** Unset
or empty is nobody, which is the default and refuses every one. A
comma-separated list of account ids is those accounts, and `*` is every account.
A purchase tested outside a store's own checkout is a sandbox transaction, so
the account testing it has to be covered.

Both the webhook and `reconcileEntitlement` read the same policy, from
`sandboxPolicy`. Either way the decision is logged: a dropped sandbox event and a
delivery that never arrived used to leave the same trace, which is none.

---

## Conventions

**Comments explain why, in plain English.** They are worth the space when the
reason is not recoverable from the code: a bug that motivated a shape, a
constraint that looks arbitrary. Keep them short. Match the density around you
rather than adding a header to everything.

**Commit subjects are a sentence about what changed**, not a conventional-commits
prefix.

**No long dashes in copy.** Anything a user reads is written without em dashes or
en dashes. Use a comma, a full stop, a semicolon or a pair of brackets instead.
That covers every bundle in `src/i18n`, any string that reaches a screen, a
notification, a
share sheet or a toast, and the model prompts that produce text we display back.

Two things it does not cover. **Comments and this file** are prose for whoever is
reading the code. And a lone `—` standing in for a missing measurement is a
symbol rather than a sentence: it is how a stat tile says "no reading", and it
stays. A missing *name* is different and gets a word ("Someone"), because a dash
where a person should be reads as a rendering fault.

Rewrite rather than substitute. "Enter it once — what went in and how many it
feeds — and logging it is one tap" becomes "Enter what went in and how many it
feeds, once, and logging it is one tap". Swapping the dashes for commas without
moving the words leaves a sentence with too many clauses in it.

---

## What is not wired up

**RevenueCat is live**, and the dashboard has caught up with the code: the `pro`
entitlement exists with all six store products attached, and the webhook points
at the `revenuecat` function with no environment filter, which is the right
setting because the function applies the production/sandbox policy itself.

What cannot be read back from the API, and so is worth checking by hand when a
purchase does not land: `REVENUECAT_WEBHOOK_TOKEN` set on the edge functions and
matched in the dashboard's webhook, and an App Store Connect API key uploaded to
RevenueCat before an iOS receipt can be validated.

**RevenueCat → PostHog and GA4 are configured.** The canonical Analytics tables
record their settings, revenue ownership, verification and rollout limits.
