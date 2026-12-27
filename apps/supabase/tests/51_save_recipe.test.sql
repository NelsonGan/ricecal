-- ---------------------------------------------------------------------------
-- Saving a recipe is all or nothing, never undoes a newer save, and may write no
-- more than the caller could write one statement at a time.
-- ---------------------------------------------------------------------------
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

\set cook  '51000000-0000-4000-8000-000000000001'
\set other '51000000-0000-4000-8000-000000000002'

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  (:'cook',  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cook@save.example.test',  '{}', '{}'),
  (:'other', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'other@save.example.test', '{}', '{}');

create temporary table ctx (key text primary key, id uuid, ids uuid[]) on commit drop;
grant all on ctx to authenticated;

create function pg_temp.pot(p_name text, p_photo text default null) returns jsonb language sql as $$
  select jsonb_build_object('name', p_name, 'servings', 4, 'steps', 'Fry.', 'icon_set', null,
    'icon_name', null, 'photo_path', p_photo, 'prep_minutes', 10, 'cook_minutes', null,
    'tags', jsonb_build_array('dinner'));
$$;
create function pg_temp.item(p_name text, p_amount numeric, p_position integer) returns jsonb language sql as $$
  select jsonb_build_object('name', p_name, 'food_id', null, 'amount', p_amount, 'unit', 'g',
    'display_unit', null, 'kcal_per_unit', 2, 'carbs_g_per_unit', 0, 'protein_g_per_unit', 0.2,
    'fat_g_per_unit', 0.1, 'position', p_position);
$$;
create function pg_temp.list(p_id uuid) returns text language sql as $$
  select string_agg(name || ' ' || amount::integer, ', ' order by position)
  from public.recipe_ingredients where recipe_id = p_id;
$$;
create function pg_temp.ids(p_id uuid) returns uuid[] language sql as $$
  select coalesce(array_agg(id), '{}') from public.recipe_ingredients where recipe_id = p_id;
$$;

-- WHO MAY CALL IT ------------------------------------------------------------

select ok(has_function_privilege('authenticated', 'public.save_recipe(uuid,jsonb,jsonb,text,uuid[])', 'execute'),
  'a signed-in account may save');
select ok(not has_function_privilege('anon', 'public.save_recipe(uuid,jsonb,jsonb,text,uuid[])', 'execute'),
  'a signed-out caller may not');
select ok(not (select prosecdef from pg_proc where oid = 'public.save_recipe(uuid,jsonb,jsonb,text,uuid[])'::regprocedure),
  'and it runs with the caller''s own rights');

select set_config('request.jwt.claims', json_build_object('sub', :'cook', 'role', 'authenticated')::text, true);
set local role authenticated;

-- A NEW RECIPE ---------------------------------------------------------------

insert into ctx select 'pot', id from public.save_recipe(null, pg_temp.pot('Kari', 'meals/a.jpg'),
  jsonb_build_array(pg_temp.item('Chicken', 600, 0), pg_temp.item('Santan', 200, 1)), 'https://example.test/reel');
select is((select name || ' ' || servings || ' ' || tags::text from public.recipes where id = (select id from ctx where key = 'pot')),
  'Kari 4 {dinner}', 'a new recipe is written');
select is(pg_temp.list((select id from ctx where key = 'pot')), 'Chicken 600, Santan 200',
  'with its ingredients in order');
select is((select source_url from public.recipe_private where recipe_id = (select id from ctx where key = 'pot')),
  'https://example.test/reel', 'and its link');

select throws_ok($$ select * from public.save_recipe(null, pg_temp.pot('Half'),
  jsonb_build_array(pg_temp.item('Rice', 100, 0), pg_temp.item('Bad', -1, 1))) $$, '23514', null,
  'a refused ingredient refuses the save');
select is((select count(*)::integer from public.recipes where name = 'Half'), 0,
  'and leaves no empty recipe behind');

-- A NEW RECIPE SENT TWICE -----------------------------------------------------

create function pg_temp.named(p_id text, p_name text, p_photo text default null) returns jsonb language sql as $$
  select pg_temp.pot(p_name, p_photo) || jsonb_build_object('id', p_id);
$$;
select is((select id from public.save_recipe(null, pg_temp.named('51000000-0000-4000-8000-00000000000a', 'Laksa', 'meals/l1.jpg'),
  jsonb_build_array(pg_temp.item('Noodles', 200, 0)), 'https://example.test/laksa')),
  '51000000-0000-4000-8000-00000000000a'::uuid, 'a new recipe takes the id it brings');
select is((select replaced_photo_path from public.save_recipe(null, pg_temp.named('51000000-0000-4000-8000-00000000000a', 'Laksa lemak', 'meals/l2.jpg'),
  jsonb_build_array(pg_temp.item('Noodles', 250, 0)))), 'meals/l1.jpg',
  'sent again it saves over the first and answers the photo it replaced');
select is((select count(*)::integer from public.recipes where owner_id = :'cook' and name like 'Laksa%'), 1,
  'and there is one recipe, not two');
select is(pg_temp.list('51000000-0000-4000-8000-00000000000a'), 'Noodles 250', 'with the last list sent');
select is((select source_url from public.recipe_private where recipe_id = '51000000-0000-4000-8000-00000000000a'), null,
  'and the link cleared since');
delete from public.recipes where id = '51000000-0000-4000-8000-00000000000a';

-- AN EDIT --------------------------------------------------------------------

update public.recipe_private set is_favourite = true where recipe_id = (select id from ctx where key = 'pot');
update ctx set ids = pg_temp.ids(id) where key = 'pot';

select throws_ok($$ select * from public.save_recipe((select id from ctx where key = 'pot'), pg_temp.pot('Broken'),
  jsonb_build_array(pg_temp.item('Bad', -1, 0)), null, (select ids from ctx where key = 'pot')) $$, '23514', null,
  'an edit with a refused ingredient fails');
select is(pg_temp.list((select id from ctx where key = 'pot')), 'Chicken 600, Santan 200',
  'and the stored ingredients are all still there');
select is((select name from public.recipes where id = (select id from ctx where key = 'pot')), 'Kari',
  'and so is the name');

select is((select replaced_photo_path from public.save_recipe((select id from ctx where key = 'pot'),
  pg_temp.pot('Kari ayam', 'meals/b.jpg'), jsonb_build_array(pg_temp.item('Chicken', 700, 0)), null,
  (select ids from ctx where key = 'pot'))), 'meals/a.jpg', 'an edit answers the photo it replaced');
select is(pg_temp.list((select id from ctx where key = 'pot')), 'Chicken 700', 'and replaces the list');
select is((select row(source_url, is_favourite)::text from public.recipe_private where recipe_id = (select id from ctx where key = 'pot')),
  '(,t)', 'and clears the link without touching the star');

-- A NEWER SAVE ---------------------------------------------------------------

select throws_ok($$ select * from public.save_recipe((select id from ctx where key = 'pot'), pg_temp.pot('Old phone'),
  '[]'::jsonb, null, (select ids from ctx where key = 'pot')) $$, 'P0001', 'recipe_changed',
  'an edit that started before the last save is refused');
select is(pg_temp.list((select id from ctx where key = 'pot')), 'Chicken 700', 'and undoes nothing');

-- What a released app does: delete, then insert, with no word to this function.
update ctx set ids = pg_temp.ids(id) where key = 'pot';
delete from public.recipe_ingredients where recipe_id = (select id from ctx where key = 'pot');
insert into public.recipe_ingredients (recipe_id, name, amount, unit, kcal_per_unit)
values ((select id from ctx where key = 'pot'), 'Chicken', 700, 'g', 2);
select throws_ok($$ select * from public.save_recipe((select id from ctx where key = 'pot'), pg_temp.pot('Old phone'),
  '[]'::jsonb, null, (select ids from ctx where key = 'pot')) $$, 'P0001', 'recipe_changed',
  'a save by a released app counts as a newer one');

select throws_ok($$ select * from public.save_recipe((select id from ctx where key = 'pot'), pg_temp.pot('No list'),
  null) $$, '22004', null, 'a missing list is refused');
select is(pg_temp.list((select id from ctx where key = 'pot')), 'Chicken 700', 'and empties nothing');

select lives_ok($$ select * from public.save_recipe((select id from ctx where key = 'pot'), pg_temp.pot('Emptied', 'meals/b.jpg'),
  '[]'::jsonb, null, pg_temp.ids((select id from ctx where key = 'pot'))) $$, 'a list can be emptied on purpose');
select is(pg_temp.ids((select id from ctx where key = 'pot')), '{}'::uuid[], 'and is');
select is((select replaced_photo_path from public.save_recipe((select id from ctx where key = 'pot'),
  pg_temp.pot('Kari', 'meals/b.jpg'), jsonb_build_array(pg_temp.item('Chicken', 600, 0)), null, '{}')), null,
  'an unchanged photo is not reported as replaced');

-- SOMEBODY ELSE'S ------------------------------------------------------------

reset role;
update public.recipes set is_public = true, review_status = 'approved' where id = (select id from ctx where key = 'pot');
select set_config('request.jwt.claims', json_build_object('sub', :'other', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$ select * from public.save_recipe((select id from ctx where key = 'pot'), pg_temp.pot('Stolen'), '[]'::jsonb) $$,
  'P0002', null, 'a public recipe of somebody else''s cannot be saved over');
select is(pg_temp.list((select id from ctx where key = 'pot')), 'Chicken 600', 'and keeps its ingredients');

select throws_ok(format($$ select * from public.save_recipe(null, pg_temp.pot('Taken') || jsonb_build_object('id', %L::uuid), '[]'::jsonb) $$,
  (select id from ctx where key = 'pot')), 'P0002', null, 'nor can its id be taken by a new one');

-- The free limit still answers with the token the app matches on.
insert into public.recipes (owner_id, name, servings) select :'other', 'Mine ' || n, 1 from generate_series(1, 3) n;
select throws_ok($$ select * from public.save_recipe(null, pg_temp.pot('Fourth'), '[]'::jsonb) $$,
  'P0001', 'recipe_limit_reached', 'the free recipe limit still applies');
select lives_ok(format($$ select * from public.save_recipe(null, pg_temp.pot('Mine again') || jsonb_build_object('id', %L::uuid), '[]'::jsonb) $$,
  (select id from public.recipes where owner_id = :'other' order by name limit 1)), 'but not to a last recipe sent again');

reset role;
select * from finish();
rollback;
