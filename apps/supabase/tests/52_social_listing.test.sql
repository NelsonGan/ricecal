-- A private profile is reached by its id, a follow, a post or a comment, and is
-- never part of a list a client can page through. Every read here is made as
-- the client role: the tables answer with the caller's own rows, and everything
-- else comes from the read functions a released app calls.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

\set quiet    'a9500000-0000-4000-8000-000000000001'
\set host     'a9500000-0000-4000-8000-000000000002'
\set follower 'a9500000-0000-4000-8000-000000000003'
\set stranger 'a9500000-0000-4000-8000-000000000004'
\set quiet_entry  'a9510000-0000-4000-8000-000000000001'
\set quiet_entry2 'a9510000-0000-4000-8000-000000000002'
\set host_entry   'a9510000-0000-4000-8000-000000000003'

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  id::text || '@listing.example.test', '{}', '{}'
from unnest(array[:'quiet'::uuid, :'host'::uuid, :'follower'::uuid, :'stranger'::uuid]) id;
update public.profiles p set handle = v.handle, display_name = v.handle, social_joined_at = now()
from (values (:'quiet'::uuid, 'listing_quiet'), (:'host'::uuid, 'listing_host'),
  (:'follower'::uuid, 'listing_follower'), (:'stranger'::uuid, 'listing_stranger')) v(id, handle)
where p.id = v.id;
insert into public.food_logs
  (id, user_id, item_name, base_kcal, base_carbs_g, base_protein_g, base_fat_g, serving_label, serving_factor, photo_path)
values
  (:'quiet_entry', :'quiet', 'Public rice', 200, 44, 4, 1, '1 bowl', 1, 'meals/' || :'quiet' || '/public.jpg'),
  (:'quiet_entry2', :'quiet', 'Followers rice', 210, 44, 4, 1, '1 bowl', 1, 'meals/' || :'quiet' || '/followers.jpg'),
  (:'host_entry', :'host', 'Host rice', 220, 44, 4, 1, '1 bowl', 1, null);

create function pg_temp.sign_in(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

select pg_temp.sign_in(:'host');
set local role authenticated;
select public.create_social_post(:'host_entry', '', 'public') as host_post \gset
reset role;
select pg_temp.sign_in(:'quiet');
set local role authenticated;
select public.create_social_post(:'quiet_entry', '', 'public') as quiet_post \gset
select public.create_social_post(:'quiet_entry2', '', 'followers') as quiet_post2 \gset
select public.set_social_follow(:'host', true);
select public.set_social_like(:'host_post', true);
select public.create_social_comment(:'host_post', 'Lovely', gen_random_uuid()) as comment \gset
update public.profiles set is_private = true where id = :'quiet';
reset role;
select public.review_social_content('comment', :'comment', 1, 'approved', null);
select pg_temp.sign_in(:'follower');
set local role authenticated;
select public.set_social_follow(:'quiet', true);
reset role;

-- A STRANGER READING THE TABLES ----------------------------------------------
select pg_temp.sign_in(:'stranger');
set local role authenticated;
select throws_ok('select user_id from public.social_profiles', '42501', null,
  'clients cannot list identities');
select throws_ok('select user_id from public.social_profile_details', '42501', null,
  'nor the same identities with their counts');
select is((select count(*)::int from public.social_follows), 0, 'the graph is not a list of accounts');
select is((select count(*)::int from public.social_likes), 0, 'nor are likes');
select is((select count(id)::int from public.social_posts), 0, 'nor are posts');
select is((select count(id)::int from public.social_comments), 0, 'nor are comments');
select is((select count(*)::int from public.social_post_details), 0, 'nor is the feed card view');
select is((select count(*)::int from public.social_comment_details), 0, 'nor the comment view');
select is((select count(*)::int from public.social_notification_details), 0, 'nor the activity view');

-- AND THROUGH THE APP --------------------------------------------------------
select is((select handle from public.social_profile(:'quiet')), 'listing_quiet',
  'a link to a private profile still opens it');
select is((select count(*)::int from public.social_search_profiles('listing_') where user_id = :'quiet'), 0,
  'search leaves it out');
select is((select count(*)::int from public.social_suggestions(50) where user_id = :'quiet'), 0,
  'and so do suggestions');
select is((select count(*)::int from public.social_feed('discover', p_limit => 50) where author_id = :'quiet'), 0,
  'and Discover');
select is((select food_name from public.social_post(:'quiet_post')), 'Public rice',
  'its public post still opens by its link');
select is((select count(*)::int from public.social_post(:'quiet_post2')), 0,
  'a followers-only post does not');
select is((select array_agg(id) from public.social_profile_posts(:'quiet')), array[:'quiet_post'::uuid],
  'and its page shows a stranger only the public one');
select is((select array_agg(handle) from public.social_connections(:'host', 'followers')), array['listing_quiet'],
  'a followers list still names a private follower');
select is((select array_agg(handle) from public.social_connections(:'quiet', 'following')), array['listing_host'],
  'and a following list still opens');
select is((select array_agg(handle) from public.social_comments(:'host_post')), array['listing_quiet'],
  'a comment still names its private author');
select is((select count(*)::int from public.social_photo_claims(array['meals/' || :'quiet' || '/public.jpg'])), 1,
  'the public post''s photo can be signed');
select is((select count(*)::int from public.social_photo_claims(array['meals/' || :'quiet' || '/followers.jpg'])), 0,
  'the followers-only post''s cannot');
reset role;

-- A FOLLOWER -----------------------------------------------------------------
select pg_temp.sign_in(:'follower');
set local role authenticated;
select is((select count(*)::int from public.social_feed('following') where author_id = :'quiet'), 2,
  'a follower reads both posts in the feed');
select is((select count(*)::int from public.social_photo_claims(array['meals/' || :'quiet' || '/followers.jpg'])), 1,
  'and signs the followers-only photo');
select ok((select is_following from public.social_profile(:'quiet')), 'and the profile knows they follow it');
select is((select count(*)::int from public.social_follows), 1, 'their own follow is theirs to read');
reset role;

-- THE OWNERS -----------------------------------------------------------------
select pg_temp.sign_in(:'quiet');
set local role authenticated;
-- The moderation function reads what it reviews as the author.
select is((select count(id)::int from public.social_posts), 2, 'an author reads their own posts');
select is((select body from public.social_comments where id = :'comment'), 'Lovely', 'and their own comments');
select is((select count(*)::int from public.social_post_details), 2, 'and their own cards');
select is((select count(*)::int from public.social_likes), 1, 'and their own likes');
select is((select count(*)::int from public.social_follows), 2, 'and both sides of their own graph');
reset role;
select pg_temp.sign_in(:'host');
set local role authenticated;
select is((select count(*)::int from public.social_notifications() where actor_handle = 'listing_quiet'), 3,
  'activity still names a private account that followed, liked and commented');
-- A block still closes every one of these reads.
insert into public.blocked_authors (user_id, author_id) values (:'host', :'quiet');
select is((select count(*)::int from public.social_profile(:'quiet')), 0, 'a block hides the profile');
select is((select count(*)::int from public.social_connections(:'quiet', 'followers')), 0, 'and its lists');
select is((select count(*)::int from public.social_comments(:'host_post')), 0, 'and its comments');
select is((select count(*)::int from public.social_post(:'quiet_post')), 0, 'and its posts');
select is((select count(*)::int from public.social_photo_claims(array['meals/' || :'quiet' || '/public.jpg'])), 0,
  'and its photos');
reset role;

-- SIGNED OUT, WITH A CLIENT ROLE ---------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.social_profile(:'host')), 0, 'no account reads no profile');
select is((select count(*)::int from public.social_post(:'host_post')), 0, 'no post');
select is((select count(*)::int from public.social_comments(:'host_post')), 0, 'no comment');
select is((select count(*)::int from public.social_connections(:'host')), 0, 'and no list');
reset role;

select * from finish();
rollback;
