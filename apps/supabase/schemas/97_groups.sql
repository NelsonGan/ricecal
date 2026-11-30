-- ---------------------------------------------------------------------------
-- Group reads. Each answers one screen as jsonb, checks membership itself and
-- reads members' entries from food_log_details by owner and day. They are
-- definer functions because the diary's RLS is owner-only; what they hand back
-- is the board's narrow set of fields, never notes, servings history or goals.
-- ---------------------------------------------------------------------------

-- A group's size as an app from before twenty-member groups may read it in the
-- two lists where it decides whether Join is offered. That app takes ten as
-- full, so a group of ten to nineteen is reported as nine there and its Join
-- stays live; a full group keeps its real count. The true size travels beside
-- it as `member_total`, which the current app reads.
create or replace function private.group_size_for_join(p_count smallint)
returns integer language sql immutable set search_path = '' as $$
  select case when p_count between 10 and 19 then 9 else p_count end;
$$;

-- When a member last logged a food or a workout, which orders the board and the
-- settings list: whoever was active most recently comes first. It replaced each
-- member dragging their own order (`board_order`, still stored for older apps).
-- Backdated entries count from when they are timed, not when they were saved.
create or replace function private.group_last_active(p_user uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select greatest(
    (select f.logged_at from public.food_logs f
      where f.user_id = p_user and f.logged_at <= now()
      order by f.log_date desc, f.logged_at desc limit 1),
    (select w.started_at from public.workouts w
      where w.user_id = p_user and w.started_at <= now()
      order by w.started_at desc limit 1),
    (select a.started_at from public.activity_sessions a
      where a.user_id = p_user and a.started_at <= now()
      order by a.log_date desc, a.started_at desc limit 1)
  );
$$;

-- A member as the app draws one.
create or replace function private.group_person(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id,
    'name', coalesce(nullif(btrim(p.display_name), ''), p.handle),
    'handle', p.handle,
    'avatar_path', case when p.review_status = 'approved' and not p.quarantined then p.avatar_path end,
    -- Drawn as a gold ring round the face. Only for the caller and for people
    -- they share a group with: this builder also draws invitees, inviters and
    -- invite suggestions, and an invite by handle would otherwise tell anybody
    -- whether a stranger pays.
    'is_pro', (p.id = (select auth.uid()) or private.group_share((select auth.uid()), p.id))
      and public.is_entitled(p.id)
  ) from public.profiles p where p.id = p_user;
$$;

-- The groups the caller is in, newest join first, with who is in each and how
-- many of them have logged anything on their own today.
create or replace function public.my_groups()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := (select auth.uid());
begin
  if v_user is null then raise exception 'Sign in to continue' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', g.id, 'name', g.name, 'icon_name', g.icon_name, 'icon_path', g.icon_path,
      'is_public', g.is_public, 'is_leader', g.leader_id = v_user,
      'member_count', g.member_count,
      'logged_today', (
        select count(*) from public.group_members x
        join public.profiles p on p.id = x.user_id
        where x.group_id = g.id
          and (x.user_id = v_user or not private.social_pair_blocked(x.user_id))
          and exists (
          select 1 from public.food_logs f
          where f.user_id = x.user_id
            and f.log_date = (now() at time zone coalesce(p.timezone, 'Asia/Kuala_Lumpur'))::date)
      ),
      'members', (
        -- The caller first, then whoever joined first, and nobody blocked: the
        -- list is kept on the phone.
        select coalesce(jsonb_agg(private.group_person(x.user_id) order by x.mine desc, x.joined_at), '[]')
        from (
          select x.user_id, x.joined_at, x.user_id = v_user as mine from public.group_members x
          where x.group_id = g.id and (x.user_id = v_user or not private.social_pair_blocked(x.user_id))
          order by x.user_id = v_user desc, x.joined_at limit 5
        ) x
      )
    ) order by m.joined_at desc)
    from public.group_members m join public.groups g on g.id = m.group_id
    where m.user_id = v_user
  ), '[]'::jsonb);
end;
$$;

create or replace function public.my_group_invites()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := (select auth.uid());
begin
  if v_user is null then raise exception 'Sign in to continue' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'group_id', g.id, 'name', g.name, 'icon_name', g.icon_name,
      'member_count', private.group_size_for_join(g.member_count), 'member_total', g.member_count,
      'inviter', private.group_person(i.inviter_id)
    ) order by i.created_at desc)
    from public.group_invites i join public.groups g on g.id = i.group_id
    where i.invitee_id = v_user and not private.social_pair_blocked(i.inviter_id)
  ), '[]'::jsonb);
end;
$$;

create or replace function public.group_invite_count()
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.group_invites i
  where i.invitee_id = (select auth.uid()) and not private.social_pair_blocked(i.inviter_id);
$$;

-- Public groups the caller is not in, fullest first, so a new person lands
-- where there is company. Full groups are listed but cannot be joined. A name
-- the caller reported, or three people reported, is left out.
create or replace function public.public_groups(p_query text default null, p_limit integer default 20)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
begin
  if v_user is null then raise exception 'Sign in to continue' using errcode = '42501'; end if;
  if p_limit is null or p_limit not between 1 and 50 then
    raise exception 'Limit must be between 1 and 50' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'icon_name', r.icon_name,
      'member_count', private.group_size_for_join(r.member_count), 'member_total', r.member_count)
      order by r.member_count desc, r.created_at desc)
    from (
      select g.id, g.name, g.icon_name, g.member_count, g.created_at
      from public.groups g
      where g.is_public and not g.quarantined
        and (v_query is null or g.name ilike '%' || replace(replace(v_query, '%', ''), '_', '') || '%')
        and not exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = v_user)
        and not exists (select 1 from public.group_reports r where r.group_id = g.id and r.reporter_id = v_user)
      order by g.member_count desc, g.created_at desc
      limit p_limit
    ) r
  ), '[]'::jsonb);
end;
$$;

-- The board for one day, within the sixty days the pager reaches. Every
-- visible member's entries for that day in the column they belong to,
-- reactions counted among this group's members, what the caller may nudge,
-- and the day's first workout. Members blocked either way are left
-- out for the caller, food and all.
create or replace function public.group_board(p_group_id uuid, p_day date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := private.group_require_member(p_group_id);
  v_result jsonb;
begin
  if p_day is null or p_day not between public.local_today(v_user) - 60 and public.local_today(v_user) + 1 then
    raise exception 'Day unavailable' using errcode = '22023';
  end if;

  with members as materialized (
    select m.user_id, m.joined_at,
      now() at time zone coalesce(p.timezone, 'Asia/Kuala_Lumpur') as local_now,
      p.timezone,
      case when m.user_id = v_user then 0 else 1 end as rank,
      private.group_last_active(m.user_id) as last_active,
      b.at as breakfast_at, l.at as lunch_at, d.at as dinner_at
    from public.group_members m
    join public.profiles p on p.id = m.user_id
    left join public.meal_times b on b.user_id = m.user_id and b.meal = 'breakfast'
    left join public.meal_times l on l.user_id = m.user_id and l.meal = 'lunch'
    left join public.meal_times d on d.user_id = m.user_id and d.meal = 'dinner'
    where m.group_id = p_group_id
      and (m.user_id = v_user or not private.social_pair_blocked(m.user_id))
  ),
  entries as materialized (
    select fd.user_id, fd.id, fd.food_name, fd.kcal, fd.carbs_g, fd.protein_g, fd.fat_g,
      fd.photo_path, fd.icon_set, fd.icon_name, fd.logged_at, fd.serving_label,
      -- How much of the portion was eaten, plate share folded in, so the sheet
      -- can say "350 g" or "2 × plate" rather than the bare label "100 g".
      round(fd.quantity * fd.plate_quantity, 2) as eaten,
      private.group_entry_meal(fd.logged_at, fd.log_date, mb.timezone, f.board_meal,
        mb.breakfast_at, mb.lunch_at, mb.dinner_at) as meal
    from members mb
    join public.food_log_details fd on fd.user_id = mb.user_id and fd.log_date = p_day
    join public.food_logs f on f.id = fd.id
  ),
  reactions as materialized (
    select r.entry_id,
      count(*) filter (where r.value = 1) as likes,
      count(*) filter (where r.value = -1) as dislikes,
      max(r.value) filter (where r.user_id = v_user) as mine
    from public.group_reactions r
    join entries e on e.id = r.entry_id
    join members mb on mb.user_id = r.user_id
    group by r.entry_id
  ),
  nudges as materialized (
    select distinct on (n.target_id, n.meal) n.target_id, n.meal, n.nudger_id
    from public.group_nudges n
    where n.group_id = p_group_id and n.day = p_day and n.created_at > now() - interval '1 hour'
    order by n.target_id, n.meal, n.created_at desc
  )
  select jsonb_build_object(
    'group', (select jsonb_build_object('id', g.id, 'name', g.name, 'icon_name', g.icon_name,
        'icon_path', g.icon_path, 'is_public', g.is_public, 'leader_id', g.leader_id, 'member_count', g.member_count)
      from public.groups g where g.id = p_group_id),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'person', private.group_person(mb.user_id),
        'entries', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', e.id, 'meal', e.meal, 'name', e.food_name, 'kcal', e.kcal,
            'carbs_g', e.carbs_g, 'protein_g', e.protein_g, 'fat_g', e.fat_g,
            'photo_path', e.photo_path, 'icon_set', e.icon_set, 'icon_name', e.icon_name,
            'logged_at', e.logged_at, 'serving_label', e.serving_label, 'quantity', e.eaten,
            'likes', coalesce(r.likes, 0), 'dislikes', coalesce(r.dislikes, 0), 'mine', coalesce(r.mine, 0)
          ) order by e.logged_at, e.id)
          from entries e left join reactions r on r.entry_id = e.id
          where e.user_id = mb.user_id
        ), '[]'::jsonb),
        'nudges', coalesce((
          -- A nudge by someone blocked still holds the cooldown (nudgeable
          -- reads every one), but is not drawn with their face.
          select jsonb_object_agg(n.meal, jsonb_build_object('by', private.group_person(n.nudger_id)))
          from nudges n where n.target_id = mb.user_id and not private.social_pair_blocked(n.nudger_id)
        ), '{}'::jsonb),
        -- The same rule as nudge_group_member, read from what this query
        -- already holds instead of three lookups per member and meal.
        'nudgeable', case when mb.user_id = v_user then '[]'::jsonb else coalesce((
          select jsonb_agg(m.meal order by m.meal) from unnest(enum_range(null::public.group_meal)) m(meal)
          where private.group_meal_due(mb.local_now, p_day, m.meal,
              case m.meal when 'breakfast' then mb.breakfast_at when 'lunch' then mb.lunch_at else mb.dinner_at end)
            and not exists (select 1 from entries e where e.user_id = mb.user_id and e.meal = m.meal)
            and not exists (select 1 from nudges n where n.target_id = mb.user_id and n.meal = m.meal)
        ), '[]'::jsonb) end,
        'workout', (
          -- The day's workouts read once: the first draws the tile, and `all`
          -- lists every one for the tap that opens them (appended, so an older
          -- app reads the rest unchanged).
          select case when w.all_of is not null then
            (w.all_of -> 0) - 'started_at'
              || jsonb_build_object('count', jsonb_array_length(w.all_of),
                   'all', (select jsonb_agg(e - 'started_at') from jsonb_array_elements(w.all_of) e))
          end
          from (
            select jsonb_agg(jsonb_build_object('id', x.id, 'source', x.source, 'name', x.name,
                'kind', x.kind, 'duration_s', x.duration_s, 'started_at', x.started_at) order by x.started_at) as all_of
            from (
              select wo.id, 'workout'::text as source, wo.name, 'strength'::text as kind, wo.duration_s, wo.started_at
              from public.workouts wo where wo.user_id = mb.user_id and wo.log_date = p_day
              union all
              -- A workout saved to Apple Health comes back as a session; the
              -- in-app one already stands for it. Apple writes no label, so the
              -- name is null there and the app names the kind itself.
              select s.id, 'activity', nullif(btrim(s.kind_label), ''), s.kind, s.duration_s, s.started_at
              from public.activity_sessions s
              where s.user_id = mb.user_id and s.log_date = p_day
                and not exists (select 1 from public.workouts wo where wo.user_id = mb.user_id
                  and wo.health_workout_id = s.external_id)
            ) x
          ) w
        )
      ) order by mb.rank, mb.last_active desc nulls last, mb.joined_at, mb.user_id)
      from members mb
    ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

-- The board's chat bar: the unread count since the caller last read the
-- chat, which is what reading clears, and the latest message for the preview.
-- Read on its own, and again when the group's Realtime topic announces a
-- message, rather than with the board and its every member's day of food. The
-- count stops at 100, so a member who never opens the chat does not have every
-- message since they joined read on each poll. Both leave out what
-- group_messages leaves out.
create or replace function public.group_chat_summary(p_group_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := private.group_require_member(p_group_id); v_read_at timestamptz;
begin
  select m.chat_read_at into v_read_at from public.group_members m
  where m.group_id = p_group_id and m.user_id = v_user;
  return jsonb_build_object(
    'unread', (select count(*) from (
      select 1 from public.group_messages m
      where m.group_id = p_group_id and m.created_at > v_read_at
        and m.author_id <> v_user and not m.quarantined and m.event is null
        and not private.social_pair_blocked(m.author_id)
        and not exists (select 1 from public.group_message_reports r where r.message_id = m.id and r.reporter_id = v_user)
      limit 100) u),
    'last', (
      select jsonb_build_object('author', private.group_person(m.author_id),
        'body', private.group_message_body(m, v_user))
      from public.group_messages m
      where m.group_id = p_group_id and not m.quarantined and m.event is null
        and not private.social_pair_blocked(m.author_id)
        and not exists (select 1 from public.group_message_reports r where r.message_id = m.id and r.reporter_id = v_user)
      order by m.created_at desc limit 1
    )
  );
end;
$$;

-- A shared food as a chat card draws it: the post's meal read live, as the
-- board reads the diary, so a corrected portion shows in the thread too. The
-- photo is the diary's as it is now, as the board shows it, so one added after
-- the meal was logged (and posted without one) shows in the chat too. Only
-- group members read this, and the board already shows them that photo; the
-- feed post keeps only the photo it was published with, since strangers read
-- that. Null once the post is withdrawn or hidden; the message's body still
-- says what it was.
--
-- Two steps, as private.social_post_food does: joining the expanded diary view
-- to posts made Postgres scan every meal a busy author ever logged, once per
-- food message on the page.
create or replace function private.group_post_food(p_post_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_entry uuid; v_author uuid; v_food jsonb;
begin
  select p.source_entry_id, p.author_id into v_entry, v_author
  from public.social_posts p
  where p.id = p_post_id and p.kind = 'food' and p.review_status = 'approved' and not p.quarantined;
  if v_entry is null then return null; end if;
  select jsonb_build_object(
    'post_id', p_post_id, 'name', left(d.food_name, 160), 'icon_set', d.icon_set, 'icon_name', d.icon_name,
    'photo_path', d.photo_path,
    'serving_label', d.serving_label, 'quantity', round(d.quantity * d.plate_quantity, 2),
    'logged_at', d.logged_at,
    'kcal', d.kcal, 'carbs_g', d.carbs_g, 'protein_g', d.protein_g, 'fat_g', d.fat_g,
    -- The diary day and the catalogue row, so the owner's own card opens their
    -- entry on its day with the dish's other portions.
    'log_date', d.log_date, 'food_id', d.food_id)
  into v_food
  from public.food_log_details d
  where d.id = v_entry and d.user_id = v_author;
  return v_food;
end;
$$;

-- A shared food's likes and dislikes as this group's board counts them (its
-- members' votes, less anyone blocked either way), with the diary entry they
-- are cast on and the viewer's own vote, so the chat card takes the same
-- thumbs as the board.
create or replace function private.group_food_reactions(p_post_id uuid, p_group_id uuid, p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'entry_id', p.source_entry_id,
    'likes', count(*) filter (where r.value = 1),
    'dislikes', count(*) filter (where r.value = -1),
    'mine', coalesce(max(r.value) filter (where r.user_id = p_user), 0))
  from public.social_posts p
  left join public.group_reactions r on r.entry_id = p.source_entry_id
    and exists (select 1 from public.group_members m where m.group_id = p_group_id and m.user_id = r.user_id)
    and (r.user_id = p_user or not private.social_pair_blocked(r.user_id))
  where p.id = p_post_id and p.source_entry_id is not null
  group by p.source_entry_id;
$$;

-- One of a member's own foods (a recipe) shared into the chat, as its card
-- draws it: read live, so a corrected recipe shows corrected. The share slug
-- is what opens it, and lets a member keep a copy (save_shared_recipe_copy):
-- sharing into a group is sharing its link with the group.
create or replace function private.group_recipe(p_recipe_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'name', r.name, 'photo_path', r.photo_path, 'icon_set', r.icon_set,
    'icon_name', r.icon_name, 'servings', r.servings, 'share_slug', r.share_slug,
    'kcal', round(coalesce(t.kcal, 0) / greatest(r.servings, 1))::integer,
    'carbs_g', round(coalesce(t.carbs_g, 0) / greatest(r.servings, 1), 1),
    'protein_g', round(coalesce(t.protein_g, 0) / greatest(r.servings, 1), 1),
    'fat_g', round(coalesce(t.fat_g, 0) / greatest(r.servings, 1), 1))
  from public.recipes r
  left join lateral (
    select sum(i.kcal_per_unit * i.amount) as kcal, sum(i.carbs_g_per_unit * i.amount) as carbs_g,
      sum(i.protein_g_per_unit * i.amount) as protein_g, sum(i.fat_g_per_unit * i.amount) as fat_g
    from public.recipe_ingredients i where i.recipe_id = r.id
  ) t on true
  where r.id = p_recipe_id;
$$;

-- A workout shared into the chat as its card draws it, read live: a workout
-- from the app's logger with its exercises and sets, or (below) one a health
-- store recorded. The same shape for both, `source` saying which. Only what a
-- workout's card or its feed post shows, never its notes.
create or replace function private.group_workout(p_workout_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'source', 'workout', 'id', w.id, 'name', w.name, 'kind', 'strength',
    'started_at', w.started_at, 'duration_s', w.duration_s, 'kcal', w.kcal, 'distance_m', null,
    'sets', (select count(*) from public.workout_set_values v where v.workout_id = w.id),
    'exercises', (select count(*) from public.workout_exercises e where e.workout_id = w.id))
  from public.workouts w where w.id = p_workout_id;
$$;

create or replace function private.group_activity(p_activity_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'source', 'activity', 'id', a.id, 'name', nullif(btrim(a.kind_label), ''), 'kind', a.kind,
    'started_at', a.started_at, 'duration_s', a.duration_s, 'kcal', a.active_kcal,
    'distance_m', a.distance_m, 'sets', null, 'exercises', null)
  from public.activity_sessions a where a.id = p_activity_id;
$$;

-- What a workout message's body says: "Push day (45 min)", "Running (32 min)".
-- A kind with no name of its own reads as its slug made into words. Not
-- translated, as for food: one row is read by every member.
create or replace function private.group_workout_label(p_workout jsonb)
returns text language sql immutable set search_path = '' as $$
  select left(coalesce(p_workout ->> 'name',
      initcap(regexp_replace(replace(p_workout ->> 'kind', '_', ' '), '([a-z])([A-Z])', '\1 \2', 'g'))), 160)
    || ' (' || greatest(1, round((p_workout ->> 'duration_s')::numeric / 60))::text || ' min)'
  where p_workout is not null;
$$;

-- What a shared thing's message says, from its card: "Nasi lemak (640 kcal)",
-- "Push day (45 min)", "Ayam masak merah (520 kcal)" (a recipe per serving).
-- Not translated, since one row is read by every member in their own
-- language; a name and a number read in any of them. Null with no card.
create or replace function private.group_share_label(p_food jsonb, p_workout jsonb, p_recipe jsonb)
returns text language sql immutable set search_path = '' as $$
  select coalesce(
    left(p_food ->> 'name', 160) || ' (' || round((p_food ->> 'kcal')::numeric)::text || ' kcal)',
    private.group_workout_label(p_workout),
    left(p_recipe ->> 'name', 160) || ' (' || (p_recipe ->> 'kcal') || ' kcal)');
$$;

-- The body a food or a recipe message is written with.
create or replace function private.group_food_label(p_post_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select private.group_share_label(private.group_post_food(p_post_id), null, null);
$$;

create or replace function private.group_recipe_label(p_recipe_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select private.group_share_label(null, null, private.group_recipe(p_recipe_id));
$$;

-- What a message says now, given its cards as read now. A shared thing's body
-- is its label as it stood when it was shared, written once for a push and an
-- app from before cards, while its card reads the thing live: a portion
-- corrected after a meal went to the chat left a reply's quote, the chat bar
-- and the update push saying "593 kcal" beside a card saying 723. So the label
-- is worked out again from the card. The stored body stands when the thing is
-- gone, and when it does not end the way group_share_label ends one: the app
-- sends a share with no words, and words sent with one by hand are kept
-- unless they happen to end like a label.
create or replace function private.group_share_body(p_body text, p_food jsonb, p_workout jsonb,
  p_recipe jsonb)
returns text language sql immutable set search_path = '' as $$
  select case when p_body ~ ' \(\d+ (kcal|min)\)$'
    then coalesce(private.group_share_label(p_food, p_workout, p_recipe), p_body)
    else p_body end;
$$;

-- The cards a message carries, as `p_viewer` reads them: the food, the
-- workout or the recipe it shares, read once for both the card and what its
-- message says. A recipe the viewer reported is left out: its link would
-- answer nothing, and its message still says what it was rather than what it
-- was renamed to. Only ever called from the definer functions below.
create or replace function private.group_message_cards(p_post_id uuid, p_workout_id uuid,
  p_activity_id uuid, p_recipe_id uuid, p_viewer uuid)
returns table (food jsonb, workout jsonb, recipe jsonb)
language sql stable set search_path = '' as $$
  select
    case when p_post_id is not null then private.group_post_food(p_post_id) end,
    case when p_workout_id is not null then private.group_workout(p_workout_id)
         when p_activity_id is not null then private.group_activity(p_activity_id) end,
    case when p_recipe_id is not null and not exists (
        select 1 from public.recipe_reports x where x.recipe_id = p_recipe_id and x.reporter_id = p_viewer)
      then private.group_recipe(p_recipe_id) end;
$$;

-- What one stored message says now to `p_viewer`: the message a reply quotes,
-- the chat bar's last message, an update push.
create or replace function private.group_message_body(m public.group_messages, p_viewer uuid)
returns text language sql stable security definer set search_path = '' as $$
  select private.group_share_body(m.body, c.food, c.workout, c.recipe)
  from private.group_message_cards(m.post_id, m.workout_id, m.activity_id, m.recipe_id, p_viewer) c;
$$;

-- One workout of a fellow member's, as its detail page draws it: from the
-- board's tile or a workout card in the chat. A definer function, as the
-- board is, since workouts are owner-only. The owner must be in this group
-- with the caller and not blocked either way, and the workout within the
-- board's sixty days or shared into this group's chat. Never its notes or an
-- exercise's notes, which are the owner's own. Nor its records: scoring them
-- reads the owner's whole history, which this read does not need to show.
--
-- A logger workout comes back as the rows the app's own workout page reads
-- (`summary`, `exercises`, `sets`, `heart`); a health store's as its session row.
create or replace function public.group_workout_detail(p_group_id uuid, p_source text, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := private.group_require_member(p_group_id); v_owner uuid; v_day date; v_shared boolean;
begin
  if p_source = 'workout' then
    select w.user_id, w.log_date into v_owner, v_day from public.workouts w where w.id = p_id;
    v_shared := exists (select 1 from public.group_messages m
      where m.group_id = p_group_id and m.workout_id = p_id and not m.quarantined);
  elsif p_source = 'activity' then
    select a.user_id, a.log_date into v_owner, v_day from public.activity_sessions a where a.id = p_id;
    v_shared := exists (select 1 from public.group_messages m
      where m.group_id = p_group_id and m.activity_id = p_id and not m.quarantined);
  else
    raise exception 'Unknown workout source' using errcode = '22023';
  end if;
  if v_owner is null or not private.group_is_member(p_group_id, v_owner)
     or (v_owner <> v_user and private.social_pair_blocked(v_owner))
     or not (v_shared or v_day >= public.local_today(v_user) - 60) then
    raise exception 'Workout unavailable' using errcode = '42501', hint = 'workout_gone';
  end if;
  if p_source = 'activity' then
    -- What the Activity page draws, field by field, so a column added to the
    -- table later is not handed to the group with it. Never the store's own ids.
    return (select jsonb_build_object('owner', private.group_person(v_owner), 'session', jsonb_build_object(
        'id', a.id, 'user_id', a.user_id, 'provider', a.provider, 'external_id', '', 'source_name', null,
        'log_date', a.log_date, 'kind', a.kind, 'kind_label', a.kind_label,
        'started_at', a.started_at, 'ended_at', a.ended_at, 'duration_s', a.duration_s,
        'active_kcal', a.active_kcal, 'distance_m', a.distance_m, 'avg_hr', a.avg_hr, 'max_hr', a.max_hr,
        'elevation_m', a.elevation_m, 'hr_zones', a.hr_zones,
        'created_at', a.created_at, 'updated_at', a.updated_at))
            from public.activity_sessions a where a.id = p_id);
  end if;
  return jsonb_build_object(
    'owner', private.group_person(v_owner),
    'summary', (
      select jsonb_build_object('id', w.id, 'user_id', w.user_id, 'name', w.name, 'notes', null,
        'started_at', w.started_at, 'ended_at', w.ended_at, 'duration_s', w.duration_s,
        'log_date', w.log_date, 'routine_id', null, 'kcal', w.kcal, 'health_workout_id', null,
        'set_count', (select count(*) from public.workout_set_values v where v.workout_id = w.id),
        'volume_kg', coalesce((select sum(v.volume_kg) from public.workout_set_values v where v.workout_id = w.id), 0),
        'exercises', '[]'::jsonb)
      from public.workouts w where w.id = p_id),
    'exercises', coalesce((
      select jsonb_agg(to_jsonb(e) - 'notes' || jsonb_build_object('notes', null) order by e.position)
      from public.workout_exercises e where e.workout_id = p_id), '[]'::jsonb),
    'sets', coalesce((
      select jsonb_agg(to_jsonb(v) order by v.exercise_position, v.position)
      from public.workout_set_values v where v.workout_id = p_id), '[]'::jsonb),
    'heart', (select jsonb_build_object('workout_id', h.workout_id, 'started_at', h.started_at,
        'interval_s', h.interval_s, 'bpm', h.bpm, 'avg_bpm', h.avg_bpm, 'max_bpm', h.max_bpm,
        'min_bpm', h.min_bpm, 'active_kcal', h.active_kcal)
      from public.workout_heart_rates h where h.workout_id = p_id)
  );
end;
$$;

-- One food of a fellow member's, as a page draws it: a tap on its card in the
-- chat. The card has the name, calories and macros; this adds what the owner's
-- own entry page shows of the meal itself, the portion eaten, the other
-- nutrients and every part on the plate. The same reach as the board and as
-- group_workout_detail: the owner is in this group with the caller, neither
-- has blocked the other, and the entry is on a day the board reaches or a
-- post of it was shared into this group's chat. Never its note, place or scan,
-- which are the owner's own.
create or replace function public.group_entry_detail(p_group_id uuid, p_entry_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := private.group_require_member(p_group_id); v_owner uuid; v_day date; v_shared boolean;
begin
  select f.user_id, f.log_date into v_owner, v_day from public.food_logs f where f.id = p_entry_id;
  v_shared := exists (select 1 from public.group_messages m
    join public.social_posts p on p.id = m.post_id
    where m.group_id = p_group_id and p.source_entry_id = p_entry_id and not m.quarantined
      and p.review_status = 'approved' and not p.quarantined);
  if v_owner is null or not private.group_is_member(p_group_id, v_owner)
     or (v_owner <> v_user and private.social_pair_blocked(v_owner))
     or not (v_shared or v_day between public.local_today(v_user) - 60 and public.local_today(v_user) + 1) then
    raise exception 'Food unavailable' using errcode = '42501', hint = 'food_gone';
  end if;
  return (select jsonb_build_object(
    'owner', private.group_person(v_owner),
    'entry', jsonb_build_object(
      'id', d.id, 'name', left(d.food_name, 160), 'brand', d.food_brand,
      'photo_path', d.photo_path, 'icon_set', d.icon_set, 'icon_name', d.icon_name,
      'logged_at', d.logged_at, 'log_date', d.log_date,
      'serving_label', d.serving_label, 'quantity', d.quantity, 'plate_quantity', d.plate_quantity,
      'grams', d.grams,
      'kcal', d.kcal, 'carbs_g', d.carbs_g, 'protein_g', d.protein_g, 'fat_g', d.fat_g,
      'fibre_g', d.fibre_g, 'sugar_g', d.sugar_g, 'sodium_mg', d.sodium_mg),
    'parts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', i.name, 'quantity', i.quantity, 'serving_label', i.serving_label,
        'kcal', i.kcal, 'carbs_g', i.carbs_g, 'protein_g', i.protein_g, 'fat_g', i.fat_g,
        'grams', i.grams, 'position', i.position, 'display_unit', i.display_unit
      ) order by i.position, i.id)
      from public.food_log_ingredient_details i where i.food_log_id = d.id), '[]'::jsonb))
    from public.food_log_details d where d.id = p_entry_id and d.user_id = v_owner);
end;
$$;

-- The group's one thread, a page at a time: the latest `p_limit` messages, or
-- those before the (`p_before_at`, `p_before_id`) cursor when scrolling up,
-- read newest first and returned oldest first as the screen draws them.
--
-- Each message carries what an app from before replies, food and reactions
-- reads (id, author, body, created_at, mine) and, beside it, the message it
-- answers, the food or workout it shares and its reactions. The answered message is left
-- out under the same rules as the thread (deleted, hidden, blocked, reported),
-- and so are reactions by anyone blocked either way.
create or replace function public.group_messages(p_group_id uuid, p_before_at timestamptz default null,
  p_before_id uuid default null, p_limit integer default 50, p_events boolean default false,
  p_dislikes boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := private.group_require_member(p_group_id);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', m.id, 'author', private.group_person(m.author_id),
      'body', private.group_share_body(m.body, c.food, c.workout, c.recipe),
      'created_at', m.created_at, 'mine', m.author_id = v_user,
      'reply_to', (
        select jsonb_build_object('id', r.id, 'author', private.group_person(r.author_id),
          'body', private.group_message_body(r, v_user),
          'is_food', r.post_id is not null, 'is_workout', num_nonnulls(r.workout_id, r.activity_id) > 0,
          'is_recipe', r.recipe_id is not null, 'is_photo', r.photo_path is not null,
          'is_avatar', r.avatar is not null)
        from public.group_messages r
        where r.id = m.reply_to_id and not r.quarantined
          and not private.social_pair_blocked(r.author_id)
          and not exists (select 1 from public.group_message_reports x where x.message_id = r.id and x.reporter_id = v_user)
      ),
      -- The food's own fields, then its thumbs (appended, so an older app reads
      -- the card unchanged). A withdrawn post stays null either way.
      'food', case when m.post_id is not null then c.food
        || coalesce(private.group_food_reactions(m.post_id, p_group_id, v_user), '{}'::jsonb) end,
      'workout', c.workout,
      -- Not one the viewer reported (private.group_message_cards).
      'recipe', c.recipe,
      -- An attached photo, signed through social_photo_claims for whoever may
      -- read this message (private.group_chat_photo_claims).
      'photo', case when m.photo_path is not null then jsonb_build_object('path', m.photo_path) end,
      -- The author's avatar as it was sent, already as other people are shown it.
      'avatar', m.avatar,
      -- Only asked for by an app that draws them (`p_events`), so only ever
      -- present for one. A like or a dislike names the food and whose it is,
      -- read live, with the photo or drawing the board shows for it so the
      -- line can show it too.
      'event', case when m.event is not null then jsonb_build_object('kind', m.event,
        'food', case when m.event in ('liked', 'disliked') then (
          select jsonb_build_object('entry_id', f.id, 'name', left(coalesce(f.display_label, f.item_name), 160),
            'owner', private.group_person(f.user_id),
            'photo_path', d.photo_path, 'icon_set', d.icon_set, 'icon_name', d.icon_name)
          from public.food_logs f
          join public.food_log_details d on d.id = f.id
          where f.id = m.entry_id) end) end,
      'reactions', coalesce((
        select jsonb_agg(jsonb_build_object('emoji', x.emoji, 'count', x.total) order by x.total desc, x.first_at)
        from (
          select a.emoji, count(*) as total, min(a.created_at) as first_at
          from public.group_message_reactions a
          where a.message_id = m.id and (a.user_id = v_user or not private.social_pair_blocked(a.user_id))
          group by a.emoji
        ) x
      ), '[]'::jsonb),
      'my_reaction', (select a.emoji from public.group_message_reactions a
        where a.message_id = m.id and a.user_id = v_user)
    ) order by m.created_at, m.id)
    from (
      select * from public.group_messages m
      where m.group_id = p_group_id and not m.quarantined
        and (m.event is null or (p_events
          -- An app from before dislike lines reads any event that is not a
          -- join as a like, so it is only sent one when it asks.
          and (m.event <> 'disliked' or coalesce(p_dislikes, false))
          -- A vote on the food of someone the viewer blocked, or who blocked
          -- them, is about that person, and is left out as their messages are.
          and (m.event not in ('liked', 'disliked') or not exists (
            select 1 from public.food_logs f
            where f.id = m.entry_id and f.user_id <> v_user and private.social_pair_blocked(f.user_id)))))
        -- Constants on the right, so the index walks straight to the cursor.
        and (m.created_at, m.id) < (coalesce(p_before_at, 'infinity'),
          coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'))
        and not private.social_pair_blocked(m.author_id)
        and not exists (select 1 from public.group_message_reports r where r.message_id = m.id and r.reporter_id = v_user)
      order by m.created_at desc, m.id desc limit greatest(1, least(coalesce(p_limit, 50), 100))
    ) m
    -- Each shared thing read once, for its card and for the body it says now.
    cross join lateral private.group_message_cards(m.post_id, m.workout_id, m.activity_id,
      m.recipe_id, v_user) c
  ), '[]'::jsonb);
end;
$$;

-- Who reacted to one message, and with what, for the sheet a tap on its
-- reactions opens (as WhatsApp's does): the viewer first, then the newest.
-- Under the same rules as the counts: the message must be one the viewer can
-- read, and anyone blocked either way is left out.
create or replace function public.group_message_reactors(p_message_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := (select auth.uid()); v_group uuid; v_author uuid;
begin
  select m.group_id, m.author_id into v_group, v_author from public.group_messages m
  where m.id = p_message_id and not m.quarantined and m.event is null;
  if v_group is null or v_user is null or not private.group_is_member(v_group, v_user)
     or (v_author <> v_user and private.social_pair_blocked(v_author))
     or exists (select 1 from public.group_message_reports r where r.message_id = p_message_id and r.reporter_id = v_user) then
    raise exception 'Message unavailable' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('emoji', a.emoji, 'person', private.group_person(a.user_id),
        'mine', a.user_id = v_user)
      order by a.user_id <> v_user, a.created_at desc)
    from public.group_message_reactions a
    where a.message_id = p_message_id and (a.user_id = v_user or not private.social_pair_blocked(a.user_id))
  ), '[]'::jsonb);
end;
$$;

-- A few people to invite with one tap: whoever the caller follows or is
-- followed by, people who follow each other first, then the most recent
-- follow. Leaves out members, anyone already invited, anyone blocked either
-- way and anyone hidden by moderation. Only the follow graph the caller can
-- already see on their own profile, so it reveals nothing new.
create or replace function public.group_invite_suggestions(p_group_id uuid, p_limit integer default 5)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := private.group_require_member(p_group_id);
begin
  if p_limit is null or p_limit not between 1 and 20 then
    raise exception 'Limit must be between 1 and 20' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(private.group_person(c.other) order by c.mutual desc, c.latest desc, c.other)
    from (
      select e.other, count(*) > 1 as mutual, max(e.created_at) as latest
      from (
        select f.followed_id as other, f.created_at from public.social_follows f where f.follower_id = v_user
        union all
        select f.follower_id, f.created_at from public.social_follows f where f.followed_id = v_user
      ) e
      join public.profiles p on p.id = e.other and not p.quarantined and p.handle is not null
      where not exists (select 1 from public.group_members m where m.group_id = p_group_id and m.user_id = e.other)
        and not exists (select 1 from public.group_invites i where i.group_id = p_group_id and i.invitee_id = e.other)
        and not private.social_pair_blocked(e.other)
      group by e.other
      order by count(*) > 1 desc, max(e.created_at) desc, e.other
      limit p_limit
    ) c
  ), '[]'::jsonb);
end;
$$;

-- Settings: members in the caller's board order, the invites the caller sent
-- by handle (one sent to an address would name who owns it, so those are not
-- listed), and the caller's own switches.
create or replace function public.group_details(p_group_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := private.group_require_member(p_group_id); v_member public.group_members;
begin
  select * into v_member from public.group_members m where m.group_id = p_group_id and m.user_id = v_user;
  return (
    select jsonb_build_object(
      'id', g.id, 'name', g.name, 'icon_name', g.icon_name, 'icon_path', g.icon_path,
      'is_public', g.is_public, 'leader_id', g.leader_id, 'notify', v_member.notify,
      'notify_updates', v_member.notify_updates, 'share_updates', v_member.share_updates,
      'members', (
        select jsonb_agg(private.group_person(m.user_id) order by
          m.user_id <> v_user, private.group_last_active(m.user_id) desc nulls last, m.joined_at, m.user_id)
        from public.group_members m
        where m.group_id = p_group_id and (m.user_id = v_user or not private.social_pair_blocked(m.user_id))
      ),
      'invites', coalesce((
        select jsonb_agg(private.group_person(i.invitee_id) order by i.created_at desc)
        from public.group_invites i
        where i.group_id = p_group_id and i.inviter_id = v_user and not i.by_email
      ), '[]'::jsonb)
    )
    from public.groups g where g.id = p_group_id
  );
end;
$$;

-- Meal photos a group member may see: entries of anyone the caller shares a
-- group with (and has not blocked either way), within the board's sixty days.
-- The owner comes from the key, so the lookup is by owner and photo through
-- the diary's own index rather than a scan for the key; `ownsKey` in the
-- photos function checks the same prefix again. Read by social_photo_claims.
create or replace function private.group_photo_claims(p_keys text[])
returns table (owner_id uuid, photo_path text)
language sql stable security definer set search_path = '' as $$
  with keys as materialized (
    select distinct k.key, split_part(k.key, '/', 2)::uuid as owner
    from unnest(p_keys) k(key)
    where k.key ~ '^meals/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
  )
  select k.owner, k.key
  from keys k
  where k.owner <> (select auth.uid())
    and private.group_share((select auth.uid()), k.owner)
    and (exists (
      select 1 from public.food_logs f
      where f.user_id = k.owner and f.photo_path = k.key
        and f.log_date >= public.local_today((select auth.uid())) - 60
    ) or exists (
      -- A food shared into the chat of a group the two are both in stays
      -- visible there however old the meal is.
      -- Only while the post itself is still published: moderation that hides
      -- a post takes its photo out of the chat as well.
      select 1 from public.social_posts p
      join public.group_messages gm on gm.post_id = p.id and not gm.quarantined
      join public.group_members mm on mm.group_id = gm.group_id and mm.user_id = (select auth.uid())
      where p.author_id = k.owner and p.photo_path = k.key
        and p.review_status = 'approved' and not p.quarantined
    ) or exists (
      -- The card shows the diary's photo as it is now (private.group_post_food),
      -- which for a photo added after posting is not the post's own.
      select 1 from public.food_logs f
      join public.social_posts p on p.source_entry_id = f.id
        and p.review_status = 'approved' and not p.quarantined
      join public.group_messages gm on gm.post_id = p.id and not gm.quarantined
      join public.group_members mm on mm.group_id = gm.group_id and mm.user_id = (select auth.uid())
      where f.user_id = k.owner and f.photo_path = k.key
    ));
$$;
-- A photo attached to a chat message, for whoever may read that message: a
-- member of its group, the author always, anyone else unless either has
-- blocked the other or they reported the message, and never once it is
-- hidden. A deleted message takes its photo with it at once, as the sweep
-- (the jobs Worker's chat-photos job) takes the bytes later. Nobody reviews
-- these, so, as with a group's icon, only people who chose to be in the group
-- with the author see them. The ETag is the one recorded once its bytes could
-- no longer change, or null while the photos function still HEADs it.
create or replace function private.group_chat_photo_claims(p_keys text[])
returns table (owner_id uuid, photo_path text, photo_etag text)
language sql stable security definer set search_path = '' as $$
  select distinct on (m.photo_path) m.author_id, m.photo_path, m.photo_etag
  from public.group_messages m
  join public.group_members mm on mm.group_id = m.group_id and mm.user_id = (select auth.uid())
  where m.photo_path = any (p_keys) and not m.quarantined
    and (m.author_id = (select auth.uid()) or (
      not private.social_pair_blocked(m.author_id)
      and not exists (select 1 from public.group_message_reports r
                      where r.message_id = m.id and r.reporter_id = (select auth.uid()))))
  order by m.photo_path, m.photo_etag nulls last;
$$;
revoke execute on function private.group_chat_photo_claims from public, anon;
grant execute on function private.group_chat_photo_claims to authenticated, service_role;

-- Which of these `chats/` keys a message still names, for the sweep that
-- deletes every other object under that prefix. Any message at all, hidden
-- or not: a quarantined photo is evidence a report may still need.
create or replace function public.group_chat_photos_in_use(p_keys text[])
returns setof text language sql stable security definer set search_path = '' as $$
  select distinct m.photo_path from public.group_messages m where m.photo_path = any (p_keys);
$$;
revoke execute on function public.group_chat_photos_in_use from public, anon, authenticated;
grant execute on function public.group_chat_photos_in_use to service_role;

-- The photo claims look a member's photo up by owner and key; most entries
-- have no photo, so only those that do are indexed.
create index if not exists food_logs_user_photo_idx on public.food_logs(user_id, photo_path)
  where photo_path is not null;
-- A group's uploaded picture, for its members only. Nobody reviews it, so it
-- is shown only to people who chose to be in the group with whoever uploaded
-- it, as their meal photos are. An invite, which a leader can send to a
-- stranger by handle, and the public list both draw the drawing instead. The
-- owner is whoever uploaded it, read from the key as `ownsKey` does.
create or replace function private.group_icon_claims(p_keys text[])
returns table (owner_id uuid, photo_path text)
language sql stable security definer set search_path = '' as $$
  select distinct split_part(g.icon_path, '/', 2)::uuid, g.icon_path
  from public.groups g
  where g.icon_path = any (p_keys)
    and exists (select 1 from public.group_members m
                where m.group_id = g.id and m.user_id = (select auth.uid()));
$$;
create index if not exists groups_icon_path_idx on public.groups(icon_path) where icon_path is not null;
revoke execute on function private.group_icon_claims from public, anon;
grant execute on function private.group_icon_claims to authenticated, service_role;

revoke execute on function private.group_size_for_join from public, anon;
grant execute on function private.group_size_for_join to authenticated, service_role;
revoke execute on function private.group_post_food, private.group_food_label, private.group_workout,
  private.group_activity, private.group_workout_label, private.group_food_reactions,
  private.group_recipe, private.group_recipe_label, private.group_share_label,
  private.group_share_body, private.group_message_cards, private.group_message_body
  from public, anon, authenticated;
revoke execute on function private.group_photo_claims, private.group_person from public, anon;
-- Only the board and settings read it, both as definer.
revoke execute on function private.group_last_active from public, anon, authenticated;
grant execute on function private.group_photo_claims, private.group_person to authenticated, service_role;

revoke execute on function public.my_groups, public.my_group_invites, public.group_invite_count,
  public.public_groups, public.group_board, public.group_messages, public.group_chat_summary,
  public.group_details, public.group_invite_suggestions, public.group_workout_detail,
  public.group_entry_detail, public.group_message_reactors from public, anon;
grant execute on function public.my_groups, public.my_group_invites, public.group_invite_count,
  public.public_groups, public.group_board, public.group_messages, public.group_chat_summary,
  public.group_details, public.group_invite_suggestions, public.group_workout_detail,
  public.group_entry_detail, public.group_message_reactors to authenticated, service_role;
