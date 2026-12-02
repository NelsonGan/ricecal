-- ---------------------------------------------------------------------------
-- The free ceiling after the free-scan experiment: who gets two and who keeps
-- three, and whether `claim_scan` enforces that rather than the copy's figure.
--
-- The assertions that matter are the third scans. An account made since the
-- experiment, or in its `two` arm, must be refused one; an account made before
-- it, or in `control`, must not, or ending the experiment took something away
-- from people who already had it.
-- ---------------------------------------------------------------------------
begin;

create extension if not exists pgtap with schema extensions;

select plan(28);

-- Ids chosen by their last hex digit, which is what decided the arm.
\set two_user     'e1000000-0000-4000-8000-00000000000a'
\set control_user 'e1000000-0000-4000-8000-00000000000b'
\set early_user   'e1000000-0000-4000-8000-00000000000c'
\set new_even     'e1000000-0000-4000-8000-00000000000e'
\set new_odd      'e1000000-0000-4000-8000-00000000000f'
\set pro_user     'e1000000-0000-4000-8000-000000000010'

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  (:'two_user', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'two@example.test', '{}'::jsonb, '{}'::jsonb, '2026-11-29 10:00+08', now()),
  (:'control_user', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'control@example.test', '{}'::jsonb, '{}'::jsonb, '2026-11-29 10:00+08', now()),
  (:'early_user', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'early@example.test', '{}'::jsonb, '{}'::jsonb, '2026-11-27 15:17+08', now()),
  (:'new_even', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'new-even@example.test', '{}'::jsonb, '{}'::jsonb, '2026-12-02 14:00+08', now()),
  (:'new_odd', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'new-odd@example.test', '{}'::jsonb, '{}'::jsonb, '2026-12-05 10:00+08', now()),
  (:'pro_user', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pro@example.test', '{}'::jsonb, '{}'::jsonb, '2026-11-29 10:00+08', now());

insert into public.subscriptions (user_id, status, plan, current_period_end)
values (:'pro_user', 'active', 'yearly', now() + interval '30 days');

-- The window as it ran, whatever the local migrations wrote with their own
-- clock. `early_user` was made a minute before it opened.
delete from public.scan_experiment_window;
insert into public.scan_experiment_window (starts_at, ends_at)
values ('2026-11-27 07:17:24.690935+00', '2026-12-02 06:00+00');

-- -- WHO WAS IN IT -----------------------------------------------------------

select is(public.scan_experiment_arm(:'two_user'), 'two',
  'an account made in the window with an even last digit is in two');
select is(public.scan_experiment_arm(:'control_user'), 'control',
  'and one with an odd last digit is the control');
select is(public.scan_experiment_arm(:'early_user'), null,
  'an account made before the window is not in it, even with an even digit');
select is(public.scan_experiment_arm(:'new_even'), null,
  'and nor is one made after it closed');

-- -- THE CEILING -------------------------------------------------------------

select is(public.free_daily_scans(), 2, 'the free tier is two a day');
select is(public.free_daily_scans_for(:'new_even'), 2, 'an account made since the experiment gets two');
select is(public.free_daily_scans_for(:'new_odd'), 2, 'whatever its last digit');
select is(public.free_daily_scans_for(:'two_user'), 2, 'two keeps two');
select is(public.free_daily_scans_for(:'control_user'), 3, 'the control keeps three');
select is(public.free_daily_scans_for(:'early_user'), 3, 'and so does everybody made before it');
select is(public.scan_daily_limit(:'pro_user'), public.pro_daily_scans(),
  'a Pro account is on the Pro ceiling, whatever its arm');

-- Driven to the edge: two scans each, then the third.
select public.claim_scan(:'new_even');
select public.claim_scan(:'new_even');
select public.claim_scan(:'early_user');
select public.claim_scan(:'early_user');
select public.claim_scan(:'two_user');
select public.claim_scan(:'two_user');
select public.claim_scan(:'control_user');
select public.claim_scan(:'control_user');

select is((select allowed from public.claim_scan(:'new_even')), false,
  'a new account is refused its third scan');
select is((select daily_limit from public.claim_scan(:'new_even')), 2,
  'and the refusal names two, which is the figure the toast prints');
select is((select allowed from public.claim_scan(:'early_user')), true,
  'an account made before the experiment is allowed its third');
select is((select allowed from public.claim_scan(:'two_user')), false,
  'two is refused its third');
select is((select allowed from public.claim_scan(:'control_user')), true,
  'the control is allowed its third');

-- -- WHAT THE APP CAN ASK ----------------------------------------------------

select ok(
  not (select bool_or(pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE'))
       from pg_catalog.pg_proc p
       join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname in ('scan_experiment_arm', 'free_daily_scans_for')),
  'the two that take a uuid are not executable by a signed-in user'
);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'two_user', 'role', 'authenticated')::text, true);

select results_eq(
  'select arm, free_daily_scans from public.scan_experiment()',
  $$values ('two'::text, 2)$$,
  'scan_experiment answers the caller''s own arm and ceiling'
);
select is((select daily_limit from public.scan_usage_today()), 2,
  'and the meter on the camera agrees with it');

select set_config('request.jwt.claims', json_build_object('sub', :'new_odd', 'role', 'authenticated')::text, true);
select results_eq(
  'select arm, free_daily_scans from public.scan_experiment()',
  $$values (null::text, 2)$$,
  'a new account has no arm, so the app sends no experiment property for it'
);

-- -- AN OVERRIDE ------------------------------------------------------------

reset role;

insert into public.free_scan_overrides (user_id, daily_scans, reason)
values (:'new_even', 3, 'support');
select is(public.free_daily_scans_for(:'new_even'), 3,
  'an override gives an account a third scan');
select is((select allowed from public.claim_scan(:'new_even')), true,
  'claim_scan honours it');

insert into public.free_scan_overrides (user_id, daily_scans, reason)
values (:'two_user', 3, 'support');
select is(public.scan_experiment_arm(:'two_user'), 'two',
  'and leaves the account its arm, which PostHog was already told');

insert into public.free_scan_overrides (user_id, daily_scans, reason)
values (:'pro_user', 1, 'support');
select is(public.scan_daily_limit(:'pro_user'), public.pro_daily_scans(),
  'an override is a free ceiling and leaves Pro alone');

select ok(
  not has_table_privilege('authenticated', 'public.free_scan_overrides', 'SELECT')
  and not has_table_privilege('anon', 'public.free_scan_overrides', 'SELECT'),
  'the overrides are the server''s alone'
);
delete from public.free_scan_overrides;

-- -- WITHOUT THE WINDOW ------------------------------------------------------

delete from public.scan_experiment_window;
select is(public.scan_experiment_arm(:'two_user'), null,
  'with no window row nobody has an arm');
select is(public.free_daily_scans_for(:'early_user'), 3,
  'and an account made before the experiment still keeps three, since that edge is not read from the row');

select ok(
  not has_table_privilege('authenticated', 'public.scan_experiment_window', 'SELECT')
  and not has_table_privilege('anon', 'public.scan_experiment_window', 'SELECT'),
  'the window is the server''s alone'
);

select * from finish();
rollback;
