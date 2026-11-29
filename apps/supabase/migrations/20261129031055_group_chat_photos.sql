-- Migration unit 1: schema_changes
-- Transaction mode: transactional
-- Boundary reason: default

SET check_function_bodies = false;

DROP FUNCTION public.send_group_message(p_group_id uuid, p_body text, p_request_id uuid, p_reply_to uuid, p_post_id uuid, p_workout_id uuid, p_activity_id uuid, p_recipe_id uuid);

CREATE FUNCTION private.group_chat_photo_claims (
  p_keys text[]
)
  RETURNS TABLE (
    owner_id   uuid,
    photo_path text,
    photo_etag text
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select distinct on (m.photo_path) m.author_id, m.photo_path, m.photo_etag
  from public.group_messages m
  join public.group_members mm on mm.group_id = m.group_id and mm.user_id = (select auth.uid())
  where m.photo_path = any (p_keys) and not m.quarantined
    and (m.author_id = (select auth.uid()) or (
      not private.social_pair_blocked(m.author_id)
      and not exists (select 1 from public.group_message_reports r
                      where r.message_id = m.id and r.reporter_id = (select auth.uid()))))
  order by m.photo_path, m.photo_etag nulls last;
$function$;

GRANT ALL ON FUNCTION private.group_chat_photo_claims(text[]) TO authenticated;

GRANT ALL ON FUNCTION private.group_chat_photo_claims(text[]) TO service_role;

CREATE FUNCTION private.group_mentions (
  p_body   text,
  p_handle text
)
  RETURNS boolean
  LANGUAGE sql
  IMMUTABLE
  SET search_path TO ''
  AS $function$
  select p_handle is not null and p_body ~* (
    '(^|[^a-z0-9_.@])@' || replace(p_handle, '.', '\.') || '($|[^a-z0-9_.]|\.($|[^a-z0-9_]))');
$function$;

CREATE FUNCTION public.group_chat_photos_in_use (
  p_keys text[]
)
  RETURNS SETOF text
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select distinct m.photo_path from public.group_messages m where m.photo_path = any (p_keys);
$function$;

GRANT ALL ON FUNCTION public.group_chat_photos_in_use(text[]) TO service_role;

CREATE OR REPLACE FUNCTION public.group_message_push_targets (
  p_caller uuid,
  p_id     uuid
)
  RETURNS TABLE (
    token      text,
    language   text,
    actor_name text,
    group_name text,
    group_id   uuid,
    body       text
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare v_group uuid; v_body text; v_sent_at timestamptz;
begin
  update public.group_messages m set pushed_at = now()
  where m.id = p_id and m.author_id = p_caller and m.pushed_at is null and not m.quarantined
    and not m.automatic and m.event is null and m.created_at > now() - interval '10 minutes'
  returning m.group_id, m.body, m.created_at into v_group, v_body, v_sent_at;
  if v_group is null then return; end if;
  return query
    select t.token, coalesce(s.language, 'en'), coalesce(nullif(btrim(a.display_name), ''), a.handle),
      g.name, g.id, v_body
    from public.group_members m
    join public.push_tokens t on t.user_id = m.user_id
    join public.groups g on g.id = m.group_id
    join public.profiles a on a.id = p_caller
    join public.profiles r on r.id = m.user_id
    left join public.user_settings s on s.user_id = m.user_id
    -- A member who muted the chat still hears a message that mentions them,
    -- as in any messenger.
    where m.group_id = v_group and m.user_id <> p_caller
      and (m.notify or private.group_mentions(v_body, r.handle) or private.group_mentions(v_body, 'all'))
      and m.chat_read_at < v_sent_at
      and not exists (
        select 1 from public.blocked_authors x
        where (x.user_id = p_caller and x.author_id = m.user_id)
           or (x.user_id = m.user_id and x.author_id = p_caller)
      );
end;
$function$;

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
          'is_recipe', r.recipe_id is not null, 'is_photo', r.photo_path is not null)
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

CREATE OR REPLACE FUNCTION public.record_social_photo_etags (
  p_etags jsonb
)
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare v_posts integer; v_avatars integer; v_chats integer;
begin
  if p_etags is null or jsonb_typeof(p_etags) <> 'object' then
    raise exception 'An object of photo key to ETag is required' using errcode = '22023';
  end if;
  with tags as (
    select key, value from jsonb_each_text(p_etags)
     where char_length(value) <= 128 and value ~ '^"[a-zA-Z0-9-]+"$'
  )
  update public.social_posts p set photo_etag = t.value
    from tags t
   where p.photo_path = t.key and p.photo_etag is null
     and p.created_at < now() - interval '10 minutes'
     -- What `social_posts_photo_idx` is limited to, which are also the only
     -- posts `social_photo_claims` hands the signer. Without it each call read
     -- the whole table.
     and p.review_status = 'approved' and not p.quarantined;
  get diagnostics v_posts = row_count;
  with tags as (
    select key, value from jsonb_each_text(p_etags)
     where char_length(value) <= 128 and value ~ '^"[a-zA-Z0-9-]+"$'
  )
  update public.profiles p set photo_etag = t.value
    from tags t
   where p.photo_etag is null
     and p.updated_at < now() - interval '10 minutes'
     -- Spelled as `social_profiles_avatar_idx` is, for the same reason: it is
     -- the only avatar `social_photo_claims` admits, and the index cannot serve
     -- a plain `avatar_path = key`.
     and case when p.avatar_path like 'avatars/' || p.id::text || '/%' then p.avatar_path end = t.key
     and p.review_status = 'approved' and not p.quarantined;
  get diagnostics v_avatars = row_count;
  -- A chat photo is named by its message, which is written after its upload
  -- URL was minted, so the same ten minutes hold.
  with tags as (
    select key, value from jsonb_each_text(p_etags)
     where char_length(value) <= 128 and value ~ '^"[a-zA-Z0-9-]+"$'
  )
  update public.group_messages m set photo_etag = t.value
    from tags t
   where m.photo_path = t.key and m.photo_etag is null
     and m.created_at < now() - interval '10 minutes';
  get diagnostics v_chats = row_count;
  return v_posts + v_avatars + v_chats;
end;
$function$;

CREATE FUNCTION public.send_group_message (
  p_group_id    uuid,
  p_body        text,
  p_request_id  uuid,
  p_reply_to    uuid DEFAULT NULL::uuid,
  p_post_id     uuid DEFAULT NULL::uuid,
  p_workout_id  uuid DEFAULT NULL::uuid,
  p_activity_id uuid DEFAULT NULL::uuid,
  p_recipe_id   uuid DEFAULT NULL::uuid,
  p_photo_path  text DEFAULT NULL::text
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare v_user uuid := private.group_require_member(p_group_id); v_id uuid; v_body text := btrim(coalesce(p_body, ''));
begin
  if p_request_id is null then
    raise exception 'Request id required' using errcode = '22023';
  end if;
  select m.id into v_id from public.group_messages m where m.author_id = v_user and m.request_id = p_request_id;
  if v_id is not null then return v_id; end if;
  if num_nonnulls(p_post_id, p_workout_id, p_activity_id, p_recipe_id, p_photo_path) > 1 then
    raise exception 'Share one thing at a time' using errcode = '22023';
  end if;
  if p_photo_path is not null then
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
    activity_id, recipe_id, photo_path)
  values (p_group_id, v_user, v_body, p_request_id, p_reply_to, p_post_id, p_workout_id, p_activity_id, p_recipe_id,
    p_photo_path)
  returning id into v_id;
  update public.group_members m set chat_read_at = now()
  where m.group_id = p_group_id and m.user_id = v_user;
  return v_id;
end;
$function$;

GRANT ALL ON FUNCTION public.send_group_message(uuid, text, uuid, uuid, uuid, uuid, uuid, uuid, text) TO authenticated;

GRANT ALL ON FUNCTION public.send_group_message(uuid, text, uuid, uuid, uuid, uuid, uuid, uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.social_photo_claims (
  p_keys text[]
)
  RETURNS TABLE (
    owner_id   uuid,
    photo_path text,
    photo_etag text,
    kind       text
  )
  LANGUAGE plpgsql
  STABLE
  SET search_path TO ''
  AS $function$
begin
  if p_keys is null or cardinality(p_keys) not between 1 and 100 or array_position(p_keys, null) is not null then
    raise exception 'Between 1 and 100 photo keys are required' using errcode = '22023';
  end if;
  return query
    with keys as materialized (select distinct unnest(p_keys) as key)
    select p.author_id, p.photo_path, p.photo_etag, 'meal'::text from keys k cross join lateral (
      select sp.author_id, sp.photo_path, sp.photo_etag from public.social_posts sp
      where sp.photo_path = k.key and sp.review_status = 'approved' and not sp.quarantined limit 1
    ) p
    union all
    select p.user_id, p.avatar_path, p.photo_etag, 'avatar'::text from keys k cross join lateral (
      select sp.user_id, sp.avatar_path, sp.photo_etag from public.social_profiles sp
      where sp.avatar_path = k.key and sp.review_status = 'approved' and not sp.quarantined limit 1
    ) p
    union all
    -- Diary photos of people the caller shares a group with (97_groups.sql).
    select c.owner_id, c.photo_path, null::text, 'meal'::text
    from private.group_photo_claims(p_keys) c
    union all
    -- Pictures uploaded as a group's icon, for its members only.
    select c.owner_id, c.photo_path, null::text, 'avatar'::text
    from private.group_icon_claims(p_keys) c
    union all
    -- Photos attached to group chat messages, for whoever may read the message.
    select c.owner_id, c.photo_path, c.photo_etag, 'chat'::text
    from private.group_chat_photo_claims(p_keys) c;
end;
$function$;

ALTER TABLE public.group_messages
  ADD COLUMN photo_path text;

ALTER TABLE public.group_messages
  ADD CONSTRAINT group_messages_photo_alone CHECK (photo_path IS NULL OR event IS NULL AND num_nonnulls(post_id, workout_id, activity_id, recipe_id) = 0);

ALTER TABLE public.group_messages
  ADD CONSTRAINT group_messages_photo_key
    CHECK (photo_path IS NULL OR photo_path ~ (('^chats/'::text || author_id::text) || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'::text));

ALTER TABLE public.group_messages
  ADD COLUMN photo_etag text;

CREATE INDEX group_messages_photo_idx ON public.group_messages (photo_path)
  WHERE photo_path IS NOT NULL;
-- Restated by hand: `db diff` does not carry function grants and revokes.
revoke execute on function public.send_group_message(uuid, text, uuid, uuid, uuid, uuid, uuid, uuid, text)
  from public, anon;
grant execute on function public.send_group_message(uuid, text, uuid, uuid, uuid, uuid, uuid, uuid, text)
  to authenticated, service_role;
revoke execute on function private.group_chat_photo_claims(text[]) from public, anon;
grant execute on function private.group_chat_photo_claims(text[]) to authenticated, service_role;
revoke execute on function public.group_chat_photos_in_use(text[]) from public, anon, authenticated;
grant execute on function public.group_chat_photos_in_use(text[]) to service_role;
revoke execute on function private.group_mentions(text, text) from public, anon, authenticated;
