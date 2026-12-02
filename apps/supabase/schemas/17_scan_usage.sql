-- ---------------------------------------------------------------------------
-- How many scans this account has spent today, and the ceiling on it.
--
-- What counts is a scan, not a request to OpenRouter. This table replaced
-- `ai_usage`, which counted the latter, and the difference is the whole point of
-- it. One photographed plate is a vision call, often a verifier call and
-- sometimes an estimate, and a retried 429 is another: three or four requests for
-- what the user experienced as one shutter press. A ceiling written in those
-- units cannot be said out loud, and a user who has logged forty meals and been
-- refused has an objection the figure cannot answer.
--
-- What a scan means, exactly: one user-initiated pass at the model. A
-- photographed plate, a typed meal, a correction, or reading a recipe out of a
-- photograph. Each takes one unit whatever it costs underneath. Everything else
-- in the app reaches no model and takes nothing, which is what makes the free
-- tier a usable diary rather than a demo.
--
-- One row per account per local day, and the day is the user's own. `ai_usage`
-- keyed its month by UTC on the grounds that a quota is a billing period rather
-- than a diary day; a daily allowance is the other case. Refusing a fourth plate
-- at eight in the morning because a server in Virginia has not reached midnight
-- is the app being wrong about what day it is.
--
-- The client cannot write here. Like `subscriptions` there is no insert or update
-- grant for `authenticated` at all, so a forgotten policy cannot become a way to
-- zero your own meter. Every write goes through `claim_scan`, which is
-- `security definer` and granted to `service_role` alone.
-- ---------------------------------------------------------------------------

create table public.scan_usage (
  user_id    uuid not null references auth.users (id) on delete cascade,

  -- The user's own calendar date, from `local_today`. See above.
  usage_date date not null,

  scans      integer not null default 0 check (scans >= 0),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  primary key (user_id, usage_date)
);

create trigger scan_usage_set_updated_at
  before update on public.scan_usage
  for each row execute function public.set_updated_at();

alter table public.scan_usage enable row level security;

grant select on public.scan_usage to authenticated;
grant select, insert, update, delete on public.scan_usage to service_role;

create policy "scan_usage: read own"
  on public.scan_usage for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- The two ceilings, in one place.
--
-- Functions rather than constants in TypeScript because the check that matters
-- happens in `claim_scan` below, and a second copy in the edge functions would be
-- the number that is wrong when somebody changes one of them. The app is told
-- what its limit is by `scan_usage_today()` and by the refusal itself, for the
-- same reason: a paywall promising 50 while the database enforces 3 is a support
-- thread.
--
-- The Pro ceiling is not sold as a number. The comparison table says "unlimited",
-- because 100 photographed meals in one day is not a diary and nobody eating
-- normally will meet it. It is an abuse ceiling wearing a quota's clothes, and
-- printing it would invite the reading where it is a restriction. The free one is
-- sold exactly as it is: two a day.
--
-- `free_daily_scans()` is the figure for an account made today. Accounts made
-- before the free-scan experiment ended keep what they were given (see
-- `free_daily_scans_for` below), so this is not every free account's ceiling.
-- ---------------------------------------------------------------------------
create or replace function public.free_daily_scans()
returns integer
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 2;
$$;

revoke execute on function public.free_daily_scans from public, anon;
grant execute on function public.free_daily_scans to authenticated, service_role;

create or replace function public.pro_daily_scans()
returns integer
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 100;
$$;

revoke execute on function public.pro_daily_scans from public, anon;
grant execute on function public.pro_daily_scans to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The free-scan experiment: does a free allowance of two scans a day sell more
-- Pro than three, and what does it cost in people who stay?
--
-- Over, and two won: it ran from 27 November to 2 December 2026, and every
-- account made since gets two. What is left of it is the record of who was in
-- which arm, which decides the ceiling of the accounts made while it ran and
-- which the readout of their trials still needs.
--
-- Accounts created inside the enrolment window were split in half, and the
-- half in `two` gets two free scans a day while `control` keeps three. An
-- account's arm never changes while the window row does not:
-- it follows from when the account was made and from its id, so nothing is
-- written per account and nothing can drift.
--
-- Decided here rather than by a feature flag on the phone, because this is the
-- number `claim_scan` enforces, and `scan_usage_today` is read by the app
-- straight from PostgREST with no edge function in between. A flag read on the
-- phone is not known to the server, is not read by the builds already in the
-- stores, and is not loaded yet on the first launch, which is when a new
-- account scans first.
--
-- The split is the parity of the id's last hex digit. GoTrue's ids are random,
-- so it halves the window's accounts, and anyone holding an id can repeat it:
-- PostHog's distinct id and RevenueCat's app user id are both this uuid, so a
-- report can be split by arm without the app having said anything.
-- ---------------------------------------------------------------------------

-- The window, one row. Both ends were written with a deploy's own clock: the
-- migration that made it opened it, and the one that ended the experiment set
-- `ends_at`. Do not delete the row. Without it nobody has an arm, and the
-- `control` accounts, who were promised three, would fall to two. `stopped` is
-- left from when stopping put `two` back on three; it no longer moves anyone's
-- ceiling.
create table public.scan_experiment_window (
  -- Always true, so the table can hold one row and no more.
  singleton  boolean primary key default true check (singleton),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  stopped    boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create trigger scan_experiment_window_set_updated_at
  before update on public.scan_experiment_window
  for each row execute function public.set_updated_at();

alter table public.scan_experiment_window enable row level security;

revoke all on public.scan_experiment_window from public, anon, authenticated;
grant select, insert, update, delete on public.scan_experiment_window to service_role;
-- Server only. Besides having no client grant, a restrictive policy means a
-- permissive one added by mistake still admits no client row.
create policy "Server only" on public.scan_experiment_window as restrictive
  for all to anon, authenticated
  using (false) with check (false);

-- A free ceiling set by hand for one account, for support: someone on two
-- who asks for a third scan. An account with a row here is taken out
-- of the experiment as well (its arm reads null), since a ceiling the split did
-- not choose would muddy whichever arm it was in. Server only, like the window;
-- a row is added and removed through the Management API.
create table public.free_scan_overrides (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  daily_scans integer not null check (daily_scans >= 1),
  -- Why, in a few words, so a later reader knows whether it can go.
  reason      text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger free_scan_overrides_set_updated_at
  before update on public.free_scan_overrides
  for each row execute function public.set_updated_at();

alter table public.free_scan_overrides enable row level security;

revoke all on public.free_scan_overrides from public, anon, authenticated;
grant select, insert, update, delete on public.free_scan_overrides to service_role;
create policy "Server only" on public.free_scan_overrides as restrictive
  for all to anon, authenticated
  using (false) with check (false);

create or replace function public.scan_experiment_arm(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.free_scan_overrides o where o.user_id = u.id)
      then null
    when w.singleton is null
      or u.created_at < w.starts_at or u.created_at >= w.ends_at
      then null
    when right(u.id::text, 1) in ('0', '2', '4', '6', '8', 'a', 'c', 'e')
      then 'two'
    else 'control'
  end
  from auth.users u
  left join public.scan_experiment_window w on true
  where u.id = p_user;
$$;

-- Takes a uuid, so not for the client: `scan_experiment()` below answers for
-- the caller alone.
revoke execute on function public.scan_experiment_arm from public, anon, authenticated;
grant execute on function public.scan_experiment_arm to service_role;

-- The free ceiling for one account. Nobody's was lowered when two became the
-- free tier: accounts made before the experiment opened keep the three they
-- signed up with, and so does its `control` arm. `two`, and everyone since,
-- gets `free_daily_scans()`. An override beats all of it.
--
-- The experiment's opening is written out rather than read from the window row,
-- so that a lost row could not take three away from the accounts made before it.
create or replace function public.free_daily_scans_for(p_user uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.free_scan_overrides o where o.user_id = p_user)
      then (select o.daily_scans from public.free_scan_overrides o where o.user_id = p_user)
    when (select u.created_at from auth.users u where u.id = p_user)
         < '2026-11-27 07:17:24.690935+00'::timestamptz
      then 3
    when public.scan_experiment_arm(p_user) = 'control'
      then 3
    else public.free_daily_scans()
  end;
$$;

revoke execute on function public.free_daily_scans_for from public, anon, authenticated;
grant execute on function public.free_daily_scans_for to service_role;

-- The caller's arm and free ceiling, for the copy that states the ceiling
-- before anything is refused (the plan table, the subscription screen) and for
-- the analytics that split reports by arm. `arm` is null outside the
-- experiment. One row always, like `scan_usage_today`.
create or replace function public.scan_experiment()
returns table (
  arm              text,
  free_daily_scans integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.scan_experiment_arm((select auth.uid())),
    public.free_daily_scans_for((select auth.uid()));
$$;

revoke execute on function public.scan_experiment from public, anon;
grant execute on function public.scan_experiment to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Which ceiling applies to this account.
-- ---------------------------------------------------------------------------
create or replace function public.scan_daily_limit(p_user uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when public.is_entitled(p_user) then public.pro_daily_scans()
    else public.free_daily_scans_for(p_user)
  end;
$$;

-- NOT GRANTED TO `authenticated`, and neither is `is_entitled`. Both take a
-- uuid, so a signed-in caller holding somebody else's id could ask whether that
-- account is subscribed — which is nobody's business and buys the client
-- nothing, since the only thing it needs is its OWN allowance and
-- `scan_usage_today()` below answers that without being asked who.
revoke execute on function public.scan_daily_limit from public, anon, authenticated;
grant execute on function public.scan_daily_limit to service_role;

-- ---------------------------------------------------------------------------
-- Take one scan's worth of budget, or refuse.
--
-- Atomic on purpose, and inherited from the meter this replaced. Read-then-write
-- would let two scans running at once both read the last unit and both proceed,
-- and a hard limit a second tap can walk through is not one. The guard is a
-- `where` on the `on conflict do update`, so the check and the increment are the
-- same statement and the row lock serialises them.
--
-- Claimed once per scan, at the top of the endpoint, before the photo is read and
-- before the first model call. Claimed afterwards, an account already at its
-- ceiling would still get to send the request that put it there.
--
-- Returns the outcome rather than raising. A refusal is an ordinary answer here,
-- and an exception would have to be caught and re-read to find out what the
-- number even was. `entitled` rides along because the two refusals read
-- differently: a free account that has spent its allowance has something to buy, and
-- a Pro account that has spent its hundred has not.
-- ---------------------------------------------------------------------------
create or replace function public.claim_scan(p_user uuid)
returns table (
  allowed     boolean,
  used        integer,
  daily_limit integer,
  entitled    boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entitled boolean := public.is_entitled(p_user);
  v_limit    integer := case
                          when v_entitled then public.pro_daily_scans()
                          else public.free_daily_scans_for(p_user)
                        end;
  v_date     date    := public.local_today(p_user);
  v_used     integer;
begin
  -- The insert itself is unguarded, and can be: the `where` below only fires
  -- on a conflict, and both ceilings are at least one, so the first scan of a
  -- day is always within whichever applies.
  insert into public.scan_usage as u (user_id, usage_date, scans)
  values (p_user, v_date, 1)
  on conflict (user_id, usage_date) do update
     set scans = u.scans + 1
   where u.scans + 1 <= v_limit
  returning u.scans into v_used;

  -- No row came back: the account already had a row today and the guard
  -- refused the increment. Read what it stands at so the caller can say how
  -- far over the line the request was.
  if v_used is null then
    select u.scans into v_used
      from public.scan_usage u
     where u.user_id = p_user and u.usage_date = v_date;
    return query select false, coalesce(v_used, 0), v_limit, v_entitled;
    return;
  end if;

  return query select true, v_used, v_limit, v_entitled;
end;
$$;

revoke execute on function public.claim_scan from public, anon, authenticated;
grant execute on function public.claim_scan to service_role;

-- ---------------------------------------------------------------------------
-- What the account has spent today, for the app to render.
--
-- Unlike its predecessor, this is shown. `ai_usage_this_month()` existed for
-- support and an admin view nobody built, because the number it returned could
-- not be put in front of a user: it counted requests to a model, and no user has
-- any idea how many of those a plate costs. This one counts the thing they did,
-- so "1 of 3 scans left today" is a sentence that answers itself.
--
-- Always exactly one row, including for somebody who has never scanned anything.
-- A query that returned nothing would have every caller coalescing the same
-- zeroes, and the screen would have to tell "no row yet" apart from "no answer
-- yet".
-- ---------------------------------------------------------------------------
create or replace function public.scan_usage_today()
returns table (
  used        integer,
  daily_limit integer,
  remaining   integer,
  entitled    boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(u.scans, 0)                                        as used,
    public.scan_daily_limit((select auth.uid()))                as daily_limit,
    greatest(
      public.scan_daily_limit((select auth.uid())) - coalesce(u.scans, 0),
      0
    )                                                           as remaining,
    public.is_entitled((select auth.uid()))                     as entitled
  from (select 1) as one
  left join public.scan_usage u
    on u.user_id = (select auth.uid())
   and u.usage_date = public.local_today((select auth.uid()));
$$;

revoke execute on function public.scan_usage_today from public, anon;
grant execute on function public.scan_usage_today to authenticated, service_role;
