-- ---------------------------------------------------------------------------
-- The production version of each hosted prompt, as the edge functions last
-- fetched it from PostHog (`functions/_shared/prompts.ts`).
--
-- The functions keep a copy in memory for thirty minutes, but Supabase recycles
-- an isolate after a couple of minutes, so most model calls landed in one with
-- nothing cached. Each then waited on PostHog, which is in the US: about a
-- second from here, mostly the connection, before the scan could even start
-- (4,323 fetches for 6,287 generations in the week to 2026-12-04). An isolate
-- with nothing in memory now reads this table once, a few milliseconds away,
-- and asks PostHog only when the row it finds is more than thirty minutes old,
-- behind the answer rather than in front of it.
--
-- A copy, not the source. PostHog's `production` label stays the record: a row
-- here is replaced by every fetch, and losing the table costs one slow call per
-- isolate, as before it existed.
--
-- `service_role` only, RLS on with no policies, as `job_runs` is: prompts are
-- not secret, but nothing on a phone has a reason to read them.
-- ---------------------------------------------------------------------------

create table public.hosted_prompt_cache (
  -- The PostHog prompt name, one of `PROMPT_NAMES` in `_shared/prompts.ts`.
  name       text primary key,
  version    integer not null,
  template   text not null,
  -- When PostHog last answered for it: the age the functions judge it by.
  fetched_at timestamptz not null default now()
);

alter table public.hosted_prompt_cache enable row level security;

revoke all on public.hosted_prompt_cache from public, anon, authenticated;
grant select, insert, update on public.hosted_prompt_cache to service_role;
-- Server only. Besides having no client grant, a restrictive policy means a
-- permissive one added by mistake still admits no client row.
create policy "Server only" on public.hosted_prompt_cache as restrictive for all
  to anon, authenticated using (false) with check (false);
