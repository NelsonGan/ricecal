-- An activity typed in by hand, after the fact: it is stored as the caller's
-- own, its calories extend the day's budget wherever the budget is drawn, a
-- sync of the store cannot touch it, and deleting it leaves nothing behind.
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);
\set user_a '41414141-4141-4141-4141-414141414141'
\set user_b '42424242-4242-4242-4242-424242424242'
\set act_1 'c0000000-0000-0000-0000-000000000001'
\set act_2 'c0000000-0000-0000-0000-000000000002'

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  (:'user_a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'manual-a@example.test', '{}', '{}'),
  (:'user_b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'manual-b@example.test', '{}', '{}');

-- The store's own day and a recorded walk on it, which the manual figure adds to.
insert into public.activity_days (user_id, log_date, provider, active_kcal, steps)
values (:'user_a', '2026-11-20', 'apple_health', 300, 6000);
insert into public.activity_sessions
  (user_id, provider, external_id, log_date, kind, started_at, ended_at, duration_s, active_kcal, source_name)
values
  (:'user_a', 'apple_health', 'WALK', '2026-11-20', 'walk', '2026-11-20 01:00:00+00', '2026-11-20 01:30:00+00', 1800, 90, 'Watch');

select ok(not has_function_privilege('anon', 'public.save_manual_activity(uuid,text,timestamptz,integer,integer,date)', 'EXECUTE'),
  'saving is not public');

select set_config('request.jwt.claims', json_build_object('sub', :'user_a', 'role', 'authenticated')::text, true);
set local role authenticated;

select throws_ok(format($q$select public.save_manual_activity(%L, 'run', now() + interval '1 hour', 1800, 300, current_date)$q$, :'act_1'),
  '22023', 'An activity cannot start in the future', 'it has to have happened');
select throws_ok(format($q$select public.save_manual_activity(%L, 'run', '2026-11-20 11:00+00', 30, 300, '2026-11-20')$q$, :'act_1'),
  '22023', 'An activity lasts a minute to a day', 'a few seconds is not an activity');
select throws_ok(format($q$select public.save_manual_activity(%L, 'run', '2026-11-20 11:00+00', 1800, 20001, '2026-11-20')$q$, :'act_1'),
  '22023', 'Calories out of range', 'an impossible burn is refused');
select throws_ok(format($q$select public.save_manual_activity(%L, 'run', '2026-11-20 11:00+00', 1800, 300, '2026-11-25')$q$, :'act_1'),
  '22023', 'The day does not match the start', 'the day is the one it started on');
select throws_ok(format($q$select public.save_manual_activity(%L, '', '2026-11-20 11:00+00', 1800, 300, '2026-11-20')$q$, :'act_1'),
  '22023', 'Expected a kind of activity', 'it says what it was');

-- Badminton on the store's day, and a run on a day the store never saw.
select is((public.save_manual_activity(:'act_1', 'badminton', '2026-11-20 11:00+00', 4500, 480, '2026-11-20')).active_kcal, 480,
  'an activity is saved with the calories typed');
select is((public.save_manual_activity(:'act_2', 'run', '2026-11-21 11:00+00', 1800, 330, '2026-11-21')).provider::text, 'manual',
  'under the provider manual');
select results_eq(format($q$select external_id, ended_at - started_at from public.activity_sessions where id = %L$q$, :'act_1'),
  format($q$values (%L::text, interval '75 minutes')$q$, :'act_1'), 'keyed by its own id, ending when its length says');

-- A retried save lands on the same row; an edit changes it.
select lives_ok(format($q$select public.save_manual_activity(%L, 'badminton', '2026-11-20 11:00+00', 4500, 480, '2026-11-20')$q$, :'act_1'),
  'saving the same activity again is fine');
select is((public.save_manual_activity(:'act_1', 'tennis', '2026-11-20 10:00+00', 3600, 425, '2026-11-20')).kind, 'tennis',
  'and an edit rewrites it');
select is((select count(*)::integer from public.activity_sessions where provider = 'manual'), 2, 'with no copy left behind');

-- Two that start together are two activities, not a duplicate to skip.
select lives_ok($q$select public.save_manual_activity('c0000000-0000-0000-0000-000000000003', 'tennis', '2026-11-20 10:00+00', 3600, 100, '2026-11-20')$q$,
  'a second activity at the same start');
select is((select count(*)::integer from public.activity_sessions where provider = 'manual'), 3, 'is kept');

-- The budget: the store's 300 plus 425 and 100 typed in on the 20th, 330 alone on the 21st.
select results_eq($q$select at, active_kcal from public.day_marks('2026-11-19', '2026-11-21') order by at$q$,
  $q$values ('2026-11-19'::date, null::integer), ('2026-11-20', 825), ('2026-11-21', 330)$q$,
  'the week strip judges each day against the movement typed in too');
select results_eq($q$select active_kcal, session_kcal, has_activity from public.review_days('2026-11-20', '2026-11-21') order by at$q$,
  $q$values (825, 615, true), (330, 330, false)$q$,
  'a review counts it as moving, and the walking left over is still the store''s');
select results_eq($q$select active_days, active_kcal_avg, steps_avg, sessions from public.review_summary('week', '2026-11-16')$q$,
  $q$values (1, 578::numeric, 6000::numeric, 4)$q$,
  'its review averages the burn over the day the store never saw too, and the steps over the store''s day alone');

-- Another account cannot overwrite it by its id, nor see it.
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'user_b', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok(format($q$select public.save_manual_activity(%L, 'run', '2026-11-20 10:00+00', 600, 1, '2026-11-20')$q$, :'act_1'),
  '42501', null, 'another account cannot take it over');
select is((select count(*)::integer from public.activity_sessions where provider = 'manual'), 0, 'or see it');
select is(public.delete_activity_session(:'act_1'), false, 'or delete it');

-- A store's sync of the same window does not touch it.
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'user_a', 'role', 'authenticated')::text, true);
set local role authenticated;
select is(public.reconcile_activity_sessions('apple_health', '2026-11-19', '2026-11-22',
  '[{"external_id":"WALK","started_at":"2026-11-20T01:00:00.000Z","kind":"walk","source_name":"Watch"}]'), 0,
  'a sync of the store leaves it alone');

-- Deleted, it is gone with nothing remembered, and can be added again.
select is(public.delete_activity_session(:'act_1'), true, 'it can be deleted');
select is((select active_kcal from public.day_marks('2026-11-20', '2026-11-20')), 400, 'and leaves the budget');
reset role;
select is((select count(*)::integer from public.activity_session_dismissals where user_id = :'user_a'), 0,
  'with no dismissal recorded');
set local role authenticated;
select lives_ok(format($q$select public.save_manual_activity(%L, 'tennis', '2026-11-20 10:00+00', 3600, 425, '2026-11-20')$q$, :'act_1'),
  'and the same activity can be added again');
reset role;

select * from finish();
rollback;
