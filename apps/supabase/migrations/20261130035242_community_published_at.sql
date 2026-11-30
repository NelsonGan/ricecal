-- The community tab newest first (README: "The Recipes tab").
--
-- `recipes` gains `published_at`, stamped by `recipes_stamp_published` the
-- first time a recipe goes public, and the app sorts the community shelf on it.
-- Recipes already public take their `created_at`. The column is nullable and
-- in neither client grant, so a build already in a store neither writes nor
-- needs it, and keeps sorting by `saved_count` as it did.
--
-- Hand-arranged from `pnpm db:diff`, which dropped and recreated
-- `recipe_details` and `get_shared_recipe`, losing the function's grants and
-- comment. The view only gains a column at its end, which `create or replace`
-- allows, and the function is replaced in place, so both keep their grants.
-- The new function's revoke is restated at the foot.

-- Migration unit 1: schema_changes
-- Transaction mode: transactional
-- Boundary reason: default

SET check_function_bodies = false;

DROP INDEX public.recipes_community_idx;

CREATE FUNCTION public.recipes_stamp_published()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  if new.is_public and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$function$;

ALTER TABLE public.recipes
  ADD COLUMN published_at timestamp with time zone;

CREATE INDEX recipes_community_idx ON public.recipes (published_at DESC NULLS LAST, created_at DESC)
  WHERE is_public AND review_status = 'approved'::public.recipe_review;

CREATE TRIGGER recipes_stamp_published
  BEFORE INSERT OR UPDATE OF is_public ON public.recipes
  FOR EACH ROW
  EXECUTE FUNCTION public.recipes_stamp_published();

CREATE OR REPLACE VIEW public.recipe_details WITH (security_invoker=on) AS SELECT r.id,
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
    (r.owner_id IS NULL) AS is_official,
    COALESCE((r.owner_id = ( SELECT auth.uid() AS uid)), false) AS is_mine,
    COALESCE(t.ingredient_count, 0) AS ingredient_count,
    (COALESCE(t.kcal, (0)::numeric))::integer AS total_kcal,
    COALESCE(t.carbs_g, (0)::numeric) AS total_carbs_g,
    COALESCE(t.protein_g, (0)::numeric) AS total_protein_g,
    COALESCE(t.fat_g, (0)::numeric) AS total_fat_g,
    (round((COALESCE(t.kcal, (0)::numeric) / (GREATEST((r.servings)::integer, 1))::numeric)))::integer AS serving_kcal,
    round((COALESCE(t.carbs_g, (0)::numeric) / (GREATEST((r.servings)::integer, 1))::numeric), 1) AS serving_carbs_g,
    round((COALESCE(t.protein_g, (0)::numeric) / (GREATEST((r.servings)::integer, 1))::numeric), 1) AS serving_protein_g,
    round((COALESCE(t.fat_g, (0)::numeric) / (GREATEST((r.servings)::integer, 1))::numeric), 1) AS serving_fat_g,
    r.prep_minutes,
    r.cook_minutes,
    r.tags,
    p.source_url,
    COALESCE(p.is_favourite, false) AS is_favourite,
    r.import_platform,
    r.import_author,
    r.import_url,
    r.translations,
    r.published_at
   FROM ((public.recipes r
     LEFT JOIN LATERAL ( SELECT (count(*))::integer AS ingredient_count,
            sum((i.kcal_per_unit * i.amount)) AS kcal,
            sum((i.carbs_g_per_unit * i.amount)) AS carbs_g,
            sum((i.protein_g_per_unit * i.amount)) AS protein_g,
            sum((i.fat_g_per_unit * i.amount)) AS fat_g
           FROM public.recipe_ingredients i
          WHERE (i.recipe_id = r.id)) t ON (true))
     LEFT JOIN public.recipe_private p ON ((p.recipe_id = r.id)));

CREATE OR REPLACE FUNCTION public.get_shared_recipe (
  p_share_slug text
)
  RETURNS SETOF public.recipe_details
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
$function$;

-- Every recipe already public gets the only date there is for it. The stamp
-- trigger fires on `is_public` alone, so it leaves this alone. `updated_at`'s
-- trigger is paused around it, or every public recipe would read as edited
-- today; the whole migration is one transaction, so nothing writes in between.
ALTER TABLE public.recipes DISABLE TRIGGER recipes_set_updated_at;
UPDATE public.recipes SET published_at = created_at WHERE is_public AND published_at IS NULL;
ALTER TABLE public.recipes ENABLE TRIGGER recipes_set_updated_at;

-- Grants the diff does not carry. Supabase's default privileges give every new
-- function to anon and authenticated, so it is narrowed to what the schema
-- file states.
REVOKE EXECUTE ON FUNCTION public.recipes_stamp_published() FROM public, anon, authenticated;
