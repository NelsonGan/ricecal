// Fix-by-typing: correct a logged entry with free text.
//
// "half portion", "no sambal", "it was rendang not curry", "add a fried egg": the
// interpreter turns the instruction plus the entry's current state into one of
// four decisions, and they are ordered by how much of the entry they keep. That
// order is the whole design: everything about a logged meal except the words just
// typed is something the user has already accepted, so a correction that reaches
// further down this list than it had to comes back as a different meal from the
// one they were fixing.
//
//   none        the text is not a food correction, or has no calories in it
//               ("extra spicy"): nothing changes
//   quantity    only the amount changed: rescale the entry's quantity, and every
//               ingredient under it by the same factor, or on a plate that was
//               not eaten whole, how much of it was (`plate_quantity`) instead.
//               A calorie total for the whole dish lands here too, since "more
//               like 500 calories" is a different amount of this food rather than
//               a different food.
//               Not `override_kcal`, which would hit the figure exactly: the
//               override sits above the parts in `food_log_details`, so an entry
//               with a breakdown would show the typed number while its own
//               ingredient list added to something else. Rescaling keeps the two
//               in lockstep and pays for it in granularity, hence twentieths of a
//               portion.
//   adjust      one part of the same meal was added, removed, resized or swapped:
//               on a plate with a breakdown that part is edited in place and the
//               entry is re-priced from what is left; on one without, the delta
//               lands on the entry's own figure
//   redescribe  the food itself was wrong: describe the corrected dish and re-run
//               the same cascade a fresh scan uses, then repoint the entry and
//               its ingredients
//
// A correction never silently loses the breakdown. It is the only part of an
// entry the user can edit piece by piece, and every path here either keeps it,
// edits it, or replaces it with a new one.
//
// The entry keeps its identity (id, photo, scan_id, date) so the diary row
// updates in place. Applied or not, the answer after validation is HTTP 200:
// `applied: false` with a reason is a result rather than an error.
//
// `applied: false` says which kind, because one message for every way this can
// decline is what made the feature feel broken: "Could not apply that, try
// rewording it" was shown for "extra spicy" and for a model answering in the
// wrong shape. The `code` is what the client says something specific about:
//
//   not_a_correction  the words have no calories in them
//   not_understood    the interpreter could not be read, twice
//   no_match          a redescribe whose corrected dish nothing could price
//   no_change         an adjustment that named nothing on the plate
//   failed            something threw

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { signedIn } from '../_shared/auth.ts'
import {
  dishIcon,
  isMeasuredServing,
  refineQuantity,
  resolveItem,
  unitQuantity,
  writeIngredients,
} from '../_shared/cascade.ts'
import {
  claimScan,
  createMeter,
  NotEntitled,
  requireEntitlement,
  ScanLimitReached,
} from '../_shared/entitlement.ts'
import { json } from '../_shared/http.ts'
import {
  estimateNutrition,
  interpretInstruction,
  type MockSteer,
  mockActive,
} from '../_shared/llm.ts'
import { readSessionId } from '../_shared/posthog.ts'
import { warmPrompts } from '../_shared/prompts.ts'
import { findRefinePart, matchingRefineParts, pricedReplacement } from '../_shared/refine.ts'

type RefineRequest = {
  food_log_id: string
  instruction: string
  mock?: MockSteer
}

/**
 * How much of a part a reduction has to account for before it takes the whole
 * thing off the plate. "No sambal" is a removal and the model prices it at
 * roughly what the sambal costs; well short of that the user asked for less
 * rather than none, and there is no undo on an ingredient.
 */
const REMOVES_THE_PART = 0.6

/**
 * A plate's portion as a correction leaves it: twentieths, like the quantity
 * rung, and inside what the portion stepper can show. The floor is the
 * stepper's own quarter, so a correction never sets an amount nobody could have
 * set by hand.
 */
const refinePortion = (q: number): number => Math.round(Math.min(20, Math.max(0.25, q)) * 20) / 20

/**
 * The entry this function reasons over: the row, the dish it holds, the portion
 * it is measured in, and the parts hanging off it. Exactly the select below,
 * named.
 */
type RefineEntry = {
  id: string
  user_id: string
  quantity: number
  /** How much of the plate was eaten. Only read when there are parts. */
  plate_quantity: number | string | null
  scan_id: string | null
  display_label: string | null
  food_id: string | null
  item_name: string | null
  base_kcal: number | null
  base_carbs_g: number | string | null
  base_protein_g: number | string | null
  base_fat_g: number | string | null
  serving_id: string | null
  serving_label: string | null
  serving_factor: number | null
  food_log_ingredients: Array<{
    id: string
    quantity: number
    grams: number | null
    serving_label: string | null
    display_label: string | null
    item_name: string | null
  }>
}

/** One row of `food_log_ingredient_details`, as this function reads it. */
type PartRow = {
  name: string | null
  quantity: number | string | null
  kcal: number | null
  carbs_g: number | string | null
  protein_g: number | string | null
  fat_g: number | string | null
  position: number | null
}

/**
 * Re-price an entry from the ingredients currently under it: the same rule tier 2
 * writes a decomposed plate with, where the parent's figures are the sum of the
 * parts at one portion. Running it again after an edit lets a correction change
 * the list and have the total follow, rather than binning the list.
 */
async function rebuildFromParts(
  db: SupabaseClient,
  entryId: string,
  name: string,
): Promise<{
  quantity: number
  kcal: number
  ingredients: Array<{ name: string; kcal: number; quantity: number }>
} | null> {
  const { data } = await db
    .from('food_log_ingredient_details')
    .select('name, quantity, kcal, carbs_g, protein_g, fat_g, position')
    .eq('food_log_id', entryId)
    .order('position')

  // Named for the same reason the entry above is: an untyped client hands back
  // a row it cannot describe, and every field read off it is unchecked.
  const rows = data as PartRow[] | null
  if (!rows?.length) return null

  const sum = rows.reduce(
    (total, row) => ({
      kcal: total.kcal + (row.kcal ?? 0),
      carbs: total.carbs + Number(row.carbs_g ?? 0),
      protein: total.protein + Number(row.protein_g ?? 0),
      fat: total.fat + Number(row.fat_g ?? 0),
    }),
    { kcal: 0, carbs: 0, protein: 0, fat: 0 },
  )
  // Zero is a plate, not a failure: a swap can make one ("plain water, not teh
  // tarik" on a drink logged alone), and refusing it here came after the part
  // was already renamed, leaving a list that no longer matched the total.
  if (!(sum.kcal >= 0)) return null

  const round1 = (value: number) => Math.round(value * 10) / 10

  // The parent is the sum of these parts, written onto the entry itself.
  const { error: updateError } = await db
    .from('food_logs')
    .update({
      // A plate rebuilt from its own parts is nothing in any catalogue, so both
      // references are cleared rather than left pointing at whatever the entry
      // used to be. Leaving `food_id` behind would attribute this total to a
      // dish that no longer describes it.
      food_id: null,
      serving_id: null,
      item_name: name,
      item_brand: null,
      item_place: null,
      base_kcal: Math.round(sum.kcal),
      base_carbs_g: round1(sum.carbs),
      base_protein_g: round1(sum.protein),
      base_fat_g: round1(sum.fat),
      base_fibre_g: null,
      base_sugar_g: null,
      base_sodium_mg: null,
      override_kcal: null,
      override_carbs_g: null,
      override_protein_g: null,
      override_fat_g: null,
      serving_label: '1 serving',
      serving_factor: 1,
      serving_grams: null,
      // The old food's volume would price spoons of the new one.
      serving_ml: null,
      quantity: 1,
      display_label: name,
    })
    .eq('id', entryId)
  if (updateError) return null

  return {
    quantity: 1,
    kcal: Math.round(sum.kcal),
    ingredients: rows.map((row) => ({
      name: row.name ?? '',
      kcal: row.kcal ?? 0,
      quantity: Number(row.quantity ?? 1),
    })),
  }
}

Deno.serve(async (req: Request) => {
  // A new isolate's one read of the stored prompts, under the sign-in check and
  // the scan limit rather than after them. Once per isolate, so free to start
  // before the caller is known.
  warmPrompts()
  const caller = await signedIn(req)
  if (caller instanceof Response) return caller
  const { userId } = caller

  let body: RefineRequest
  try {
    body = await req.json()
  } catch {
    return json({ ok: false, error: 'body is not JSON' }, 400)
  }
  const instruction = (body.instruction ?? '').trim().slice(0, 500)
  if (!body.food_log_id || !instruction) {
    return json({ ok: false, error: 'food_log_id and instruction are required' }, 400)
  }
  const mock = mockActive() ? body.mock : undefined

  const db = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  )

  // A model call like any other, so it asks the same two questions scan-meal
  // asks. Editing the portion by hand is not gated: no model is involved, and a
  // lapsed subscription should not trap somebody's diary behind a paywall.
  //
  // The whole endpoint is Pro, unlike the photographed plate reaching
  // `scan-meal`: the entry already exists and already has numbers on it, and
  // every figure this would change is editable by hand for nothing.
  //
  // The entry and its parts are asked for now and read after, so the two reads
  // overlap the entitlement and the claim instead of following them. Nothing
  // they return is used, or answered with, before the ownership check below;
  // the owner filter means another person's row is never even fetched.
  const entryRead = Promise.resolve(
    db
      .from('food_logs')
      .select(
        'id, user_id, quantity, plate_quantity, scan_id, display_label, food_id, ' +
          'item_name, base_kcal, base_carbs_g, base_protein_g, base_fat_g, ' +
          'serving_id, serving_label, serving_factor, ' +
          'food_log_ingredients(id, quantity, grams, serving_label, display_label, item_name)',
      )
      .eq('id', body.food_log_id)
      .eq('user_id', userId)
      .maybeSingle(),
  )
  // Behind the entry rather than beside it: most entries are one dish with no
  // parts, and for those there is nothing to read.
  const partsRead = entryRead.then(
    async ({ data }): Promise<{ data: Array<{ id: string; kcal: number | null }> | null }> =>
      (data as RefineEntry | null)?.food_log_ingredients?.length
        ? await db
            .from('food_log_ingredient_details')
            .select('id, kcal')
            .eq('food_log_id', body.food_log_id)
        : { data: [] },
  )
  try {
    await requireEntitlement(db, userId, 'refine')
    await claimScan(db, userId)
  } catch (error) {
    if (error instanceof NotEntitled) {
      return json(
        { ok: false, code: 'not_entitled', feature: error.feature, error: 'subscription required' },
        402,
      )
    }
    if (error instanceof ScanLimitReached) {
      return json(
        {
          ok: false,
          code: 'scan_limit',
          used: error.used,
          limit: error.dailyLimit,
          entitled: error.entitled,
          error: error.message,
        },
        429,
      )
    }
    throw error
  }
  const meter = createMeter({
    distinctId: userId,
    feature: 'scan-refine',
    sessionId: readSessionId(req),
  })

  // The entry, with enough context for the interpreter. service_role reads it,
  // so ownership is checked explicitly: this must not be a way to edit somebody
  // else's diary.
  //
  // The shape is declared rather than inferred. `createClient` here carries no
  // `Database` generic, so supabase-js gives up on the embedded relations and
  // every field comes back as an error union. One name for the row is also the
  // documentation for what this function needs from the diary.
  const { data } = await entryRead

  const entry = data as RefineEntry | null
  if (!entry || entry.user_id !== userId) {
    return json({ ok: false, error: 'entry not found' }, 404)
  }

  const parts = entry.food_log_ingredients
  const partName = (part: RefineEntry['food_log_ingredients'][number]) =>
    part.display_label ?? part.item_name ?? ''

  // The breakdown WITH its numbers. The interpreter is asked for a calorie
  // delta for one part, and it cannot compute a fraction of a portion it has
  // only been told the name of — see `RefineContext.ingredients`. Read behind
  // the entry above, and not at all when it has no parts.
  const partKcal = new Map<string, number>()
  if (parts.length) {
    const { data: rows } = await partsRead
    for (const row of (rows ?? []) as Array<{ id: string; kcal: number | null }>) {
      partKcal.set(row.id, Number(row.kcal ?? 0))
    }
  }

  /**
   * How much of the plate was eaten, and 1 where there is no plate to scale.
   *
   * A correction speaks about what was EATEN: "only 3 skewers" on a plate half
   * finished is three skewers, not six. So the interpreter is shown the parts at
   * their eaten amounts. A correction that is about to edit them folds the
   * portion in first, so the rows it writes are in the terms of the words it
   * read, and one that is declined leaves the portion where the user put it.
   * A correction to the amount alone goes through the portion instead: see the
   * quantity rung.
   */
  const plateQuantity = parts.length ? Number(entry.plate_quantity ?? 1) : 1
  const eaten = (amount: number, places: number) =>
    Math.round(amount * plateQuantity * 10 ** places) / 10 ** places

  /**
   * Write the plate's portion into its parts and the entry's own quantity, in
   * one transaction (`fold_plate_quantity`), and bring the rows in hand up to
   * date so every arm below reads what is now stored. Nothing to do for a plate
   * eaten whole.
   */
  const foldPlate = async () => {
    if (plateQuantity === 1) return
    const { error } = await db.rpc('fold_plate_quantity', { p_food_log_id: entry.id })
    if (error) throw error
    const [folded, row] = await Promise.all([
      db.from('food_log_ingredients').select('id, quantity').eq('food_log_id', entry.id),
      db.from('food_logs').select('quantity').eq('id', entry.id).single(),
    ])
    if (folded.error) throw folded.error
    if (row.error) throw row.error
    const quantities = new Map(
      ((folded.data ?? []) as Array<{ id: string; quantity: number | string }>).map((part) => [
        part.id,
        Number(part.quantity),
      ]),
    )
    for (const part of parts) part.quantity = quantities.get(part.id) ?? part.quantity
    entry.quantity = Number((row.data as { quantity: number | string }).quantity)
  }

  try {
    const interpretation = await interpretInstruction(
      {
        name: entry.display_label ?? entry.item_name ?? '',
        // What the entry counts. A plate with parts counts their sum at the share
        // of it that was eaten: the entry's own figure is the plate as it was
        // first written, and does not follow a part changed by hand since.
        kcal: parts.length
          ? Math.round(plateQuantity * [...partKcal.values()].reduce((sum, kcal) => sum + kcal, 0))
          : Math.round(
              Number(entry.base_kcal ?? 0) *
                Number(entry.serving_factor ?? 1) *
                Number(entry.quantity),
            ),
        quantity: eaten(Number(entry.quantity), 2),
        servingLabel: entry.serving_label ?? '1 serving',
        // The parts as eaten. See `plateQuantity`.
        ingredients: parts.map((part) => ({
          name: partName(part),
          quantity: eaten(Number(part.quantity), 4),
          kcal: (partKcal.get(part.id) ?? 0) * plateQuantity,
        })),
      },
      instruction,
      mock,
      meter,
    )

    // The eval row for every refine, applied or not: "what people correct" is
    // the scan-accuracy backlog sorted by pain.
    const recordRefine = (tier: number | null, foodId: string | null, quantity: number | null) =>
      db.from('food_scan_items').insert({
        user_id: userId,
        scan_id: entry.scan_id ?? entry.id,
        refine_instruction: instruction,
        resolved_tier: tier,
        resolved_food_id: foodId,
        quantity,
        food_log_id: entry.id,
      })

    if (interpretation.action === 'quantity') {
      // A plate with a portion is resized through the portion, which is the
      // number the user moves on the entry's own page: "half of it" on a plate
      // half eaten is a quarter of the plate, and the parts stay the plate as it
      // was served. The factor is of the meal as eaten, which is what the
      // interpreter was shown, so it applies to the portion as it stands.
      //
      // A plate eaten whole keeps the path below and rescales its parts. That is
      // where a build that has never heard of the portion reads its total from.
      if (plateQuantity !== 1) {
        const portion = refinePortion(plateQuantity * interpretation.factor)
        const { error } = await db
          .from('food_logs')
          .update({ plate_quantity: portion })
          .eq('id', entry.id)
        if (error) throw error
        await recordRefine(null, entry.food_id, portion)
        return json({
          ok: true,
          applied: true,
          action: 'quantity',
          quantity: Number(entry.quantity),
        })
      }

      // An entry measured in a unit ("100 g", "1 tbsp", written by the app with
      // a `measure:` id) counts that unit, not servings: 15 g is 0.15 of it and
      // 2 kg is 20. The servings clamp would turn half of 15 g into 25 g and
      // double 2 kg into 1 kg, so it is scaled within the column instead.
      const quantity = isMeasuredServing(entry.serving_id, entry.serving_label)
        ? unitQuantity(Number(entry.quantity) * interpretation.factor)
        : refineQuantity(Number(entry.quantity) * interpretation.factor)
      const { error } = await db.from('food_logs').update({ quantity }).eq('id', entry.id)
      if (error) throw error

      // Half the plate is half of everything on it: a breakdown describing a
      // full plate under an entry counting half is worse than none, and deleting
      // it threw away the only thing on the screen the user can edit part by
      // part.
      const applied = Math.max(0.01, quantity / Math.max(0.01, Number(entry.quantity)))
      for (const part of parts) {
        const current = Number(part.quantity)
        const scaled = refineQuantity(current * applied)
        await db
          .from('food_log_ingredients')
          // Never up on the way down. `refineQuantity` stops at a quarter, and a
          // part that a correction folded below one would grow when halved.
          .update({ quantity: applied < 1 ? Math.min(current, scaled) : scaled })
          .eq('id', part.id)
      }

      await recordRefine(null, entry.food_id, quantity)
      return json({ ok: true, applied: true, action: 'quantity', quantity })
    }

    if (interpretation.action === 'adjust' && parts.length) {
      // A plate with a breakdown is corrected through it: one row leaves or
      // joins the list, and the entry is re-priced from the sum of its parts the
      // way tier 2 built it, so the total and the list cannot drift apart.
      //
      // The old path added the delta to the entry's own figure and deleted the
      // breakdown to stop it contradicting the total.
      const matches = matchingRefineParts(parts, interpretation.part, partName)
      const match = matches.length === 1 ? matches[0] : undefined
      const swapped = findRefinePart(parts, interpretation.replaces, partName)

      // A failed swap must not fall through to resizing or adding the new food.
      if (
        (interpretation.replaces && !swapped) ||
        (!interpretation.replaces && matches.length > 1)
      ) {
        await recordRefine(null, entry.food_id, null)
        return json({
          ok: true,
          applied: false,
          code: 'no_change',
          reason: 'ingredient target was missing or ambiguous',
        })
      }

      /**
       * EVERY ARM THAT WRITES FOLDS THE PLATE FIRST (`foldPlate`), because the
       * numbers it writes are in the eaten terms the interpreter was shown. Not
       * once up front: a correction that is declined, whether nothing on the
       * plate answered or a replacement could not be priced, must leave the
       * plate's portion where the user put it. An arm added here has to fold
       * only once it knows it will write.
       *
       * Whether any arm of the chain below actually moved something. The chain
       * has holes in it, and falling through all of them used to be
       * indistinguishable from succeeding: `rebuildFromParts` on an untouched
       * list is a no-op arithmetically but still renames the entry, clears its
       * `food_id` and answers `applied: true`.
       */
      let changed = true

      if (swapped && interpretation.part) {
        // Keep the measured portion and price the replacement itself. A fixed
        // 50/20/30 macro split made chicken mostly carbohydrate after a swap.
        const grams = swapped.grams == null ? null : Number(swapped.grams)
        const nutrition = await estimateNutrition(
          {
            name: interpretation.part,
            specific_query: interpretation.part,
            generic_query: interpretation.part,
            count: 1,
            grams,
            components: [],
            serving_hint: grams == null ? (swapped.serving_label ?? '1 serving') : '1 serving',
            kcal_low: 0,
            kcal_high: 0,
            confidence: 1,
            suggested_edits: [],
            icon: null,
          },
          mock,
          meter,
        )
        if (!pricedReplacement(nutrition, grams)) throw new Error('could not price replacement')
        // Priced per unit, so the pricing does not care which terms the plate is
        // in. The amount it keeps does, and it is read after the fold.
        await foldPlate()
        const held = Number(swapped.quantity)
        const { error } = await db
          .from('food_log_ingredients')
          .update({
            // The new food is nothing in any catalogue, so the reference goes
            // rather than being left pointing at what this part used to be.
            food_id: null,
            serving_id: null,
            item_name: interpretation.part.slice(0, 120),
            base_kcal: Math.round(nutrition.kcal),
            base_carbs_g: nutrition.carbs_g,
            base_protein_g: nutrition.protein_g,
            base_fat_g: nutrition.fat_g,
            serving_label: '1 serving',
            serving_factor: 1,
            quantity: held,
            display_label: interpretation.part.slice(0, 120),
          })
          .eq('id', swapped.id)
        if (error) throw error
      } else if (match && interpretation.total) {
        // The user said how many there ARE. "Only 3 skewers" sets that part to
        // three and leaves the rest of the plate alone — read as a change it
        // would be nine, and read as a portion of the whole dish (which is
        // where it used to land) it halved the lontong nobody mentioned.
        await foldPlate()
        await db
          .from('food_log_ingredients')
          .update({ quantity: refineQuantity(interpretation.total) })
          .eq('id', match.id)
      } else if (match && interpretation.count) {
        // The user counted them out. "Two more skewers" is two more skewers,
        // not the model's calorie estimate for two skewers divided by what one
        // costs — that arithmetic turned seven into ten.
        await foldPlate()
        const next = Number(match.quantity) + interpretation.count
        if (next <= 0) {
          await db.from('food_log_ingredients').delete().eq('id', match.id)
        } else {
          await db
            .from('food_log_ingredients')
            .update({ quantity: refineQuantity(next) })
            .eq('id', match.id)
        }
      } else if (interpretation.kcal_delta > 0 && match) {
        // More of something already on the plate, with no number given. Adding
        // a SECOND satay row would leave the user with two steppers for one
        // thing and a list that reads like the scan saw double.
        await foldPlate()
        const { data: rows } = await db
          .from('food_log_ingredient_details')
          .select('kcal, quantity')
          .eq('id', match.id)
          .single()
        const perUnit = rows?.kcal ? rows.kcal / Math.max(0.01, Number(rows.quantity)) : 0
        const extra = perUnit > 0 ? Math.max(1, Math.round(interpretation.kcal_delta / perUnit)) : 1
        await db
          .from('food_log_ingredients')
          .update({ quantity: refineQuantity(Number(match.quantity) + extra) })
          .eq('id', match.id)
      } else if (interpretation.kcal_delta < 0 && match) {
        // Less of something, with no number given, so how much less decides
        // whether the part goes or shrinks. It used to always go, which is right
        // for "no sambal" and destructive otherwise: a small reduction took a
        // 384 kcal row of satay off the plate, and there is no undo.
        await foldPlate()
        const { data: row } = await db
          .from('food_log_ingredient_details')
          .select('kcal, quantity')
          .eq('id', match.id)
          .single()
        // Not `partKcal`: that name is the map above, and shadowing it here
        // hid which of the two a reader was looking at.
        const partCost = Number(row?.kcal ?? 0)
        const removed = Math.abs(interpretation.kcal_delta)

        if (partCost <= 0 || removed >= partCost * REMOVES_THE_PART) {
          await db.from('food_log_ingredients').delete().eq('id', match.id)
        } else {
          const current = Number(row?.quantity ?? 1)
          const left = current * (1 - removed / partCost)
          await db
            .from('food_log_ingredients')
            // Never more than it was: a part folded below a quarter would
            // otherwise come back up to a quarter when asked for less.
            .update({ quantity: Math.min(current, refineQuantity(Math.max(0.25, left))) })
            .eq('id', match.id)
        }
      } else if (interpretation.kcal_delta < 0 && !interpretation.part && parts.length > 1) {
        // Something was removed and no part answers to the name. Take it off
        // the plate as a whole rather than pretending the list still adds up:
        // the largest part shrinks by the delta, which is where a removed
        // portion most likely came from.
        const biggestPart = async () => {
          const { data: rows } = await db
            .from('food_log_ingredient_details')
            .select('id, kcal, quantity')
            .eq('food_log_id', entry.id)
            .order('kcal', { ascending: false })
            .limit(1)
          return rows?.[0]
        }
        let biggest = await biggestPart()
        if (biggest && biggest.kcal > 0) {
          // Folded only once there is something to take the reduction out of,
          // and read again, since the fold moved every part. Scaling them all by
          // one number leaves the biggest the biggest.
          if (plateQuantity !== 1) {
            await foldPlate()
            biggest = (await biggestPart()) ?? biggest
          }
          const perUnit = biggest.kcal / Math.max(0.01, Number(biggest.quantity))
          const next = refineQuantity(
            Math.max(0.25, (biggest.kcal + interpretation.kcal_delta) / Math.max(1, perUnit)),
          )
          // Never more than it was, for the reason the arm above gives.
          await db
            .from('food_log_ingredients')
            .update({ quantity: Math.min(Number(biggest.quantity), next) })
            .eq('id', biggest.id)
        } else {
          // A breakdown whose parts all cost nothing. Nothing to take the
          // reduction out of, and saying so is better than re-pricing a plate
          // that did not move.
          changed = false
        }
      } else if (interpretation.kcal_delta > 0) {
        // An addition: its own row, priced by the model's delta for that one
        // thing, with an Atwater-consistent split so the parent's macros stay
        // internally honest.
        //
        // Whole, on a plate in eaten terms: "add a fried egg" to a plate half
        // eaten is an egg, not half of one.
        await foldPlate()
        const added = interpretation.part ?? instruction
        const kcal = Math.round(interpretation.kcal_delta)
        await db.from('food_log_ingredients').insert({
          food_log_id: entry.id,
          food_id: null,
          serving_id: null,
          item_name: added.slice(0, 120),
          base_kcal: kcal,
          base_carbs_g: Math.round((kcal * 0.5) / 4),
          base_protein_g: Math.round((kcal * 0.2) / 4),
          base_fat_g: Math.round((kcal * 0.3) / 9),
          serving_label: '1 serving',
          serving_factor: 1,
          quantity: 1,
          display_label: added.slice(0, 120),
          position: parts.length,
        })
      } else {
        changed = false
      }

      if (!changed) {
        await recordRefine(null, entry.food_id, null)
        return json({
          ok: true,
          applied: false,
          code: 'no_change',
          reason: 'nothing on the plate answered to that',
        })
      }

      const rebuilt = await rebuildFromParts(db, entry.id, interpretation.name)
      if (!rebuilt) throw new Error('could not re-price the plate')

      // No food id: a plate rebuilt from its own parts is not a catalogue row.
      await recordRefine(2, null, rebuilt.quantity)
      return json({
        ok: true,
        applied: true,
        action: 'adjust',
        entry: {
          id: entry.id,
          foodId: null,
          name: interpretation.name,
          quantity: rebuilt.quantity,
          kcal: rebuilt.kcal,
          ingredients: rebuilt.ingredients,
        },
      })
    }

    if (interpretation.action === 'adjust') {
      // The same dish, one part changed. The base stays the catalogue figure the
      // entry already trusts and only the delta is the model's, so "no sambal"
      // cannot re-guess the whole plate. Macros scale proportionally, which keeps
      // Atwater consistency by construction.
      //
      // The delta is for the whole correction, so it is divided by the portion
      // count before being added to one portion, which the quantity multiplies
      // again. Added flat, "add a fried egg" to half a plate put half an egg on
      // it.
      // An entry measured in a unit (15 g, 30 tbsp) counts that unit, and its
      // quantity is no number of portions: the servings clamp below turned 15 g
      // into 25 g and 30 tbsp into 10. Its whole amount is folded into the one
      // serving the adjusted row becomes, and the quantity is 1.
      const measured = isMeasuredServing(entry.serving_id, entry.serving_label)
      const factor = Number(entry.serving_factor ?? 1) * (measured ? Number(entry.quantity) : 1)
      const portionKcal = Number(entry.base_kcal ?? 0) * factor
      const perPortionDelta = measured
        ? interpretation.kcal_delta
        : interpretation.kcal_delta / Math.max(0.25, Number(entry.quantity))
      const target = Math.max(20, Math.round(portionKcal + perPortionDelta))
      const scale = target / Math.max(1, portionKcal)
      const round1 = (value: number) => Math.round(value * 10) / 10

      // The adjusted figures replace the entry's own and the quantity does not
      // move. It used to, because the row was a shared estimate deduped on the
      // name; nothing is shared now, so the portion count the user chose is left
      // where they put it.
      //
      // The portion collapses to "1 serving" because these numbers are no longer
      // per a catalogue serving that a factor scales: the factor is already in
      // them via `portionKcal`, so a "Half" label would double the discount.
      const quantity = measured ? 1 : refineQuantity(Number(entry.quantity))
      const { error: updateError } = await db
        .from('food_logs')
        .update({
          food_id: null,
          serving_id: null,
          item_name: interpretation.name,
          item_brand: null,
          // `item_icon_*` deliberately does NOT move with the name here, which
          // is the one place it does not. An adjust is this plate re-priced
          // ("no sambal", "half of it"), so the drawing is still a drawing of
          // what is on it; a redescribe below is a different food and rewrites
          // it. See "Rules you must not break" in the README.
          item_place: null,
          base_kcal: target,
          base_carbs_g: round1(Number(entry.base_carbs_g ?? 0) * factor * scale),
          base_protein_g: round1(Number(entry.base_protein_g ?? 0) * factor * scale),
          base_fat_g: round1(Number(entry.base_fat_g ?? 0) * factor * scale),
          base_fibre_g: null,
          base_sugar_g: null,
          base_sodium_mg: null,
          serving_label: '1 serving',
          serving_factor: 1,
          serving_grams: null,
          serving_ml: null,
          quantity,
          display_label: interpretation.name,
        })
        .eq('id', entry.id)
      if (updateError) throw updateError

      // The parts list described the pre-adjustment plate.
      await db.from('food_log_ingredients').delete().eq('food_log_id', entry.id)

      await recordRefine(null, null, quantity)
      return json({
        ok: true,
        applied: true,
        action: 'adjust',
        entry: {
          id: entry.id,
          foodId: null,
          name: interpretation.name,
          quantity,
          kcal: Math.round(target * quantity),
          ingredients: [],
        },
      })
    }

    if (interpretation.action === 'redescribe') {
      const scanId = entry.scan_id ?? crypto.randomUUID()
      const item = interpretation.item
      const resolved = await resolveItem(db, scanId, item, mock, meter)
      // Nothing could price the corrected dish. An archetype floor here always
      // answered, so a correction the cascade could not resolve replaced a real
      // entry with a generic "Mixed meal". The entry is untouched instead.
      if (!resolved) {
        await recordRefine(null, null, null)
        return json({ ok: true, applied: false, code: 'no_match', reason: 'nothing matched' })
      }

      // Matched the way `writeEntry` matches it, so a redescribed entry and a
      // freshly scanned one carrying the same dish end up with the same drawing.
      const itemIcon = dishIcon(resolved)

      const { error } = await db
        .from('food_logs')
        .update({
          food_id: resolved.food.id,
          serving_id: resolved.food.serving_id,
          // The whole snapshot, because a redescribe is a different food: every
          // number the entry carries described the dish that was just corrected
          // away. Leaving any of them behind would put the old plate's macros
          // under the new plate's name.
          item_name: resolved.food.name,
          item_brand: null,
          // The dish's own drawing, rewritten with the name it belongs to. The
          // invariant is that these two columns move together: leaving the old
          // one behind would put a picture of the corrected-away plate under
          // the new plate's name, which is the same bug the snapshot below is
          // rewritten wholesale to avoid.
          item_icon_set: itemIcon?.set ?? null,
          item_icon_name: itemIcon?.name ?? null,
          item_place: resolved.food.place,
          base_kcal: Math.round(resolved.food.kcal),
          base_carbs_g: resolved.food.carbs,
          base_protein_g: resolved.food.protein,
          base_fat_g: resolved.food.fat,
          base_fibre_g: resolved.food.fibre,
          base_sugar_g: resolved.food.sugar,
          base_sodium_mg: resolved.food.sodium,
          serving_label: resolved.food.servingLabel,
          serving_factor: 1,
          serving_grams: resolved.food.servingGrams,
          // Nothing in the catalogue answer states a volume; the app reads one
          // off the new label next time the entry is opened.
          serving_ml: null,
          quantity: resolved.quantity,
          // All of it: the corrected dish was described from the meal as eaten
          // (see `plateQuantity`), so its new parts already are what was eaten.
          plate_quantity: 1,
          display_label: resolved.displayLabel,
          scan_id: scanId,
          // The USER's picture of this plate, which is a different question
          // from what the food looks like: it described the old food, as the
          // breakdown below did, and there is nothing to re-choose it from.
          // Cleared, and the detail screen has a picker.
          icon_set: null,
          icon_name: null,
        })
        .eq('id', entry.id)
      if (error) throw error

      // The breakdown describes the OLD food now; replace it wholesale.
      await db.from('food_log_ingredients').delete().eq('food_log_id', entry.id)
      const ingredients = await writeIngredients(db, entry.id, resolved.ingredients ?? [])

      await recordRefine(resolved.tier, resolved.food.id, resolved.quantity)
      return json({
        ok: true,
        applied: true,
        action: 'redescribe',
        entry: {
          id: entry.id,
          foodId: resolved.food.id,
          name: resolved.displayLabel ?? resolved.food.name,
          quantity: resolved.quantity,
          tier: resolved.tier,
          ingredients,
        },
      })
    }

    await recordRefine(null, null, null)
    return json({
      ok: true,
      applied: false,
      code: interpretation.code === 'unusable' ? 'not_understood' : 'not_a_correction',
      reason: interpretation.reason,
    })
  } catch (error) {
    console.error('[scan-refine] failed:', error)
    return json({
      ok: true,
      applied: false,
      code: 'failed',
      reason: error instanceof Error ? error.message : 'could not apply the correction',
    })
  }
})
