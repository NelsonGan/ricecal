-- Migration unit 1: schema_changes
-- Transaction mode: transactional
-- Boundary reason: default

SET check_function_bodies = false;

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

CREATE FUNCTION public.social_avatar (
  p_user_id uuid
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
      -- Free: the base and the free pieces, nothing else. A slot dropped here
      -- draws its default in the app, which is always a free piece.
      select jsonb_object_agg(e.key, e.value)
      from jsonb_each(s.avatar) e
      where e.key = 'base' or e.value = 'null'::jsonb
         or coalesce(
              private.avatar_free_items() -> (s.avatar ->> 'base') -> e.key, '[]'::jsonb
            ) @> jsonb_build_array(e.value)
    )
  end
  from public.user_settings s
  join public.profiles p on p.id = s.user_id
  where s.user_id = p_user_id
    and s.avatar ->> 'base' in ('guy', 'girl')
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

-- Written by hand: `db diff` does not carry function revokes (README: Traps).
revoke execute on function private.avatar_free_items() from public, anon;
revoke execute on function public.social_avatar(uuid) from public, anon;
