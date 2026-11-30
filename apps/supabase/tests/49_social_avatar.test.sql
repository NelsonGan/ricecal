-- The avatar on a social profile: who may read it, and what a free account's
-- friends see of it.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

\set free     'a4900000-0000-4000-8000-000000000001'
\set pro      'a4900000-0000-4000-8000-000000000002'
\set viewer   'a4900000-0000-4000-8000-000000000003'
\set hidden   'a4900000-0000-4000-8000-000000000004'
\set unsaved  'a4900000-0000-4000-8000-000000000005'
\set stranger 'a4900000-0000-4000-8000-000000000006'

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       id::text || '@avatar.example.test', '{}', '{}'
from unnest(array[:'free'::uuid, :'pro'::uuid, :'viewer'::uuid, :'hidden'::uuid,
  :'unsaved'::uuid, :'stranger'::uuid]) id;
update public.profiles p set handle = 'avatar.' || split_part(p.id::text, '-', 5),
  review_status = 'approved', social_joined_at = now()
where p.id in (:'free', :'pro', :'viewer', :'hidden', :'unsaved', :'stranger');
-- A private profile, which its follower may see and a stranger may not.
update public.profiles set is_private = true where id = :'hidden';
insert into public.social_follows (follower_id, followed_id) values (:'viewer', :'hidden');
insert into public.subscriptions (user_id, status, plan, current_period_end)
  values (:'pro', 'active', 'yearly', now() + interval '300 days');

-- The same outfit on both: the hair, the top and the hat are Pro pieces, the
-- shoes and the extra are on the first row, and no face detail is chosen.
update public.user_settings set avatar = jsonb_build_object(
  'base', 'girl', 'hair', 'pigtails', 'face', null, 'top', 'kebaya', 'bottom', 'shorts',
  'shoes', 'green', 'headwear', 'tudung-navy', 'accessory', 'cat-eye', 'held', 'lantern',
  'cape', 'from-a-later-version')
where user_id in (:'free', :'pro', :'hidden');

select set_config('request.jwt.claims', json_build_object('sub', :'viewer', 'role', 'authenticated')::text, true);
set local role authenticated;

select is(public.social_avatar(:'pro') ->> 'hair', 'pigtails', 'a Pro account''s friends see its whole outfit');
select is(public.social_avatar(:'pro') ->> 'cape', 'from-a-later-version',
  'including pieces this version does not know');

select is(public.social_avatar(:'free') ->> 'base', 'girl', 'a free account keeps its base');
select is(public.social_avatar(:'free') ->> 'shoes', 'green', 'and a first-row piece');
select is(public.social_avatar(:'free') ->> 'accessory', 'cat-eye', 'on its own base''s first row');
select ok(public.social_avatar(:'free') ? 'face', 'and an empty slot stays empty');
select ok(not (public.social_avatar(:'free') ? 'hair'), 'but loses a Pro hairstyle');
select ok(not (public.social_avatar(:'free') ? 'top'), 'a Pro top');
select ok(not (public.social_avatar(:'free') ? 'headwear'), 'a Pro hat');
select ok(not (public.social_avatar(:'free') ? 'held'), 'a Pro held item');
select ok(not (public.social_avatar(:'free') ? 'cape'), 'and anything it cannot vouch for');

select is(public.social_avatar(:'hidden') ->> 'base', 'girl', 'a private profile shows its follower');
select is(public.social_avatar(:'unsaved'), null, 'nobody who never saved one is drawn');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', :'stranger', 'role', 'authenticated')::text, true);
set local role authenticated;
select is(public.social_avatar(:'hidden'), null, 'but not a stranger');
reset role;

-- Blocked, either way round: nothing.
insert into public.blocked_authors (user_id, author_id) values (:'pro', :'viewer');
select set_config('request.jwt.claims', json_build_object('sub', :'viewer', 'role', 'authenticated')::text, true);
set local role authenticated;
select is(public.social_avatar(:'pro'), null, 'a profile that blocked the viewer shows nothing');
reset role;

-- Unreviewed: only its owner sees it.
update public.profiles set review_status = 'pending' where id = :'free';
select set_config('request.jwt.claims', json_build_object('sub', :'viewer', 'role', 'authenticated')::text, true);
set local role authenticated;
select is(public.social_avatar(:'free'), null, 'an unreviewed profile shows nobody else');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'free', 'role', 'authenticated')::text, true);
set local role authenticated;
select is(public.social_avatar(:'free') ->> 'shoes', 'green', 'but its owner');
reset role;

set local role anon;
select throws_ok(format($$select public.social_avatar(%L)$$, :'pro'), '42501', null,
  'a signed-out caller cannot ask');
reset role;

-- -- IN A GROUP'S CHAT ---------------------------------------------------------

update public.profiles set review_status = 'approved' where id = :'free';
delete from public.blocked_authors where user_id = :'pro' and author_id = :'viewer';
select set_config('request.jwt.claims', json_build_object('sub', :'free', 'role', 'authenticated')::text, true);
set local role authenticated;
create temp table ag as select public.create_group('Avatar fixture', 'rice-bowl', false) as id;
reset role;
grant select on ag to authenticated;
insert into public.group_members(group_id, user_id) values ((select id from ag), :'pro'), ((select id from ag), :'unsaved');

select set_config('request.jwt.claims', json_build_object('sub', :'free', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok(format('select public.send_group_message(%L, %L, %L, p_avatar => true)', (select id from ag),
  'ignored', 'c4900000-0000-4000-8000-000000000001'), 'a member sends their avatar');
select throws_ok(format('select public.send_group_message(%L, %L, %L, p_avatar => true, p_photo_path => %L)',
  (select id from ag), '', 'c4900000-0000-4000-8000-000000000002',
  'chats/' || :'free' || '/c4900000-0000-4000-8000-000000000009.jpg'),
  '22023', 'Share one thing at a time', 'not with a photo');
reset role;

select is((select body from public.group_messages where request_id = 'c4900000-0000-4000-8000-000000000001'),
  '👋', 'its body is a wave, for a push and an older app');
select is((select avatar ->> 'shoes' from public.group_messages where request_id = 'c4900000-0000-4000-8000-000000000001'),
  'green', 'it keeps a free account''s first-row pieces');
select ok(not ((select avatar from public.group_messages where request_id = 'c4900000-0000-4000-8000-000000000001') ? 'top'),
  'and is sent without its Pro pieces, whatever the app asked for');

select set_config('request.jwt.claims', json_build_object('sub', :'pro', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select m -> 'avatar' ->> 'base' from jsonb_array_elements(public.group_messages((select id from ag))) m
  where m ->> 'body' = '👋'), 'girl', 'the other members read it in the thread');
select lives_ok(format('select public.send_group_message(%L, %L, %L, p_avatar => true)', (select id from ag),
  '', 'c4900000-0000-4000-8000-000000000003'), 'a Pro member sends theirs');
reset role;
select is((select avatar ->> 'top' from public.group_messages where request_id = 'c4900000-0000-4000-8000-000000000003'),
  'kebaya', 'whole');

select set_config('request.jwt.claims', json_build_object('sub', :'unsaved', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok(format('select public.send_group_message(%L, %L, %L, p_avatar => true)', (select id from ag),
  '', 'c4900000-0000-4000-8000-000000000004'), '42501', 'Avatar unavailable',
  'nobody sends an avatar they never saved');
reset role;

-- Changing clothes later does not rewrite what was sent.
update public.user_settings set avatar = jsonb_build_object('base', 'guy') where user_id = :'pro';
select is((select avatar ->> 'base' from public.group_messages where request_id = 'c4900000-0000-4000-8000-000000000003'),
  'girl', 'a message keeps the outfit it was sent in');

select * from finish();
rollback;
