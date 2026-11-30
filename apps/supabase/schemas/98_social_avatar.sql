-- ---------------------------------------------------------------------------
-- The avatar on a social profile (README: The avatar on Today, *Who sees it*).
--
-- `user_settings` is owner-only, so a friend's outfit is read through this one
-- function, which decides who may see it and what they see. The wardrobe gate
-- is the client's for the owner's own figure, but anything shown to somebody
-- else is enforced here: a free account's outfit loses every piece past the
-- first row of its slot, whatever the row holds, so no client can dress itself
-- in Pro pieces for its friends.
-- ---------------------------------------------------------------------------

-- The pieces a free account may wear: each slot's first row of four tiles on
-- the customise screen, "none" included where a slot can be empty. Mirrors
-- `isFreeItem` in apps/mobile/src/features/avatar/wardrobe.ts, and
-- `avatar.test.ts` fails when the two disagree.
create or replace function private.avatar_free_items()
returns jsonb language sql immutable set search_path = '' as $$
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
$$;
revoke execute on function private.avatar_free_items from public, anon;
grant execute on function private.avatar_free_items to authenticated, service_role;

-- A person's saved outfit as anybody else is shown it, or null for somebody
-- who never saved one: the app would otherwise draw a figure on the base
-- their profile's sex suggests, and that is not theirs to publish. A free
-- account keeps its base and its first-row pieces and nothing else; a slot
-- dropped here draws its default in the app, which is always a free piece.
-- No visibility check: every caller decides that first.
create or replace function private.avatar_shown(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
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
$$;
revoke execute on function private.avatar_shown from public, anon, authenticated;
grant execute on function private.avatar_shown to service_role;

-- A person's outfit as their profile page draws it, or null.
--
-- Seen by the people `social_is_pro` answers for (the owner, or a public
-- profile in the feed), plus the people a private profile has let follow it,
-- since a friend's page is where it belongs. Never the day's mood: the page
-- draws it resting, so nothing about anybody's diary leaves with it.
--
-- A Pro piece on the figure shows that its owner pays, which `social_is_pro`
-- keeps from a private profile's followers. That is accepted: they are people
-- the owner let in, a group's members already see the gold ring, and the
-- alternative was showing friends an outfit that is not the real one.
create or replace function public.social_avatar(p_user_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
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
$$;
revoke execute on function public.social_avatar from public, anon;
grant execute on function public.social_avatar to authenticated, service_role;
