-- ---------------------------------------------------------------------------
-- The two free-tier ceilings that are not about scanning: how many recipes a
-- free account may keep, and how long its photographs are kept for.
--
-- Both are enforced HERE rather than in the app, and for the same reason the
-- publishing gate is: `recipes` is written by the client directly, under RLS,
-- with no function in between, so a limit that lived in the app would be a
-- limit that applied to people running the app. The retention sweep is the
-- other way round — no client is involved at all — and what is asserted about
-- it is that it picks the right rows: old enough, still carrying a picture, and
-- belonging to somebody who is not paying.
-- ---------------------------------------------------------------------------
begin;

create extension if not exists pgtap with schema extensions;

select plan(24);

\set free '44444444-4444-4444-4444-444444444444'
\set pro  '55555555-5555-5555-5555-555555555555'

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  (:'free', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'free@example.test', '{}'::jsonb, '{}'::jsonb, now(), now()),
  (:'pro', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pro@example.test', '{}'::jsonb, '{}'::jsonb, now(), now());

insert into public.subscriptions (user_id, status, plan, current_period_end)
values (:'pro', 'active', 'yearly', now() + interval '30 days');

-- -- THE RECIPE CEILING ------------------------------------------------------
-- Filled to the edge and pushed one past it, like the scan meter. The limit is
-- read from `free_recipe_limit()` rather than written as 3, so a change to the
-- number is not a failing test.

insert into public.recipes (owner_id, name, servings, steps)
select :'free', 'free-pot-' || n, 2, 'Cook it.'
  from generate_series(1, public.free_recipe_limit()) as n;

select is(
  (select count(*)::integer from public.recipes where owner_id = :'free'),
  public.free_recipe_limit(),
  'a free account fills up to its ceiling'
);

select throws_ok(
  $$insert into public.recipes (owner_id, name, servings, steps)
    values ('44444444-4444-4444-4444-444444444444', 'one too many', 2, 'Cook it.')$$,
  'P0001',
  'recipe_limit_reached',
  'and the one after it is refused, in the database rather than in the app'
);

-- Saving somebody else's recipe writes a row owned by the saver, so it goes
-- through the same trigger. Exempting copies would make "save a community
-- recipe" the way past the ceiling.
select throws_ok(
  $$insert into public.recipes (owner_id, name, servings, steps, source_recipe_id)
    values ('44444444-4444-4444-4444-444444444444', 'a saved copy', 2, 'Cook it.',
            (select id from public.recipes where owner_id = '44444444-4444-4444-4444-444444444444' limit 1))$$,
  'P0001',
  'recipe_limit_reached',
  'and a saved copy counts, or saving would be the way round it'
);

insert into public.recipes (owner_id, name, servings, steps)
select :'pro', 'pro-pot-' || n, 2, 'Cook it.'
  from generate_series(1, public.free_recipe_limit() + 2) as n;

select is(
  (select count(*)::integer from public.recipes where owner_id = :'pro'),
  public.free_recipe_limit() + 2,
  'and a subscribed account walks straight past the same ceiling'
);

-- -- THE PHOTOGRAPH WINDOW ---------------------------------------------------

insert into public.food_logs
  (user_id, item_name, base_kcal, base_carbs_g, base_protein_g, base_fat_g,
   serving_label, serving_factor, photo_path, source, logged_at)
values
  (:'free', 'Old plate', 500, 60, 20, 18, '1 plate', 1,
   'meals/44444444-4444-4444-4444-444444444444/old.jpg', 'camera',
   now() - make_interval(days => public.free_photo_retention_days() + 1)),
  -- Client-written rows are not trusted deletion instructions. Neither another
  -- account's meal key nor an avatar key may reach the bucket credential.
  (:'free', 'Forged foreign plate', 500, 60, 20, 18, '1 plate', 1,
   'meals/55555555-5555-5555-5555-555555555555/borrowed.jpg', 'camera',
   now() - make_interval(days => public.free_photo_retention_days() + 1)),
  (:'free', 'Forged avatar', 500, 60, 20, 18, '1 plate', 1,
   'avatars/55555555-5555-5555-5555-555555555555/avatar.jpg', 'camera',
   now() - make_interval(days => public.free_photo_retention_days() + 1)),
  (:'free', 'Forged long key', 500, 60, 20, 18, '1 plate', 1,
   'meals/44444444-4444-4444-4444-444444444444/' || repeat('x', 513), 'camera',
   now() - make_interval(days => public.free_photo_retention_days() + 1)),
  (:'free', 'Forged unsafe key', 500, 60, 20, 18, '1 plate', 1,
   'meals/44444444-4444-4444-4444-444444444444/bad?key.jpg', 'camera',
   now() - make_interval(days => public.free_photo_retention_days() + 1)),
  (:'free', 'Forged traversal key', 500, 60, 20, 18, '1 plate', 1,
   'meals/44444444-4444-4444-4444-444444444444/../borrowed.jpg', 'camera',
   now() - make_interval(days => public.free_photo_retention_days() + 1)),
  (:'free', 'Fresh plate', 500, 60, 20, 18, '1 plate', 1,
   'meals/44444444-4444-4444-4444-444444444444/fresh.jpg', 'camera', now()),
  (:'pro', 'Old plate, paid for', 500, 60, 20, 18, '1 plate', 1,
   'meals/55555555-5555-5555-5555-555555555555/old.jpg', 'camera',
   now() - make_interval(days => public.free_photo_retention_days() + 1));

select is(
  (select count(*)::integer from public.expired_meal_photos()),
  1,
  'only the free account''s aged photograph is swept'
);

select is(
  (select photo_path from public.expired_meal_photos()),
  'meals/44444444-4444-4444-4444-444444444444/old.jpg',
  'and it is the old one, not the one logged today'
);

select is(
  (select count(*)::integer from public.expired_meal_photos()
    where item_name like 'Forged %'),
  0,
  'foreign, avatar, oversized, unsafe and traversal keys never reach the deletion job'
);

-- Share a legacy photographed row with no saved drawing. The retention match
-- must fill both the private diary and its public snapshot after the object goes.
select id as old_entry from public.food_logs
 where user_id = :'free' and item_name = 'Old plate' \gset
update public.profiles set handle = 'retention_free', display_name = 'Retention fixture', review_status = 'approved' where id = :'free';
update public.profiles set review_status = 'approved' where id = :'free';
select set_config('request.jwt.claims', json_build_object('sub', :'free', 'role', 'authenticated')::text, true);
set local role authenticated;
select public.create_social_post(:'old_entry', '', 'public') as retained_post \gset
reset role;
select is(
  (select icon_name from public.social_posts where id = :'retained_post'),
  null,
  'the fixture starts as a legacy photographed post without a drawing snapshot'
);
select public.review_social_content('post', :'retained_post', 1, 'approved', null, '"retention-etag"');

-- What the sweep writes back, once R2 has answered. The entry survives: only
-- the picture goes, and a drawing takes its place so the row is not a grey
-- square in a diary of photographs.
select is(
  public.clear_meal_photos(
    (select jsonb_agg(jsonb_build_object(
      'id', id,
      'photo_path', photo_path,
      'icon_set', 'food',
      'icon_name', 'rice-bowl'
    ))
       from public.expired_meal_photos())
  ),
  1,
  'clearing it reports the one row it changed'
);

select is(
  (select count(*)::integer from public.expired_meal_photos()),
  0,
  'and the same sweep run again finds nothing'
);

select is(
  (select icon_name from public.food_logs
    where user_id = :'free' and item_name = 'Old plate'),
  'rice-bowl',
  'the entry keeps its place in the diary, with a drawing where the plate was'
);

select is(
  (select photo_path from public.social_posts where id = :'retained_post'),
  null,
  'retention removes the deleted object key from the shared post'
);

select is(
  (select photo_etag from public.social_posts where id = :'retained_post'),
  null,
  'retention also revokes the shared photo validator'
);

select is(
  (select icon_name from public.social_posts where id = :'retained_post'),
  'rice-bowl',
  'a legacy shared post receives the drawing matched during retention'
);

select set_config('request.jwt.claims', json_build_object('sub', :'pro', 'role', 'authenticated')::text, true);
set local role authenticated;
select is(
  (select icon_name from public.social_feed('discover') where id = :'retained_post'),
  'rice-bowl',
  'the swept post remains in the feed with its drawing'
);
reset role;

-- Selection and deletion are separate network operations. If the row changes
-- between them, the stale result must not clear a replacement object that R2
-- never deleted.
select id as fresh_entry from public.food_logs
 where user_id = :'free' and item_name = 'Fresh plate' \gset
update public.food_logs
   set photo_path = 'meals/44444444-4444-4444-4444-444444444444/fresh-replacement.jpg'
 where id = :'fresh_entry';
select is(
  public.clear_meal_photos(jsonb_build_array(jsonb_build_object(
    'id', :'fresh_entry',
    'photo_path', 'meals/44444444-4444-4444-4444-444444444444/fresh.jpg',
    'icon_set', 'food',
    'icon_name', 'rice-bowl'
  ))),
  0,
  'a stale retention result cannot clear a replacement photo'
);
select is(
  (select photo_path from public.food_logs where id = :'fresh_entry'),
  'meals/44444444-4444-4444-4444-444444444444/fresh-replacement.jpg',
  'the replacement key remains attached to its diary row'
);

-- -- WHAT WAS PAID FOR STAYS PAID FOR --------------------------------------
--
-- The most expensive thing this sweep could get wrong. Entitlement is read per
-- row at sweep time, so a lapsed subscription would otherwise hand it every
-- photograph the account ever took, on the night it lapsed — and the ugliest
-- version is the one where the user did nothing at all, because a renewal
-- webhook lost past RevenueCat's retries leaves a paying account reading as
-- expired. Only what was logged AFTER the last paid period ended is ever in
-- scope.
--
-- THIS ACCOUNT IS DELIBERATELY WELL OUTSIDE THE GRACE WINDOW, so that what is
-- asserted below is the paid-era rule ALONE. It used to lapse exactly sixty
-- days ago, which stopped meaning "long ago" the moment a sixty day grace
-- period existed: the account fell on the boundary, every photograph was
-- spared, and these two cases failed for a reason that had nothing to do with
-- what they are about. Written off the two functions rather than as intervals
-- so that neither number can drift out from under it again.

\set lapsed '88888888-8888-8888-8888-888888888888'

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values (:'lapsed', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lapsed@example.test', '{}'::jsonb, '{}'::jsonb, now(), now());

insert into public.subscriptions (user_id, status, plan, current_period_end)
values (:'lapsed', 'expired', 'yearly',
        now() - make_interval(days => public.lapsed_photo_grace_days() + 60));

insert into public.food_logs
  (user_id, item_name, base_kcal, base_carbs_g, base_protein_g, base_fat_g,
   serving_label, serving_factor, photo_path, source, logged_at)
values
  -- Logged while they were paying. Kept, for ever.
  (:'lapsed', 'Paid-for plate', 500, 60, 20, 18, '1 plate', 1,
   'meals/88888888-8888-8888-8888-888888888888/paid.jpg', 'camera',
   now() - make_interval(days => public.lapsed_photo_grace_days() + 90)),
  -- Logged after the subscription ended, and now older than the free window.
  (:'lapsed', 'Since it lapsed', 500, 60, 20, 18, '1 plate', 1,
   'meals/88888888-8888-8888-8888-888888888888/after.jpg', 'camera',
   now() - make_interval(days => public.free_photo_retention_days() + 10));

select is(
  (select count(*)::integer from public.expired_meal_photos()),
  1,
  'a lapsed account loses only what it logged after the period it paid for'
);

select is(
  (select photo_path from public.expired_meal_photos()),
  'meals/88888888-8888-8888-8888-888888888888/after.jpg',
  'and the plate from the paid year is not the one being swept'
);

-- -- THE LAPSED SUBSCRIBER'S GRACE PERIOD -----------------------------------
--
-- A former subscriber is not swept the day they lapse. Three things have to be
-- true at once before one of their photographs goes, and the whole point of
-- these cases is that each is load-bearing on its own: old enough, logged after
-- the paid period ended, AND that period more than `lapsed_photo_grace_days()`
-- gone. The middle one is asserted above by the `pro` account; these cover the
-- third, which is the one a naive reading of "they are free now" would drop.

\set lapsed_recent '66666666-6666-6666-6666-666666666666'
\set lapsed_old    '77777777-7777-7777-7777-777777777777'

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  (:'lapsed_recent', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lapsed-recent@example.test', '{}'::jsonb, '{}'::jsonb, now(), now()),
  (:'lapsed_old', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lapsed-old@example.test', '{}'::jsonb, '{}'::jsonb, now(), now());

-- One lapsed inside the grace window, one well outside it.
insert into public.subscriptions (user_id, status, plan, current_period_end)
values
  (:'lapsed_recent', 'expired', 'yearly',
   now() - make_interval(days => public.lapsed_photo_grace_days() - 10)),
  (:'lapsed_old', 'expired', 'yearly',
   now() - make_interval(days => public.lapsed_photo_grace_days() + 10));

select ok(
  not public.is_entitled(:'lapsed_recent') and not public.is_entitled(:'lapsed_old'),
  'both lapsed accounts read as unentitled, so only the grace period protects them'
);

-- Logged after each period ended, and old enough to be swept on the thirty day
-- rule alone. Only the account whose grace has run out should be picked.
insert into public.food_logs
  (user_id, item_name, base_kcal, base_carbs_g, base_protein_g, base_fat_g,
   serving_label, serving_factor, photo_path, source, logged_at)
values
  (:'lapsed_recent', 'Plate inside the grace window', 500, 60, 20, 18, '1 plate', 1,
   'meals/66666666-6666-6666-6666-666666666666/inside.jpg', 'camera',
   now() - make_interval(days => public.free_photo_retention_days() + 1)),
  (:'lapsed_old', 'Plate past the grace window', 500, 60, 20, 18, '1 plate', 1,
   'meals/77777777-7777-7777-7777-777777777777/past.jpg', 'camera',
   now() - make_interval(days => public.free_photo_retention_days() + 1));

select is(
  (select count(*)::integer from public.expired_meal_photos()
    where photo_path like 'meals/66666666%'),
  0,
  'a photograph is spared while the subscription is still inside its grace period'
);

select is(
  (select count(*)::integer from public.expired_meal_photos()
    where photo_path like 'meals/77777777%'),
  1,
  'and is swept once the grace period has run out'
);

-- The guard the grace period must not weaken: a plate from the PAID era stays
-- for good, however long ago the subscription ended.
insert into public.food_logs
  (user_id, item_name, base_kcal, base_carbs_g, base_protein_g, base_fat_g,
   serving_label, serving_factor, photo_path, source, logged_at)
values
  (:'lapsed_old', 'Plate from the paid era', 500, 60, 20, 18, '1 plate', 1,
   'meals/77777777-7777-7777-7777-777777777777/paid-era.jpg', 'camera',
   now() - make_interval(days => public.lapsed_photo_grace_days() + 30));

select is(
  (select count(*)::integer from public.expired_meal_photos()
    where photo_path like '%paid-era.jpg'),
  0,
  'a plate logged while they were paying is never swept, grace period or not'
);

-- Every other shape a subscription row takes, one account each with one plate
-- past the free window, so a rewrite of the sweep cannot move a boundary
-- unseen. Named by what should happen to the plate.
create temporary table sweep_cases (n integer, status text, period_end timestamptz, plate text);
insert into sweep_cases values
  (1, 'expired', null, 'swept: no end date and not entitled'),
  (2, 'trial', null, 'kept: a trial with no end date'),
  (3, 'active', null, 'kept: lifetime'),
  (4, 'billing_retry', now() + interval '3 days', 'kept: billing retry, period not over'),
  (5, 'active', now() - interval '1 hour', 'kept: ended today, status not corrected'),
  (6, 'expired', now() - make_interval(days => public.lapsed_photo_grace_days()),
   'kept: the last moment of the grace period'),
  (7, 'expired', now() - make_interval(days => public.lapsed_photo_grace_days(), secs => 1),
   'swept: a second past the grace period'),
  (8, 'active', now() - make_interval(days => public.lapsed_photo_grace_days() + 5),
   'swept: long over, status never corrected');

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select ('99999999-9999-9999-9999-99999999990' || n)::uuid, '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'sweep-' || n || '@example.test', '{}'::jsonb, '{}'::jsonb, now(), now()
from sweep_cases;
insert into public.subscriptions (user_id, status, plan, current_period_end)
select ('99999999-9999-9999-9999-99999999990' || n)::uuid, status::public.subscription_status, 'yearly', period_end
from sweep_cases;
insert into public.food_logs
  (user_id, item_name, base_kcal, base_carbs_g, base_protein_g, base_fat_g,
   serving_label, serving_factor, photo_path, source, logged_at)
select ('99999999-9999-9999-9999-99999999990' || n)::uuid, plate, 500, 60, 20, 18, '1 plate', 1,
  'meals/99999999-9999-9999-9999-99999999990' || n || '/plate.jpg', 'camera',
  now() - make_interval(days => public.free_photo_retention_days() + 1)
from sweep_cases;

select is(
  (select array_agg(item_name order by item_name) from public.expired_meal_photos()
    where photo_path like 'meals/99999999%'),
  (select array_agg(plate order by plate) from sweep_cases where plate like 'swept:%'),
  'each kind of subscription is held or swept on the right side of its boundary'
);

select * from finish();

rollback;
