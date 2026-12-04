-- ---------------------------------------------------------------------------
-- Row level security: can one user reach another user's data.
--
-- This is the suite that matters. Everything else in this schema fails loudly
-- when it is wrong; a missing policy fails by returning MORE rows, which looks
-- exactly like the feature working.
--
-- The tests run as the `authenticated` role with a forged JWT claim, which is
-- what PostgREST does on every request. Running them as `postgres` would prove
-- nothing at all: the table owner bypasses RLS, so every query would pass.
-- ---------------------------------------------------------------------------
begin;

create extension if not exists pgtap with schema extensions;

select plan(34);

\set user_a '11111111-1111-1111-1111-111111111111'
\set user_b '22222222-2222-2222-2222-222222222222'

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  (:'user_a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.test', '{}'::jsonb, '{}'::jsonb, now(), now()),
  (:'user_b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@example.test', '{}'::jsonb, '{}'::jsonb, now(), now());

-- Two entries to hide from each other. These used to be foreign keys into two
-- fixture `foods` rows; the catalogue is in Cloudflare D1 now, so an entry
-- states its own numbers. See the header of `schemas/30_food_logs.sql`.

insert into public.food_logs
  (user_id, log_date, item_name, item_icon_set, item_icon_name,
   base_kcal, base_carbs_g, base_protein_g, base_fat_g, serving_label, serving_factor)
values
  (:'user_a', current_date, 'Nasi lemak ayam berempah', 'dishes', 'nasi-lemak',
   640, 78, 27, 25, '1 plate', 1),
  (:'user_b', current_date, 'Roti canai', 'dishes', 'roti-canai',
   301, 39, 6, 13, '1 plate', 1);

insert into public.weight_logs (user_id, measured_on, weight_kg) values (:'user_a', current_date, 68.0);
insert into public.weight_logs (user_id, measured_on, weight_kg) values (:'user_b', current_date, 74.0);


-- AS USER A ------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text, true);
set local role authenticated;

select is(
  (select count(*)::integer from public.food_logs),
  1,
  'a user sees only their own food logs'
);

select is(
  (select count(*)::integer from public.weight_logs),
  1,
  'a user sees only their own weigh-ins'
);

select is(
  (select count(*)::integer from public.profiles),
  1,
  'a user sees only their own profile'
);

-- There was an assertion here that a user could read the whole `archetypes`
-- table, the last shared reference table in this database. It went with the
-- table: the scan cascade has no archetype floor any more, and every shared
-- food row now lives in Cloudflare D1 behind the catalogue Worker, where no RLS
-- policy in this database has anything to say about it.

-- The views are `security_invoker`, so the table policies filter them. A view
-- left on the default would run as its owner and leak everything.
select is(
  (select count(*)::integer from public.daily_nutrition),
  1,
  'daily_nutrition is filtered by the caller, not by its owner'
);

select is(
  (select count(*)::integer from public.food_log_details),
  1,
  'food_log_details is filtered by the caller'
);

-- Writing a row attributed to somebody else is the attack the with-check half
-- of each policy exists to stop.
select throws_ok(
  format(
    $q$insert into public.food_logs
         (user_id, log_date, item_name, base_kcal, base_carbs_g, base_protein_g,
          base_fat_g, serving_label, serving_factor)
       values (%L, current_date, 'Roti canai', 301, 39, 6, 13, '1 plate', 1)$q$,
    :'user_b'
  ),
  '42501',
  null,
  'a user cannot log food against another user'
);

-- An UPDATE aimed at a row the policy hides does NOT raise: the row simply is
-- not there to match, and the statement reports zero rows affected. That is the
-- correct behaviour and the reason this is asserted on the outcome rather than
-- with throws_ok — a test expecting an exception here would fail against a
-- perfectly secure database.
update public.profiles set display_name = 'hijacked' where id = :'user_b';

select is(
  (select count(*)::integer from public.profiles where display_name = 'hijacked'),
  0,
  'an update aimed at another profile matches nothing'
);

-- Entitlements come from the RevenueCat webhook running as service_role. There
-- is no insert GRANT at all, so this is a privilege error and not merely a
-- policy miss — a forgotten policy could not turn into a free subscription.
select throws_ok(
  format($q$insert into public.subscriptions (user_id, status) values (%L, 'active')$q$, :'user_a'),
  '42501',
  null,
  'a user cannot grant themselves a subscription'
);

-- A breakdown is read-only to clients for the same reason and by the same
-- mechanism: no write GRANT at all, so this is a privilege error rather than a
-- policy miss. The three functions below are the only way to change one, and
-- each checks the owner itself. A user who could write these rows directly
-- could write any calorie total they liked into `food_log_details`.
select throws_ok(
  $q$update public.food_log_ingredients set base_kcal = 1$q$,
  '42501',
  null,
  'a user cannot rewrite what a part of their plate costs'
);

select throws_ok(
  $q$delete from public.food_log_ingredients$q$,
  '42501',
  null,
  'nor delete one without going through remove_ingredient'
);

reset role;


-- AS USER B ------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', :'user_b', 'role', 'authenticated')::text, true);
set local role authenticated;

select is(
  (select count(*)::integer from public.food_logs),
  1,
  'the other user sees only their own log'
);

reset role;

-- 'B' rather than '': with no name from the provider, handle_new_user falls
-- back to the local part of b@example.test, capitalised as a name.
select is(
  (select display_name from public.profiles where id = :'user_b'),
  'B',
  'and the row it aimed at is genuinely unchanged'
);


-- Functions the client may not call at all ------------------------------------
--
-- Postgres grants EXECUTE to PUBLIC on a newly created function, and `anon`
-- inherits from PUBLIC. Every schema file that declares one of these revokes
-- that, and for a while none of those revokes reached a migration — so the
-- database allowed what the source said it forbade, and only a second lock
-- (no grant on the table) was stopping anyone.
--
-- Asserted here because it is invisible: the app works either way, and the
-- functions do not fail until someone widens a table grant somewhere else.

select is(
  (select count(*)::integer
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('handle_new_user', 'profiles_sync_recipe_author')
     and (pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE'))),
  0,
  'trigger-only functions are not callable through the API'
);

select is(
  (select count(*)::integer
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('handle_new_user', 'profiles_sync_recipe_author')
     and pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE')),
  2,
  'the service role retains execution rights for the two trigger functions'
);

select is(
  (select count(*)::integer
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('add_ingredient', 'set_ingredient_quantity',
                       'remove_ingredient')
     and pg_catalog.has_function_privilege('public', p.oid, 'EXECUTE')),
  0,
  'the scan write functions are not executable by PUBLIC'
);

-- And the three the client legitimately calls still are. Revoking is only right
-- if the ingredient steppers, the bin and the add button keep working.
select is(
  (select count(*)::integer
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('add_ingredient', 'set_ingredient_quantity', 'remove_ingredient')
     and pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  3,
  'but a signed-in user can still edit the parts of their own plate'
);

-- Folding a plate's portion into its parts is `scan-refine`'s, and nobody
-- else's. It is not owner-checked, because its one caller is the service role,
-- so a client that could reach it could rewrite any plate in the database.
select is(
  (select count(*)::integer
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'fold_plate_quantity'
     and (pg_catalog.has_function_privilege('public', p.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE'))),
  0,
  'fold_plate_quantity is not callable through the API'
);

select is(
  (select count(*)::integer
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'fold_plate_quantity'
     and pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE')),
  1,
  'but scan-refine, as the service role, can fold a plate'
);

-- The same pair for `day_marks`, which is new and reads one week of a diary.
-- It is a read, so the risk is the other way round from the writes above: the
-- revoke has to hold AND the grant has to survive, or the week strip on Today
-- draws no dots at all for everybody.
select is(
  (select count(*)::integer
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'day_marks'
     and pg_catalog.has_function_privilege('public', p.oid, 'EXECUTE')),
  0,
  'day_marks is not executable by PUBLIC'
);

select is(
  (select count(*)::integer
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'day_marks'
     and pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  1,
  'but a signed-in user can read their own week'
);

-- And for `day_plates`, which is the same read one shape wider: the biggest
-- plate of each day, for the month grid. Same risk in the same direction — the
-- revoke has to hold and the grant has to survive, or the calendar draws a month
-- of empty cells for everybody.
select is(
  (select count(*)::integer
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'day_plates'
     and pg_catalog.has_function_privilege('public', p.oid, 'EXECUTE')),
  0,
  'day_plates is not executable by PUBLIC'
);

select is(
  (select count(*)::integer
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'day_plates'
     and pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  1,
  'but a signed-in user can read their own month'
);

-- The diary's other read RPCs, which once kept the EXECUTE that Postgres hands
-- PUBLIC on a new function. Same pair: nobody signed out, and a signed-in user
-- still, or Trends and the streak on Today come back empty for everybody.
select is(
  (select count(*)::integer
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('trend_days', 'trend_series', 'trend_summary', 'logging_streak', 'goals_on')
     and (pg_catalog.has_function_privilege('public', p.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE'))),
  0,
  'the trend, streak and goal reads are not executable by PUBLIC or anon'
);

select is(
  (select count(*)::integer
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('trend_days', 'trend_series', 'trend_summary', 'logging_streak', 'goals_on')
     and pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  5,
  'but a signed-in user can call all five'
);

-- It is SECURITY INVOKER, which is what makes the `p_user_id` argument safe to
-- have a default on: passing somebody else's uuid reaches their rows only if RLS
-- lets it, and RLS does not. Declared rather than assumed, because a later edit
-- adding `security definer` to speed something up would turn this function into
-- a way to read any diary in the database.
select is(
  (select p.prosecdef
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'day_plates'),
  false,
  'day_plates runs as the caller, so RLS still decides whose diary it reads'
);

-- The retention sweep's two functions, which between them are the most
-- dangerous pair in this schema by some distance. Both are `security definer`
-- and both act across EVERY account: one lists the photographs due to be
-- deleted, the other forgets them. A client that could execute them could read
-- the sweep backlog for the whole userbase and then clear other people's
-- plates out of their diaries.
--
-- Postgres grants EXECUTE to PUBLIC on a new function and `anon` inherits it,
-- so the revoke in `35_retention.sql` is the only thing standing here. Asserted
-- because nothing else would notice: the app never calls these, so the grant
-- being wrong has no symptom at all until somebody goes looking. `db diff` does
-- not emit grant changes either, which is how five functions once shipped
-- executable by PUBLIC.
select is(
  (select count(*)::integer
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('expired_meal_photos', 'clear_meal_photos')
     and pg_catalog.has_function_privilege('public', p.oid, 'EXECUTE')),
  0,
  'the retention functions are not executable by PUBLIC'
);

select is(
  (select count(*)::integer
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('expired_meal_photos', 'clear_meal_photos')
     and pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  0,
  'nor by a signed-in user, who has no business sweeping anybody'
);

-- RLS on with no policies is how this table is closed, exactly as
-- `food_scan_items` is: `service_role` bypasses it and everyone else reads
-- nothing, so a grant added by mistake still exposes no rows.
--
-- `job_runs` inherited this assertion from `retention_runs`, which it replaced
-- when the sweep's schedule left Postgres. It is the same kind of thing — a
-- scheduler's working notes — and it is now every job's rather than one job's.
select is(
  (select relrowsecurity
   from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'job_runs'),
  true,
  'job_runs has row level security enabled'
);

-- These are service-only working tables. No client grant, no permissive policy
-- and a restrictive deny keep them closed even if one defense changes by mistake.
select is(
  (select count(*)::integer
   from (values ('barcode_misses'), ('food_scan_items'), ('food_scan_misses'),
                ('job_runs'), ('recipe_imports'), ('recipe_import_runs'),
                ('recipe_saves'), ('social_counters'),
                ('social_rate_limits'), ('groups'), ('group_members'), ('group_invites'),
                ('group_reactions'), ('group_nudges'), ('group_messages'),
                ('group_message_reports'), ('group_reports'), ('push_tokens'),
                ('scan_experiment_window'), ('free_scan_overrides'),
                ('hosted_prompt_cache')) expected(table_name)
   join pg_catalog.pg_class c on c.relname = expected.table_name
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
   where c.relrowsecurity
     and not exists (select 1 from pg_catalog.pg_policy p where p.polrelid = c.oid and p.polpermissive)
     and exists (select 1 from pg_catalog.pg_policy p where p.polrelid = c.oid
       and not p.polpermissive and p.polcmd = '*'
       and p.polroles @> array['anon'::regrole::oid, 'authenticated'::regrole::oid]
       and pg_catalog.pg_get_expr(p.polqual, p.polrelid) = 'false'
       and pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid) = 'false')
     and not exists (
       select 1
       from (values ('anon'), ('authenticated')) roles(role_name)
       cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
                          ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'),
                          ('MAINTAIN')) privileges(privilege_name)
       where pg_catalog.has_table_privilege(roles.role_name, c.oid, privileges.privilege_name)
     )),
  21,
  'all twenty-one service-only tables deny every client privilege and every client row'
);

select is(
  (select count(*)::integer
   from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   cross join (values ('anon'), ('authenticated')) roles(role_name)
   cross join (values ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'),
                      ('MAINTAIN')) privileges(privilege_name)
   where n.nspname = 'public' and c.relkind in ('r', 'p')
     and pg_catalog.has_table_privilege(roles.role_name, c.oid, privileges.privilege_name)),
  0,
  'client roles cannot bypass or change RLS through table-wide privileges'
);

-- The Security Advisor lists every definer function a signed-in user can call.
-- Those are the RPC API on purpose, so what is asserted instead is the part
-- that would make one unsafe: a caller-controlled search_path, or a door open
-- to signed-out callers. Each still decides inside what its caller may do.
select is(
  (select count(*)::integer
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private')
     and p.prosecdef
     and not ('search_path=""' = any(coalesce(p.proconfig, '{}')))),
  0,
  'every definer function pins an empty search_path'
);

select is(
  (select count(*)::integer
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private')
     and p.prosecdef
     and (pg_catalog.has_function_privilege('public', p.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE'))),
  0,
  'no definer function is callable by a signed-out client'
);

-- A table with RLS and no policy denies every client, which is the intent for
-- server-only tables, but it reads the same as a policy someone forgot. Those
-- say so with a restrictive "Server only" policy.
select is(
  (select count(*)::integer
   from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p')
     and (not c.relrowsecurity
       or not exists (select 1 from pg_catalog.pg_policy p where p.polrelid = c.oid))),
  0,
  'every public table has RLS and at least one policy'
);

-- An exposed view runs with its owner's rights unless it says otherwise, which
-- would read past every policy. One that must do so lives in `private` and is
-- read through an invoker view of the same name.
select is(
  (select count(*)::integer
   from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'v'
     and not exists (select 1 from unnest(coalesce(c.reloptions, '{}')) o
       where lower(o) in ('security_invoker=true', 'security_invoker=on',
                          'security_invoker=1', 'security_invoker=yes'))),
  0,
  'every public view runs with the caller''s rights'
);

select * from finish();

rollback;
