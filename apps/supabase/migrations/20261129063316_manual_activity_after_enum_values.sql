-- Migration unit 2: after_enum_values
-- Transaction mode: transactional
-- Boundary reason: enum_value_visibility

SET check_function_bodies = false;

CREATE OR REPLACE FUNCTION public.activity_days_range (
  p_range   text,
  p_user_id uuid DEFAULT auth.uid()
)
  RETURNS TABLE (
    at                date,
    bucket            date,
    has_data          boolean,
    active_kcal       integer,
    resting_kcal      integer,
    steps             integer,
    distance_m        integer,
    exercise_minutes  integer,
    stand_hours       smallint,
    move_goal_kcal    integer,
    exercise_goal_min integer,
    stand_goal_hr     smallint,
    step_goal         integer,
    sessions          integer,
    session_kcal      integer,
    session_seconds   integer,
    eaten_kcal        integer,
    goal_kcal         integer
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  with bounds as (
    select
      private.range_start(p_range, public.local_today(p_user_id)) as from_date,
      public.local_today(p_user_id) as to_date
  ),
  calendar as (
    select
      series::date as at,
      case p_range
        when '1y'  then date_trunc('month', series)::date
        when '30d' then greatest(b.from_date, b.to_date - ((b.to_date - series::date) / 7) * 7 - 6)
        else series::date
      end as in_bucket
    from bounds b
    cross join generate_series(b.from_date, b.to_date, interval '1 day') as series
  ),
  -- The step goal is a single current preference rather than an effective-dated
  -- one, unlike the calorie budget. Read once here so the join below is a
  -- constant and not a lookup per day.
  prefs as (
    select coalesce(
      (select s.step_goal from public.user_settings s where s.user_id = p_user_id),
      8000
    ) as step_goal
  )
  select
    c.at,
    c.in_bucket,
    (a.user_id is not null),
    -- An activity typed in by hand counts as moving, the way the store's own
    -- energy does (see `94_manual_activity.sql`). It is in `session_kcal` too,
    -- so walking, the remainder, stays the store's.
    coalesce(a.active_kcal, 0) + coalesce(w.manual_kcal, 0),
    a.resting_kcal,
    coalesce(a.steps, 0),
    a.distance_m,
    a.exercise_minutes,
    a.stand_hours,
    a.move_goal_kcal,
    a.exercise_goal_min,
    a.stand_goal_hr,
    p.step_goal,
    coalesce(w.sessions, 0),
    coalesce(w.session_kcal, 0),
    coalesce(w.session_seconds, 0),
    n.kcal,
    g.kcal
  from calendar c
  cross join prefs p
  left join public.activity_days  a on a.user_id = p_user_id and a.log_date = c.at
  -- Bounded from the arguments so the view sums the range, not the whole diary
  -- (see `trend_days`).
  left join public.daily_nutrition n on n.user_id = p_user_id and n.log_date = c.at
    and n.log_date between private.range_start(p_range, public.local_today(p_user_id))
                       and public.local_today(p_user_id)
  left join lateral (
    select
      count(*)::integer                as sessions,
      sum(s.active_kcal)::integer      as session_kcal,
      sum(s.duration_s)::integer       as session_seconds,
      sum(s.active_kcal) filter (where s.provider::text = 'manual')::integer as manual_kcal
    from public.activity_sessions s
    where s.user_id = p_user_id and s.log_date = c.at
  ) w on true
  left join lateral (
    select gg.kcal
    from public.daily_goals gg
    where gg.user_id = p_user_id and gg.effective_from <= c.at
    order by gg.effective_from desc
    limit 1
  ) g on true;
$function$;

CREATE OR REPLACE FUNCTION public.day_marks (
  p_from    date,
  p_to      date,
  p_user_id uuid DEFAULT auth.uid()
)
  RETURNS TABLE (
    at          date,
    entry_count integer,
    kcal        integer,
    goal_kcal   integer,
    active_kcal integer
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  with calendar as (
    select series::date as at
    from generate_series(p_from, p_to, interval '1 day') as series
  )
  select
    c.at,
    -- Zero, not null. "Was anything logged" is the question the hollow dot
    -- answers, and one spelling of it here beats each caller coalescing.
    coalesce(n.entry_count, 0),
    n.kcal,
    g.kcal,
    -- Null on a day with neither, as before; an activity typed in by hand
    -- extends the budget as the store's energy does (`94_manual_activity.sql`).
    case when a.active_kcal is null and m.kcal is null then null
         else coalesce(a.active_kcal, 0) + coalesce(m.kcal, 0) end
  from calendar c
  -- The range is repeated beside the join because it is the only half Postgres
  -- can push into the view. `n.log_date = c.at` is a join condition, so without
  -- it every call summed the user's whole diary to keep seven days of it: 49,000
  -- buffers and 15 ms for three years of history, 400 buffers and 1 ms with it.
  left join public.daily_nutrition n on n.user_id = p_user_id and n.log_date = c.at
    and n.log_date between p_from and p_to
  left join public.activity_days   a on a.user_id = p_user_id and a.log_date = c.at
  left join lateral (
    select sum(s.active_kcal)::integer as kcal
    from public.activity_sessions s
    where s.user_id = p_user_id and s.log_date = c.at and s.provider::text = 'manual'
  ) m on true
  left join lateral (
    select gg.kcal
    from public.daily_goals gg
    where gg.user_id = p_user_id and gg.effective_from <= c.at
    order by gg.effective_from desc
    limit 1
  ) g on true;
$function$;

CREATE OR REPLACE FUNCTION public.delete_activity_session (
  p_id uuid
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_user uuid := auth.uid();
  v_row public.activity_sessions;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  delete from public.activity_sessions a
  where a.id = p_id and a.user_id = v_user
  returning * into v_row;
  if not found then
    return false;
  end if;

  -- One typed in by hand has no store to come back from.
  if v_row.provider::text = 'manual' then
    return true;
  end if;

  insert into public.activity_session_dismissals (user_id, provider, external_id, kind, started_at, source_name)
  values (v_user, v_row.provider, v_row.external_id, v_row.kind, v_row.started_at, v_row.source_name)
  on conflict (user_id, provider, external_id) do nothing;

  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.review_days (
  p_from    date,
  p_to      date,
  p_user_id uuid DEFAULT auth.uid()
)
  RETURNS TABLE (
    at               date,
    kcal             integer,
    carbs_g          numeric,
    protein_g        numeric,
    fat_g            numeric,
    entry_count      integer,
    water_ml         integer,
    goal_kcal        integer,
    goal_water       integer,
    weight_kg        numeric,
    has_activity     boolean,
    active_kcal      integer,
    resting_kcal     integer,
    steps            integer,
    distance_m       integer,
    exercise_minutes integer,
    step_goal        integer,
    sessions         integer,
    session_kcal     integer,
    session_seconds  integer
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  with calendar as (
    select series::date as at
    from generate_series(p_from, p_to, interval '1 day') as series
  ),
  -- One current preference rather than an effective-dated one, so it is read
  -- once and joined as a constant. Same treatment as `activity_days_range`.
  prefs as (
    select coalesce(
      (select s.step_goal from public.user_settings s where s.user_id = p_user_id),
      8000
    ) as step_goal
  )
  select
    c.at,
    n.kcal,
    n.carbs_g,
    n.protein_g,
    n.fat_g,
    coalesce(n.entry_count, 0),
    coalesce(l.water_ml, 0)::integer,
    g.kcal,
    g.water_ml::integer,
    w.weight_kg,
    (a.user_id is not null),
    -- With what was typed in by hand, as on Today; it is in `session_kcal`
    -- too, so the walking remainder stays the store's.
    coalesce(a.active_kcal, 0) + coalesce(s.manual_kcal, 0),
    a.resting_kcal,
    coalesce(a.steps, 0),
    a.distance_m,
    a.exercise_minutes,
    p.step_goal,
    coalesce(s.sessions, 0),
    coalesce(s.session_kcal, 0),
    coalesce(s.session_seconds, 0)
  from calendar c
  cross join prefs p
  -- The range again beside the join, so the view sums this window and not the
  -- whole diary (see `day_marks`).
  left join public.daily_nutrition n on n.user_id = p_user_id and n.log_date    = c.at
    and n.log_date between p_from and p_to
  left join public.daily_logs      l on l.user_id = p_user_id and l.log_date    = c.at
  left join public.weight_logs     w on w.user_id = p_user_id and w.measured_on = c.at
  left join public.activity_days   a on a.user_id = p_user_id and a.log_date    = c.at
  left join lateral (
    select
      count(*)::integer           as sessions,
      sum(v.active_kcal)::integer as session_kcal,
      sum(v.duration_s)::integer  as session_seconds,
      sum(v.active_kcal) filter (where v.provider::text = 'manual')::integer as manual_kcal
    from public.activity_sessions v
    where v.user_id = p_user_id and v.log_date = c.at
  ) s on true
  left join lateral (
    select gg.kcal, gg.water_ml
    from public.daily_goals gg
    where gg.user_id = p_user_id and gg.effective_from <= c.at
    order by gg.effective_from desc
    limit 1
  ) g on true;
$function$;

CREATE FUNCTION public.save_manual_activity (
  p_id         uuid,
  p_kind       text,
  p_started_at timestamp with time zone,
  p_duration_s integer,
  p_kcal       integer,
  p_log_date   date
)
  RETURNS public.activity_sessions
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare
  v_user uuid := (select auth.uid());
  v_row public.activity_sessions;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_id is null or p_started_at is null or p_log_date is null then
    raise exception 'Expected an activity' using errcode = '22023';
  end if;
  if p_kind is null or char_length(p_kind) not between 1 and 60 then
    raise exception 'Expected a kind of activity' using errcode = '22023';
  end if;
  if p_duration_s is null or p_duration_s not between 60 and 86400 then
    raise exception 'An activity lasts a minute to a day' using errcode = '22023';
  end if;
  if p_kcal is null or p_kcal not between 0 and 10000 then
    raise exception 'Calories out of range' using errcode = '22023';
  end if;
  -- After the fact: it has to have started. A few minutes' grace for a phone
  -- clock running ahead.
  if p_started_at > now() + interval '5 minutes' then
    raise exception 'An activity cannot start in the future' using errcode = '22023';
  end if;
  -- The local day it started, sent by the phone as for a meal; a day either
  -- side of UTC covers every timezone.
  if p_log_date not between (p_started_at at time zone 'UTC')::date - 1
                        and (p_started_at at time zone 'UTC')::date + 1 then
    raise exception 'The day does not match the start' using errcode = '22023';
  end if;

  insert into public.activity_sessions as a (
    id, user_id, provider, external_id, log_date, kind,
    started_at, ended_at, duration_s, active_kcal
  ) values (
    p_id, v_user, 'manual', p_id::text, p_log_date, p_kind,
    p_started_at, p_started_at + make_interval(secs => p_duration_s), p_duration_s, p_kcal
  )
  on conflict (id) do update set
    log_date    = excluded.log_date,
    kind        = excluded.kind,
    started_at  = excluded.started_at,
    ended_at    = excluded.ended_at,
    duration_s  = excluded.duration_s,
    active_kcal = excluded.active_kcal
  where a.user_id = v_user and a.provider::text = 'manual'
  returning * into v_row;

  if not found then
    raise exception 'Activity unavailable' using errcode = '42501';
  end if;
  return v_row;
end;
$function$;

COMMENT ON FUNCTION public.save_manual_activity(uuid,text,timestamp with time zone,integer,integer,date) IS 'Adds or edits one activity the caller typed in by hand, with the calories they say it burned. Stored in activity_sessions under the provider manual; its calories extend the day''s budget as the store''s active energy does.';

GRANT ALL ON FUNCTION public.save_manual_activity(uuid, text, timestamp WITH time zone, integer, integer, date) TO authenticated;

GRANT ALL ON FUNCTION public.save_manual_activity(uuid, text, timestamp WITH time zone, integer, integer, date) TO service_role;

-- The diff does not carry revokes.
revoke execute on function public.save_manual_activity(uuid, text, timestamptz, integer, integer, date) from public, anon;
