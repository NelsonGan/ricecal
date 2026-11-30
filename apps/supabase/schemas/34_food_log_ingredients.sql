-- ---------------------------------------------------------------------------
-- What a scanned plate was made of. One food_log, many ingredients.
--
-- The parent's own macros stay authoritative. These rows are written together
-- with the parent by the scan function, all or nothing: a partial breakdown
-- undercounts, which is the dangerous direction for a calorie app.
--
-- These carry a snapshot for the same reason the parent does. A part is often not
-- a catalogue row at all: a plate priced per skewer, or a component the catalogue
-- could not answer for, was always a number the scan worked out rather than one
-- it looked up.
-- ---------------------------------------------------------------------------

create table public.food_log_ingredients (
  id           uuid primary key default gen_random_uuid(),
  food_log_id  uuid not null references public.food_logs (id) on delete cascade,

  -- Provenance, unconstrained, and null for a part that is nobody's catalogue
  -- row. See the parent table.
  food_id      uuid,
  -- Text, for the reason given on `food_logs.serving_id`.
  serving_id   text,
  -- Four decimals, and the two it used to have are why.
  --
  -- The app edits a part BY WEIGHT: grams are stored per unit below, so a typed
  -- weight is written here as the multiplier that produces it, and the screen
  -- reads the product back. At two decimals the finest step a row could express
  -- was a hundredth of a unit, which on a 230 g part is 2.3 g, so 190 g was not
  -- a number the row could hold: it rounded to 0.83 and came back as 191, and
  -- the user watched the figure they had just typed change under them.
  --
  -- Widening only. Everything two decimals could hold, four can, so a build
  -- already in a store goes on writing what it always wrote.
  quantity     numeric(8, 4) not null default 1 check (quantity > 0 and quantity <= 100),

  -- The snapshot, per one base serving, as on the parent. There is no fibre,
  -- sugar or sodium here: the view does not expose them per part, and a
  -- breakdown showing four macros against a parent showing seven would invite
  -- the arithmetic that they add up.
  item_name      text not null,
  base_kcal      integer not null,
  base_carbs_g   numeric(6, 1) not null,
  base_protein_g numeric(6, 1) not null,
  base_fat_g     numeric(6, 1) not null,
  serving_label  text,
  serving_factor numeric(6, 3) not null,

  -- The model's name for what it saw ("crispy chicken thigh"), kept because
  -- the row it resolved to can be blunter ("Fried chicken").
  display_label text check (char_length(display_label) between 1 and 120),

  -- What one of this part weighs, when the scan was able to say.
  --
  -- The scan sizes a plate by mass before it prices it, and that weight is the only
  -- thing on the row a person can check against the plate they are looking at.
  -- Without it the breakdown reads "x 6" against a catalogue serving nobody chose,
  -- and the stepper beside it moves a number with no unit.
  --
  -- Per unit, like every other figure here: the view multiplies by `quantity`, so
  -- halving the portion halves the grams on screen without this column moving. Null
  -- where it is genuinely unknown, and null renders as nothing rather than as a
  -- zero, because "0 g" is a claim and "we did not weigh it" is not.
  grams        numeric(7, 1) check (grams > 0 and grams <= 20000),

  -- The unit the person reads this part in: 2 tbsp of soy sauce rather than
  -- 36 g. Display only, like `recipe_ingredients.display_unit`: the amount is
  -- still `quantity` of the serving, and the app converts through `grams` for a
  -- weight or through the millilitres the serving label states for a volume.
  -- Null is the app's own choice (grams wherever the part was weighed, pieces
  -- for a small counted thing like a prawn), which is every row a build before
  -- this one wrote and all it will ever write. 'piece' reads the part as a count
  -- of its serving ("5 prawns"); a build that does not know it falls back to its
  -- own choice, as it does for any unit it cannot read the part in.
  display_unit text check (
    display_unit in ('g', 'kg', 'oz', 'lb', 'ml', 'l', 'tsp', 'tbsp', 'cup', 'floz', 'piece')
  ),

  -- Plate order, as the model listed them.
  position     smallint not null default 0,

  created_at   timestamptz not null default now()
);

create index food_log_ingredients_log_idx on public.food_log_ingredients (food_log_id);
-- The `food_id` and `serving_id` indexes went with the foreign keys they
-- existed for: they kept an `on delete restrict` from sequentially scanning
-- this table whenever a catalogue row was touched, and no catalogue row is
-- touched from here any more. Nothing queries a breakdown by either column —
-- every read is "the parts of this entry", which is the index above.

alter table public.food_log_ingredients enable row level security;

-- Clients read their own and have no write grant at all: the breakdown is what
-- the entry's totals are summed from, and a table a client could UPDATE freely
-- is a total anybody could write anything into. The three things a user may do
-- to a plate — resize a part, take one off, put one on — are the security
-- definer functions below, each of which checks the owner itself. Deleting
-- rides the parent's cascade.
grant select on public.food_log_ingredients to authenticated;
grant select, insert, update, delete on public.food_log_ingredients to service_role;

create policy "food_log_ingredients: read own"
  on public.food_log_ingredients for select
  to authenticated
  using (
    exists (
      select 1 from public.food_logs e
      where e.id = food_log_id and e.user_id = (select auth.uid())
    )
  );


-- ---------------------------------------------------------------------------
-- The one ingredient edit a client may make: its portion.
--
-- A direct UPDATE grant would let anything be written into a list the totals are
-- read from. This function is the write path instead, and all it does is set the
-- portion: `food_log_details` sums the parts, so the entry's calories and macros
-- follow from this row changing. It used to also rescale the parent entry's
-- `quantity` to keep the total in step, which moved all four macros together, so
-- doubling the rice put fat on the plate.
--
-- Security definer because clients have no update grant on the table at all.
-- Ownership is checked against auth.uid() explicitly, so it widens what can be
-- done rather than whose rows it can be done to.
-- ---------------------------------------------------------------------------
create or replace function public.set_ingredient_quantity(
  p_ingredient_id uuid,
  p_quantity      numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_log_id  uuid;
  v_user_id uuid;
begin
  select i.food_log_id, e.user_id into v_log_id, v_user_id
  from public.food_log_ingredients i
  join public.food_logs e on e.id = i.food_log_id
  where i.id = p_ingredient_id;

  if v_log_id is null or v_user_id is distinct from auth.uid() then
    raise exception 'ingredient not found';
  end if;
  if p_quantity is null or p_quantity < 0.25 or p_quantity > 20 then
    raise exception 'quantity out of range';
  end if;

  update public.food_log_ingredients
  set quantity = p_quantity
  where id = p_ingredient_id;
end;
$$;

comment on function public.set_ingredient_quantity is
  'Set one scanned ingredient''s portion. The entry''s totals follow from the '
  'sum of its parts in food_log_details, so nothing else has to be written. '
  'Owner-checked.';

revoke execute on function public.set_ingredient_quantity from public, anon;
grant execute on function public.set_ingredient_quantity to authenticated, service_role;


-- ---------------------------------------------------------------------------
-- Which unit a part is read in.
--
-- Its own function rather than a third argument to `set_ingredient_quantity`,
-- because a build already in a store calls that one by its two names, and
-- because picking a unit moves no amount: nothing here can change a total.
-- Null hands the choice back to the app. An unknown unit fails the column's
-- check.
-- ---------------------------------------------------------------------------
create or replace function public.set_ingredient_unit(
  p_ingredient_id uuid,
  p_unit          text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  select e.user_id into v_user_id
  from public.food_log_ingredients i
  join public.food_logs e on e.id = i.food_log_id
  where i.id = p_ingredient_id;

  if v_user_id is null or v_user_id is distinct from auth.uid() then
    raise exception 'ingredient not found';
  end if;

  update public.food_log_ingredients
  set display_unit = p_unit
  where id = p_ingredient_id;
end;
$$;

comment on function public.set_ingredient_unit is
  'Set the unit one ingredient is shown in. Display only: no amount or total '
  'moves. Owner-checked.';

revoke execute on function public.set_ingredient_unit from public, anon;
grant execute on function public.set_ingredient_unit to authenticated, service_role;


-- ---------------------------------------------------------------------------
-- Taking something off the plate entirely.
--
-- A quarter of a thing is the smallest portion the stepper can express, and it is
-- not the same answer as "there was no sambal on mine", which is the correction
-- people actually want to make. The totals follow the same way a resize does, by
-- being a sum of what is left.
--
-- The last ingredient can go too. What is left is an entry with no breakdown,
-- which is exactly what a dish the scan could not decompose looks like, and its
-- numbers fall back to the parent row at its own portion.
-- ---------------------------------------------------------------------------
create or replace function public.remove_ingredient(p_ingredient_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_log_id  uuid;
  v_user_id uuid;
begin
  -- The entry is locked, so two parts swiped off one plate at once are taken
  -- one after the other. Otherwise each could still see the other's row when
  -- it asks below whether the plate is empty, and neither would fold.
  select i.food_log_id, e.user_id into v_log_id, v_user_id
  from public.food_log_ingredients i
  join public.food_logs e on e.id = i.food_log_id
  where i.id = p_ingredient_id
  for update of e;

  if v_log_id is null or v_user_id is distinct from auth.uid() then
    raise exception 'ingredient not found';
  end if;

  delete from public.food_log_ingredients where id = p_ingredient_id;

  -- The last part takes the plate's portion with it, into the entry's own
  -- quantity. The entry counts as one dish again, and a plate that was half
  -- eaten is half of that dish rather than all of it. Clamped to what the
  -- column accepts, which only an absurd pair of numbers reaches.
  update public.food_logs e
  set quantity = least(100, greatest(0.01, round(e.quantity * e.plate_quantity, 2))),
      plate_quantity = 1
  where e.id = v_log_id
    and e.plate_quantity <> 1
    and not exists (select 1 from public.food_log_ingredients i where i.food_log_id = v_log_id);
end;
$$;

comment on function public.remove_ingredient is
  'Take one ingredient off a scanned plate. The entry''s totals follow from '
  'what is left. Owner-checked.';

revoke execute on function public.remove_ingredient from public, anon;
grant execute on function public.remove_ingredient to authenticated, service_role;


-- ---------------------------------------------------------------------------
-- Writing how much of a plate was eaten into the plate itself.
--
-- `plate_quantity` scales the sum of the parts while the parts stay the plate
-- as it was served. A correction typed about a meal speaks about what was
-- eaten: "only 3 skewers" on a plate half finished is three skewers, not six.
-- So `scan-refine` folds the portion in before it changes a part. Every part
-- and the entry's own quantity are multiplied by it and it goes back to 1; the
-- total does not move, only which column carries the half.
--
-- One transaction, because a fold that stopped partway would count the parts
-- it had reached twice.
--
-- The service role's alone. The app never folds a plate: its stepper writes
-- the column directly, and a correction is the one caller that needs the parts
-- in the terms the user is speaking in.
-- ---------------------------------------------------------------------------
create or replace function public.fold_plate_quantity(p_food_log_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_portion numeric;
begin
  select e.plate_quantity into v_portion
  from public.food_logs e
  where e.id = p_food_log_id
  for update;

  -- Nothing to fold: a whole plate, an entry that is not there, or one with no
  -- parts for the portion to have been scaling.
  if v_portion is null or v_portion = 1
     or not exists (select 1 from public.food_log_ingredients i where i.food_log_id = p_food_log_id)
  then
    return;
  end if;

  update public.food_log_ingredients i
  set quantity = least(100, greatest(0.0001, round(i.quantity * v_portion, 4)))
  where i.food_log_id = p_food_log_id;

  update public.food_logs e
  set quantity = least(100, greatest(0.01, round(e.quantity * v_portion, 2))),
      plate_quantity = 1
  where e.id = p_food_log_id;
end;
$$;

comment on function public.fold_plate_quantity is
  'Write an entry''s plate_quantity into its parts and its own quantity, and '
  'set it back to 1, leaving the total where it was. For scan-refine, before a '
  'correction edits the parts.';

revoke execute on function public.fold_plate_quantity from public, anon, authenticated;
grant execute on function public.fold_plate_quantity to service_role;


-- ---------------------------------------------------------------------------
-- Putting something ON the plate.
--
-- The list could only ever shrink. A scan that missed the fried egg left the
-- user two ways to say so — retype the whole entry's figures, or spend a model
-- call on "add a fried egg" — and both of those are worse than naming the thing
-- out of the catalogue the app already searches.
--
-- The part is a snapshot like every other row here: `food_id` is provenance and
-- nothing joins it, so a catalogue dish and a part somebody typed land in the
-- same shape.
--
-- THE ENTRY BECOMES ITS OWN FIRST PART when it has none. `food_log_details`
-- prefers the sum of the parts over the row's own figures, so adding one
-- ingredient to an entry with no breakdown would silently redefine a 780 kcal
-- nasi lemak as the 78 kcal egg that was just added to it. Seeding the parent in
-- first is exact rather than approximate: the seeded row carries the entry's own
-- base figures, factor and quantity, so the sum the view now takes is the same
-- arithmetic it was already doing on the row.
--
-- Two entries it refuses, both because the addition would not show:
--   * one whose calorie total the user has typed over — `override_kcal` sits
--     ABOVE the parts, so the plate would gain a row and not a calorie;
--   * one whose whole portion cannot be stated as a factor the column holds.
--
-- An entry counted outside a part's own range (a quarter to twenty) is seeded as
-- ONE of its whole portion instead of N of its serving. Entries measured in a
-- unit are why: 15 g of peanut butter is 0.15 of "100 g" and 30 tbsp is 30 of
-- "1 tbsp", both ordinary, and both used to be refused here as too large to
-- break down. Folded, the part counts exactly what the entry counted and its
-- own stepper starts at one.
-- ---------------------------------------------------------------------------
create or replace function public.add_ingredient(
  p_food_log_id   uuid,
  p_name          text,
  p_kcal          numeric,
  p_carbs_g       numeric,
  p_protein_g     numeric,
  p_fat_g         numeric,
  p_quantity      numeric default 1,
  p_grams         numeric default null,
  p_food_id       uuid    default null,
  p_serving_id    text    default null,
  p_serving_label text    default null,
  -- WHERE ON THE PLATE, for a part that is taking another one's place.
  --
  -- Null is "after whatever is there", which is what adding means and what
  -- every caller before this one wanted. Replacing is the case that needs to
  -- say otherwise: the app adds the new part and then removes the old one, so
  -- without this the swapped ingredient leaves its row and reappears at the
  -- bottom of the list, which reads as two edits rather than one.
  --
  -- Defaulted, so a build already in a store goes on calling this without it.
  p_position      smallint default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry public.food_logs;
  v_parts integer;
  v_seed_quantity numeric;
  v_seed_factor   numeric;
  v_name  text := left(btrim(coalesce(p_name, '')), 120);
  v_label text := left(btrim(coalesce(p_serving_label, '')), 120);
  v_id    uuid;
begin
  select * into v_entry from public.food_logs where id = p_food_log_id;
  if v_entry.id is null or v_entry.user_id is distinct from auth.uid() then
    raise exception 'entry not found';
  end if;

  if v_name = '' then
    raise exception 'ingredient needs a name';
  end if;
  if p_kcal is null or p_kcal < 0 or p_kcal > 20000 then
    raise exception 'kcal out of range';
  end if;
  if p_quantity is null or p_quantity < 0.25 or p_quantity > 20 then
    raise exception 'quantity out of range';
  end if;
  if p_grams is not null and (p_grams <= 0 or p_grams > 20000) then
    raise exception 'grams out of range';
  end if;

  select count(*) into v_parts
  from public.food_log_ingredients
  where food_log_id = v_entry.id;

  -- A plate is a handful of things. The ceiling is here so a stuck client
  -- cannot grow one row's breakdown without limit.
  if v_parts >= 30 then
    raise exception 'too many ingredients on this entry';
  end if;

  if v_parts = 0 then
    if v_entry.override_kcal is not null then
      raise exception 'entry has typed figures';
    end if;
    if v_entry.quantity between 0.25 and 20 then
      v_seed_quantity := v_entry.quantity;
      v_seed_factor   := v_entry.serving_factor;
    else
      v_seed_quantity := 1;
      v_seed_factor   := round(v_entry.serving_factor * v_entry.quantity, 3);
      if v_seed_factor < 0.001 or v_seed_factor >= 1000 then
        raise exception 'entry portion is too large to break down';
      end if;
    end if;

    insert into public.food_log_ingredients (
      food_log_id, food_id, serving_id, quantity, item_name,
      base_kcal, base_carbs_g, base_protein_g, base_fat_g,
      serving_label, serving_factor, display_label, grams, position
    )
    values (
      v_entry.id, v_entry.food_id,
      -- A folded part is one of the whole amount, not one "100 g": the entry's
      -- portion label and id would name a size the part is not.
      case when v_seed_quantity = v_entry.quantity then v_entry.serving_id end,
      v_seed_quantity,
      -- The two names copied as the two names, not folded into one. A part
      -- coalesces them exactly as the parent does, so keeping them apart is
      -- what makes the seeded row read back as the entry it came from.
      v_entry.item_name,
      v_entry.base_kcal, v_entry.base_carbs_g, v_entry.base_protein_g, v_entry.base_fat_g,
      case when v_seed_quantity = v_entry.quantity then v_entry.serving_label end,
      v_seed_factor,
      v_entry.display_label,
      -- What one of the parent serving weighs, at the factor it was logged at.
      -- Null rather than clamped where that lands outside what the column
      -- accepts: a weight nobody can store is not a weight worth guessing.
      case
        when v_entry.serving_grams is null then null
        when round(v_entry.serving_grams * v_seed_factor, 1) between 0.1 and 20000
          then round(v_entry.serving_grams * v_seed_factor, 1)
      end,
      0
    );

    -- And the new plate starts whole. The seeded part already carries the
    -- entry's quantity, so a portion left over from an earlier breakdown would
    -- count it twice. Nothing multiplied that value while the entry had no
    -- parts; from this row on, something does.
    update public.food_logs set plate_quantity = 1
    where id = v_entry.id and plate_quantity <> 1;
  end if;

  insert into public.food_log_ingredients (
    food_log_id, food_id, serving_id, quantity, item_name,
    base_kcal, base_carbs_g, base_protein_g, base_fat_g,
    serving_label, serving_factor, display_label, grams, position
  )
  values (
    v_entry.id,
    p_food_id,
    nullif(left(btrim(coalesce(p_serving_id, '')), 200), ''),
    -- Four decimals, matching the column. It was two, which is the same bug the
    -- column had: a part added at a typed weight would have been rounded here
    -- instead of there, and a replacement would come back weighing something
    -- else than the part it replaced.
    round(p_quantity, 4),
    v_name,
    round(p_kcal),
    least(2000, greatest(0, round(coalesce(p_carbs_g, 0), 1))),
    least(2000, greatest(0, round(coalesce(p_protein_g, 0), 1))),
    least(2000, greatest(0, round(coalesce(p_fat_g, 0), 1))),
    nullif(v_label, ''),
    -- One, always. The figures above are per ONE of this part, which is what
    -- the caller was shown; a factor as well would be a second place for the
    -- portion to live and a second chance to count it twice.
    1,
    v_name,
    case when p_grams is null then null else round(p_grams, 1) end,
    -- Where the caller asked for, or after whatever is already there. The
    -- fallback is read off the rows rather than off the count: a plate somebody
    -- has removed the middle of has fewer parts than its highest position, and a
    -- new row numbered by the count would land on top of one that is still
    -- there.
    --
    -- A replacement DOES land on top of one that is still there, briefly, and
    -- that is the intent: the row it is replacing is removed a moment later, and
    -- until then the two are simply adjacent.
    -- NOT `coalesce(greatest(0, p_position), ...)`. `greatest` IGNORES nulls, so
    -- `greatest(0, null)` is 0 rather than null, and every part added without a
    -- position would have landed on top of the plate. The pgTAP suite caught it.
    case
      when p_position is not null then greatest(0, p_position)
      else (select coalesce(max(i.position), -1) + 1
            from public.food_log_ingredients i where i.food_log_id = v_entry.id)
    end
  )
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.add_ingredient is
  'Put one food on a logged entry''s plate. Seeds the entry itself as the first '
  'part when it has no breakdown yet, so the totals the view sums stay the '
  'entry''s own. Owner-checked.';

revoke execute on function public.add_ingredient from public, anon;
grant execute on function public.add_ingredient to authenticated, service_role;
