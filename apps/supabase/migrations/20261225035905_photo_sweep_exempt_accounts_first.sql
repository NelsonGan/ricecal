-- Migration unit 1: schema_changes
-- Transaction mode: transactional
-- Boundary reason: default

SET check_function_bodies = false;

CREATE OR REPLACE FUNCTION public.expired_meal_photos (
  p_limit integer DEFAULT 500
)
  RETURNS TABLE (
    id         uuid,
    photo_path text,
    item_name  text
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  -- Who is exempt is settled first, once per subscription, and only their
  -- names are carried into the diary read. A Pro account's old photographs are
  -- kept, so they are met again on every run: joined to their subscriptions a
  -- photograph at a time, the sweep took a second an hour on production to
  -- find a dozen, and more with every paying user's history.
  --
  -- Two ways to be exempt, and everybody else is swept:
  --   entitled now, or
  --   inside the grace period: the paid period ended less than sixty days ago,
  --   or exactly sixty, or has not ended yet (a billing retry). A null end is
  --   not in it, so an account that never subscribed has nothing to wait for.
  with held as materialized (
    select s.user_id
      from public.subscriptions s
     where public.is_entitled(s.user_id)
        or s.current_period_end >= now() - pg_catalog.make_interval(
             days => public.lapsed_photo_grace_days()
           )
  ),
  aged as materialized (
    select f.id, f.user_id, f.photo_path, f.item_name, f.logged_at
      from public.food_logs f
     where f.photo_path is not null
       and f.logged_at < now() - pg_catalog.make_interval(
             days => public.free_photo_retention_days()
           )
       -- `user_id` is the primary key of `subscriptions`, so never null here.
       and f.user_id not in (select h.user_id from held h)
  )
  select f.id, f.photo_path, f.item_name
    from aged f
    left join public.subscriptions s on s.user_id = f.user_id
   -- The Worker deletes with bucket credentials. Apply the same key boundary
   -- as the photo signer before untrusted diary text can reach that credential:
   -- owned meals only, bounded, URL-safe and unable to walk out with `..`.
   where f.photo_path like 'meals/' || f.user_id::text || '/%'
     and pg_catalog.char_length(f.photo_path) <= 512
     and f.photo_path ~ '^[A-Za-z0-9/_.-]+$'
     and pg_catalog.strpos(f.photo_path, '..') = 0
     -- Logged AFTER the paid period ended. See the note above: without this,
     -- a lapsed subscription hands the sweep every photograph the account ever
     -- took, on the night it lapses.
     and f.logged_at > coalesce(s.current_period_end, '-infinity'::timestamptz)
   order by f.logged_at
   -- `least`/`greatest` are parser CONSTRUCTS rather than catalog functions, so
   -- they cannot be schema-qualified: `pg_catalog.greatest(...)` is a "function
   -- does not exist" error even though the bare form resolves fine under
   -- `search_path = ''`. They need no qualification for the reason the prefix
   -- exists elsewhere in this file — there is no schema they could be shadowed
   -- from.
   limit least(greatest(p_limit, 1), 1000);
$function$;