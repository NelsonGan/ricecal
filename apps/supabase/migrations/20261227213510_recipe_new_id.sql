-- Migration unit 1: schema_changes
-- Transaction mode: transactional
-- Boundary reason: default

SET check_function_bodies = false;

CREATE OR REPLACE FUNCTION public.save_recipe (
  p_recipe_id         uuid,
  p_recipe            jsonb,
  p_ingredients       jsonb,
  p_source_url        text   DEFAULT NULL::text,
  p_known_ingredients uuid[] DEFAULT NULL::uuid[]
)
  RETURNS TABLE (
    id                  uuid,
    replaced_photo_path text
  )
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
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
$function$;

REVOKE INSERT (cook_minutes, icon_name, icon_set, name, owner_id, photo_path, prep_minutes, servings, steps, tags) ON public.recipes FROM authenticated;

GRANT INSERT (cook_minutes, icon_name, icon_set, id, name, owner_id, photo_path, prep_minutes, servings, steps, tags) ON public.recipes TO authenticated;