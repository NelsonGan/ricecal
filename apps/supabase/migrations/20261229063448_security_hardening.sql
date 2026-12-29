-- Migration unit 1: schema_changes
-- Transaction mode: transactional
-- Boundary reason: default

SET check_function_bodies = false;

DROP POLICY "social comments: visible post and identity" ON public.social_comments;

DROP POLICY "social follows: visible endpoints" ON public.social_follows;

DROP POLICY "social likes: visible post and identity" ON public.social_likes;

DROP POLICY "social posts: approved audience or own" ON public.social_posts;

CREATE OR REPLACE FUNCTION private.social_auto_post_food()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_private boolean;
  v_entry public.food_logs;
  v_totals record;
begin
  -- Lock the profile before the rate row, as manual sharing does. An account
  -- that has not joined the feed and has no name cannot join it
  -- (social_profiles_name_present), and joining here would fail the meal.
  -- `handle_new_user` names every new account; some older ones have none.
  select p.is_private into v_private
  from public.profiles p
  where p.id = new.user_id and p.auto_post_foods and not p.quarantined
    and (p.social_joined_at is not null or btrim(p.display_name) <> '')
  for update;
  if not found then return null; end if;
  select * into v_entry from public.food_logs f where f.id = new.id;
  if not found then return null; end if;
  -- Only today's and yesterday's meals: a day filled in after the fact is not
  -- news, and it would top everyone's feed as if just eaten. Workouts have the
  -- same rule (save_workout).
  if v_entry.log_date < public.local_today(new.user_id) - 1 then return null; end if;
  if exists (select 1 from public.social_posts p where p.source_entry_id = new.id) then
    return null;
  end if;
  -- Apply the same posting budget as Share without failing the diary write.
  if not private.social_claim(new.user_id, 'post', 30) then return null; end if;
  update public.profiles set social_joined_at = coalesce(social_joined_at, now()),
    review_status = 'approved', review_reason = null
  where id = new.user_id and (social_joined_at is null or review_status = 'pending');

  select d.kcal, d.carbs_g, d.protein_g, d.fat_g into v_totals
  from public.food_log_details d where d.id = new.id;
  if not found then return null; end if;

  insert into public.social_posts (
    author_id, source_entry_id, food_name, icon_set, icon_name, photo_path,
    kcal, carbs_g, protein_g, fat_g, caption, audience, review_status, published_at
  ) values (
    new.user_id, new.id, left(coalesce(v_entry.display_label, v_entry.item_name), 160),
    coalesce(v_entry.icon_set, v_entry.item_icon_set), coalesce(v_entry.icon_name, v_entry.item_icon_name),
    case when v_entry.photo_path like 'meals/' || new.user_id::text || '/%' then v_entry.photo_path end,
    v_totals.kcal, v_totals.carbs_g, v_totals.protein_g, v_totals.fat_g,
    '', case when v_private then 'followers'::public.social_audience
             else 'public'::public.social_audience end,
    'approved', now()
  ) on conflict (source_entry_id) do nothing;
  return null;
end;
$function$;

CREATE FUNCTION public.claim_photo_upload (
  p_user uuid
)
  RETURNS boolean
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select private.social_claim(p_user, 'photo_upload', 120);
$function$;

GRANT ALL ON FUNCTION public.claim_photo_upload(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.handle_new_user()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  -- Trimmed first, of any white space, so a blank name is no name.
  v_name text := coalesce(
    nullif(regexp_replace(new.raw_user_meta_data ->> 'full_name', '^\s+|\s+$', '', 'g'), ''),
    nullif(regexp_replace(new.raw_user_meta_data ->> 'name', '^\s+|\s+$', '', 'g'), ''));
  v_handle text;
begin
  -- Whatever the identity provider told us: Google gives a name every time,
  -- Apple gives one to the app rather than here, and email gives none. Without
  -- one, both the name and the handle are a random `user.…`. Nothing public is
  -- made from the address: a handle that holds any part of it publishes it.
  --
  -- A name rather than an empty one because no screen asks for it before the
  -- first post, comment or follow, and each of those needs a visible name
  -- (`social_profiles_name_present`). Edit profile changes both.
  if v_name is null then
    loop
      v_handle := 'user.' || left(replace(gen_random_uuid()::text, '-', ''), 12);
      perform pg_advisory_xact_lock(hashtextextended('profile.handle:' || v_handle, 0));
      exit when not exists (select 1 from public.profiles p where p.handle = v_handle);
    end loop;
    v_name := v_handle;
  end if;

  -- Cut to what the column holds: a provider's name has no limit, and a refused
  -- row takes the sign-up with it.
  insert into public.profiles (id, display_name, handle)
  values (new.id, btrim(left(v_name, 60)), v_handle)
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  -- Sensible Malaysian defaults, reminders off. A notification the user never
  -- asked for on the day they sign up is how an app gets its permission
  -- revoked; the reminders screen turns them on.
  insert into public.meal_times (user_id, meal, at, reminder_enabled)
  values
    (new.id, 'breakfast', time '08:00', false),
    (new.id, 'lunch',     time '13:00', false),
    (new.id, 'dinner',    time '19:30', false),
    (new.id, 'snack',     time '16:00', false)
  on conflict (user_id, meal) do nothing;

  -- No `daily_goals` row. It cannot be computed before onboarding has
  -- collected a body, and a placeholder budget is worse than none: the Today
  -- screen would render a ring against a number nobody chose.
  return new;
end;
$function$;

CREATE FUNCTION public.recipes_rotate_share_slug()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  new.share_slug := pg_catalog.replace(
    pg_catalog.gen_random_uuid()::text, '-', ''
  );
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.social_connections (
  p_user_id   uuid,
  p_direction text                     DEFAULT 'followers'::text,
  p_before_at timestamp with time zone DEFAULT NULL::timestamp WITH time zone,
  p_before_id uuid                     DEFAULT NULL::uuid,
  p_limit     integer                  DEFAULT 20
)
  RETURNS TABLE (
    user_id               uuid,
    handle                text,
    display_name          text,
    bio                   text,
    avatar_path           text,
    review_status         public.recipe_review,
    review_reason         text,
    revision              integer,
    quarantined           boolean,
    follower_count        bigint,
    following_count       bigint,
    post_count            bigint,
    is_following          boolean,
    is_followed_by        boolean,
    created_at            timestamp with time zone,
    connection_created_at timestamp with time zone
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  perform private.social_validate_page(p_before_at, p_before_id, p_limit);
  if p_direction not in ('followers', 'following') or p_direction is null then raise exception 'Invalid connections' using errcode = '22023'; end if;
  if not private.social_can_view_profile(p_user_id) then return; end if;
  return query
    with edges as materialized (
      (select f.follower_id as other_id, f.created_at from public.social_follows f
      where p_direction = 'followers' and f.followed_id = p_user_id
        and private.social_can_view_profile(f.follower_id)
        and (p_before_at is null or (f.created_at, f.follower_id) < (p_before_at, p_before_id))
      order by f.created_at desc, f.follower_id desc limit p_limit + 1)
      union all
      (select f.followed_id as other_id, f.created_at from public.social_follows f
      where p_direction = 'following' and f.follower_id = p_user_id
        and private.social_can_view_profile(f.followed_id)
        and (p_before_at is null or (f.created_at, f.followed_id) < (p_before_at, p_before_id))
      order by f.created_at desc, f.followed_id desc limit p_limit + 1)
    ), page as materialized (
      select e.* from edges e order by e.created_at desc, e.other_id desc limit p_limit + 1
    )
    -- Named rather than `d.*`: the view grows at its end, and this function's
    -- columns are fixed by an older app.
    select d.user_id, d.handle, d.display_name, d.bio, d.avatar_path,
      d.review_status, d.review_reason, d.revision, d.quarantined,
      d.follower_count, d.following_count, d.post_count,
      d.is_following, d.is_followed_by, d.created_at, p.created_at
    from page p join public.social_profile_details d on d.user_id = p.other_id
    order by p.created_at desc, p.other_id desc;
end;
$function$;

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
  SECURITY DEFINER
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
      where sp.photo_path = k.key and sp.review_status = 'approved' and not sp.quarantined
        and private.social_can_view_post(sp.id) limit 1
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

ALTER FUNCTION public.social_profile(uuid) SECURITY DEFINER;

ALTER FUNCTION public.social_search_profiles(text, text, integer) SECURITY DEFINER;

ALTER FUNCTION public.social_suggestions(integer) SECURITY DEFINER;

CREATE TRIGGER recipes_rotate_share_slug
  BEFORE UPDATE OF is_public ON public.recipes
  FOR EACH ROW
  WHEN (old.is_public AND NOT new.is_public)
  EXECUTE FUNCTION public.recipes_rotate_share_slug();

CREATE POLICY "social comments: own" ON public.social_comments
  FOR SELECT
  TO authenticated
  USING (((author_id = ( SELECT auth.uid() AS uid)) AND private.social_can_view_comment(id)));

CREATE POLICY "social follows: own edges" ON public.social_follows
  FOR SELECT
  TO authenticated
  USING
    ((((( SELECT auth.uid() AS uid) = follower_id) OR (( SELECT auth.uid() AS uid) = followed_id)) AND private.social_can_view_profile(follower_id) AND
    private.social_can_view_profile(followed_id)));

CREATE POLICY "social likes: own" ON public.social_likes
  FOR SELECT
  TO authenticated
  USING (((user_id = ( SELECT auth.uid() AS uid)) AND private.social_can_view_post(post_id)));

CREATE POLICY "social posts: own" ON public.social_posts
  FOR SELECT
  TO authenticated
  USING ((author_id = ( SELECT auth.uid() AS uid)));

CREATE OR REPLACE VIEW public.social_comment_details WITH (security_invoker=true) AS SELECT c.id,
    c.post_id,
    c.author_id,
    a.handle,
    a.display_name,
    a.avatar_path,
    c.body,
    c.review_status,
    c.review_reason,
    c.revision,
    c.quarantined,
    c.created_at
   FROM (public.social_comments c
     JOIN private.social_profiles a ON ((a.user_id = c.author_id)));

CREATE OR REPLACE FUNCTION public.social_comments (
  p_post_id   uuid,
  p_before_at timestamp with time zone DEFAULT NULL::timestamp WITH time zone,
  p_before_id uuid                     DEFAULT NULL::uuid,
  p_limit     integer                  DEFAULT 20
)
  RETURNS SETOF public.social_comment_details
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  perform private.social_validate_page(p_before_at, p_before_id, p_limit);
  return query select d.* from public.social_comment_details d where d.post_id = p_post_id
    and private.social_can_view_comment(d.id)
    and (p_before_at is null or (d.created_at, d.id) < (p_before_at, p_before_id))
    order by d.created_at desc, d.id desc limit p_limit + 1;
end;
$function$;

CREATE OR REPLACE VIEW public.social_notification_details WITH (security_invoker=true) AS SELECT n.id,
    n.kind,
    n.actor_id,
    a.handle AS actor_handle,
    a.display_name AS actor_display_name,
    a.avatar_path AS actor_avatar_path,
    n.post_id,
    n.comment_id,
    n.created_at,
    n.read_at
   FROM (public.social_notifications n
     JOIN private.social_profiles a ON ((a.user_id = n.actor_id)));

CREATE OR REPLACE VIEW public.social_post_details WITH (security_invoker=true) AS SELECT p.id,
    p.author_id,
    a.handle,
    a.display_name,
    a.avatar_path,
    food.food_name,
    food.icon_set,
    food.icon_name,
    food.photo_path,
    food.kcal,
    food.carbs_g,
    food.protein_g,
    food.fat_g,
    p.caption,
    p.audience,
    p.review_status,
    p.review_reason,
    p.revision,
    p.quarantined,
    p.created_at,
    p.published_at,
    private.social_count(p.id, 'likes'::public.social_counter_metric) AS like_count,
    private.social_count(p.id, 'comments'::public.social_counter_metric) AS comment_count,
    COALESCE(( SELECT true
           FROM public.social_likes l
          WHERE ((l.post_id = p.id) AND (l.user_id = ( SELECT auth.uid() AS uid)))
         LIMIT 1), false) AS is_liked,
    COALESCE(( SELECT true
           FROM public.social_follows f
          WHERE ((f.follower_id = ( SELECT auth.uid() AS uid)) AND (f.followed_id = p.author_id))
         LIMIT 1), false) AS is_following,
    p.kind,
    workout.workout_name,
    workout.workout_started_at,
    workout.workout_duration_s,
    workout.workout_sets,
    workout.workout_volume_kg,
    workout.workout_exercises,
    p.workout_records,
    private.social_is_pro(p.author_id) AS author_is_pro
   FROM (((public.social_posts p
     JOIN private.social_profiles a ON ((a.user_id = p.author_id)))
     LEFT JOIN LATERAL private.social_post_food(p.id) food(food_name, icon_set, icon_name, photo_path, kcal, carbs_g, protein_g, fat_g) ON (true))
     LEFT JOIN LATERAL private.social_post_workout(p.id) workout(workout_name, workout_started_at, workout_duration_s, workout_sets, workout_volume_kg, workout_exercises) ON (true))
  WHERE ((food.food_name IS NOT NULL) OR (workout.workout_name IS NOT NULL));

ALTER FUNCTION public.social_feed(text, timestamp WITH time zone, uuid, integer, public.social_post_kind[]) SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.social_post (
  p_id    uuid,
  p_kinds public.social_post_kind[] DEFAULT '{food}'::public.social_post_kind[]
)
  RETURNS SETOF public.social_post_details
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select * from public.social_post_details where id = p_id and kind = any(p_kinds)
    and private.social_can_view_post(p_id);
$function$;

ALTER FUNCTION public.social_profile_posts(uuid, timestamp WITH time zone, uuid, integer, public.social_post_kind[]) SECURITY DEFINER;

REVOKE SELECT ON public.social_profile_details FROM authenticated;

REVOKE SELECT ON public.social_profiles FROM authenticated;

-- db diff does not emit the revokes that remove CREATE FUNCTION's PUBLIC grant.
REVOKE EXECUTE ON FUNCTION public.claim_photo_upload(uuid) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.recipes_rotate_share_slug() FROM public, anon, authenticated;
