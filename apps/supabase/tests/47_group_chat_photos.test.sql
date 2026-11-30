-- Photos in a group's chat: who may send one, what the thread and the push
-- read, who may sign it, and what the sweep is told is still in use.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

\set ana   'a4700000-0000-4000-8000-000000000001'
\set ben   'a4700000-0000-4000-8000-000000000002'
\set cai   'a4700000-0000-4000-8000-000000000003'
\set photo 'b4700000-0000-4000-8000-000000000001'
\set other 'b4700000-0000-4000-8000-000000000002'

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       id::text || '@chat-photos.example.test', '{}', '{"full_name": "Fixture"}'
from unnest(array[:'ana'::uuid, :'ben'::uuid, :'cai'::uuid]) id;

-- Broadcasts are recorded rather than sent (see 36_groups).
create temp table broadcasts (topic text, event text, ids jsonb);
grant insert on broadcasts to authenticated;
create or replace function private.group_chat_broadcast(p_group uuid, p_event text, p_ids jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into pg_temp.broadcasts values ('group-chat:' || p_group::text, p_event, p_ids);
$$;

-- Ana and Ben share a group; Cai is in none of hers.
select set_config('request.jwt.claims', json_build_object('sub', :'ana', 'role', 'authenticated')::text, true);
set local role authenticated;
create temp table g as select public.create_group('Photos fixture', 'rice-bowl', false) as id;
reset role;
insert into public.group_members(group_id, user_id) values ((select id from g), :'ben');
grant select on g to authenticated;

select ok(not has_function_privilege('authenticated', 'public.group_chat_photos_in_use(text[])', 'EXECUTE'),
  'only the sweep may ask which chat photos are in use');
select ok(not has_function_privilege('anon', 'public.send_group_message(uuid, text, uuid, uuid, uuid, uuid, uuid, uuid, text, boolean)', 'EXECUTE'),
  'a signed-out caller cannot send');
select ok(not has_function_privilege('anon', 'private.group_chat_photo_claims(text[])', 'EXECUTE'),
  'nor read the claims');

-- Sending.
select set_config('request.jwt.claims', json_build_object('sub', :'ana', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok(format('select public.send_group_message(%L, %L, %L, p_photo_path => %L)', (select id from g),
  '', 'b4710000-0000-4000-8000-000000000001', 'chats/' || :'ana' || '/' || :'photo' || '.jpg'),
  'Ana sends a photo with no caption');
select lives_ok(format('select public.send_group_message(%L, %L, %L, p_photo_path => %L)', (select id from g),
  '  worth the queue ', 'b4710000-0000-4000-8000-000000000002', 'chats/' || :'ana' || '/' || :'other' || '.jpg'),
  'and one with a caption');
select throws_ok(format('select public.send_group_message(%L, %L, %L, p_photo_path => %L)', (select id from g),
  '', 'b4710000-0000-4000-8000-000000000003', 'chats/' || :'ben' || '/' || :'photo' || '.jpg'),
  '42501', 'Photo unavailable', 'nobody attaches a key from someone else''s folder');
select throws_ok(format('select public.send_group_message(%L, %L, %L, p_photo_path => %L)', (select id from g),
  '', 'b4710000-0000-4000-8000-000000000004', 'meals/' || :'ana' || '/' || :'photo' || '.jpg'),
  '42501', 'Photo unavailable', 'nor their own diary photo, which the claims would sign as a chat photo');
select throws_ok(format('select public.send_group_message(%L, %L, %L, p_photo_path => %L)', (select id from g),
  '', 'b4710000-0000-4000-8000-000000000005', 'chats/' || :'ana' || '/../x.jpg'),
  '42501', 'Photo unavailable', 'nor a key that walks out of the folder');
select throws_ok(format('select public.send_group_message(%L, %L, %L, p_photo_path => %L)', (select id from g),
  repeat('a', 499), 'b4710000-0000-4000-8000-000000000006', 'chats/' || :'ana' || '/' || :'photo' || '.jpg'),
  '22023', 'Messages are 1 to 500 characters', 'a caption leaves room for the camera');
reset role;
select is((select body from public.group_messages where request_id = 'b4710000-0000-4000-8000-000000000001'),
  '📷', 'a bare photo says so to a push and an older app');
select is((select body from public.group_messages where request_id = 'b4710000-0000-4000-8000-000000000002'),
  '📷 worth the queue', 'and a caption follows the camera');
-- now() is fixed inside the test's transaction, so the bare one is put a
-- minute back to give the thread an order.
update public.group_messages set created_at = now() - interval '1 minute'
where request_id = 'b4710000-0000-4000-8000-000000000001';
select id as bare_id from public.group_messages where request_id = 'b4710000-0000-4000-8000-000000000001' \gset
select id as captioned_id from public.group_messages where request_id = 'b4710000-0000-4000-8000-000000000002' \gset
select throws_ok(format($$insert into public.group_messages(group_id, author_id, body, request_id, photo_path, recipe_id)
  values (%L, %L, 'x', gen_random_uuid(), %L, gen_random_uuid())$$, (select id from g), :'ana',
  'chats/' || :'ana' || '/' || :'photo' || '.jpg'), '23514', null, 'a photo shares nothing else');

-- Reading.
select set_config('request.jwt.claims', json_build_object('sub', :'ben', 'role', 'authenticated')::text, true);
set local role authenticated;
select is(public.group_messages((select id from g))->0->'photo'->>'path',
  'chats/' || :'ana' || '/' || :'photo' || '.jpg', 'the thread hands members the photo''s key');
select is(
  (select array_agg(photo_path order by photo_path) from public.social_photo_claims(array[
    'chats/' || :'ana' || '/' || :'photo' || '.jpg', 'chats/' || :'ana' || '/' || :'other' || '.jpg'])
   where kind = 'chat'),
  array['chats/' || :'ana' || '/' || :'photo' || '.jpg', 'chats/' || :'ana' || '/' || :'other' || '.jpg'],
  'a member may sign both');
select is((select owner_id from public.social_photo_claims(array['chats/' || :'ana' || '/' || :'photo' || '.jpg'])),
  :'ana'::uuid, 'as Ana''s');
select lives_ok(format('select public.report_group_message(%L)', :'captioned_id'),
  'Ben reports the captioned one');
select is((select count(*)::int from public.social_photo_claims(array['chats/' || :'ana' || '/' || :'other' || '.jpg'])),
  0, 'and can no longer sign its photo');

select set_config('request.jwt.claims', json_build_object('sub', :'cai', 'role', 'authenticated')::text, true);
select is((select count(*)::int from public.social_photo_claims(array['chats/' || :'ana' || '/' || :'photo' || '.jpg'])),
  0, 'someone outside the group cannot sign it');

select set_config('request.jwt.claims', json_build_object('sub', :'ana', 'role', 'authenticated')::text, true);
select is((select count(*)::int from public.social_photo_claims(array['chats/' || :'ana' || '/' || :'other' || '.jpg'])),
  1, 'the author still can after a report');
reset role;

-- The sweep.
select is(
  (select array_agg(k order by k) from public.group_chat_photos_in_use(array[
    'chats/' || :'ana' || '/' || :'photo' || '.jpg', 'chats/' || :'ana' || '/never-sent.jpg']) k),
  array['chats/' || :'ana' || '/' || :'photo' || '.jpg'], 'the sweep is told which keys a message names');

-- ETags, once the upload URL has lapsed.
update public.group_messages set created_at = now() - interval '11 minutes'
where request_id = 'b4710000-0000-4000-8000-000000000001';
select is(public.record_social_photo_etags(jsonb_build_object(
    'chats/' || :'ana' || '/' || :'photo' || '.jpg', '"settled"',
    'chats/' || :'ana' || '/' || :'other' || '.jpg', '"fresh"')),
  1, 'only a settled chat photo has its ETag recorded');
select is((select photo_etag from public.group_messages where request_id = 'b4710000-0000-4000-8000-000000000001'),
  '"settled"', 'on its message');

-- Deleting the message takes the photo out of reach at once.
select set_config('request.jwt.claims', json_build_object('sub', :'ana', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok(format('select public.delete_group_message(%L)', :'bare_id'),
  'Ana deletes the bare photo');
select set_config('request.jwt.claims', json_build_object('sub', :'ben', 'role', 'authenticated')::text, true);
select is((select count(*)::int from public.social_photo_claims(array['chats/' || :'ana' || '/' || :'photo' || '.jpg'])),
  0, 'and nobody can sign it any more');
reset role;
select is((select count(*)::int from public.group_chat_photos_in_use(array['chats/' || :'ana' || '/' || :'photo' || '.jpg'])),
  0, 'so the sweep may delete its bytes');

-- Mentions. Ben has muted the chat, so only a message naming him reaches him.
update public.profiles set handle = 'ben.photos' where id = :'ben';
update public.group_members set notify = false, chat_read_at = now() - interval '1 hour'
where group_id = (select id from g) and user_id = :'ben';
insert into public.push_tokens(token, user_id, platform) values ('ExponentPushToken[photos-ben]', :'ben', 'ios');
select set_config('request.jwt.claims', json_build_object('sub', :'ana', 'role', 'authenticated')::text, true);
set local role authenticated;
select public.send_group_message((select id from g), 'lunch?', 'b4720000-0000-4000-8000-000000000001') as quiet_id \gset
select public.send_group_message((select id from g), 'lunch @ben.photos?', 'b4720000-0000-4000-8000-000000000002') as named_id \gset
select public.send_group_message((select id from g), 'thanks @ben.', 'b4720000-0000-4000-8000-000000000003') as other_id \gset
reset role;
update public.group_members set chat_read_at = now() - interval '1 hour'
where group_id = (select id from g) and user_id = :'ben';
select is((select count(*)::int from public.group_message_push_targets(:'ana', :'quiet_id')), 0,
  'a muted member hears nothing of an ordinary message');
select is((select token from public.group_message_push_targets(:'ana', :'named_id')), 'ExponentPushToken[photos-ben]',
  'but a mention reaches him');
select is((select count(*)::int from public.group_message_push_targets(:'ana', :'other_id')), 0,
  'and only his own handle does');
select public.send_group_message((select id from g), 'dinner @all?', 'b4720000-0000-4000-8000-000000000004') as all_id \gset
update public.group_members set chat_read_at = now() - interval '1 hour'
where group_id = (select id from g) and user_id = :'ben';
select is((select token from public.group_message_push_targets(:'ana', :'all_id')), 'ExponentPushToken[photos-ben]',
  '@all reaches everyone, muted or not');
select ok(private.group_mentions('thanks @ben.photos.', 'ben.photos'), 'a mention may end a sentence');
select ok(not private.group_mentions('@ben.photosx', 'ben.photos'), 'but not run into a longer handle');
select ok(not private.group_mentions('mail@ben.photos', 'ben.photos'), 'nor sit inside a word');

select * from finish();
rollback;
