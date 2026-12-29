begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

\set first 'f1300000-0000-4000-8000-000000000001'
\set second 'f1300000-0000-4000-8000-000000000002'
\set unicode 'f1300000-0000-4000-8000-000000000003'
\set viewer 'f1300000-0000-4000-8000-000000000004'

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values (:'first', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'first@handles.example.test', '{}', '{"full_name":"Nelson Gan"}');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values (:'second', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'second@handles.example.test', '{}', '{"full_name":"Nelson Gan"}');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values (:'unicode', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'unicode@handles.example.test', '{}', '{"full_name":"李 小明"}');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values (:'viewer', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'viewer@handles.example.test', '{}', '{"full_name":"Viewer"}');

select is((select handle from public.profiles where id = :'first'), 'nelson.gan',
  'a new profile gets a lowercase dotted handle from its name');
select is((select handle from public.profiles where id = :'second'), 'nelson.gan.1',
  'a repeated name gets a unique numeric suffix');
select is((select handle from public.profiles where id = :'unicode'), 'user.f1300000',
  'a name without Latin letters still gets a handle');
select is((select count(*)::int from public.profiles where id in (:'first', :'second', :'unicode', :'viewer')
  and handle is null), 0, 'every new profile has a handle');
select ok(not has_function_privilege('authenticated', 'private.assign_profile_handle()', 'EXECUTE'),
  'clients cannot call the privileged handle trigger function');

update public.profiles set display_name = 'Nelson New Name' where id = :'first';
select is((select handle from public.profiles where id = :'first'), 'nelson.gan',
  'changing a name keeps its existing handle');
update public.profiles set handle = null where id = :'first';
select is((select handle from public.profiles where id = :'first'), 'nelson.new.name',
  'an older client clearing a handle gets one from the current name');

select set_config('request.jwt.claims', json_build_object('sub', :'viewer', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*)::int from public.social_profile(:'first')), 1,
  'a new account appears in discovery without a social action');
select is((select count(*)::int from public.social_search_profiles('nelson.new')
  where handle = 'nelson.new.name'), 1, 'an inferred handle can be found in search');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', :'first', 'role', 'authenticated')::text, true);
set local role authenticated;
select public.set_social_profile('nelson.new.name', 'Nelson New Name', '', null);
reset role;

select set_config('request.jwt.claims', json_build_object('sub', :'viewer', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*)::int from public.social_search_profiles('nelson.')
  where handle = 'nelson.new.name'), 1, 'a joined profile can be found with a dotted handle prefix');
reset role;

-- With no name from the provider, nothing public is made from the address.
\set mail  'f1300000-0000-4000-8000-000000000005'
\set mail2 'f1300000-0000-4000-8000-000000000006'
\set cook_entry 'f1310000-0000-4000-8000-000000000001'
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  (:'mail', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'distinctive.person+tag@handles.example.test', '{}', '{}'),
  (:'mail2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'distinctive.person@handles.example.test', '{}', '{"full_name":""}');
select matches((select handle from public.profiles where id = :'mail'), '^user\.[0-9a-f]{12}$',
  'an email account gets a random handle');
select is((select display_name from public.profiles where id = :'mail'),
  (select handle from public.profiles where id = :'mail'), 'and the same random name');
select is((select count(*)::int from public.profiles p where p.id in (:'mail', :'mail2')
    and (p.handle ~ 'distinctive|person|tag' or p.display_name ~* 'distinctive|person|tag')), 0,
  'and neither holds any part of the address');
select isnt((select handle from public.profiles where id = :'mail'),
  (select handle from public.profiles where id = :'mail2'), 'two such accounts differ');

-- A blank name is no name, whichever field and white space it comes in.
\set blank  'f1300000-0000-4000-8000-000000000007'
\set second_field 'f1300000-0000-4000-8000-000000000008'
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  (:'blank', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'blank@handles.example.test', '{}', '{"full_name":"  \t\n ","name":" "}'),
  (:'second_field', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'second-field@handles.example.test', '{}', '{"full_name":"   ","name":"  Aisyah Lim "}');
select matches((select display_name from public.profiles where id = :'blank'), '^user\.[0-9a-f]{12}$',
  'a blank provider name gets the random one');
select is((select handle from public.profiles where id = :'blank'),
  (select display_name from public.profiles where id = :'blank'), 'with the handle to match');
select is((select display_name from public.profiles where id = :'second_field'), 'Aisyah Lim',
  'and a blank full name does not hide the other field');

-- A released app never asks for a name before the first social action, so the
-- account it gets at sign-up has to be able to take one.
insert into public.food_logs
  (id, user_id, item_name, base_kcal, base_carbs_g, base_protein_g, base_fat_g, serving_label, serving_factor)
values (:'cook_entry', :'mail', 'Rice', 200, 44, 4, 1, '1 bowl', 1);
select set_config('request.jwt.claims', json_build_object('sub', :'mail', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok(format('select public.set_social_follow(%L, true)', :'first'),
  'an email account can follow without choosing a name');
select lives_ok(format('select public.create_social_post(%L, %L, %L)', :'cook_entry', '', 'public'),
  'and post');
update public.profiles set display_name = 'Chosen Name' where id = :'mail';
select is((select display_name from public.social_profile(:'mail')), 'Chosen Name',
  'and choose a name later');
reset role;

select * from finish();
rollback;
