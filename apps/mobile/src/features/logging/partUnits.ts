import type { EntryIngredient } from '@/data/scan'
import type { Units } from '@/data/types'
import {
  labelQuantities,
  leadingAmount,
  MEASURES,
  type MeasureUnit,
  type PartUnit,
  roundedFor,
  stepFor,
  steppedTo,
  unitsFor,
} from '@/lib/measures'
import { PART_MAX, PART_STEP, perUnitGrams, quantityForGrams, roundedCount } from './parts'

/**
 * The kitchen units a plate's part can be read in, and the arithmetic between
 * them and the quantity the row stores.
 *
 * A part is still `quantity` of its serving, and that is all
 * `set_ingredient_quantity` writes. A unit is a face on it, as grams already
 * were: a weight goes through what one of the part weighs (`grams`), a volume
 * through what its serving label says it holds ("1 tbsp (15 ml)", "Regular
 * (350 ml)"). Nothing crosses between the two, for the reason `lib/measures`
 * gives: a cup of one food is not a cup of another, and a part carries no
 * density beyond what its own label states.
 *
 * And one face that is not a measure at all: pieces, a count of the serving
 * itself ("5 pcs" of a 15 g prawn), for the small things people count rather
 * than weigh. The amount in pieces is the quantity.
 *
 * Apart from the screens so it can be tested without one.
 */

type Part = Pick<EntryIngredient, 'grams' | 'quantity' | 'servingLabel' | 'displayUnit'>

/** What one of a part holds in millilitres, when its serving label says. */
export function perUnitMl(part: Pick<EntryIngredient, 'servingLabel'>): number | null {
  const ml = labelQuantities(part.servingLabel).ml
  return ml !== undefined && ml > 0 ? ml : null
}

/**
 * Whether the part's weight is really its volume read as grams. The scan and
 * the catalogue count millilitres as grams in their weight columns, so a drink
 * quoted as "Regular (350 ml)" carries 350 "g" too. Read as a weight that is a
 * density of exactly 1, and grams of tea are not something anybody measures.
 * The same rule `foodBasis` applies, and the same exception: a label that says
 * grams itself is believed.
 */
function weightIsVolume(part: Part): boolean {
  const ml = perUnitMl(part)
  if (ml === null || part.grams === null) return false
  if (labelQuantities(part.servingLabel).g !== undefined) return false
  // On the whole amount and with half a gram of slack, because a part drawn
  // before the server has answered carries its grams rounded to the gram: a
  // 330 ml can at a quarter is 82.5 ml and showed 83 "g", which read as a
  // density and flipped the row to grams until the refetch. The same slack
  // keeps a "1 tbsp" of soy sauce stored as 15 g (a US spoon is 14.8 ml) from
  // passing as weighed.
  const volume = ml * part.quantity
  return Math.abs(part.grams - volume) <= Math.max(0.5, volume * 0.005)
}

/**
 * Every unit this part can honestly be read in, in the order the person's unit
 * system lists them, whatever the amount. Empty for a part nobody weighed and
 * whose serving names no volume, which keeps its count.
 */
function candidateUnits(part: Part, units: Units | undefined): MeasureUnit[] {
  const weighed = perUnitGrams(part) !== null && !weightIsVolume(part)
  const holds = perUnitMl(part) !== null
  return unitsFor(units, 'diary').filter((unit) =>
    MEASURES[unit].family === 'weight' ? weighed : holds,
  )
}

/**
 * Whether the part can be counted in pieces: it was weighed, so a piece has a
 * weight to show beside the count, and its serving is a thing ("1 prawn
 * (15 g)", "1 serving", "1 slice") rather than a measure ("100 g", "1 tbsp"),
 * since a count of a measure is just the measure again.
 */
function countable(part: Part): boolean {
  return (
    perUnitGrams(part) !== null &&
    !weightIsVolume(part) &&
    leadingAmount(part.servingLabel) === null
  )
}

/**
 * The heaviest piece a part opens in pieces rather than grams: a prawn, a slice
 * of spam, a dumpling, an egg.
 *
 * Ten grams of a 15 g prawn is two thirds of one, so a row of prawns stepped in
 * grams read 4, 5¼, 4¾, 5¼ under taps meant to add a prawn. Past this a piece
 * is a helping (a 300 g bowl of noodles), where ten grams is the nudge and a
 * whole one would double it. Either way the person can switch.
 */
export const PIECE_MAX_GRAMS = 50

/** Whether the amount reads sensibly in a unit, inside what its stepper steps. */
function fits(part: Part, unit: MeasureUnit): boolean {
  const { min, max } = stepFor(unit)
  const amount = amountIn(part, unit)
  return amount >= min - 1e-9 && amount <= max + 1e-9
}

/**
 * The units the "Measure in" list offers: the candidates the amount is not lost
 * in, then pieces where the part can be counted. Two spoons of soy sauce as
 * 0.13 cup is a figure no measuring set has, and its minus would be dead on
 * arrival. The unit in use always stays, so the list never loses its tick.
 */
export function partUnits(part: Part, units: Units | undefined): PartUnit[] {
  const current = partFace(part, units)
  const measures: PartUnit[] = candidateUnits(part, units).filter(
    (unit) => unit === current || fits(part, unit),
  )
  return countable(part) ? [...measures, 'piece'] : measures
}

/**
 * The MEASURE a part is read in: the one the person picked, then the one its
 * serving is itself measured in ("1 tbsp (15 ml)" reads as tablespoons, as the
 * food page opens a measured serving), then grams, then the first that fits.
 * Null keeps the count.
 *
 * What the read-only cards print beside the count ("5 × Prawn 75 g"), so a part
 * read in pieces shows its weight there: the count is already in the line.
 *
 * Chosen from every candidate rather than only those that fit, so a row never
 * jumps to another unit because its amount moved: 2 tbsp typed up to 25 stays
 * in tablespoons.
 */
export function partUnit(part: Part, units: Units | undefined): MeasureUnit | null {
  const options = candidateUnits(part, units)
  const picked = part.displayUnit
  if (picked && picked !== 'piece' && options.includes(picked)) return picked
  const lead = leadingAmount(part.servingLabel)?.unit
  if (lead && options.includes(lead)) return lead
  if (options.includes('g')) return 'g'
  return options.find((unit) => fits(part, unit)) ?? options[0] ?? null
}

/**
 * A serving label that names a helping rather than a thing: the catalogue's
 * "1 serving" default, a portion, a bowl. A prawn's own row says "1 prawn".
 */
const HELPING = /\b(servings?|portions?|helpings?|bowls?|plates?)\b/i

/**
 * Whether a part nobody has picked a unit for opens in pieces: one of it
 * weighs no more than `PIECE_MAX_GRAMS`, and it is a thing, not a helping. A
 * helping of 20 g of sambal is a spoonful, where one more would double it, so
 * a "1 serving" label only counts when the scan itself counted two or more:
 * four prawns the model priced as four "servings" are still four prawns.
 */
function opensCounted(part: Part): boolean {
  const per = perUnitGrams(part)
  if (per === null || per > PIECE_MAX_GRAMS) return false
  const label = part.servingLabel.trim()
  return (label !== '' && !HELPING.test(label)) || roundedCount(part.quantity) >= 2
}

/**
 * What the ingredients page shows a part in and steps it by: pieces where the
 * person picked them or where nobody picked and the part `opensCounted`;
 * otherwise the measure `partUnit` chooses. A pick the part can no longer be
 * read in (ounces after the account went metric) counts as no pick.
 *
 * Read from the part as fetched, not as staged mid-edit: a staged part's grams
 * are rounded to the gram, which moves one piece's weight across the 50 g line
 * and flipped an egg to grams between two taps.
 */
export function partFace(part: Part, units: Units | undefined): PartUnit | null {
  if (countable(part)) {
    if (part.displayUnit === 'piece') return 'piece'
    const picked =
      part.displayUnit !== null && candidateUnits(part, units).includes(part.displayUnit)
    if (!picked && opensCounted(part)) return 'piece'
  }
  return partUnit(part, units)
}

/** What one of the part comes to in this unit's base, grams or millilitres. */
function perUnitIn(part: Part, unit: MeasureUnit): number | null {
  return MEASURES[unit].family === 'weight' ? perUnitGrams(part) : perUnitMl(part)
}

/** The part's amount in a unit, exactly, before any rounding for display. */
export function amountIn(part: Part, unit: PartUnit): number {
  if (unit === 'piece') return part.quantity
  const per = perUnitIn(part, unit) ?? 0
  return (part.quantity * per) / MEASURES[unit].size
}

/**
 * The amount as it is worth showing: whole grams, spoons on their quarters, and
 * pieces on the quarter the line above already reads them at. A count typed
 * from 70 g is 4.67, and "4¾" in the field beside "4¾ × Prawn" is the same
 * answer twice rather than two.
 */
export const shownIn = (part: Part, unit: PartUnit) =>
  unit === 'piece' ? roundedCount(part.quantity) : roundedFor(unit, amountIn(part, unit))

/**
 * The quantity that reads as `amount` in this unit, which is what is written.
 * Clamped and rounded exactly as a typed weight is (`quantityForGrams`), so the
 * screen previews the row the server will store.
 */
export function quantityIn(part: Part, unit: PartUnit, amount: number): number | null {
  // On the quarter the field and the line above show it at, so a typed 1.1
  // is not priced as 1.1 while it reads as 1.
  if (unit === 'piece') return Math.min(PART_MAX, Math.max(PART_STEP, roundedCount(amount)))
  const per = perUnitIn(part, unit)
  if (per === null || !(per > 0)) return null
  return quantityForGrams(amount * MEASURES[unit].size, per)
}

/**
 * A count moved to the next whole one, from the count on screen: 4¾ goes up to
 * 5 and down to 4. Under one it moves in quarters, because half a dumpling is
 * still an answer and the floor is a quarter.
 */
function stepPieces(part: Part, direction: 1 | -1): number | null {
  const shown = roundedCount(part.quantity)
  const step = shown < 1 || (shown === 1 && direction < 0) ? PART_STEP : 1
  const next = Math.min(PART_MAX, Math.max(PART_STEP, steppedTo(shown, step, direction)))
  if (next === part.quantity) return null
  if (direction < 0 && next > part.quantity) return null
  if (direction > 0 && next < part.quantity) return null
  return next
}

/**
 * Where plus or minus takes a part read in a unit, on the unit's own marks:
 * grams by ten, spoons by a half, cups by a quarter, pieces by one. Null where
 * there is nowhere left to go, which the row shows as a disabled button. The
 * quantity floor is a quarter of one, as it always was, and the minus stops at
 * it rather than removing the part.
 */
export function stepIn(part: Part, unit: PartUnit, direction: 1 | -1): number | null {
  if (unit === 'piece') return stepPieces(part, direction)
  const { step, min, max } = stepFor(unit)
  // From the figure on screen, not the exact one: 2½ tbsp stored as a quantity
  // to four places reads back as 2.50003, which has no mark below it but 2½
  // itself, and the minus did nothing.
  const shown = shownIn(part, unit)
  if (direction < 0 && shown <= min + 1e-9) return null
  if (direction > 0 && shown >= max - 1e-9) return null
  const next = Math.min(max, Math.max(min, steppedTo(shown, step, direction)))
  const quantity = quantityIn(part, unit, next)
  if (quantity === null) return null
  // Clamped at both ends, so landing back where it started is the edge.
  if (quantity === part.quantity) return null
  if (direction < 0 && quantity > part.quantity) return null
  if (direction > 0 && quantity < part.quantity) return null
  return Math.max(PART_STEP, quantity)
}
