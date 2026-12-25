// The resolution cascade, shared by scan-meal and scan-refine. One vision item
// resolves to one entry, and the tiers are tried in this order:
//
//   2. component breakdown    each visible part to its own catalogue row, summed
//   1. catalogue match        search, verifier pick, kcal band check
//   3. nearest dish, rescaled right identity, wrong amount: adjust quantity
//   4. LLM nutrition          numbers only, Atwater-checked; no row is written
//
// Tier 2 outranks tier 1 for composite scenes, and stays all-or-nothing: either
// every part resolves and the sum lands in band, or the plate falls through to
// the dish tiers. The parent's macros are the catalogue sum of its parts, so the
// diary and the breakdown cannot disagree.
//
// There is no floor under tier 4, and there used to be: tier 5 wrote a terminal
// "Mixed meal" at 600 kcal that needed no model and no network. A roughly logged
// meal is indistinguishable on the day, and in every total built from it, from
// one the app actually recognised, so a failed scan quietly became calories the
// user never ate and never knew to check. `resolveItem` returns null when
// nothing fits, and the row on Today offers another go.

import type { SupabaseClient } from '@supabase/supabase-js'
import { writeBehind } from './background.ts'
import { type CatalogueFood, type CatalogueProduct, searchFoods } from './catalogue.ts'
import type { Meter } from './entitlement.ts'
import { iconFor } from './icon-match.ts'
import { type IconChoice, knownIcon } from './icons.ts'
import {
  estimateNutrition,
  type MockSteer,
  type Nutrition,
  type NutritionLabel,
  pickCandidate,
  type VisionItem,
} from './llm.ts'
import type { LocationColumns } from './location.ts'
import {
  boundGramsToServing,
  defaultMacros,
  isWholeMealServing,
  MAX_KCAL_PER_G,
  namesAPortion,
  namesOneArticle,
  PORTION_OVER_SERVING,
  plausibleForGrams,
  rowIsMeatier,
  servingGrams,
  servingUnitCount,
} from './portion.ts'

/**
 * A food, as everything downstream of resolution needs it. The snapshot an
 * entry keeps: a foreign key cannot cross into D1, so the numbers travel with
 * the entry rather than being joined back at read time. `id` is null for a
 * tier-4 estimate, which is numbers rather than a row.
 */
export type FoodRow = {
  /** Soft reference into the catalogue, for provenance. Null for an estimate. */
  id: string | null
  name: string
  /** Per ONE base serving, exactly as the catalogue quotes them. */
  kcal: number
  carbs: number
  protein: number
  fat: number
  fibre: number | null
  sugar: number | null
  sodium: number | null
  place: string | null
  /** The portion these numbers are per, and what it weighs when known. */
  servingLabel: string
  servingGrams: number | null
  /** Soft too. The cascade only ever picks a row's default serving. */
  serving_id: string | null
  /**
   * The catalogue row's own drawing, when it has one. Null for an estimate,
   * which is numbers rather than a row, and `writeEntry` matches on the name
   * instead.
   */
  icon: IconChoice | null
}

export type Ingredient = {
  food: FoodRow
  quantity: number
  displayLabel: string | null
  /**
   * What one of the part weighs, when the model said. Carried to the row so the
   * breakdown reads "6 x 25 g" rather than "x 6", which is what a person can
   * check against the plate in front of them.
   */
  grams: number | null
}

export type Resolved = {
  tier: 1 | 2 | 3 | 4
  food: FoodRow
  quantity: number
  /** Kept when the row's own name is generic (an estimate row). */
  displayLabel: string | null
  /** Tier 2 only: the parts the parent's sum came from. */
  ingredients?: Ingredient[]
}

/**
 * Whatever was thrown, as one readable line. Half of what reaches a catch here
 * is a PostgREST error, which is a plain object and renders as "[object
 * Object]".
 */
export const describe = (error: unknown): string => {
  if (error instanceof Error) return error.message
  if (error && typeof error === 'object') {
    const { message, code, details, hint } = error as Record<string, unknown>
    if (message || code) {
      return [code, message, details, hint].filter(Boolean).join(' | ')
    }
    return JSON.stringify(error)
  }
  return String(error)
}

// Quarter steps, not two decimals. The rescale ratio is one rough estimate
// divided by another, so "1.08 servings" is precision the data does not have.
// Quarters match how people talk about portions, and anything near 1 is 1.
export const clampQuantity = (q: number): number =>
  Math.round(Math.min(3.0, Math.max(0.5, q)) * 4) / 4

/**
 * Twenty rather than three: a 600 ml drink priced per fluid ounce is 20 of them,
 * which is the far side of the largest thing anybody drinks in one go. Still a
 * bound, because the numerator is the model's guess at a weight, and a guess
 * wrong by a factor should not buy an unbounded multiple.
 */
export const MEASURED_QUANTITY_MAX = 20

/**
 * The same quarter steps, for a row whose serving is a MEASUREMENT rather than a
 * helping: "1 fl oz", "100 g", "3.0 oz".
 *
 * Three is the right ceiling for a helping, because nobody is served eleven of
 * one. It is the wrong ceiling for a unit of measure, where the multiple is a
 * conversion rather than an appetite: the README's own example, "100 g" of a
 * dish against a 450 g plate, is 4.5 servings whatever either party thinks it
 * costs, and `clampQuantity` was quietly making it 3.
 *
 * A photographed latte is what found it. The catalogue holds USDA drink rows
 * published per fluid ounce, and one of them, "Coffee, Iced Latte" at 30 g and
 * 8 kcal, won the search. The glass held 350 g, so the conversion is 11.7 of
 * them; the clamp cut that to 3 and the diary got "Coffee, Iced Latte x3" at 24
 * kcal for a drink holding about 180. Both halves of that entry were wrong and
 * neither looked like an error: the number was too small to trip a calorie gate
 * and the portion count was the only thing on screen that read as strange.
 *
 * Hundreds of imported drink rows are published this way, so it is a shape
 * rather than a row. `pnpm foods:servings` moves the flag off the measurement
 * wherever the row already carries a real portion, and this prices the rest
 * honestly, including whatever the next bulk load brings back with it.
 *
 * `namesAPortion` already tells a helping from a measurement and the components
 * tier already asks it before capping a weight; the dish tier is where it was
 * missing.
 */
export const measuredQuantity = (q: number): number =>
  Math.round(Math.min(MEASURED_QUANTITY_MAX, Math.max(0.25, q)) * 4) / 4

/**
 * The same clamp for a fix-by-typing edit: wider, and in twentieths. A refine
 * factor comes from what the person typed, so it needs the finer step: "more
 * like 400 calories" against a 365 kcal entry is 1.096, which quarters round
 * back to no change at all.
 */
export const refineQuantity = (q: number): number =>
  Math.round(Math.min(10, Math.max(0.25, q)) * 20) / 20

/**
 * A refined amount for an entry measured in a unit, where the quantity counts
 * grams by the hundred or spoons rather than servings. Above zero, two
 * decimals, and at most 20: the column takes 100, but every app build in a
 * store steps a quantity up to 20 and clamps to it on the next tap, so the app
 * never writes more (`stepFor` in its `lib/measures.ts`).
 */
export const unitQuantity = (q: number): number =>
  Math.round(Math.min(20, Math.max(0.01, q)) * 100) / 100

/**
 * Whether an entry counts a UNIT rather than servings of a dish: grams by the
 * hundred, spoons, cups. The app's own unit portions carry a `measure:` id, and
 * a catalogue row that is nothing but a unit ("100 g", "1 tbsp", "1.0 cup") is
 * stepped as one too, so both are read. The same test as `measureOf` in the
 * app's `lib/measures.ts`; a portion that only happens to be measured ("2 tbsp
 * (32 g)") is a portion.
 */
export function isMeasuredServing(servingId: string | null, label: string | null): boolean {
  if (servingId?.startsWith('measure:')) return true
  const match = (label ?? '')
    .trim()
    .toLowerCase()
    .match(/^(\d+(?:\.0+)?)\s*(g|ml|oz|fl oz|tsp|tbsp|cup)$/)
  if (!match) return false
  const block = match[2] === 'g' || match[2] === 'ml' ? 100 : 1
  return Number(match[1]) === block
}

/**
 * A query, folded the way the catalogue folds it, or the empty string when
 * nothing is left worth asking about. An approximation of the Worker's own
 * `normalize`: that one decides what matches, this only decides whether a round
 * trip is worth making.
 */
const usable = (q: string | null | undefined): string => {
  const norm = (q ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  return norm.length >= 2 ? norm : ''
}

/** The head noun fallback: "chicken fried rice" → "rice". */
const headNoun = (q: string): string => {
  const words = usable(q).split(' ')
  return words.length > 1 ? (words.at(-1) ?? '') : ''
}

export type SearchRow = {
  id: string
  name: string
  brand: string | null
  kcal: number
  carbs_g: number | null
  protein_g: number | null
  fat_g: number | null
  fibre_g: number | null
  sugar_g: number | null
  sodium_mg: number | null
  place: string | null
  default_serving_id: string | null
  serving_label: string | null
  serving_grams: number | null
  icon_set: string | null
  icon_name: string | null
}

/**
 * The catalogue search, shaped to what the cascade needs. It carries the macros
 * as well as the calories, so a tier that has chosen a row needs no second query
 * to price it.
 *
 * Null when the catalogue could not be reached. Every tier treats that like an
 * empty answer, since there are tiers below either way, but only an empty answer
 * is a miss: recording an unreachable catalogue put "steamed white rice",
 * "shrimp" and "spaghetti" on the widening backlog during one bad minute.
 */
async function search(q: string, limit: number): Promise<SearchRow[] | null> {
  const foods = await searchFoods(q, limit)
  if (foods === null) return null

  // The Worker already shapes a food the way `food_details` did, so this
  // renames rather than derives. Deriving it again is how the two ends of one
  // seam start disagreeing about which portion is the base.
  return foods
    .map(
      (f: CatalogueFood): SearchRow => ({
        id: f.id,
        name: f.name,
        brand: f.brand,
        kcal: f.kcal,
        carbs_g: f.carbs_g,
        protein_g: f.protein_g,
        fat_g: f.fat_g,
        fibre_g: f.fibre_g,
        sugar_g: f.sugar_g,
        sodium_mg: f.sodium_mg,
        place: f.place,
        default_serving_id: f.default_serving_id,
        serving_label: f.serving_label,
        serving_grams: f.serving_g,
        icon_set: f.icon_set,
        icon_name: f.icon_name,
      }),
    )
    .filter((r) => r.id && r.serving_label && r.kcal !== null)
}

/**
 * What one serving of a row weighs: the stated weight first, the label only as a
 * fallback. `servingGrams` answers for "100 g" and "1 bowl (400 g)" and gives up
 * on "1 plate", which is how nearly every curated Malaysian dish states its
 * portion, so reading the label alone logged a half plate as a whole one.
 */
const rowGrams = (row: SearchRow): number | null =>
  row.serving_grams ?? servingGrams(row.serving_label)

const asFood = (r: SearchRow): FoodRow => ({
  id: r.id,
  name: r.name,
  kcal: r.kcal,
  carbs: Number(r.carbs_g ?? 0),
  protein: Number(r.protein_g ?? 0),
  fat: Number(r.fat_g ?? 0),
  fibre: r.fibre_g ?? null,
  sugar: r.sugar_g ?? null,
  sodium: r.sodium_mg ?? null,
  place: r.place ?? null,
  servingLabel: r.serving_label ?? '1 serving',
  servingGrams: rowGrams(r),
  serving_id: r.default_serving_id,
  // Checked rather than copied: `icon_set` is a Postgres enum on `food_logs`,
  // so a set D1 has and this app does not would fail the whole insert.
  icon: knownIcon(r.icon_set, r.icon_name),
})

/**
 * What one unit of a candidate row costs, and how much confidence that deserves.
 *
 * By weight: the row states what its serving weighs, so pricing the model's
 * `grams` is multiplication and nothing depends on the model's calorie guess.
 *
 * By unit: the row is countable, so its figure divided by that count is what one
 * costs. The answer for the two thirds of the catalogue measured in cups.
 */
type Priced = {
  row: SearchRow
  /** What ONE of the thing costs, converted from whichever the row could answer. */
  kcal: number
  byWeight: boolean
  /** How many of the thing one serving of the row holds. 1 when it is one. */
  units: number
}

export const priceRow = (row: SearchRow, grams: number | null): Priced => {
  const perServing = rowGrams(row)
  const units = servingUnitCount(row.serving_label)
  if (grams && perServing) {
    return { row, kcal: (row.kcal / perServing) * grams, byWeight: true, units }
  }
  return { row, kcal: row.kcal / units, byWeight: false, units }
}

/**
 * Grams of protein this row would put on the plate for a part of this size. The
 * same two paths `priceRow` takes, because it has to be the same arithmetic. A
 * row with no stated weight is handed over whole, which is how a part named
 * "steamed white rice" came to carry 27.5 g of protein.
 */
const rowProteinFor = (row: SearchRow, grams: number | null): number | null => {
  if (row.protein_g === null) return null
  const perServing = rowGrams(row)
  if (grams && perServing) return (Number(row.protein_g) / perServing) * grams
  return Number(row.protein_g) / servingUnitCount(row.serving_label)
}

/**
 * A row that is one of the thing, so an entry can point at it and let the
 * catalogue's figure stand. `units === 1` says the row is not priced by the ten,
 * and `!byWeight` says its figure was not rescaled to the model's grams.
 */
const isWholeUnit = (fit: Priced): boolean => !fit.byWeight && fit.units === 1

/**
 * What one of this part weighs when the row it matched is one of the thing, and
 * null when the row is a helping like any other.
 *
 * `bestFit` prices by weight whenever both sides state one, which is right for a
 * helping and wrong for an article: the catalogue knows what a Filet-O-Fish
 * weighs and a photograph does not, so scaling its 330 kcal up to a guessed
 * 180 g charged 418. Returning the weight rather than a boolean lets the caller
 * re-price the row and label the ingredient with the article's own weight.
 *
 * Upwards only, and only as far as the helping cap allows, so the two hand off
 * cleanly at `PORTION_OVER_SERVING`. Under the article's weight nothing happens,
 * because a weight may only bound a figure downwards.
 *
 * The dish tier never had this bug: `SAME_PORTION_LOW`/`HIGH` let the row stand
 * when the two weights are within 0.7-1.4 of each other.
 */
export const oneArticleGrams = (fit: Priced | null, grams: number | null): number | null => {
  if (!fit || !grams || !namesOneArticle(fit.row.serving_label)) return null
  const article = rowGrams(fit.row)
  if (!article || grams < article || grams > article * PORTION_OVER_SERVING) return null
  return article
}

/**
 * The rows a part of a meal may be priced from: two checks about identity, where
 * everything in `bestFit` is about size.
 *
 * A part is not priced from a food made of something else. Every other gate is a
 * calorie gate, so an omelette was priced from pan-fried Canadian bacon, which
 * fit the calories to three percent and tripled the protein. `rowIsMeatier`
 * compares protein's share of energy.
 *
 * A part is not charged for a whole plate. A row with no stated weight cannot be
 * asked for a helping, so a 600 kcal "1 plate" row would charge one component
 * for the whole meal.
 *
 * Neither check is redundant: a nasi lemak against its own coconut rice is 11%
 * protein against 6%, well inside the composition gate.
 *
 * The plate rule is scoped to weightless rows rather than every plate-shaped
 * label, which also threw out "Rice, Coconut Milk (Nasi Lemak)".
 *
 * A rejected part falls back to the model's figures, so this costs an estimate
 * rather than a missing part. The dish tier does not use it, and must not: a
 * dish is allowed to contain meat.
 */
export function componentCandidates(
  rows: SearchRow[],
  /** What the model said one unit of the part holds, and what it weighs. */
  part: { protein_g: number | null; kcal: number; grams: number | null } | null = null,
): SearchRow[] {
  // No weight required: the share test does not need one, and insisting on it
  // switched the check off for exactly the rows charged in full.
  const claim =
    part && part.protein_g !== null ? { protein: part.protein_g, kcal: part.kcal } : null

  return rows.filter((row) => {
    // Would this row be charged whole? `priceRow` converts by weight only when
    // both sides have one, and a full plate is not a part of a meal.
    if ((!part?.grams || !rowGrams(row)) && isWholeMealServing(row.serving_label)) return false

    // Composition needs no weight from either side: a share of energy is scale
    // free. Only the size of the disagreement needs arithmetic, and
    // `rowProteinFor` does it the way the pricing will.
    const contributed = rowProteinFor(row, part?.grams ?? null)
    if (!claim || contributed === null) return true
    return !rowIsMeatier(
      { protein: Number(row.protein_g), kcal: row.kcal },
      { protein: claim.protein, kcal: claim.kcal },
      contributed - claim.protein,
    )
  })
}

/**
 * The candidate closest in size to what the model described, or null.
 *
 * The gate is physical rather than a band around the model's calorie figure: a
 * row is eligible if what it charges for this many grams is a believable energy
 * density, and only then is the model's figure a tie-break. As a band it turned
 * one bad guess into a bad entry, excluding the catalogue's own 36 kcal a satay
 * stick because the model had said 180.
 *
 * Identity is `componentCandidates`' business.
 */
export function bestFit(rows: SearchRow[], grams: number | null, kcal: number): Priced | null {
  const priced = rows.map((row) => priceRow(row, grams))
  if (kcal <= 0) {
    // A part the model named and weighed but did not price. Relevance order is
    // the only ranking left, so take the top hit that is not absurd for the
    // weight and nothing otherwise: falling back to the top row regardless is
    // how 50 g of meatball became a 720 kcal row.
    if (!grams) return priced[0] ?? null
    return priced.find((c) => plausibleForGrams(c.kcal, grams)) ?? null
  }
  return (
    priced
      .filter((candidate) => {
        // Physically possible for this weight, which catches the different
        // food under a similar name: search ranks by name, so "white rice" can
        // top-rank rice flour.
        if (grams && !plausibleForGrams(candidate.kcal, grams)) return false
        // And in the same order of magnitude as the model said, which is worth
        // something now the model's figure agrees with its own weight. Wide,
        // because the point is to throw out a row that is not this food at all:
        // 40 g of lettuce matched a 140 kcal row.
        const ceiling = grams ? 2.5 : 2
        return candidate.kcal >= kcal * 0.25 && candidate.kcal <= kcal * ceiling
      })
      // Closest in log space, so half- and double-sized rows lose to one that
      // is nearly right in either direction.
      .sort((a, b) => Math.abs(Math.log(a.kcal / kcal)) - Math.abs(Math.log(b.kcal / kcal)))[0] ??
    null
  )
}

/**
 * A food the catalogue could not answer for, as numbers rather than a row. Pure:
 * no id, no round trip, no failure mode. It used to create a shared `foods` row
 * so two people photographing the same unlisted dish shared one estimate, which
 * was never worth much: a guess reused is still a guess.
 */
function estimateRow(input: {
  name: string
  kcal: number
  carbs: number
  protein: number
  fat: number
  /** Only a photographed panel knows these; a guess leaves them null. */
  fibre?: number | null
  sugar?: number | null
  sodium?: number | null
}): FoodRow {
  return {
    id: null,
    name: input.name,
    kcal: Math.round(input.kcal),
    carbs: input.carbs,
    protein: input.protein,
    fat: input.fat,
    fibre: input.fibre ?? null,
    sugar: input.sugar ?? null,
    sodium: input.sodium ?? null,
    place: null,
    servingLabel: '1 serving',
    servingGrams: null,
    serving_id: null,
    icon: null,
  }
}

/** Written behind the answer: only the catalogue backlog reads these. */
function recordMisses(db: SupabaseClient, scanId: string, queries: string[]) {
  if (queries.length) {
    writeBehind(
      'cascade',
      db.from('food_scan_misses').insert(queries.map((q) => ({ scan_id: scanId, query: q }))),
    )
  }
}

/**
 * Whether a priced breakdown is a breakdown of the meal the model bounded, and
 * if not, which way it is wrong.
 *
 * The parts and the band are two answers from the same model, and the
 * breakdown is the one that is wrong when they disagree: a basket of wings came
 * back as celery and a pot of dip, priced at 160 kcal against the model's own
 * 780-900 band. Tolerances are loose, because a band is not a measurement
 * either. Failing this drops to the dish tier, which prices the whole plate at
 * once.
 *
 * Part of a plate is read both ways on the low side. `sum` already carries
 * `meals`, and the band should too, but a model told a plate was shared often
 * bounds the plate it can see rather than the half that was eaten: half of a
 * 1,078 kcal plate against a 1,000-1,150 band read as a missing main food. So
 * a breakdown that is short as eaten still passes when the whole plate lands
 * IN the band. Only then: measuring every part plate as a whole one let celery
 * and dip through as half a basket of wings.
 */
export function breakdownDisagrees(
  sum: number,
  meals: number,
  low: number,
  high: number,
): 'short' | 'over' | null {
  const plate = meals > 0 && meals < 1 ? sum / meals : sum
  const wholePlateFits = plate !== sum && plate >= low * 0.9 && (high <= 0 || plate <= high * 1.1)
  if (low > 0 && sum < low * 0.6 && !wholePlateFits) return 'short'
  if (high > 0 && sum > high * 1.8) return 'over'
  return null
}

/**
 * Tier 2: the plate as its parts, folded into one entry.
 *
 * The model's per-part weight is what makes a catalogue row comparable, since
 * search ranks by name. When no hit fits, the model's figures price that
 * component as an estimate, so one unsearchable side dish does not kill the
 * breakdown.
 *
 * Everything is per single unit with the count in the quantity: two wings are a
 * 125 kcal row at quantity 2, not a 250 kcal row at quantity 1, which is the
 * same calories and a useless stepper.
 */
/** How many of a plate's parts are searched at once. */
const COMPONENT_SEARCHES_AT_ONCE = 3

/**
 * `work` for every item, at most `limit` running at a time, started in order.
 * The promises come back in the items' order, each settling as its own work
 * does, so a caller can read the first while later ones are still running.
 */
export function inBatches<T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<R>,
): Promise<R>[] {
  let next = 0
  const settle: ((value: Promise<R>) => void)[] = []
  const results = items.map(() => new Promise<R>((resolve) => settle.push(resolve)))
  const runNext = () => {
    const index = next++
    if (index >= items.length) return
    const started = work(items[index])
    settle[index](started)
    started.then(runNext, runNext)
  }
  for (let i = 0; i < Math.min(limit, items.length); i++) runNext()
  return results
}

async function resolveByComponents(
  db: SupabaseClient,
  scanId: string,
  item: VisionItem,
  trace?: string[],
): Promise<Resolved | null> {
  if (item.components.length < 2) return null

  /**
   * How many of the whole described thing there were. The prompt asks for
   * multiplicity on the components, but "two roti canai with dhal" came back as
   * one item at count 2 with both parts priced for a single plate.
   *
   * Folding it into every part keeps the parent equal to the sum of its parts,
   * which `food_log_details` requires: the parts branch of its coalesce does not
   * multiply by the entry's own quantity. A count below one is a part portion.
   */
  const meals = item.count > 0 ? item.count : 1

  const parts: Array<{
    food: FoodRow
    quantity: number
    label: string
    kcal: number
    /** What one of it weighs, straight from the model. Null when unweighed. */
    grams: number | null
  }> = []

  // One part's search failing is not the plate's problem: the model's figures
  // below price it. A throw here used to take the whole stage with it.
  //
  // Three at a time, read back in the plate's order. These went one after
  // another when the catalogue was Postgres, where five at once contended for
  // a small instance and four timed out. It is D1 behind the Worker now, and in
  // turn a five-part nasi lemak waited on five round trips to Cloudflare.
  const searches = inBatches(item.components, COMPONENT_SEARCHES_AT_ONCE, (component) => {
    const q = usable(component.name)
    if (!q) return Promise.resolve(null)
    return search(q, 5).catch((error) => {
      // A PostgREST error is a plain object, which `String()` renders as
      // "[object Object]".
      const message = `[cascade] components: search "${q}" failed: ${describe(error)}`
      console.error(message)
      trace?.push(message)
      return null
    })
  })
  for (const [index, component] of item.components.entries()) {
    // Empty for a name with no Latin letters ("豆浆"). There is no row to find,
    // but it is still food the person had: the model's figures below price it.
    const q = usable(component.name)

    const found = await searches[index]
    const rows = found ?? []

    // Which rows can be this part at all, before anything asks how big it is.
    // Rejected after `bestFit`, the part would keep whichever wrong row ranked
    // best and lose the runner-up that might have been the right food.
    const candidates = componentCandidates(rows, component)
    if (candidates.length < rows.length) {
      trace?.push(
        `[cascade] components: "${q}" dropped ${rows.length - candidates.length} of ${rows.length} ` +
          'row(s) as a whole meal, or as made of something else',
      )
    }

    // The catalogue row that best describes one of this part, at this weight.
    // Catalogue servings are whatever the source recorded ("Chicken Satay" is
    // 365 kcal for ten sticks), so a row's own figure is almost never the price
    // of one of the thing on the plate. `bestFit` converts before it compares.
    const ranked = bestFit(candidates, component.grams, component.kcal)
    // A row naming one whole article and stating its weight is one of the
    // thing, however the ranking priced it, so it is re-priced as one.
    const article = oneArticleGrams(ranked, component.grams)
    const fit = ranked && article ? priceRow(ranked.row, null) : ranked
    if (ranked && article) {
      trace?.push(
        `[cascade] components: "${q}" ${component.grams} g taken as one ` +
          `"${ranked.row.serving_label}" (${article} g) of ${ranked.row.name}`,
      )
    }

    if (fit && isWholeUnit(fit)) {
      // A row that is one of the thing, so the quantity is the count: rescaling
      // it to chase the model's guess is how a single scoop of rice was logged
      // as "0.75 ×". Where the two disagree the catalogue wins.
      parts.push({
        food: asFood(fit.row),
        quantity: component.count * meals,
        label: component.name.slice(0, 120),
        // The article's weight when that settled it, so the row cannot read
        // "180 g" beside a figure the catalogue quotes for 142.
        grams: article ?? component.grams,
        kcal: fit.row.kcal * component.count * meals,
      })
      continue
    }

    if (fit) {
      // A row that is ten of the thing, or a hundred grams of it. Pointing at
      // it would put "0.8" on a plate of eight skewers, so the ingredient gets a
      // per-unit row priced by converting the catalogue figure.
      //
      // The amount is capped first, by the row's own helping. Re-priced rather
      // than re-picked: picking again with the capped weight could choose a
      // different row, which would cap it somewhere else again.
      const capped = namesAPortion(fit.row.serving_label)
        ? boundGramsToServing(component.grams, rowGrams(fit.row))
        : component.grams
      const priced = capped === component.grams ? fit : priceRow(fit.row, capped)
      if (capped !== component.grams) {
        trace?.push(
          `[cascade] components: "${q}" ${component.grams} g capped to ${capped} g by ` +
            `"${fit.row.serving_label}" on ${fit.row.name}`,
        )
      }

      const perUnit = Math.max(1, Math.round(priced.kcal))
      const scale = priced.row.kcal > 0 ? priced.kcal / priced.row.kcal : 1
      const share = (value: number | null) =>
        value === null ? 0 : Math.round(Number(value) * scale * 10) / 10
      const unitRow = estimateRow({
        name: component.name,
        kcal: perUnit,
        carbs: share(priced.row.carbs_g),
        protein: share(priced.row.protein_g),
        fat: share(priced.row.fat_g),
      })
      parts.push({
        food: unitRow,
        quantity: component.count * meals,
        label: component.name.slice(0, 120),
        // The capped weight, not the claimed one: "220 g" beside a figure for
        // 180 is a contradiction the user can see.
        grams: capped,
        kcal: unitRow.kcal * component.count * meals,
      })
      continue
    }

    // A miss is a gap in the catalogue; "nothing this part could use" is not.
    // A row turned down over its composition exists and is right about some
    // other food, and recording those filled the widening backlog with queries
    // the catalogue already answers well.
    const noAnswer =
      found !== null && (!rows.length || rows.every((r) => isWholeMealServing(r.serving_label)))
    if (noAnswer) recordMisses(db, scanId, [q])

    // No catalogue answer at this size: the model's figures become an estimate.
    // Macros are the model's when it gave them, else an Atwater-consistent
    // split. The figure is the reconciled one from `shapeVision`, already made
    // to agree with the part's own weight, so the fallback is bounded.
    if (component.kcal <= 0) {
      // Neither the catalogue nor the model will price this. Dropped rather
      // than invented, which `parts.length < 2` below may decide is fatal.
      trace?.push(`[cascade] components: "${component.name}" has no price anywhere`)
      continue
    }
    const macros =
      component.carbs_g !== null || component.protein_g !== null || component.fat_g !== null
        ? {
            carbs: Number(component.carbs_g ?? 0),
            protein: Number(component.protein_g ?? 0),
            fat: Number(component.fat_g ?? 0),
          }
        : defaultMacros(component.kcal)
    const guess = estimateRow({
      name: component.name,
      kcal: component.kcal,
      carbs: macros.carbs,
      protein: macros.protein,
      fat: macros.fat,
    })
    // Priced for one, so the count is the quantity. Nothing is shared any more,
    // so the row is this part at this size by construction.
    parts.push({
      food: guess,
      quantity: component.count * meals,
      label: component.name.slice(0, 120),
      grams: component.grams,
      kcal: guess.kcal * component.count * meals,
    })
  }
  if (parts.length < 2) {
    const message = `[cascade] components: only ${parts.length} of ${item.components.length} parts resolved`
    console.error(message)
    trace?.push(message)
    return null
  }

  const sum = { kcal: 0, carbs: 0, protein: 0, fat: 0 }
  for (const part of parts) {
    sum.kcal += part.kcal
  }

  const disagreement = breakdownDisagrees(sum.kcal, meals, item.kcal_low, item.kcal_high)
  if (disagreement) {
    const message = `[cascade] components: parts total ${Math.round(sum.kcal)} kcal against a meal the model put at ${item.kcal_low}-${item.kcal_high} — ${disagreement === 'short' ? 'the main food is missing from the breakdown' : 'a part is priced as a portion'}`
    console.error(message)
    trace?.push(message)
    return null
  }
  // Summed off the parts themselves. This was a sixth round trip until the
  // resolved rows started carrying their own numbers.
  for (const part of parts) {
    sum.carbs += part.food.carbs * part.quantity
    sum.protein += part.food.protein * part.quantity
    sum.fat += part.food.fat * part.quantity
  }
  if (sum.kcal <= 0) return null

  // The parent: the whole plate, priced by the catalogue sum, never by the model.
  const parent = estimateRow({
    name: item.name,
    kcal: sum.kcal,
    carbs: Math.round(sum.carbs * 10) / 10,
    protein: Math.round(sum.protein * 10) / 10,
    fat: Math.round(sum.fat * 10) / 10,
  })

  return {
    tier: 2,
    food: parent,
    quantity: 1,
    displayLabel: item.name,
    ingredients: parts.map((part) => ({
      food: part.food,
      quantity: part.quantity,
      displayLabel: part.label.toLowerCase() === part.food.name.toLowerCase() ? null : part.label,
      grams: part.grams,
    })),
  }
}

/**
 * Three durian are three, not "1 cup". When the photo is several of one
 * countable thing, the entry's portion is the count and the food is priced for
 * one of them, or the stepper beside the row counts cups.
 */
async function resolveByCount(
  db: SupabaseClient,
  scanId: string,
  item: VisionItem,
  trace?: string[],
): Promise<Resolved | null> {
  if (item.count < 2) return null
  // The band divided by the count is what the model thinks one of them costs.
  // Where it also said what one weighs, that figure is reconciled the way a
  // component's is: ten wings banded at 1800-2200 is 200 kcal each, more than
  // twice what 60 g of fried chicken can hold.
  let perUnit = Math.round((item.kcal_low + item.kcal_high) / 2 / item.count)
  if (item.grams) perUnit = Math.min(Math.round(item.grams * MAX_KCAL_PER_G), perUnit)
  if (perUnit <= 0) return null

  // The local name first, then the generic one: "har gow" is in no catalogue
  // this app ships with and "shrimp dumplings" is.
  const tried = new Set<string>()
  const queries = [item.specific_query, item.name, item.generic_query]
    .map(usable)
    .filter((q) => q && !tried.has(q) && tried.add(q))
  if (!queries.length) return null

  let rows: SearchRow[] = []
  // The last query the catalogue answered with nothing. Only an answer that came
  // back empty is a miss, and a later query going unanswered (a timeout, or the
  // pause that follows two) does not take back the one before it.
  let missed: string | null = null
  for (const candidate of queries) {
    const found = await search(candidate, 5).catch(() => null)
    rows = found ?? []
    if (rows.length) break
    if (found !== null) missed = candidate
  }

  // The same conversion the breakdown uses: "Durian, raw" is priced per cup and
  // a durian is not a cup. With the item's own weight the per-100 g rows become
  // answerable too, which is most of what the catalogue holds per ingredient.
  const fit = bestFit(rows, item.grams, perUnit)

  if (fit && isWholeUnit(fit)) {
    return {
      tier: 1,
      food: asFood(fit.row),
      quantity: item.count,
      displayLabel: usable(item.name) === usable(fit.row.name) ? null : item.name.slice(0, 120),
    }
  }

  // A row measured in cups or grams, or nothing usable. All end in a row priced
  // for one, from the catalogue where there is one and the model otherwise.
  const scale = fit && fit.row.kcal > 0 ? fit.kcal / fit.row.kcal : 1
  const share = (value: number | null) =>
    value === null ? 0 : Math.round(Number(value) * scale * 10) / 10
  const unitRow = fit
    ? estimateRow({
        name: item.name,
        kcal: Math.max(1, Math.round(fit.kcal)),
        carbs: share(fit.row.carbs_g),
        protein: share(fit.row.protein_g),
        fat: share(fit.row.fat_g),
      })
    : estimateRow({ name: item.name, kcal: perUnit, ...defaultMacros(perUnit) })
  if (!fit) {
    // The catalogue had nothing at any size, so the count is priced from the
    // model alone: the weakest answer this path can give.
    trace?.push(`[cascade] count: no catalogue row for "${item.name}", priced from the model`)
  }
  if (!rows.length && missed) recordMisses(db, scanId, [missed])

  return { tier: fit ? 3 : 4, food: unitRow, quantity: item.count, displayLabel: item.name }
}

/**
 * How far two estimates of the same portion may differ before the row is treated
 * as a different size of the dish.
 *
 * Both weights are guesses. Held to 15%, ordinary disagreement read as a size
 * mismatch: a mee goreng priced at 657 kcal for 400 g was rescaled to 1.25
 * servings and logged at 821. A genuine mismatch clears this window easily, and
 * a half portion still falls outside it.
 */
const SAME_PORTION_LOW = 0.7
const SAME_PORTION_HIGH = 1.4

/**
 * The tier 4 estimate, asked for while the verifier is still choosing.
 *
 * The verifier turns down every row for about one dish in three, and the
 * estimate used to start only then, so those scans waited on two model calls in
 * a row. It reads the item and nothing the verifier says, so asking early
 * changes when the answer comes and never what it is. An unused one costs about
 * a hundredth of a cent.
 */
type EarlyEstimate = { answer?: Promise<Nutrition> }

function startEstimate(
  item: VisionItem,
  mock: MockSteer | undefined,
  meter: Meter,
): Promise<Nutrition> {
  const answer = estimateNutrition(item, mock, meter)
  // Nobody awaits it once a row is chosen. This keeps the worker alive until
  // the call is reported to PostHog, and a failure nobody asked about quiet;
  // `resolveByEstimate` still sees the failure when it does ask.
  const settled = { error: null }
  writeBehind(
    'cascade',
    answer.then(
      () => settled,
      () => settled,
    ),
  )
  return answer
}

/** Tiers 1 and 3: the dish-level catalogue match. */
async function resolveByDish(
  db: SupabaseClient,
  scanId: string,
  item: VisionItem,
  mock: MockSteer | undefined,
  meter: Meter,
  early: EarlyEstimate,
  trace?: string[],
): Promise<Resolved | null> {
  const llmMid = (item.kcal_low + item.kcal_high) / 2

  const tried = new Set<string>()
  const queries = [item.specific_query, item.generic_query, headNoun(item.generic_query)]
    .map(usable)
    .filter((q) => q && !tried.has(q) && tried.add(q))
    .slice(0, 3)

  let candidates: SearchRow[] = []
  const missed: string[] = []
  // Ordered specific, generic, head noun, so the first that answers is the most
  // specific one the catalogue holds.
  for (const q of queries) {
    const found = await search(q, 5)
    candidates = found ?? []
    if (candidates.length) break
    if (found !== null) missed.push(q)
  }
  recordMisses(db, scanId, missed)

  // Zero rows and "the verifier rejected all of them" are one outcome: this
  // tier has no answer, so fall through rather than settle for a near miss.
  let chosen: SearchRow | null = null
  if (candidates.length) {
    early.answer = startEstimate(item, mock, meter)
    // A verifier that failed is "no match", and the tier below takes over.
    const idx = await pickCandidate(item, candidates, mock, meter).catch(() => null)
    chosen = idx === null ? null : (candidates[idx] ?? null)
  }
  if (!chosen) return null

  // The model's name for the plate, worn over the matched row: the numbers stay
  // the catalogue's, and imported row names are written for databases rather
  // than diaries. Skipped when the two already read the same.
  const label = usable(item.name) === usable(chosen.name) ? null : item.name.slice(0, 120)

  // What was eaten, by weight, against what one serving of the row weighs. Both
  // or nothing: a ratio of two weights is a conversion, and a ratio of a weight
  // and a guess is a guess.
  //
  // `item.grams` is one unit and `item.count` is how many, so the numerator is
  // their product: one durian against a 100 g row would log three of them as a
  // third of one.
  const servingWeight = rowGrams(chosen)
  const byWeight = item.grams && servingWeight ? (item.grams * item.count) / servingWeight : null

  // A row the verifier says is this dish, at one portion.
  //
  // The gate used to be the model's calorie range, which had it backwards:
  // identity is what a vision model is good at and calories are what it is worst
  // at. A plate of apple slices came back "400-500 kcal", so every sensible
  // apple row looked wrong. Within a factor of 2.5 the row is simply taken.
  const ratio = chosen.kcal > 0 ? llmMid / chosen.kcal : 1

  // The sizing decision in one line, because it is the one thing about a scan
  // that cannot be reconstructed afterwards: a plate logged at one serving looks
  // identical whether the weights agreed, were missing, or the calorie ratio was
  // the only evidence there was.
  trace?.push(
    `[cascade] dish "${chosen.name}": model ${item.grams ?? '?'}g x${item.count} vs row ` +
      `${servingWeight ?? '?'}g — byWeight ${byWeight === null ? 'n/a' : byWeight.toFixed(2)}, ` +
      `ratio ${ratio.toFixed(2)} (${llmMid} vs ${chosen.kcal})`,
  )
  const sized = sizeDish({
    byWeight,
    ratio,
    count: item.count,
    confidence: item.confidence,
    servingLabel: chosen.serving_label,
  })
  return sized ? { ...sized, food: asFood(chosen), displayLabel: label } : null
}

/**
 * Whether a row's serving is one whole helping of a dish (a plate, a bowl, a
 * set, "1 serving"), so that a band for the whole plate can be read against it.
 * Not a measurement and not a countable piece.
 */
const HELPING = /\b(bowls?|servings?|portions?)\b/i
const rowIsAHelping = (label: string | null): boolean =>
  isWholeMealServing(label) || HELPING.test(label ?? '')

/**
 * How many of a matched dish row the plate was, or null when the row cannot be
 * this plate at any size. The second half of `resolveByDish`, apart so it can
 * be tested without a catalogue.
 */
export function sizeDish({
  byWeight,
  ratio,
  count,
  confidence,
  servingLabel,
}: {
  /** Eaten weight over the row's serving weight, count included; null without both. */
  byWeight: number | null
  /** The model's calorie midpoint over the row's, a guess over a guess. */
  ratio: number
  count: number
  confidence: number
  servingLabel: string | null
}): { tier: 1 | 3; quantity: number } | null {
  // A weight settles it before the calorie ratio gets a say: "100 g" of a dish
  // against a 450 g plate is 4.5 servings whatever either party thinks it
  // costs.
  if (byWeight !== null && (byWeight < SAME_PORTION_LOW || byWeight > SAME_PORTION_HIGH)) {
    return {
      tier: 3,
      // A helping is capped at three and a measurement is not: see
      // `measuredQuantity`. Only this branch, because only this one divides two
      // weights. The calorie ratio below is a guess over a guess and keeps the
      // tighter bound.
      quantity: namesAPortion(servingLabel) ? clampQuantity(byWeight) : measuredQuantity(byWeight),
    }
  }

  // A share of the plate ("we shared it", count 0.5), when there are no weights
  // to carry it. `byWeight` already multiplies the count in; without it, half a
  // laksa's band against a whole bowl's row is a ratio of about 0.5, which the
  // branch below read as one bowl. The ratio is judged for the whole plate and
  // the share goes on the quantity. 1 for everything else, which leaves the two
  // branches below exactly as they were.
  const share = byWeight === null && count < 1 ? count : 1
  const plateRatio = ratio / share

  if (plateRatio >= 0.5 && plateRatio <= 2.5) return { tier: 1, quantity: share }
  // The model often bounds the plate it can see rather than the share, so the
  // band can be the plate's: a third with a band matching the row read as a
  // plate three rows big and logged a whole one. Either reading, as
  // `breakdownDisagrees` does, but only against a row that is one whole helping.
  // Against "100 g" or "1 piece" a plate really is several rows, and reading the
  // share's band as the plate would log a third of one.
  if (share < 1 && ratio >= 0.5 && ratio <= 2.5 && rowIsAHelping(servingLabel)) {
    return { tier: 1, quantity: share }
  }

  // Further out, the row is a different size of the right thing, which is what
  // quantity is for. Still bounded: `clampQuantity` will not claim more than
  // three of anything.
  if (confidence >= 0.5) {
    return {
      tier: 3,
      // In quarters, and never below one: `clampQuantity` floors a helping at
      // a half, and a quarter share of a helping is a real answer.
      quantity: Math.max(0.25, Math.round(clampQuantity(plateRatio) * share * 4) / 4),
    }
  }
  return null
}

/**
 * A panel whose PRODUCT name did not come through.
 *
 * A close-up of the panel has no product name in it, so what the model sends
 * back is the table's own heading ("Nutrition Facts") or the model shrugging
 * ("Unidentified Food Product", from a real scan). The prompt asks for null;
 * this is the belt to its braces.
 *
 * Shared by the two readers of a label, and that sharing is the point.
 * `resolveByLabel` swaps the name for "Packaged food" so the diary entry has
 * something to call itself, and `productFromLabel` refuses the panel outright.
 * They were separate tests for a while, against different strings: the second
 * one checked for "Packaged food" and never saw it, because it reads the RAW
 * label rather than the renamed one. A panel headed "Nutrition Facts" went
 * into the catalogue under that name.
 */
const UNNAMED_PANEL =
  /^(nutrition|nutritional)\s*(facts|information|panel)?$|\b(unidentified|unknown|unnamed|generic)\b/i

/**
 * A photographed nutrition panel, taken at its word. No search, no verifier, no
 * estimate: the cascade exists to work out numbers nobody wrote down, and here
 * the manufacturer did. Nothing reaches the catalogue, because a panel read once
 * is this meal's evidence rather than everybody's.
 */
export async function resolveByLabel(label: NutritionLabel): Promise<Resolved | null> {
  const name = UNNAMED_PANEL.test(label.name.trim()) ? 'Packaged food' : label.name

  const food = estimateRow({
    name,
    kcal: label.kcal,
    carbs: Math.round(label.carbs_g * 10) / 10,
    protein: Math.round(label.protein_g * 10) / 10,
    fat: Math.round(label.fat_g * 10) / 10,
    // Why somebody photographs a panel rather than the food: these are printed
    // there and nowhere else the app can reach.
    fibre: label.fibre_g,
    sugar: label.sugar_g,
    sodium: label.sodium_mg,
  })
  // One serving, as the panel defines one. The stepper is now counting the
  // packet's own unit.
  return { tier: 1, food, quantity: 1, displayLabel: name }
}

/**
 * The same panel, judged as a CATALOGUE row rather than as one diary entry.
 *
 * `resolveByLabel` above is deliberately generous: it is pricing one meal for
 * the person holding the packet, they can see what they photographed, and they
 * can edit the row afterwards. This is the opposite situation. A row written
 * here is served to everybody who ever scans that barcode, nothing downstream
 * will question it, and the person it misleads will never have seen the packet.
 *
 * So the bar is higher, and everything rejected simply stays a miss — which is
 * exactly where it already was. Refusing costs nothing; accepting a misread
 * puts a wrong number in front of strangers.
 *
 * Returns the row to write, or a reason not to, which the caller traces.
 */
export function productFromLabel(
  barcode: string,
  label: NutritionLabel,
): { product: CatalogueProduct } | { reason: string } {
  const { name, kcal, carbs_g: carbs, protein_g: protein, fat_g: fat } = label

  // `resolveByLabel` renames an unreadable panel to "Packaged food" so the
  // entry has something to call itself. Fine for one row in one diary, useless
  // as a catalogue name: the next person scans a box with a name printed on it
  // and is told it is "Packaged food". A panel whose product name did not come
  // through is a photo of the back of the box and nothing more.
  const named = name.trim()
  if (named.length < 2 || UNNAMED_PANEL.test(named) || /^packaged food$/i.test(named)) {
    return { reason: 'no product name on the panel' }
  }

  if (![kcal, carbs, protein, fat].every((n) => Number.isFinite(n) && n >= 0)) {
    return { reason: 'panel is missing a macro' }
  }
  // One serving, not one packet. Nothing edible is 2,000 kcal a serving, and a
  // zero means the model found the table but not the numbers in it.
  if (kcal <= 0 || kcal > 2000) {
    return { reason: `implausible energy: ${kcal} kcal per serving` }
  }

  // Does the panel agree with itself? A misplaced decimal point is what this
  // catches: "1.2 g fat" read as "12 g" stops matching the energy figure the
  // same label prints. Wider than the 25% the estimator uses, because a real
  // label rounds every row on its own and may carry fibre or polyols that
  // Atwater does not price the same way.
  const atwater = carbs * 4 + protein * 4 + fat * 9
  if (Math.abs(atwater - kcal) / kcal > 0.35) {
    return { reason: `panel disagrees with itself: ${Math.round(atwater)} vs ${kcal} kcal` }
  }

  return {
    product: {
      barcode: Number(barcode),
      name: named.slice(0, 120),
      // The panel is the back of the box and the brand is on the front. Left
      // null rather than guessed out of the product name.
      brand: null,
      kcal: Math.round(kcal),
      carbs_g: Math.round(carbs * 10) / 10,
      protein_g: Math.round(protein * 10) / 10,
      fat_g: Math.round(fat * 10) / 10,
      // The panel's own words for one serving, in grams where it said so. Null
      // is fine and common ("1 sachet"): the row is still one serving of it.
      serving_g: servingGrams(label.serving),
      source: 'user_label',
    },
  }
}

/**
 * Tier 4: validated model nutrition, kept as the entry's own numbers. `early`
 * is the first attempt, when the dish tier already sent it.
 */
async function resolveByEstimate(
  item: VisionItem,
  mock: MockSteer | undefined,
  meter: Meter,
  early?: Promise<Nutrition>,
): Promise<Resolved | null> {
  const atwaterOk = (n: Nutrition): boolean => {
    if (n.kcal <= 0) return false
    const atwater = n.carbs_g * 4 + n.protein_g * 4 + n.fat_g * 9
    return Math.abs(atwater - n.kcal) / n.kcal <= 0.25
  }

  /**
   * And in the same world as the meal the vision call described. Atwater only
   * asks whether an answer agrees with itself, which a proportionally huge one
   * does: a fried chicken tray came back at 3,260 kcal with matching macros
   * against a photo the same model had bounded at 1,100-1,250.
   *
   * The band is still not shown to the estimator, which would anchor it.
   */
  const inBand = (n: Nutrition): boolean =>
    item.kcal_high <= 0 || (n.kcal <= item.kcal_high * 2 && n.kcal >= item.kcal_low * 0.4)

  // One retry: a self-contradicting answer once may be noise, twice is the
  // model not knowing this dish. Failing both ends the cascade.
  let nutrition: Nutrition | null = null
  for (let attempt = 0; attempt < 2 && !nutrition; attempt++) {
    const candidate = await (attempt === 0 && early ? early : estimateNutrition(item, mock, meter))
    if (atwaterOk(candidate) && inBand(candidate)) nutrition = candidate
  }
  if (!nutrition) return null

  return {
    tier: 4,
    food: estimateRow({
      name: item.name,
      kcal: nutrition.kcal,
      carbs: nutrition.carbs_g,
      protein: nutrition.protein_g,
      fat: nutrition.fat_g,
      fibre: nutrition.fibre_g,
      sugar: nutrition.sugar_g,
      sodium: nutrition.sodium_mg,
    }),
    quantity: 1,
    displayLabel: item.name,
  }
}

/**
 * The full cascade for one item. Each stage guards itself, so one crash cannot
 * skip the ones below it. Null when every tier declined, which is a failed scan
 * rather than a rough answer.
 *
 * Nothing here reads the model's `scene` label: whether a plate has parts is
 * decided by whether it listed parts. A banana leaf of satay came back "single"
 * with three components on it, and the label sent it to a one-row match.
 */
export async function resolveItem(
  db: SupabaseClient,
  scanId: string,
  item: VisionItem,
  mock: MockSteer | undefined,
  meter: Meter,
  trace?: string[],
): Promise<Resolved | null> {
  const note = (stage: string, error: unknown) => {
    // Every failure here is a tier failing and the tier below taking over, which
    // is only safe because the daily quota is claimed at the top of the
    // endpoint. Claimed per model request, running out arrived here like any
    // other error and was retried by every tier below.
    const message = `[cascade] ${stage}: ${describe(error)}`
    console.error(message)
    trace?.push(message)
  }

  let resolved: Resolved | null = null
  if (item.components.length >= 2) {
    resolved = await resolveByComponents(db, scanId, item, trace).catch((error) => {
      note('components stage threw', error)
      return null
    })
  }
  // Several of one thing: the count belongs in the portion rather than in a
  // breakdown of a plate with no parts. Only reached when decomposition
  // declined, which is the case for three durian and not for a chicken tray.
  if (!resolved && item.count >= 2) {
    resolved = await resolveByCount(db, scanId, item, trace).catch((error) => {
      note('count stage threw', error)
      return null
    })
  }
  const early: EarlyEstimate = {}
  resolved =
    resolved ??
    (await resolveByDish(db, scanId, item, mock, meter, early, trace).catch((error) => {
      note('dish stage threw', error)
      return null
    }))
  resolved =
    resolved ??
    (await resolveByEstimate(item, mock, meter, early.answer).catch((error) => {
      note('estimate stage threw', error)
      return null
    }))
  return resolved
}

export type WrittenEntry = {
  id: string
  /** Both soft references into a catalogue elsewhere, and null for an estimate. */
  foodId: string | null
  servingId: string | null
  name: string
  quantity: number
  /** What the row will show. The client announces it from the background. */
  kcal: number
  tier: number
  /**
   * The dish's own drawing, as written to `item_icon_set`/`item_icon_name`.
   * Null when nothing could be matched, which is a blank tile only if the row
   * also has no photograph.
   */
  icon: IconChoice | null
  ingredients: Array<{ name: string; kcal: number; quantity: number }>
}

/**
 * Where a meal label stops naming the dish and starts naming what came with it.
 *
 * Only the joining WORDS, and deliberately not a comma: `matchIcon` reads a
 * comma as a composition table's "Head, qualifier, qualifier" and has its own
 * tuned handling for it, where "with" and "and" are how a person writes a plate.
 */
const ACCOMPANIMENT = /\s+(?:with|and|plus|dan|dengan|serta)\s+|\s*[+&]\s*/i

/**
 * A drawing for one meal label, the dish before its sides.
 *
 * `iconFor` scans the whole name longest-phrase-first, which is right for a
 * catalogue row ("Soup, vegetable chicken, canned") and wrong for a plate: asked
 * for "Nasi lemak with fried chicken" it answered `fried-chicken-bucket`, since
 * "fried chicken" is a longer phrase than "nasi lemak" and length is the
 * tie-break. The label is not a descriptor though, it is a sentence with a shape
 * — the dish, then what came with it — so the head is tried first.
 *
 * **Only a head of two words or more.** A one-word head is an ingredient rather
 * than a dish, and the phrase table has compound entries written for exactly
 * that shape: "Chicken with rice" is `plate-rice` through `with rice`, and
 * letting `Chicken` reach past it answers `grilled-chicken` instead. Same for
 * "Bread and butter pudding", which is a pudding rather than a loaf. Two words
 * is what tells "Nasi lemak" from "Rice", and the bar costs nothing, because a
 * head naming nothing we draw falls through to the whole string anyway.
 *
 * Here rather than in `icon-match.ts`, which is shared with the retention sweep
 * and with the catalogue's own tooling: this rule is about the sentence a scan
 * produces and nothing else writes one.
 */
function iconForLabel(text: string | null): IconChoice | null {
  if (!text) return null
  const head = text.split(ACCOMPANIMENT)[0]?.trim() ?? ''
  const namesADish = head !== text.trim() && head.split(/\s+/).length >= 2
  return (namesADish ? iconFor(head) : null) ?? iconFor(text)
}

/**
 * The DISH's own drawing, which every row the cascade writes now carries.
 *
 * Not the same question as `food_logs.icon_set`: that one is the picture of
 * this plate, cannot sit beside a photograph, and is the user's to choose. This
 * one is what the food looks like, and is true whether or not anybody
 * photographed it. Which matters twice over. A photographed meal picked out of
 * "Past foods" is logged again with no photograph to copy, and drew the
 * empty-plate placeholder; and the second and later items of one multi-item
 * scan never had a photograph in the first place, since the plate is filed
 * against the first row alone.
 *
 * The catalogue's own pick first, because somebody chose it for that food.
 * Failing that the phrase matcher the retention sweep uses, on the label the row
 * will show and then on the row's own name. Both, because they are not always
 * the same sentence: a tier-1 row's name is the catalogue's words and the label
 * is the model's, and a tier-4 estimate has the model's words in both.
 *
 * Both go through `iconForLabel`, including the name. A catalogue descriptor
 * separates its qualifiers with commas rather than "with", so the head rule
 * mostly does not fire on one, and where it does the leading dish is the answer
 * that name was leading with.
 *
 * Exported for its own test, and shared with `scan-refine`, so a redescribed
 * entry and a freshly scanned one carrying the same dish agree.
 */
export function dishIcon(resolved: Resolved): IconChoice | null {
  return (
    resolved.food.icon ?? iconForLabel(resolved.displayLabel) ?? iconForLabel(resolved.food.name)
  )
}

/** One resolved item into the diary: the entry, then its ingredients. */
export async function writeEntry(
  db: SupabaseClient,
  input: {
    userId: string
    logDate: string
    scanId: string
    resolved: Resolved
    photoPath: string | null
    suggestedEdits: string[]
    /**
     * How the meal was described. A photographed plate and a typed one run the
     * same cascade into the same row shape, so this column is the only place the
     * difference survives.
     */
    source: 'camera' | 'text'
    /**
     * The drawing the model picked for a typed meal, out of our own set.
     *
     * `food_logs_one_picture` allows a photograph or a drawing and not both,
     * because this column is the USER's picture of the plate and a photograph
     * of the real thing wins. Passing an icon alongside a `photoPath` is a
     * caller bug, so the insert drops it rather than letting the database
     * refuse the whole entry. The dish's own drawing is a different column and
     * is written below whatever this is.
     */
    icon?: { set: string; name: string } | null
    /**
     * Where it was eaten, already validated (`readLocation`). Every entry one
     * photo becomes was eaten in the same place, so each carries it.
     */
    location?: LocationColumns | null
    /**
     * When the meal was taken, for one sent from the app's queue after the
     * shutter (`readLoggedAt`). Null is the entry stamped as it is written.
     */
    loggedAt?: string | null
  },
): Promise<WrittenEntry> {
  const { resolved } = input
  const icon = input.photoPath ? null : (input.icon ?? null)
  const itemIcon = dishIcon(resolved)
  const { data: entry, error } = await db
    .from('food_logs')
    .insert({
      user_id: input.userId,
      // Soft: no foreign key, and null for a tier-4 estimate. Kept for
      // provenance rather than for anything that reads this row today.
      food_id: resolved.food.id,
      serving_id: resolved.food.serving_id,
      // The snapshot, and the only thing that says what the entry is worth:
      // `food_log_details` has no catalogue left to join.
      item_name: resolved.food.name,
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
      // Always the base serving. The cascade picks a food rather than a portion
      // of one, and the size it decided on is carried by `quantity`.
      serving_factor: 1,
      serving_grams: resolved.food.servingGrams,
      log_date: input.logDate,
      quantity: resolved.quantity,
      source: input.source,
      photo_path: input.photoPath,
      icon_set: icon?.set ?? null,
      icon_name: icon?.name ?? null,
      scan_id: input.scanId,
      display_label: resolved.displayLabel,
      suggested_edits: input.suggestedEdits.length ? input.suggestedEdits : null,
      ...(input.location ?? {}),
      ...(input.loggedAt ? { logged_at: input.loggedAt } : {}),
    })
    .select('id')
    .single()
  if (error || !entry) throw error ?? new Error('insert failed')

  const ingredients = await writeIngredients(db, entry.id, resolved.ingredients ?? [])

  return {
    id: entry.id,
    foodId: resolved.food.id,
    servingId: resolved.food.serving_id,
    name: resolved.displayLabel ?? resolved.food.name,
    quantity: resolved.quantity,
    // The parts when there are parts, exactly as `food_log_details` reads it.
    // Quoting the parent instead put a number in the notification that the diary
    // row underneath did not show.
    kcal: ingredients.length
      ? ingredients.reduce((sum, part) => sum + part.kcal, 0)
      : Math.round(resolved.food.kcal * resolved.quantity),
    tier: resolved.tier,
    icon: itemIcon,
    ingredients,
  }
}

/**
 * A part's weight as `food_log_ingredients.grams` will take it: numeric(7,1),
 * above zero and at most 20 kg. Anything else is dropped to "not weighed",
 * because one refused weight fails the whole insert and loses every part.
 */
const storableGrams = (grams: number | null): number | null => {
  if (grams === null) return null
  const stored = Math.round(grams * 10) / 10
  if (Number.isFinite(stored) && stored > 0 && stored <= 20000) return stored
  // A weight, not meal content: so the next one can be traced to its source.
  console.warn(`[cascade] part weight ${grams} g is out of range, stored as not weighed`)
  return null
}

/** The breakdown rows for an entry. Exported for scan-refine's re-resolve. */
export async function writeIngredients(
  db: SupabaseClient,
  foodLogId: string,
  ingredients: Ingredient[],
): Promise<WrittenEntry['ingredients']> {
  if (!ingredients.length) return []
  const { error } = await db.from('food_log_ingredients').insert(
    ingredients.map((ingredient, index) => ({
      food_log_id: foodLogId,
      food_id: ingredient.food.id,
      serving_id: ingredient.food.serving_id,
      item_name: ingredient.food.name,
      base_kcal: Math.round(ingredient.food.kcal),
      base_carbs_g: ingredient.food.carbs,
      base_protein_g: ingredient.food.protein,
      base_fat_g: ingredient.food.fat,
      serving_label: ingredient.food.servingLabel,
      serving_factor: 1,
      quantity: ingredient.quantity,
      display_label: ingredient.displayLabel,
      grams: storableGrams(ingredient.grams),
      position: index,
    })),
  )
  // A failed breakdown never fails the entry, but partial parts must not be
  // left behind.
  if (error) {
    console.error(`[cascade] parts not written: ${error.message}`)
    await db.from('food_log_ingredients').delete().eq('food_log_id', foodLogId)
    return []
  }
  return ingredients.map((ingredient) => ({
    name: ingredient.displayLabel ?? ingredient.food.name,
    kcal: Math.round(ingredient.food.kcal * ingredient.quantity),
    quantity: ingredient.quantity,
  }))
}
