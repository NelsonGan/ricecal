-- The hourly allowance of signed upload URLs. The photos function takes one as
-- the service role before it signs; nobody else can call it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

\set user_a 'a9600000-0000-4000-8000-000000000001'
\set user_b 'a9600000-0000-4000-8000-000000000002'
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  id::text || '@uploads.example.test', '{}', '{}'
from unnest(array[:'user_a'::uuid, :'user_b'::uuid]) id;

select ok(not has_function_privilege('authenticated', 'public.claim_photo_upload(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.claim_photo_upload(uuid)', 'EXECUTE'),
  'a client cannot claim, for itself or for anybody else');

set local role service_role;
select ok(bool_and(public.claim_photo_upload(:'user_a')), 'an hour allows 120 uploads')
  from generate_series(1, 120);
select is(public.claim_photo_upload(:'user_a'), false, 'and refuses the next');
select is(public.claim_photo_upload(:'user_b'), true, 'which is nobody else''s limit');
reset role;

update public.social_rate_limits set bucket = bucket - interval '1 hour'
  where user_id = :'user_a' and action = 'photo_upload';
set local role service_role;
select is(public.claim_photo_upload(:'user_a'), true, 'the next hour starts again');
reset role;
select is((select count(*)::int from public.social_rate_limits where user_id = :'user_a'), 1,
  'in the one row the account has');

select * from finish();
rollback;
