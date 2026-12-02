-- Migration unit 1: schema_changes
-- Transaction mode: transactional
-- Boundary reason: default

SET check_function_bodies = false;

CREATE OR REPLACE FUNCTION public.free_daily_scans_for (
  p_user uuid
)
  RETURNS integer
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.free_daily_scans()
  RETURNS integer
  LANGUAGE sql
  IMMUTABLE
  PARALLEL SAFE
  SET search_path TO ''
  AS $function$
  select 2;
$function$;

CREATE OR REPLACE FUNCTION public.scan_experiment_arm (
  p_user uuid
)
  RETURNS text
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
$function$;

CREATE TABLE public.free_scan_overrides (
  user_id     uuid                     NOT NULL,
  daily_scans integer                  NOT NULL,
  reason      text,
  created_at  timestamp with time zone DEFAULT now() NOT NULL,
  updated_at  timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.free_scan_overrides
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.free_scan_overrides
  ADD CONSTRAINT free_scan_overrides_daily_scans_check CHECK (daily_scans >= 1);

ALTER TABLE public.free_scan_overrides
  ADD CONSTRAINT free_scan_overrides_pkey PRIMARY KEY (user_id);

ALTER TABLE public.free_scan_overrides
  ADD CONSTRAINT free_scan_overrides_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

GRANT ALL ON public.free_scan_overrides TO service_role;

CREATE TRIGGER free_scan_overrides_set_updated_at
  BEFORE UPDATE ON public.free_scan_overrides
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE POLICY "Server only" ON public.free_scan_overrides
  AS RESTRICTIVE
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- Hand-written: the diff emits the grants an object ends up with, not the
-- revokes that shaped them (README, "Things a diff cannot see"). The overrides
-- are the server's alone.
revoke all on public.free_scan_overrides from public, anon, authenticated;

-- Hand-written, as data has to be: the free-scan experiment ends when this
-- migration runs, on the database's own clock. Accounts made from now on join
-- no arm and get `free_daily_scans()`, which is two. The row stays: it is how
-- the `control` accounts keep three.
update public.scan_experiment_window
   set ends_at = now()
 where ends_at > now();
