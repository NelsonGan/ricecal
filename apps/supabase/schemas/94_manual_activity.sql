-- ---------------------------------------------------------------------------
-- An activity typed in by hand, after the fact.
--
-- The budget hears movement from the health store, and that leaves out
-- everyone the store never saw: an Android phone whose tracker writes no
-- active energy, an iPhone with Health not connected, and the badminton game
-- played with the phone in the bag. So a person can add the activity later,
-- with its sport, start, length and the calories they say it burned.
--
-- It is a row of `activity_sessions` under the provider `manual` rather than a
-- table of its own, so Today's day list, the workout page, the group boards and
-- the reviews' session counts all show it as they show a recorded workout.
-- Nothing a sync does reaches it: every sync write, reconcile and dismissal is
-- scoped to the store's own provider.
--
-- Its calories extend the budget as the store's active energy does. They are
-- added to it wherever the budget is drawn (`day_marks`, `review_days`, and
-- Today on the phone), not written into `activity_days`, which each sync
-- rewrites from the store. Nothing guards against logging an hour the watch
-- also recorded: that is the person's word against the watch, and the form
-- says nothing about it because nearly everyone who uses it has no watch.
--
-- `provider::text = 'manual'` rather than a bare literal in these files: the
-- value arrives in the same migration, and a SQL-language body that names a
-- new enum value is refused until that migration commits.
-- ---------------------------------------------------------------------------

-- Add or edit one. The id is minted on the phone, so a save retried after a
-- lost reply lands on the same row. Invoker, so row security is what confines
-- it to the caller's own rows; the conflict clause also leaves a store's row
-- alone if an id ever matched one.
--
-- Refusals are class 22, about the data, as `save_workout`'s are.
create or replace function public.save_manual_activity(
  p_id         uuid,
  p_kind       text,
  p_started_at timestamptz,
  p_duration_s integer,
  p_kcal       integer,
  p_log_date   date
)
returns public.activity_sessions
language plpgsql
security invoker
set search_path = ''
as $$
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
$$;

comment on function public.save_manual_activity is
  'Adds or edits one activity the caller typed in by hand, with the calories '
  'they say it burned. Stored in activity_sessions under the provider manual; '
  'its calories extend the day''s budget as the store''s active energy does.';

revoke execute on function public.save_manual_activity from public, anon;
grant execute on function public.save_manual_activity to authenticated, service_role;
