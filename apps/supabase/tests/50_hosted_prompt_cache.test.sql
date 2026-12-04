-- The edge functions' shared copy of the hosted prompts: theirs alone.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

select ok(
  not has_table_privilege('anon', 'public.hosted_prompt_cache', 'SELECT')
  and not has_table_privilege('authenticated', 'public.hosted_prompt_cache', 'SELECT')
  and not has_table_privilege('authenticated', 'public.hosted_prompt_cache', 'INSERT')
  and not has_table_privilege('authenticated', 'public.hosted_prompt_cache', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.hosted_prompt_cache', 'DELETE'),
  'nothing on a phone can read or write the prompt copies'
);

select ok(
  (select relrowsecurity
     from pg_catalog.pg_class c
     join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'hosted_prompt_cache'),
  'hosted_prompt_cache has row level security on'
);

-- What `_shared/prompts.ts` does: read every row, and upsert one by name.
select ok(
  has_table_privilege('service_role', 'public.hosted_prompt_cache', 'SELECT')
  and has_table_privilege('service_role', 'public.hosted_prompt_cache', 'INSERT')
  and has_table_privilege('service_role', 'public.hosted_prompt_cache', 'UPDATE'),
  'the functions can read and upsert it'
);

-- Whatever an earlier fetch left behind, so the test does not depend on it.
delete from public.hosted_prompt_cache where name = 'analyse-photo';

set local role service_role;
insert into public.hosted_prompt_cache (name, version, template)
values ('analyse-photo', 1, 'first');
insert into public.hosted_prompt_cache (name, version, template)
values ('analyse-photo', 2, 'second')
on conflict (name) do update set version = excluded.version, template = excluded.template,
  fetched_at = excluded.fetched_at;
reset role;

select is(
  (select version || ':' || template from public.hosted_prompt_cache where name = 'analyse-photo'),
  '2:second',
  'a fresh fetch replaces the copy under the same name'
);

select * from finish();
rollback;
