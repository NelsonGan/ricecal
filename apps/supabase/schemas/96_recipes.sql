-- ---------------------------------------------------------------------------
-- Recipes, as the screens read them.
--
-- The same rule as everything in 90_views.sql: a screen selects a row that
-- already has the numbers on it. A recipe's arithmetic is the sum of its
-- ingredients and that sum divided by the servings, and doing it here means the
-- list, the detail screen and the share card cannot round it three ways.
--
-- Every view is `security_invoker`, so the read policy on `recipes` is what
-- filters them.
-- ---------------------------------------------------------------------------


-- ---------------------------------------------------------------------------
-- One ingredient, costed.
--
-- Per-unit macros times the amount. The same shape as
-- `food_log_ingredient_details`, and for the same reason: the row on screen and
-- the total above it are one calculation, not two.
-- ---------------------------------------------------------------------------
create view public.recipe_ingredient_details with (security_invoker = on) as
select
  i.id,
  i.recipe_id,
  i.food_id,
  i.position,
  i.name,
  i.amount,
  i.unit,
  i.kcal_per_unit,
  i.carbs_g_per_unit,
  i.protein_g_per_unit,
  i.fat_g_per_unit,
  round(i.kcal_per_unit      * i.amount)::integer    as kcal,
  round(i.carbs_g_per_unit   * i.amount, 1)::numeric as carbs_g,
  round(i.protein_g_per_unit * i.amount, 1)::numeric as protein_g,
  round(i.fat_g_per_unit     * i.amount, 1)::numeric as fat_g,
  -- Last, so the view only ever grows at the end and the functions returning
  -- its rows keep their shape.
  i.display_unit
from public.recipe_ingredients i;

grant select on public.recipe_ingredient_details to authenticated, service_role;


-- ---------------------------------------------------------------------------
-- One recipe: the whole pot, and one serving of it.
--
-- Both figures, because both are read on the same screen and they answer
-- different questions, "is this pot worth cooking" and "what do I log". The
-- per-serving numbers used to be computed here and carried on a mirror `foods`
-- row, deliberately by two routes so a drifted mirror showed up as a discrepancy.
-- There is no mirror now, and this is the one place they are worked out.
--
-- `is_official` is the absence of an owner. `is_mine` is what the list tabs split
-- on, and it is computed here so no screen has to hold the session's user id next
-- to a row to know whether it may edit it.
-- ---------------------------------------------------------------------------
create view public.recipe_details with (security_invoker = on) as
select
  r.id,
  r.owner_id,
  r.name,
  r.photo_path,
  r.icon_set,
  r.icon_name,
  r.servings,
  r.steps,
  r.is_public,
  r.review_status,
  r.review_note,
  r.author_name,
  r.share_slug,
  r.source_recipe_id,
  r.saved_count,
  r.created_at,
  r.updated_at,

  (r.owner_id is null)                              as is_official,
  -- Coalesced, because an official recipe has no owner and `null = uuid` is
  -- null: without this the tab that filters on `is_mine = false` would drop
  -- every row from the kitchen.
  coalesce(r.owner_id = (select auth.uid()), false) as is_mine,

  coalesce(t.ingredient_count, 0)      as ingredient_count,
  coalesce(t.kcal, 0)::integer         as total_kcal,
  coalesce(t.carbs_g, 0)::numeric      as total_carbs_g,
  coalesce(t.protein_g, 0)::numeric    as total_protein_g,
  coalesce(t.fat_g, 0)::numeric        as total_fat_g,

  round(coalesce(t.kcal, 0)      / greatest(r.servings, 1))::integer    as serving_kcal,
  round(coalesce(t.carbs_g, 0)   / greatest(r.servings, 1), 1)::numeric as serving_carbs_g,
  round(coalesce(t.protein_g, 0) / greatest(r.servings, 1), 1)::numeric as serving_protein_g,
  round(coalesce(t.fat_g, 0)     / greatest(r.servings, 1), 1)::numeric as serving_fat_g,

  -- Last, so the view only ever grows at the end and the functions returning
  -- its rows keep their shape. A released app selects `*` and ignores them.
  r.prep_minutes,
  r.cook_minutes,
  r.tags,
  -- The owner's bookmark and star, from `recipe_private`, whose read policy
  -- is owner-only: for anybody else the join finds nothing, so a reader of a
  -- community recipe never sees its cook's link or heart.
  p.source_url,
  coalesce(p.is_favourite, false) as is_favourite,
  -- Who made the video it was imported from. Public, unlike `source_url`: the
  -- server wrote all three out of the platform's own answer. See `recipes`.
  r.import_platform,
  r.import_author,
  r.import_url,
  -- An imported recipe in other languages. See `recipes.translations`.
  r.translations,
  -- When it last went public, which the community tab sorts on.
  r.published_at
  -- `food_id` and `default_serving_id` were here, so a screen could log a pot
  -- through the catalogue without a second round trip for two ids it used once.
  -- There is no mirror to name and no portion row to point at: a pot is logged
  -- from `serving_kcal` and the three macros beside it, which this view has
  -- always computed.
from public.recipes r
left join lateral (
  select
    count(*)::integer                     as ingredient_count,
    sum(i.kcal_per_unit      * i.amount)  as kcal,
    sum(i.carbs_g_per_unit   * i.amount)  as carbs_g,
    sum(i.protein_g_per_unit * i.amount)  as protein_g,
    sum(i.fat_g_per_unit     * i.amount)  as fat_g
  from public.recipe_ingredients i
  where i.recipe_id = r.id
) t on true
left join public.recipe_private p on p.recipe_id = r.id;

grant select on public.recipe_details to authenticated, service_role;


-- ---------------------------------------------------------------------------
-- Reading a recipe somebody shared as a link.
--
-- `share_slug` is the bearer credential. A normal select still goes through
-- recipe RLS and cannot see private cooking; this function widens one read to
-- the one row named by the unguessable slug. Reports and blocks still win, so
-- opening an old message cannot bring back something the reader hid.
-- ---------------------------------------------------------------------------
create or replace function public.get_shared_recipe(p_share_slug text)
returns setof public.recipe_details
language sql
stable
security definer
set search_path = ''
as $$
  select
    d.id,
    d.owner_id,
    d.name,
    d.photo_path,
    d.icon_set,
    d.icon_name,
    d.servings,
    d.steps,
    d.is_public,
    d.review_status,
    null::text as review_note,
    d.author_name,
    d.share_slug,
    d.source_recipe_id,
    d.saved_count,
    d.created_at,
    d.updated_at,
    d.is_official,
    d.is_mine,
    d.ingredient_count,
    d.total_kcal,
    d.total_carbs_g,
    d.total_protein_g,
    d.total_fat_g,
    d.serving_kcal,
    d.serving_carbs_g,
    d.serving_protein_g,
    d.serving_fat_g,
    d.prep_minutes,
    d.cook_minutes,
    d.tags,
    -- Security definer reads past `recipe_private`'s policy, so the owner-only
    -- rule is restated here: a link's holder gets neither the cook's source
    -- nor their star.
    case when d.is_mine then d.source_url end as source_url,
    d.is_mine and d.is_favourite as is_favourite,
    d.import_platform,
    d.import_author,
    d.import_url,
    d.translations,
    d.published_at
  from public.recipe_details d
  where (select auth.uid()) is not null
    and d.share_slug = p_share_slug
    and (
      d.owner_id = (select auth.uid())
      or d.owner_id is null
      or (
        not exists (
          select 1
          from public.blocked_authors b
          where b.user_id = (select auth.uid())
            and b.author_id = d.owner_id
        )
        and not exists (
          select 1
          from public.recipe_reports r
          where r.recipe_id = d.id
            and r.reporter_id = (select auth.uid())
        )
      )
    )
  limit 1;
$$;

comment on function public.get_shared_recipe is
  'Read the one recipe named by a private share link. The slug is the bearer '
  'credential; the caller must still be signed in, and their reports and '
  'blocked cooks remain hidden.';

revoke execute on function public.get_shared_recipe from public, anon;
grant execute on function public.get_shared_recipe to authenticated, service_role;


-- The ingredients are a separate query in the app, so they need the same
-- narrow link exception. Keeping the predicate beside the recipe read makes a
-- future moderation change fail both database tests instead of quietly showing
-- a hidden cook's ingredient list under an empty detail page.
create or replace function public.get_shared_recipe_ingredients(p_share_slug text)
returns setof public.recipe_ingredient_details
language sql
stable
security definer
set search_path = ''
as $$
  select i.*
  from public.recipe_ingredient_details i
  join public.recipes r on r.id = i.recipe_id
  where (select auth.uid()) is not null
    and r.share_slug = p_share_slug
    and (
      r.owner_id = (select auth.uid())
      or r.owner_id is null
      or (
        not exists (
          select 1
          from public.blocked_authors b
          where b.user_id = (select auth.uid())
            and b.author_id = r.owner_id
        )
        and not exists (
          select 1
          from public.recipe_reports p
          where p.recipe_id = r.id
            and p.reporter_id = (select auth.uid())
        )
      )
    )
  order by i.position;
$$;

comment on function public.get_shared_recipe_ingredients is
  'Read the ingredients belonging to the one recipe named by a private share '
  'link, under the same signed-in, report and block rules as get_shared_recipe.';

revoke execute on function public.get_shared_recipe_ingredients from public, anon;
grant execute on function public.get_shared_recipe_ingredients to authenticated, service_role;


-- ---------------------------------------------------------------------------
-- Asking for a recipe to be published, and taking it back.
--
-- A function rather than an update, because `is_public` and `review_status` are
-- not in the client's column grant: this checks the owner. Publishing lists the
-- recipe at once (`approved`); there is no review in between any more. Released
-- apps still call `functions/recipes {action: 'review'}` afterwards, which now
-- only reports the state this wrote.
--
-- Unpublishing gives the recipe a new share link (`recipes_rotate_share_slug`)
-- and leaves `review_status` where it was. Republishing a recipe that
-- three reports took down lists it again, as any publish does.
-- ---------------------------------------------------------------------------
create or replace function public.set_recipe_public(
  p_recipe_id uuid,
  p_public    boolean
)
returns public.recipe_review
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner  uuid;
  v_status public.recipe_review;
begin
  select r.owner_id into v_owner from public.recipes r where r.id = p_recipe_id;

  if v_owner is null or v_owner is distinct from auth.uid() then
    raise exception 'recipe not found';
  end if;

  if p_public then
    update public.recipes
    set is_public = true, review_status = 'approved', review_note = null
    where id = p_recipe_id
    returning review_status into v_status;
  else
    update public.recipes
    set is_public = false
    where id = p_recipe_id
    returning review_status into v_status;
  end if;

  return v_status;
end;
$$;

comment on function public.set_recipe_public is
  'List a recipe in the community tab, or take it back. Publishing writes '
  '`approved` at once; there is no review. Owner-checked.';

revoke execute on function public.set_recipe_public from public, anon;
grant execute on function public.set_recipe_public to authenticated, service_role;


-- ---------------------------------------------------------------------------
-- Saving somebody else's recipe as your own.
--
-- A copy, not a reference. The whole promise of the community tab is "cook it
-- your way", and a saved recipe that pointed back at the original would either
-- forbid that or let one person's edit rewrite everybody's diary.
-- `source_recipe_id` keeps the provenance a reference would have given, at none
-- of the cost.
--
-- Security definer for one line of it: bumping `saved_count` on a row the caller
-- does not own and has no update grant on. Everything else here is something the
-- caller could have done itself, and the source is re-read through the same
-- visibility rule the client would have got, so this widens what can be done and
-- not what can be seen.
-- ---------------------------------------------------------------------------
create or replace function public.save_recipe_copy(p_recipe_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  src    public.recipes;
  v_new  uuid;
begin
  if v_user is null then
    raise exception 'not signed in';
  end if;

  select * into src
  from public.recipes r
  where r.id = p_recipe_id
    and (
      r.owner_id = v_user
      or r.owner_id is null
      or (r.is_public and r.review_status = 'approved')
    );

  if src.id is null then
    raise exception 'recipe not found';
  end if;

  -- NOT the photograph. An object key names one object under ONE user's prefix,
  -- and `ownsKey` is what stands between two users' diaries — a copy carrying
  -- the original author's key could never be signed for its new owner, so the
  -- tile would be permanently blank. Worse, it would ALIAS: the original author
  -- deleting their recipe deletes that object, and every copy of it goes dark.
  -- The illustration copies, because a drawing belongs to nobody. So do the
  -- times and meal tags, the video credit, which belongs to the dish, and its
  -- translations, which are of the same words; the
  -- source link and the star stay with their owner. `import_id` does not: a
  -- saved copy is a recipe kept, not a video imported, and counts as one.
  insert into public.recipes (
    owner_id, name, icon_set, icon_name, servings, steps, source_recipe_id,
    prep_minutes, cook_minutes, tags,
    import_platform, import_author, import_url, translations
  )
  values (
    v_user, src.name, src.icon_set, src.icon_name, src.servings, src.steps, src.id,
    src.prep_minutes, src.cook_minutes, src.tags,
    src.import_platform, src.import_author, src.import_url, src.translations
  )
  returning id into v_new;

  insert into public.recipe_ingredients (
    recipe_id, name, food_id, amount, unit, display_unit,
    kcal_per_unit, carbs_g_per_unit, protein_g_per_unit, fat_g_per_unit, position
  )
  select
    v_new, i.name, i.food_id, i.amount, i.unit, i.display_unit,
    i.kcal_per_unit, i.carbs_g_per_unit, i.protein_g_per_unit, i.fat_g_per_unit,
    i.position
  from public.recipe_ingredients i
  where i.recipe_id = src.id;

  -- Not on a copy of your own recipe: duplicating something to try a variation
  -- is not a vote for it.
  --
  -- And ONCE PER PERSON. The ledger's primary key is what decides that, so a
  -- second save by the same person conflicts, inserts nothing, leaves `found`
  -- false and never reaches the counter. Bumped on every call, the column
  -- counted saves rather than people — and the community shelf is ordered by
  -- it, so saving your own favourite twenty times was a way to the top of it.
  if src.owner_id is distinct from v_user then
    insert into public.recipe_saves (recipe_id, user_id)
    values (src.id, v_user)
    on conflict do nothing;

    if found then
      update public.recipes set saved_count = saved_count + 1 where id = src.id;
    end if;
  end if;

  return v_new;
end;
$$;

comment on function public.save_recipe_copy is
  'Copy a visible recipe and its ingredients into the caller''s own, recording '
  'where it came from and counting the caller as one saver of the original, '
  'however many copies they make. Returns the new recipe id.';

revoke execute on function public.save_recipe_copy from public, anon;
grant execute on function public.save_recipe_copy to authenticated, service_role;


-- ---------------------------------------------------------------------------
-- Saving a privately shared recipe as your own.
--
-- The ordinary copy function accepts an id only after RLS would have shown the
-- source. A private link is deliberately not RLS-visible, so this sibling takes
-- the bearer slug and repeats the same copy without turning private cooking
-- into something enumerable. Keep the writes in step with save_recipe_copy.
-- ---------------------------------------------------------------------------
create or replace function public.save_shared_recipe_copy(p_share_slug text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  src    public.recipes;
  v_new  uuid;
begin
  if v_user is null then
    raise exception 'not signed in';
  end if;

  select * into src
  from public.recipes r
  where r.share_slug = p_share_slug
    and (
      r.owner_id = v_user
      or r.owner_id is null
      or (
        not exists (
          select 1
          from public.blocked_authors b
          where b.user_id = v_user
            and b.author_id = r.owner_id
        )
        and not exists (
          select 1
          from public.recipe_reports p
          where p.recipe_id = r.id
            and p.reporter_id = v_user
        )
      )
    );

  if src.id is null then
    raise exception 'recipe not found';
  end if;

  -- Photographs stay with their owner. See save_recipe_copy for why the icon
  -- can copy and an R2 object key cannot.
  insert into public.recipes (
    owner_id, name, icon_set, icon_name, servings, steps, source_recipe_id,
    prep_minutes, cook_minutes, tags,
    import_platform, import_author, import_url, translations
  )
  values (
    v_user, src.name, src.icon_set, src.icon_name, src.servings, src.steps, src.id,
    src.prep_minutes, src.cook_minutes, src.tags,
    src.import_platform, src.import_author, src.import_url, src.translations
  )
  returning id into v_new;

  insert into public.recipe_ingredients (
    recipe_id, name, food_id, amount, unit, display_unit,
    kcal_per_unit, carbs_g_per_unit, protein_g_per_unit, fat_g_per_unit, position
  )
  select
    v_new, i.name, i.food_id, i.amount, i.unit, i.display_unit,
    i.kcal_per_unit, i.carbs_g_per_unit, i.protein_g_per_unit, i.fat_g_per_unit,
    i.position
  from public.recipe_ingredients i
  where i.recipe_id = src.id;

  if src.owner_id is distinct from v_user then
    insert into public.recipe_saves (recipe_id, user_id)
    values (src.id, v_user)
    on conflict do nothing;

    if found then
      update public.recipes set saved_count = saved_count + 1 where id = src.id;
    end if;
  end if;

  return v_new;
end;
$$;

comment on function public.save_shared_recipe_copy is
  'Copy the recipe named by a private share link into the signed-in caller''s '
  'own foods. The slug is the bearer credential; reports and blocked cooks '
  'remain hidden.';

revoke execute on function public.save_shared_recipe_copy from public, anon;
grant execute on function public.save_shared_recipe_copy to authenticated, service_role;


-- ---------------------------------------------------------------------------
-- Saving a recipe, all or nothing.
--
-- The form writes the recipe, its whole ingredient list and its private link in
-- one go. As separate requests, one that failed between deleting the old list
-- and inserting the new one left a recipe with no ingredients. Released apps
-- still write the tables themselves, so every grant and policy they use stays.
--
-- `security invoker`: the caller's own grants and policies decide what it may
-- write, exactly as when the app sent the statements one by one.
--
-- `p_known_ingredients` is the list the edit started from, by row id. Every save,
-- a released app's included, replaces those rows and so their ids, which makes
-- them a version of the list. When they no longer match, another phone saved in
-- between and this refuses with `recipe_changed` rather than undo it. Null skips
-- the check.
--
-- A new recipe may bring its own `id` in `p_recipe`, minted once by the form. A
-- save whose answer was lost and is sent again then lands on the same recipe,
-- where it used to add a second one sharing the first one's photo.
--
-- Answers the photo it took off the recipe, so the app deletes the object that
-- was really there and not the one it remembers.
-- ---------------------------------------------------------------------------
create or replace function public.save_recipe(
  p_recipe_id         uuid,
  p_recipe            jsonb,
  p_ingredients       jsonb,
  p_source_url        text default null,
  p_known_ingredients uuid[] default null
)
returns table (id uuid, replaced_photo_path text)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_user  uuid := (select auth.uid());
  v_id    uuid := p_recipe_id;
  v_new   boolean := false;
  v_photo text;
  r       record;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  -- An empty list is `[]`. A missing one must not empty the recipe.
  if p_ingredients is null then
    raise exception 'ingredients required' using errcode = '22004';
  end if;

  select * into r from pg_catalog.jsonb_to_record(p_recipe) as x(
    id uuid, name text, servings integer, steps text, icon_set public.icon_set, icon_name text,
    photo_path text, prep_minutes integer, cook_minutes integer, tags text[]
  );

  -- A new recipe the form named itself may already be here, from a save whose
  -- answer was lost. Then this one goes on top of it. Asked before the insert,
  -- so the free limit does not count the recipe against itself.
  if v_id is null and r.id is not null then
    select s.id into v_id
      from public.recipes s where s.id = r.id and s.owner_id = v_user;
  end if;

  if v_id is null then
    insert into public.recipes (
      id, owner_id, name, servings, steps, icon_set, icon_name, photo_path,
      prep_minutes, cook_minutes, tags
    ) values (
      coalesce(r.id, pg_catalog.gen_random_uuid()),
      v_user, r.name, r.servings, r.steps, r.icon_set, r.icon_name, r.photo_path,
      r.prep_minutes, r.cook_minutes, coalesce(r.tags, '{}')
    )
    on conflict (id) do nothing
    returning recipes.id into v_id;
    v_new := v_id is not null;
    -- The first try was still being written when this one looked for it. The
    -- insert waited for it, and it is there now.
    v_id := coalesce(v_id, r.id);
  end if;

  if not v_new then
    -- Locked first, so of two saves at once the second sees the first one's list.
    select s.photo_path into v_photo
      from public.recipes s
     where s.id = v_id and s.owner_id = v_user
       for update;
    if not found then
      raise exception 'recipe not found' using errcode = 'P0002';
    end if;

    if p_known_ingredients is not null and (
      select coalesce(pg_catalog.array_agg(i.id order by i.id), '{}')
        from public.recipe_ingredients i where i.recipe_id = v_id
    ) is distinct from (
      select coalesce(pg_catalog.array_agg(k.id order by k.id), '{}')
        from pg_catalog.unnest(p_known_ingredients) as k(id)
    ) then
      raise exception 'recipe_changed'
        using errcode = 'P0001', hint = 'Another save replaced the ingredients.';
    end if;

    update public.recipes as t
       set name = r.name, servings = r.servings, steps = r.steps,
           icon_set = r.icon_set, icon_name = r.icon_name, photo_path = r.photo_path,
           prep_minutes = r.prep_minutes, cook_minutes = r.cook_minutes,
           tags = coalesce(r.tags, '{}')
     where t.id = v_id;

    delete from public.recipe_ingredients i where i.recipe_id = v_id;
  end if;

  insert into public.recipe_ingredients (
    recipe_id, name, food_id, amount, unit, display_unit,
    kcal_per_unit, carbs_g_per_unit, protein_g_per_unit, fat_g_per_unit, position
  )
  select v_id, x.name, x.food_id, x.amount, x.unit, x.display_unit,
         x.kcal_per_unit, x.carbs_g_per_unit, x.protein_g_per_unit, x.fat_g_per_unit, x.position
    from pg_catalog.jsonb_to_recordset(p_ingredients) as x(
      name text, food_id uuid, amount numeric, unit public.recipe_unit, display_unit text,
      kcal_per_unit numeric, carbs_g_per_unit numeric, protein_g_per_unit numeric,
      fat_g_per_unit numeric, position smallint
    );

  -- An edit may be clearing the link; a new recipe with none needs no row. The
  -- star shares the row and is not touched.
  if p_source_url is not null or not v_new then
    insert into public.recipe_private as v (recipe_id, owner_id, source_url)
    values (v_id, v_user, p_source_url)
    on conflict (recipe_id) do update set source_url = excluded.source_url;
  end if;

  return query select v_id, case when v_photo is distinct from r.photo_path then v_photo end;
end;
$$;

comment on function public.save_recipe is
  'Creates or replaces one of the caller''s own recipes with its ingredients and '
  'link in one transaction. Raises recipe_changed when the ingredients are not '
  'the ones the edit started from.';

revoke execute on function public.save_recipe from public, anon;
grant execute on function public.save_recipe to authenticated;
