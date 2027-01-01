-- ---------------------------------------------------------------------------
-- Home cooking.
--
-- A shared pot has no serving size, which is where logging breaks down. Nobody
-- can answer "how many calories in that" about a wok of nasi goreng, but everyone
-- can answer "what went in, and how many does it feed". A recipe is those two
-- answers, entered once, and every future log of it is one tap.
--
-- An entry carries its own numbers, so logging a pot writes the same snapshot
-- every other entry writes, taken from `recipe_details`. What that costs is the
-- property people expect: correcting a recipe no longer moves last week's diary.
-- `food_logs.recipe_id` is the provenance a re-snapshot would need.
--
-- Three kinds of row, one table:
--
--   mine       owner_id = me
--   official   owner_id is null, the RiceCal kitchen, written by service_role
--   community  somebody else's, public and approved
--
-- Official is the absence of an owner rather than a flag beside one, so "official
-- and owned by Farah" cannot be spelled. Clients can only insert rows they own.
-- ---------------------------------------------------------------------------

create table public.recipes (
  id            uuid primary key default gen_random_uuid(),

  -- Null means the RiceCal kitchen. See the header.
  owner_id      uuid references auth.users (id) on delete cascade,

  name          text not null check (char_length(trim(name)) between 1 and 120),

  -- An object key in R2 under `meals/<user>/`, never a URL, exactly like
  -- `food_logs.photo_path`. The photo of the pot.
  photo_path    text,
  -- The illustration for a recipe with no photograph, picked from the same
  -- sets a logged entry can pick from. Both columns or neither.
  icon_set      public.icon_set,
  icon_name     text,
  constraint recipes_icon_complete check ((icon_set is null) = (icon_name is null)),

  -- How many people the pot feeds. The whole reason this table exists: it is
  -- what turns a total into a portion, and it is why the ingredient list can be
  -- written in kilograms and still log as one bowl.
  servings      smallint not null default 1 check (servings between 1 and 100),

  -- How it is cooked, as prose. Free text on purpose — a numbered-step editor
  -- is a lot of interface for something nobody reads back except as a
  -- paragraph.
  steps         text check (char_length(steps) <= 4000),

  -- What a cook reads before deciding to make it tonight. Both optional, in
  -- minutes, and capped at two days so an overnight marinade fits and a typo of
  -- 30000 does not.
  prep_minutes  smallint check (prep_minutes between 0 and 2880),
  cook_minutes  smallint check (cook_minutes between 0 and 2880),

  -- Which meals it is for, from a fixed set of keys rather than free text: the
  -- app translates them, the Recipes tab filters on them, and a word nobody
  -- reviews cannot be a way to put text in front of the community. Widening the
  -- set is a new key here and in the app; narrowing it would orphan rows a
  -- released app wrote.
  tags          text[] not null default '{}' check (
    tags <@ array['breakfast', 'lunch', 'dinner', 'snack', 'dessert', 'drink']::text[]
  ),

  -- Where the cook found it and their star are NOT here: see `recipe_private`.

  -- Who made the video a recipe was imported from, shown to everybody who can
  -- see the recipe ("From @wokwithmei on Instagram"). Written by the server
  -- alone, out of the platform's own answer, and absent from both client
  -- grants: a credit the client could write would be a way to put any name and
  -- any link on a community card. `import_url` is the link the server rebuilt
  -- from the platform and the post id, never the text somebody pasted, which is
  -- why it can be shown when `recipe_private.source_url` cannot. Copies carry
  -- all three, because the credit belongs to the dish rather than to whoever
  -- saved it. `import_id`, the cache row it came from, is added in
  -- `25_recipe_imports.sql`, which has to come after this table.
  import_platform text check (
    import_platform in ('instagram', 'tiktok', 'youtube', 'x', 'threads', 'facebook', 'rednote')
  ),
  import_author   text check (char_length(import_author) <= 80),
  import_url      text check (
    char_length(import_url) <= 500 and import_url ~* '^https://[^[:space:]]+$'
  ),

  -- An imported recipe in the readers' own languages. The recipe's own columns
  -- stay in English, because a community card is read in every language and
  -- English is the one everybody can fall back on; this holds the same text
  -- for the languages people imported it in, keyed by app language code:
  -- `{"zh-Hans": {"name": …, "steps": …, "ingredients": {"<English name>": …}}}`.
  -- Ingredients are keyed by their English name rather than their position,
  -- so a renamed, added or reordered ingredient shows its own English name
  -- rather than somebody else's translation. A changed name or method drops
  -- that half (`recipes_drop_stale_translations`). Server written, in neither
  -- client grant, and copied with the recipe.
  translations    jsonb not null default '{}'::jsonb check (
    pg_catalog.jsonb_typeof(translations) = 'object'
    and pg_catalog.octet_length(translations::text) <= 200000
  ),

  -- Publishing.
  --
  -- Two columns rather than one. There used to be a model review between asking
  -- to publish and being listed; there is none now, and `set_recipe_public`
  -- writes `approved` itself. The column stays because released apps read it,
  -- and because three reports still park a recipe at `pending`, off the shelf.
  is_public     boolean not null default false,
  review_status public.recipe_review not null default 'pending',
  -- When it first went public, which is what the community tab sorts on,
  -- newest first. Not `created_at`: publishing is a separate step from writing,
  -- so a recipe shared a month after it was written is new to the community
  -- today. Stamped once by `recipes_stamp_published` and never moved: a stamp
  -- renewed on every republish would let a cook unpublish and republish each
  -- morning to stay at the top. Absent from both client grants.
  published_at  timestamptz,
  -- Why the old reviewer turned it down. Nothing writes it any more; kept for
  -- the released apps that read it.
  review_note   text check (char_length(review_note) <= 500),

  -- Who to credit on a community row.
  --
  -- Copied off the profile rather than joined at read time, because `profiles` is
  -- readable only by its owner and widening that policy to put a name on a recipe
  -- card would expose every profile in the table. Refreshed on every write of the
  -- recipe, which is as fresh as a display name needs to be.
  author_name   text not null default '' check (char_length(author_name) <= 60),

  -- The link. `ricecal.app/r/<share_slug>`, with an opaque bearer token so the
  -- URL itself reveals nothing about the recipe.
  share_slug    text not null,

  -- Where this copy came from, when it was saved off somebody else's. Kept for
  -- the "FROM AYU" line and so a future "the original changed" notice has
  -- something to hang on. `set null` rather than cascade: deleting the original
  -- must not delete the copies people made of it.
  source_recipe_id uuid references public.recipes (id) on delete set null,

  -- How many people have saved a copy. Maintained by `save_recipe_copy`, which
  -- is the only path that makes one.
  saved_count   integer not null default 0 check (saved_count >= 0),

  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint recipes_share_slug_key unique (share_slug)
);

create index recipes_owner_idx on public.recipes (owner_id, created_at desc);

-- The community tab's whole query: public, approved, newest published first.
-- Partial, because approved public rows are a small fraction of the table.
-- `nulls last` because the query asks for it. The app filters on the same two
-- columns as the predicate (RLS alone does not let the planner prove it).
-- Released apps still order this shelf by `saved_count`; the shelf is a few
-- dozen rows, so sorting those without an index costs nothing.
create index recipes_community_idx
  on public.recipes (published_at desc nulls last, created_at desc)
  where is_public and review_status = 'approved';

-- The RiceCal kitchen's list.
create index recipes_official_idx
  on public.recipes (created_at desc) where owner_id is null;

create index recipes_source_idx
  on public.recipes (source_recipe_id) where source_recipe_id is not null;


-- ---------------------------------------------------------------------------
-- Who has saved a community recipe.
--
-- One row per person per recipe, and the primary key is what makes that true. A
-- bare `saved_count` counted a person who saved the same rendang three times as
-- three people, and while the community shelf was ordered by that column (it is
-- newest first now; released apps still sort by it), the way to the top of it
-- was to save your own favourite repeatedly.
--
-- The row outlives the copy it was made from: deleting your copy does not take
-- the save back, because "how many people have saved this" is a question about
-- people. Deriving it from `count(distinct owner_id)` gets that wrong and puts a
-- subquery under every community card.
--
-- No client grants at all, not merely no policy. `save_recipe_copy` is the only
-- writer; a client that could insert here could vote for its own recipe.
-- ---------------------------------------------------------------------------
create table public.recipe_saves (
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  user_id   uuid not null references auth.users (id) on delete cascade,
  saved_at  timestamptz not null default now(),

  primary key (recipe_id, user_id)
);

-- The primary key leads with the recipe, so deleting an account needs its own.
create index recipe_saves_user_idx on public.recipe_saves (user_id);

alter table public.recipe_saves enable row level security;

revoke all on public.recipe_saves from public, anon, authenticated;
grant select, insert, delete on public.recipe_saves to service_role;
create policy "Server only" on public.recipe_saves as restrictive for all to anon, authenticated
  using (false) with check (false);


-- ---------------------------------------------------------------------------
-- What went into the pot.
--
-- Per unit, not per ingredient. The macros describe one gram, one millilitre or
-- one of the thing, and the amount beside them is how many went in. That is what
-- survives the amount being changed: 400 ml of santan corrected to 250 reprices
-- with no lookup and no second opinion, because the density was the part that was
-- true.
--
-- `food_id` is provenance and nothing more. The numbers are copied rather than
-- joined, because an ingredient can be somebody's own kerisik that exists in no
-- catalogue, and a list where half the rows join is a list with two shapes.
-- ---------------------------------------------------------------------------

create table public.recipe_ingredients (
  id            uuid primary key default gen_random_uuid(),
  recipe_id     uuid not null references public.recipes (id) on delete cascade,

  -- What it is called in this pot. The catalogue's own name when it was picked
  -- from there, whatever the cook typed when it was not.
  name          text not null check (char_length(trim(name)) between 1 and 120),

  -- The catalogue row it came from, when it came from one. Unconstrained: the
  -- catalogue is in another database, and this was never more than provenance
  -- anyway — the numbers are copied onto this row, not joined from there.
  food_id       uuid,

  amount        numeric(9, 2) not null check (amount > 0 and amount <= 100000),
  unit          public.recipe_unit not null default 'g',

  -- The unit the cook measured in, when it is not the one the amount is stored
  -- in: two tablespoons of soy sauce are stored as 29.57 ml and shown as 2 tbsp.
  -- Display only. `amount` stays in grams or millilitres and every figure is
  -- still `amount x per_unit`, so a build that has never heard of this column
  -- reads, costs and edits the row exactly as before (and shows 29.57 ml).
  --
  -- A spoon of something weighed is not expressible here, and that is the
  -- point: crossing from grams to spoons needs the food's density, which is
  -- baked into `*_per_unit` when the row is written in millilitres instead.
  -- Null is the stored unit itself.
  display_unit  text check (
    display_unit is null
    or (unit = 'g' and display_unit in ('g', 'kg', 'oz', 'lb'))
    or (unit = 'ml' and display_unit in ('ml', 'l', 'tsp', 'tbsp', 'cup', 'floz'))
  ),

  -- Per one unit. See the header.
  kcal_per_unit      numeric(10, 4) not null check (kcal_per_unit >= 0),
  carbs_g_per_unit   numeric(10, 4) not null default 0 check (carbs_g_per_unit >= 0),
  protein_g_per_unit numeric(10, 4) not null default 0 check (protein_g_per_unit >= 0),
  fat_g_per_unit     numeric(10, 4) not null default 0 check (fat_g_per_unit >= 0),

  -- The order they are listed in, which is the order they were added.
  position      smallint not null default 0,

  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index recipe_ingredients_recipe_idx
  on public.recipe_ingredients (recipe_id, position);


-- ---------------------------------------------------------------------------
-- Where `recipe_sync_food` went.
--
-- A recipe was rebuilt into a `foods` row on every write of it or its
-- ingredients: one function, called from four triggers, because the mirror was a
-- pure function of the recipe and there was no incremental update to get wrong.
-- It offered the portions the detail screen shows.


-- ---------------------------------------------------------------------------
-- Everything a recipe needs settled before it exists: its share link and the name
-- to credit.
--
-- The share slug is an opaque UUID without hyphens. A v4 UUID carries 122 bits
-- of randomness, enough for a long-lived bearer credential, and leaving the
-- name out keeps the meal itself out of web-server and message-preview URLs.
-- ---------------------------------------------------------------------------

create or replace function public.recipes_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The client does not get to choose a bearer credential. Besides protecting
  -- honest callers from weak values, this closes the direct PostgREST insert
  -- path to somebody deliberately minting a guessable link.
  new.share_slug := pg_catalog.replace(
    pg_catalog.gen_random_uuid()::text, '-', ''
  );

  new.author_name := coalesce(
    (select p.display_name from public.profiles p where p.id = new.owner_id),
    ''
  );

  return new;
end;
$$;

-- Stated here and applied by a hand-written migration: `db diff` does not
-- carry grants, so a revoke that only lives in a schema file never happens.
revoke execute on function public.recipes_before_insert from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- How many recipes a free account may keep, and the ceiling on it.
--
-- In the database, because a client writes `recipes` directly. There is no edge
-- function between the form and the row, so a limit that lived in the app would
-- be a limit that applied to people running the app.
--
-- A saved community recipe counts. `save_recipe_copy` writes a row owned by the
-- saver, and the trigger fires on it like any other insert. Exempting copies
-- would make "save somebody else's" the way past the ceiling, and a saved copy is
-- a recipe of theirs in every sense that matters: it is on their shelf, it is
-- theirs to edit, and logging it takes its numbers.
--
-- The message is a token rather than a sentence. It reaches the client as a
-- PostgREST error, which is not a place to write copy: the app matches on it and
-- says the thing in the user's own language, beside a paywall. `hint` carries the
-- readable half for whoever meets it in a log.
-- ---------------------------------------------------------------------------
create or replace function public.free_recipe_limit()
returns integer
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 3;
$$;

revoke execute on function public.free_recipe_limit from public, anon;
grant execute on function public.free_recipe_limit to authenticated, service_role;

create or replace function public.recipes_enforce_free_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.is_entitled(new.owner_id) then
    return new;
  end if;

  -- A recipe imported from a video is metered by the import allowance
  -- instead (claimed in `import_recipe_for`, five a month), and neither counts against
  -- the other: a free account told it can import five videos a month and then
  -- refused the fourth because it keeps three recipes would have been sold
  -- something the database does not do. Only the server can set `import_id`.
  if new.import_id is not null then
    return new;
  end if;

  if (
    select pg_catalog.count(*)
      from public.recipes r
     where r.owner_id = new.owner_id
       and r.import_id is null
  ) >= public.free_recipe_limit() then
    raise exception 'recipe_limit_reached'
      using errcode = 'P0001',
            hint = 'A free account may keep ' || public.free_recipe_limit()
                   || ' recipes. Pro removes the limit.';
  end if;

  return new;
end;
$$;

-- Stated here and applied by a hand-written migration: `db diff` does not
-- carry grants, so a revoke that only lives in a schema file never happens.
revoke execute on function public.recipes_enforce_free_limit from public, anon, authenticated;

-- Who to credit, refreshed.
--
-- The credit is copied onto the recipe rather than joined at read time, because
-- `profiles` is readable only by its owner and widening that to put a name on a
-- community card would expose every profile in the table. The cost of the copy is
-- that it goes stale, and this is what pays it: the change that makes it stale is
-- an update to profiles rather than to any recipe, so the trigger belongs there.
-- Hung off the recipe instead it would only fire when a recipe was edited for
-- some other reason, which is to say mostly never.
create or replace function public.profiles_sync_recipe_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.recipes
  set author_name = coalesce(new.display_name, '')
  where owner_id = new.id and author_name is distinct from coalesce(new.display_name, '');
  return null;
end;
$$;

revoke execute on function public.profiles_sync_recipe_author from public, anon, authenticated;
grant execute on function public.profiles_sync_recipe_author to service_role;

create trigger profiles_sync_recipe_author
  after update of display_name on public.profiles
  for each row execute function public.profiles_sync_recipe_author();

create trigger recipes_before_insert
  before insert on public.recipes
  for each row execute function public.recipes_before_insert();

-- Runs after `recipes_before_insert` — Postgres orders before-row triggers by
-- name and 'b' sorts ahead of 'e' — which costs nothing: the slug the first one
-- mints is discarded with the row when this one refuses it.
create trigger recipes_enforce_free_limit
  before insert on public.recipes
  for each row execute function public.recipes_enforce_free_limit();

create trigger recipes_set_updated_at
  before update on public.recipes
  for each row execute function public.set_updated_at();

-- When a recipe first went public, for the community tab's order. A trigger
-- rather than a line in each function that publishes, because three paths do
-- (`set_recipe_public`, the video import's community card, and an insert by the
-- server), and a fourth that forgot the stamp would file a new recipe at the
-- bottom of the shelf. Only an unstamped row is stamped, so a republish keeps
-- the first date (see `published_at`).
create or replace function public.recipes_stamp_published()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_public and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

revoke execute on function public.recipes_stamp_published from public, anon, authenticated;

create trigger recipes_stamp_published
  before insert or update of is_public on public.recipes
  for each row execute function public.recipes_stamp_published();

-- A recipe that stops being public gets a new link. Everybody who saw it on the
-- shelf was handed its slug, and the slug is all `get_shared_recipe` asks for,
-- so private again has to mean the old one opens nothing. A trigger, because
-- the cook takes a recipe back in one place (`set_recipe_public`) and reports
-- take it down in another (`recipe_reports_after_insert`). A link the cook sent
-- by hand while it was public stops too; the share sheet shows the new one, and
-- a group chat's card reads the slug as it is now.
create or replace function public.recipes_rotate_share_slug()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.share_slug := pg_catalog.replace(
    pg_catalog.gen_random_uuid()::text, '-', ''
  );
  return new;
end;
$$;

revoke execute on function public.recipes_rotate_share_slug from public, anon, authenticated;

create trigger recipes_rotate_share_slug
  before update of is_public on public.recipes
  for each row
  when (old.is_public and not new.is_public)
  execute function public.recipes_rotate_share_slug();

-- A translation is of the text it was made from. When the owner rewrites the
-- name or the method, that half of every translation is dropped, so the reader
-- sees the owner's new words in English rather than a translation of the old
-- ones. Ingredient names need nothing here: they are keyed by the English name.
-- An update that writes the translations itself is left alone.
create or replace function public.recipes_drop_stale_translations()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_stale text[] := '{}';
begin
  if new.translations is distinct from old.translations or new.translations = '{}'::jsonb then
    return new;
  end if;
  if new.name is distinct from old.name then
    v_stale := v_stale || 'name'::text;
  end if;
  if new.steps is distinct from old.steps then
    v_stale := v_stale || 'steps'::text;
  end if;
  select coalesce(pg_catalog.jsonb_object_agg(t.key, t.value - v_stale), '{}'::jsonb)
    into new.translations
    from pg_catalog.jsonb_each(new.translations) as t;
  return new;
end;
$$;

revoke execute on function public.recipes_drop_stale_translations from public, anon, authenticated;

create trigger recipes_drop_stale_translations
  before update of name, steps on public.recipes
  for each row
  when (old.name is distinct from new.name or old.steps is distinct from new.steps)
  execute function public.recipes_drop_stale_translations();

-- Three triggers stood here — two rebuilding the mirror on insert and on the
-- columns it was built from, one deleting it with the recipe unless somebody
-- had eaten it. Nothing to rebuild and nothing to delete.

create trigger recipe_ingredients_set_updated_at
  before update on public.recipe_ingredients
  for each row execute function public.set_updated_at();


-- ---------------------------------------------------------------------------
-- Row security.
--
-- Read is the interesting one, and it is three cases in one policy: mine, the
-- kitchen's, and anybody's that is both public and approved. `review_status`
-- is in the predicate so a recipe three people reported (parked at `pending`)
-- is not shown to a client that ignored the flag.
--
-- Write is own-only. There is no policy under which a client can create an
-- official recipe or edit somebody else's, and `owner_id` is checked on the way
-- in and on the way out of an update so a recipe cannot be handed away.
-- ---------------------------------------------------------------------------

alter table public.recipes enable row level security;

grant select, delete on public.recipes to authenticated;
-- Insert and update are column level, and that is the moderation gate.
--
-- `is_public` and `review_status` are deliberately absent from both grants.
-- Publishing goes through `set_recipe_public`, which checks the owner. A client
-- that could write `review_status` could also undo the report threshold
-- (`24_moderation.sql`), which parks a reported recipe at `pending`.
--
-- `author_name`, `share_slug`, `food_id`, `saved_count` and `source_recipe_id`
-- are absent for a quieter reason: they are derived, and a client that could
-- write them could credit somebody else, collide two share links, vote for its
-- own recipe, or point at a dish it did not cook.
--
-- `id` is insert only: a new recipe names itself, so a save sent twice is one
-- recipe. One that is taken is refused by the primary key.
grant insert (
  id, owner_id, name, servings, steps, icon_set, icon_name, photo_path,
  prep_minutes, cook_minutes, tags
) on public.recipes to authenticated;
grant update (
  name, photo_path, icon_set, icon_name, servings, steps,
  prep_minutes, cook_minutes, tags
) on public.recipes to authenticated;
grant select, insert, update, delete on public.recipes to service_role;

-- A SECOND, RESTRICTIVE read policy sits on top of this one, in
-- `24_moderation.sql`: it removes recipes by a cook this account has blocked,
-- and recipes this account has reported. It is there rather than here because
-- the two tables it consults reference this one and so cannot precede it.
create policy "recipes: read own, official and approved public"
  on public.recipes for select
  to authenticated
  using (
    owner_id = (select auth.uid())
    or owner_id is null
    or (is_public and review_status = 'approved')
  );

create policy "recipes: insert own"
  on public.recipes for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

create policy "recipes: update own"
  on public.recipes for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "recipes: delete own"
  on public.recipes for delete
  to authenticated
  using (owner_id = (select auth.uid()));


alter table public.recipe_ingredients enable row level security;

grant select, insert, update, delete on public.recipe_ingredients to authenticated;
grant select, insert, update, delete on public.recipe_ingredients to service_role;

-- Visibility follows the recipe, so this is the read policy above by reference
-- rather than by repetition — a rule copied into two places is a rule that will
-- be changed in one of them.
create policy "recipe_ingredients: read with recipe"
  on public.recipe_ingredients for select
  to authenticated
  using (exists (select 1 from public.recipes r where r.id = recipe_id));

create policy "recipe_ingredients: write own recipe"
  on public.recipe_ingredients for insert
  to authenticated
  with check (
    exists (
      select 1 from public.recipes r
      where r.id = recipe_id and r.owner_id = (select auth.uid())
    )
  );

create policy "recipe_ingredients: update own recipe"
  on public.recipe_ingredients for update
  to authenticated
  using (
    exists (
      select 1 from public.recipes r
      where r.id = recipe_id and r.owner_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.recipes r
      where r.id = recipe_id and r.owner_id = (select auth.uid())
    )
  );

create policy "recipe_ingredients: delete own recipe"
  on public.recipe_ingredients for delete
  to authenticated
  using (
    exists (
      select 1 from public.recipes r
      where r.id = recipe_id and r.owner_id = (select auth.uid())
    )
  );


-- ---------------------------------------------------------------------------
-- What only the cook sees about their own recipe: where they found it (a reel,
-- a post, a blog) and their favourite star.
--
-- A table of its own rather than two more columns on `recipes`, because that
-- table is readable by every signed-in account on an approved community row,
-- and a column cannot be kept out of a select the row is visible to without a
-- column grant, which the security-invoker views reading `recipes` would then
-- fail on. Here the read policy is owner-only, so `recipe_details`' join comes
-- back empty for anybody else and the API has nothing to give them.
--
-- The link stays private for a second reason: a link on a community card is an
-- advert waiting to happen. A saved copy has
-- no row here, so it carries neither the link nor the star.
-- ---------------------------------------------------------------------------
create table public.recipe_private (
  recipe_id    uuid primary key references public.recipes (id) on delete cascade,
  -- The recipe's owner, copied so the policy is one comparison rather than a
  -- join; the insert check below holds it to the recipe's real owner.
  owner_id     uuid not null references auth.users (id) on delete cascade,
  source_url   text check (
    char_length(source_url) <= 2000 and source_url ~* '^https?://[^[:space:]]+$'
  ),
  is_favourite boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Deleting an account cascades through `owner_id`.
create index recipe_private_owner_idx on public.recipe_private (owner_id);

create trigger recipe_private_set_updated_at
  before update on public.recipe_private
  for each row execute function public.set_updated_at();

alter table public.recipe_private enable row level security;

grant select, insert, update, delete on public.recipe_private to authenticated;
grant select, insert, update, delete on public.recipe_private to service_role;

create policy "recipe_private: read own"
  on public.recipe_private for select
  to authenticated
  using (owner_id = (select auth.uid()));

-- Only for a recipe of your own, on insert and on update alike: without the
-- `exists`, anybody could attach a row to somebody else's recipe id (or move
-- their own row onto it), and since `recipe_id` is the primary key, that cook
-- could then never write a link or a star for their own recipe.
create policy "recipe_private: write own recipe"
  on public.recipe_private for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.recipes r
      where r.id = recipe_id and r.owner_id = (select auth.uid())
    )
  );

create policy "recipe_private: update own"
  on public.recipe_private for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.recipes r
      where r.id = recipe_id and r.owner_id = (select auth.uid())
    )
  );

create policy "recipe_private: delete own"
  on public.recipe_private for delete
  to authenticated
  using (owner_id = (select auth.uid()));
