-- Migration unit 1: schema_changes
-- Transaction mode: transactional
-- Boundary reason: default

SET check_function_bodies = false;

DROP FUNCTION
  public.send_group_message(p_group_id uuid, p_body text, p_request_id uuid, p_reply_to uuid, p_post_id uuid, p_workout_id uuid, p_activity_id uuid, p_recipe_id uuid, p_photo_path
  text);

CREATE FUNCTION private.avatar_free_items()
  RETURNS jsonb
  LANGUAGE sql
  IMMUTABLE
  SET search_path TO ''
  AS $function$
  select '{
    "guy": {
      "hair": ["bedhead", "side-part", "buzz", "curtain"],
      "face": ["freckles", "sunburn", "beauty-mark"],
      "top": ["tee", "batik", "hibiscus", "stripe"],
      "bottom": ["shorts", "denim", "track", "chinos"],
      "shoes": ["sneakers", "green", "yellow", "black"],
      "headwear": ["cap", "back-cap", "bucket"],
      "accessory": ["glasses", "square-glasses", "monocle"],
      "held": ["teh-tarik", "ice-bag", "bubble-tea"]
    },
    "girl": {
      "hair": ["chopstick-bun", "long", "bob", "braids"],
      "face": ["freckles", "sunburn", "beauty-mark"],
      "top": ["tee", "batik", "hibiscus", "stripe"],
      "bottom": ["shorts", "denim", "track", "chinos"],
      "shoes": ["sneakers", "green", "yellow", "black"],
      "headwear": ["cap", "back-cap", "bucket"],
      "accessory": ["glasses", "square-glasses", "cat-eye"],
      "held": ["teh-tarik", "ice-bag", "bubble-tea"]
    }
  }'::jsonb;
$function$;

GRANT ALL ON FUNCTION private.avatar_free_items() TO authenticated;

GRANT ALL ON FUNCTION private.avatar_free_items() TO service_role;

CREATE FUNCTION private.avatar_shown (
  p_user uuid
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select case
    when public.is_entitled(s.user_id) then s.avatar
    else (
      select jsonb_object_agg(e.key, e.value)
      from jsonb_each(s.avatar) e
      where e.key = 'base' or e.value = 'null'::jsonb
         or coalesce(
              private.avatar_free_items() -> (s.avatar ->> 'base') -> e.key, '[]'::jsonb
            ) @> jsonb_build_array(e.value)
    )
  end
  from public.user_settings s
  where s.user_id = p_user and s.avatar ->> 'base' in ('guy', 'girl');
$function$;

GRANT ALL ON FUNCTION private.avatar_shown(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.group_messages (
  p_group_id  uuid,
  p_before_at timestamp with time zone DEFAULT NULL::timestamp WITH time zone,
  p_before_id uuid                     DEFAULT NULL::uuid,
  p_limit     integer                  DEFAULT 50,
  p_events    boolean                  DEFAULT false,
  p_dislikes  boolean                  DEFAULT false
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
$function$;

CREATE FUNCTION public.send_group_message (
  p_group_id    uuid,
  p_body        text,
  p_request_id  uuid,
  p_reply_to    uuid    DEFAULT NULL::uuid,
  p_post_id     uuid    DEFAULT NULL::uuid,
  p_workout_id  uuid    DEFAULT NULL::uuid,
  p_activity_id uuid    DEFAULT NULL::uuid,
  p_recipe_id   uuid    DEFAULT NULL::uuid,
  p_photo_path  text    DEFAULT NULL::text,
  p_avatar      boolean DEFAULT false
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare v_user uuid := private.group_require_member(p_group_id); v_id uuid; v_body text := btrim(coalesce(p_body, ''));
  v_avatar jsonb;
begin
  if p_request_id is null then
    raise exception 'Request id required' using errcode = '22023';
  end if;
  select m.id into v_id from public.group_messages m where m.author_id = v_user and m.request_id = p_request_id;
  if v_id is not null then return v_id; end if;
  if num_nonnulls(p_post_id, p_workout_id, p_activity_id, p_recipe_id, p_photo_path,
       nullif(coalesce(p_avatar, false), false)) > 1 then
    raise exception 'Share one thing at a time' using errcode = '22023';
  end if;
  if coalesce(p_avatar, false) then
    v_avatar := private.avatar_shown(v_user);
    if v_avatar is null then
      raise exception 'Avatar unavailable' using errcode = '42501', hint = 'avatar_unsaved';
    end if;
    v_body := '👋';
  elsif p_photo_path is not null then
    -- The table's own check says the same; this one says it with a hint.
    if p_photo_path !~ ('^chats/' || v_user::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$') then
      raise exception 'Photo unavailable' using errcode = '42501', hint = 'photo_gone';
    end if;
    v_body := case when v_body = '' then '📷' else '📷 ' || v_body end;
  elsif p_post_id is not null then
    if not exists (select 1 from public.social_posts p where p.id = p_post_id and p.author_id = v_user
                     and p.kind = 'food' and p.review_status = 'approved' and not p.quarantined) then
      raise exception 'Food unavailable' using errcode = '42501', hint = 'food_gone';
    end if;
    if v_body = '' then v_body := coalesce(private.group_food_label(p_post_id), ''); end if;
  elsif p_workout_id is not null then
    if not exists (select 1 from public.workouts w where w.id = p_workout_id and w.user_id = v_user) then
      raise exception 'Workout unavailable' using errcode = '42501', hint = 'workout_gone';
    end if;
    if v_body = '' then v_body := coalesce(private.group_workout_label(private.group_workout(p_workout_id)), ''); end if;
  elsif p_activity_id is not null then
    if not exists (select 1 from public.activity_sessions a where a.id = p_activity_id and a.user_id = v_user) then
      raise exception 'Workout unavailable' using errcode = '42501', hint = 'workout_gone';
    end if;
    if v_body = '' then v_body := coalesce(private.group_workout_label(private.group_activity(p_activity_id)), ''); end if;
  elsif p_recipe_id is not null then
    -- Only one of the sender's own: sharing hands the group its share slug.
    if not exists (select 1 from public.recipes r where r.id = p_recipe_id and r.owner_id = v_user) then
      raise exception 'Food unavailable' using errcode = '42501', hint = 'recipe_gone';
    end if;
    if v_body = '' then v_body := coalesce(private.group_recipe_label(p_recipe_id), ''); end if;
  end if;
  if char_length(v_body) not between 1 and 500 then
    raise exception 'Messages are 1 to 500 characters' using errcode = '22023';
  end if;
  -- A message answered while it was deleted or hidden is sent on its own
  -- rather than refused: the sender's retry would carry the same reply and
  -- fail for ever. One from another group is dropped the same way.
  if p_reply_to is not null and not exists (
    select 1 from public.group_messages r where r.id = p_reply_to and r.group_id = p_group_id and not r.quarantined
      and r.event is null
  ) then
    p_reply_to := null;
  end if;
  if not private.social_claim(v_user, 'group_message', 120) then
    raise exception 'Try again later' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  insert into public.group_messages(group_id, author_id, body, request_id, reply_to_id, post_id, workout_id,
    activity_id, recipe_id, photo_path, avatar)
  values (p_group_id, v_user, v_body, p_request_id, p_reply_to, p_post_id, p_workout_id, p_activity_id, p_recipe_id,
    p_photo_path, v_avatar)
  returning id into v_id;
  update public.group_members m set chat_read_at = now()
  where m.group_id = p_group_id and m.user_id = v_user;
  return v_id;
end;
$function$;

GRANT ALL ON FUNCTION public.send_group_message(uuid, text, uuid, uuid, uuid, uuid, uuid, uuid, text, boolean) TO authenticated;

GRANT ALL ON FUNCTION public.send_group_message(uuid, text, uuid, uuid, uuid, uuid, uuid, uuid, text, boolean) TO service_role;

CREATE FUNCTION public.social_avatar (
  p_user_id uuid
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select private.avatar_shown(p.id)
  from public.profiles p
  where p.id = p_user_id
    and private.social_can_view_profile(p.id)
    and (
      p.id = (select auth.uid())
      or (p.social_joined_at is not null and (
        not p.is_private
        or exists (select 1 from public.social_follows f
          where f.follower_id = (select auth.uid()) and f.followed_id = p.id)
      ))
    );
$function$;

GRANT ALL ON FUNCTION public.social_avatar(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.social_avatar(uuid) TO service_role;

ALTER TABLE public.group_messages
  ADD COLUMN avatar jsonb;

ALTER TABLE public.group_messages
  ADD CONSTRAINT group_messages_avatar_alone
    CHECK (avatar IS NULL OR jsonb_typeof(avatar) = 'object'::text AND event IS NULL AND photo_path IS NULL AND num_nonnulls(post_id, workout_id, activity_id, recipe_id) = 0);

-- Written by hand: `db diff` does not carry function revokes (README: Traps).
revoke execute on function private.avatar_free_items() from public, anon;
revoke execute on function private.avatar_shown(uuid) from public, anon, authenticated;
revoke execute on function public.social_avatar(uuid) from public, anon;
revoke execute on function public.send_group_message(uuid, text, uuid, uuid, uuid, uuid, uuid, uuid, text, boolean)
  from public, anon;
