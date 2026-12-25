// The size decision, tested against the rows that actually caused the bugs.
//
//   deno test --no-lock --allow-env --config scan-meal/deno.json _shared/
//
// `bestFit` is where a component stops being a name and becomes a number, and
// every catalogue row quoted below is a real one — the satay priced by the ten,
// the rice flour that outranks rice, the restaurant portion that is four times
// the plate. Each of these was a wrong entry in someone's diary first.

import {
  bestFit,
  clampQuantity,
  componentCandidates,
  dishIcon,
  inBatches,
  isMeasuredServing,
  measuredQuantity,
  oneArticleGrams,
  priceRow,
  productFromLabel,
  type Resolved,
  resolveItem,
  type SearchRow,
  unitQuantity,
  writeIngredients,
} from './cascade.ts'
import type { Meter } from './entitlement.ts'
import type { NutritionLabel, VisionItem } from './llm.ts'
import { namesAPortion } from './portion.ts'

const eq = (got: unknown, want: unknown, what: string) => {
  if (got !== want) throw new Error(`${what}: expected ${want}, got ${got}`)
}
const near = (got: number, want: number, what: string) => {
  if (Math.abs(got - want) > 1) throw new Error(`${what}: expected ~${want}, got ${got}`)
}

/**
 * A catalogue row.
 *
 * `serving_grams` is the weight the CATALOGUE states for its own portion, and
 * it is separate from the label on purpose — that is the whole subject of the
 * last two tests here. Null means the row only ever said its portion in words,
 * which is what every Postgres-era row did.
 */
const row = (
  name: string,
  kcal: number,
  serving_label: string | null,
  serving_grams: number | null = null,
): SearchRow => ({
  id: name,
  name,
  brand: null,
  kcal,
  carbs_g: null,
  protein_g: null,
  fat_g: null,
  fibre_g: null,
  sugar_g: null,
  sodium_mg: null,
  place: null,
  default_serving_id: 'serving',
  serving_label,
  serving_grams,
  // Most of the catalogue has no drawing, and none of the arithmetic below
  // reads one. `writeEntry` is what cares.
  icon_set: null,
  icon_name: null,
})

Deno.test('priceRow converts a row priced by weight to the weight asked for', () => {
  const fried = priceRow(row('Chicken, fried', 240, '100 g'), 60)
  near(fried.kcal, 144, '60 g of a 240 kcal/100 g row')
  eq(fried.byWeight, true, 'read by weight')
})

Deno.test('priceRow divides a row priced by the ten', () => {
  const satay = priceRow(row('Chicken Satay (Satay Ayam)', 365, '10 sticks'), 30)
  near(satay.kcal, 36.5, 'one stick out of ten')
  eq(satay.byWeight, false, 'the label gave a count, not a weight')
  eq(satay.units, 10, 'ten to a serving')
})

Deno.test('priceRow leaves a row that is one of the thing alone', () => {
  const egg = priceRow(row('Egg, boiled', 78, '1 egg'), 55)
  eq(egg.kcal, 78, 'one egg costs what the row says')
  eq(egg.units, 1, 'one to a serving')
  eq(egg.byWeight, false, 'not converted, so an entry can point straight at it')
})

Deno.test('componentCandidates will not charge a part for a whole plate', () => {
  // A row that states no weight cannot be asked for a helping: `priceRow` hands
  // back its whole figure and `isWholeUnit` lets a part point straight at it. So
  // a plate with no weight would charge one component for the entire meal.
  const whole = [
    row('Hainanese Chicken Rice, Steamed (SG)', 600, '1 plate', null),
    row('Chicken Rice Shop Steamed Chicken Rice', 560, '1 set', null),
    row('Coconut sticky rice', 527, '1 serving', null),
  ]
  const left = componentCandidates(whole, { protein_g: null, kcal: 300, grams: 200 })
  eq(left.length, 1, 'the plate and the set are gone')
  eq(left[0].name, 'Coconut sticky rice', 'and a "1 serving" label is not a claim to be a meal')

  // The scoping, learnt by breaking something. Applied to every plate-shaped
  // label this also threw out "Rice, Coconut Milk (Nasi Lemak)" — a plate being
  // how a composition table states a household portion of ONE food — which
  // promoted the Thai dessert above and took a nasi lemak's rice from 338 to 527.
  const weighed = componentCandidates(
    [row('Rice, Coconut Milk (Nasi Lemak)', 389, '1 plate', 230)],
    {
      protein_g: null,
      kcal: 340,
      grams: 200,
    },
  )
  eq(weighed.length, 1, 'a plate that states its weight can price a helping')
})

Deno.test('componentCandidates refuses a part a row made of something else', () => {
  // The model's own macros are the witness here, and they are usually right about
  // COMPOSITION even when they are wrong about size: told to stop naming the part
  // after its dish, it called this one "seasoned rice" and weighed it honestly at
  // 6 g of protein in 220 g, while the catalogue went on answering with rows whose
  // calories are right and whose composition is not.
  const macro = (r: SearchRow, protein: number): SearchRow => ({ ...r, protein_g: protein })
  const hits = [
    // The row that caused all this. 16.1 g of protein in 230 g is rice with the
    // bird in it — and note it states a weight, so the plate rule above leaves it
    // alone and composition is what has to catch it.
    macro(row('Rice, Chicken (Nasi Ayam)', 278, '1 plate', 230), 16.1),
    // 2.7 g in 100 g: cooked rice, which is what the part actually is.
    macro(row('Rice, white, cooked', 130, '100 g', 100), 2.7),
  ]
  const left = componentCandidates(hits, { protein_g: 6, kcal: 286, grams: 220 })
  eq(left.length, 1, 'the meaty row is not this part')
  eq(left[0].name, 'Rice, white, cooked', 'the one whose composition matches')

  // And the direction it must never fire in. The model claimed 32 g of protein in
  // 160 g of poached chicken, which is more than either row does per gram, so the
  // catalogue keeps the number — the arrangement the rest of the cascade needs.
  const chicken = [
    macro(row('Ayam Rebus Nasi Ayam', 215, '1 serving (120 g)', 120), 23),
    macro(row('Chicken meat, local, boiled', 214, '100 g', 100), 20),
  ]
  eq(
    componentCandidates(chicken, { protein_g: 32, kcal: 296, grams: 160 }).length,
    2,
    'meat is priced by the catalogue',
  )

  // Nor on a 20 g dip. Soy sauce really does hold 8 g of protein per 100 g and the
  // model really does report a sauce as zero, so the share test is no help at all;
  // what settles it is that there is 1.6 g at stake.
  const dip = [macro(row('Soya Sauce, Thin (Kicap Cair)', 13, '1 tablespoon', 17.2), 1.6)]
  eq(
    componentCandidates(dip, { protein_g: 0, kcal: 10, grams: 20 }).length,
    1,
    'the catalogue knows more about soy sauce',
  )
})

Deno.test('componentCandidates judges a row that states no weight', () => {
  // The hole the first version left. A row with no weight is handed over WHOLE by
  // `isWholeUnit`, so it escaped both the size gates AND a composition check that
  // needed a density — and a part plainly named "steamed white rice" was charged
  // 27.5 g of protein off a 226 kcal serving. A share of energy needs no weight.
  const rice = {
    ...row('Rice, steamed, with something else in it', 226, '1 serving', null),
    protein_g: 27.5,
  }
  eq(
    componentCandidates([rice], { protein_g: 5, kcal: 260, grams: 200 }).length,
    0,
    "48% of that row is protein against the model's 8%",
  )
})

Deno.test('componentCandidates keeps a helping of one food', () => {
  // The counterpart: a part measured in helpings, pieces or weights is exactly
  // what a breakdown wants, and the poached chicken of a chicken rice is in the
  // catalogue as one.
  const left = componentCandidates([
    row('Ayam Rebus Nasi Ayam', 215, '1 serving (120 g)', 120),
    row('Boiled kampung chicken', 184, '1 quarter (148 g)', 148),
    row('Chicken Satay (Satay Ayam)', 365, '10 sticks', null),
    row('Chicken, fried', 240, '100 g', 100),
  ])
  eq(left.length, 4, 'none of these is a whole meal')
})

Deno.test('bestFit takes the catalogue over an inflated guess', () => {
  // The founding bug. The model said 180 kcal for a 30 g satay stick; the old
  // gate was 0.25x-2x of THAT, so the catalogue's own 36 kcal a stick sat below
  // the floor and four skewers were logged at 720 kcal.
  const fit = bestFit([row('Chicken Satay (Satay Ayam)', 365, '10 sticks')], 30, 65)
  if (!fit) throw new Error('the right row was rejected')
  near(fit.kcal, 36.5, 'priced per stick')
})

Deno.test('bestFit rejects a row that cannot be this food at this weight', () => {
  // 40 g of lettuce matched a 140 kcal row — three and a half calories a gram,
  // which is chips, and fourteen times what the model correctly said a salad
  // costs.
  const fit = bestFit([row('Salad, chef, with dressing', 140, '1 serving')], 40, 10)
  eq(fit, null, 'a salad is not 3.5 kcal/g')
})

Deno.test('bestFit prefers the row nearest the reconciled figure', () => {
  // Search ranks by NAME, so rice flour outranks cooked rice for "white rice".
  const fit = bestFit(
    [row('Rice flour', 578, '1 cup'), row('Rice, white, cooked', 130, '100 g')],
    200,
    260,
  )
  if (!fit) throw new Error('nothing matched')
  eq(fit.row.name, 'Rice, white, cooked', 'the cooked rice, not the flour')
  near(fit.kcal, 260, '200 g at 1.3 kcal/g')
})

Deno.test('bestFit will not price an unpriced part from an absurd row', () => {
  // A part the model named and weighed but did not cost. Falling back to the
  // top hit regardless is how a 50 g meatball became a 720 kcal row.
  eq(
    bestFit([row('Meatballs, party platter', 720, '1 platter')], 50, 0),
    null,
    'fourteen calories a gram',
  )
  const ok = bestFit([row('Meatball, beef', 60, '1 piece')], 50, 0)
  if (!ok) throw new Error('a plausible row should still be taken')
  eq(ok.kcal, 60, 'the top plausible hit')
})

Deno.test('bestFit falls back to the old band when nothing was weighed', () => {
  // No grams: the model's figure is all there is, and the band stays the
  // tighter 0.25x-2x it always was.
  const rows = [row('Sausage, huge', 400, '1 sausage'), row('Sausage, grilled', 90, '1 sausage')]
  const fit = bestFit(rows, null, 80)
  if (!fit) throw new Error('nothing matched')
  eq(fit.row.name, 'Sausage, grilled', 'the one that could be this sausage')
})

Deno.test('bestFit returns nothing rather than the wrong thing', () => {
  eq(bestFit([], 30, 65), null, 'no rows at all')
  eq(bestFit([row('Whole roast chicken', 2228, '1 chicken')], 45, 90), null, 'nothing close')
})

Deno.test('priceRow reads the weight the catalogue STATES, not just the label', () => {
  // The benefit of the move to D1 that went unclaimed for a while. A curated
  // Malaysian dish states its portion in words — "1 plate" — and carries the
  // weight in a column beside it, so reading the label alone answered null and
  // switched the whole weight path off for exactly the rows that had the
  // number. Half a plate of char kuey teow was logged as a whole one.
  const ckt = priceRow(row('Char Kuey Teow', 655, '1 plate', 300), 150)
  near(ckt.kcal, 327.5, 'half of a 300 g plate')
  eq(ckt.byWeight, true, 'the stated weight is a weight')
})

Deno.test('priceRow still falls back to the label when there is no stated weight', () => {
  const fried = priceRow(row('Chicken, fried', 240, '100 g', null), 60)
  near(fried.kcal, 144, 'recovered from the label')
  eq(fried.byWeight, true, 'a label can carry a weight too')

  const plate = priceRow(row('Mystery plate', 500, '1 plate', null), 200)
  eq(plate.byWeight, false, 'no weight anywhere, so the unit count is all there is')
})

Deno.test('a whole article is not rescaled to the weight a photograph guessed', () => {
  // The catalogue's own row for the burger, and a real reading of a real
  // photograph of one: 330 kcal for 142 g, guessed at 180 g. Priced by weight
  // that is 418, and 418 is the number that went into the diary.
  const filet = row("McDonald's Filet-O-Fish", 330, '1 burger', 142)
  near(priceRow(filet, 180).kcal, 418, 'what pricing it by weight used to charge')

  eq(oneArticleGrams(priceRow(filet, 180), 180), 142, 'the catalogue knows what one weighs')
  const whole = priceRow(filet, null)
  eq(whole.kcal, 330, 'so one of them costs what the row says')
  eq(whole.units, 1, 'one to a serving')
  eq(whole.byWeight, false, 'and the entry points straight at the row')
})

Deno.test('the article rule stays out of the helping cap and out of a helping', () => {
  const filet = row("McDonald's Filet-O-Fish", 330, '1 burger', 142)
  // Far over the article is evidence the row is the wrong size of the thing, a
  // single-burger row under a photograph of a double, and that is the cap's
  // question rather than this one's.
  eq(oneArticleGrams(priceRow(filet, 400), 400), null, '400 g is not one burger')
  // Under it, weight still prices it: a weight only ever bounds a figure down.
  eq(oneArticleGrams(priceRow(filet, 120), 120), null, 'a smaller burger is priced smaller')

  const laksa = row('Laksa', 500, '1 bowl (400 g)', 400)
  eq(oneArticleGrams(priceRow(laksa, 480), 480), null, 'a bowl is a helping, and helpings vary')
})

// The dish tier's size bound, and the latte that showed it had one rule where it
// needed two. `resolveByDish` picks between these by asking `namesAPortion` of
// the row it matched, so the arithmetic either side is what there is to test.

Deno.test('a drink priced per fluid ounce is converted, not capped at three', () => {
  // The real row: USDA publishes it per fluid ounce, so one "serving" is 30 g
  // and 8 kcal. A photographed latte matched it and the glass held 350 g.
  const perFlOz = row('Coffee, Iced Latte', 8, '1 fl oz', 30)
  const byWeight = 350 / (perFlOz.serving_grams ?? 1)
  near(byWeight, 11.7, 'a 350 g glass against a 30 g fluid ounce')

  eq(namesAPortion(perFlOz.serving_label), false, 'a fluid ounce is a measurement')
  eq(measuredQuantity(byWeight), 11.75, 'so the multiple is a conversion')
  near(perFlOz.kcal * measuredQuantity(byWeight), 94, 'and the glass is priced as one')

  // What shipped instead: the helping cap, applied to a unit of measure.
  eq(clampQuantity(byWeight), 3, 'three fluid ounces of a latte')
  near(perFlOz.kcal * clampQuantity(byWeight), 24, '24 kcal for a drink holding about 180')
})

Deno.test('a helping is still capped at three', () => {
  // The row the same photograph should reach. Eleven of these is not a portion
  // anybody was served, so the cap is right here and only here.
  const regular = row('Latte', 190, 'Regular (350 ml)', 350)
  eq(namesAPortion(regular.serving_label), true, 'a regular is a helping')
  eq(clampQuantity(11.7), 3, 'nobody drinks eleven regular lattes')
  eq(clampQuantity(0.1), 0.5, 'nor a tenth of one')
})

Deno.test('a converted quantity is bounded too', () => {
  // The numerator is still the model's guess at a weight, so a guess wrong by a
  // factor must not buy an unbounded multiple.
  eq(measuredQuantity(400), 20, 'a 600 ml drink by the fluid ounce is the far side of this')
  eq(measuredQuantity(0.01), 0.25, 'and a quarter is the floor')
  eq(measuredQuantity(4.5), 4.5, 'the README\'s 450 g plate against a "100 g" row')
})

// -- THE DRAWING ON THE ROW ---------------------------------------------------
//
// Every entry the cascade writes carries one, photograph or no photograph. The
// reason is two screens away: a plate logged again out of "Past foods" copies
// the snapshot and not the picture, so a row with no drawing came back as the
// empty-plate placeholder.

/** A resolved item, with only what `dishIcon` reads filled in. */
const resolvedAs = (
  name: string,
  displayLabel: string | null = null,
  icon: { set: 'dishes' | 'food'; name: string } | null = null,
): Resolved => ({
  tier: 1,
  quantity: 1,
  displayLabel,
  food: {
    id: 'food',
    name,
    kcal: 400,
    carbs: 0,
    protein: 0,
    fat: 0,
    fibre: null,
    sugar: null,
    sodium: null,
    place: null,
    servingLabel: '1 plate',
    servingGrams: null,
    serving_id: null,
    icon,
  },
})

Deno.test('dishIcon prefers the drawing the catalogue chose for the row', () => {
  const chosen = dishIcon(resolvedAs('Kuih Seri Muka', null, { set: 'dishes', name: 'kuih-lapis' }))
  // Deliberately not the one the name would match: somebody picked this for
  // this row, and a phrase table cannot know better than they did.
  eq(chosen?.name, 'kuih-lapis', 'the row states its own')
})

Deno.test('dishIcon falls back to the name a row without one', () => {
  eq(dishIcon(resolvedAs('Nasi Lemak'))?.name, 'nasi-lemak', 'matched from the name')
  eq(dishIcon(resolvedAs('Nasi Lemak'))?.set, 'dishes', 'and its set')
})

// The label is the model's words for what is on the plate and the name is the
// catalogue row's. An estimate is the case where they differ most: the row is
// generic and the label is the dish.
Deno.test('dishIcon reads the label before the row name', () => {
  eq(dishIcon(resolvedAs('Rice dish', 'Chicken rice'))?.name, 'chicken-rice', 'the label wins')
  // And the name is still there to fall back to, for a label that matches
  // nothing at all.
  eq(dishIcon(resolvedAs('Roti canai', 'Two of them'))?.name, 'roti-canai', 'the name catches it')
})

Deno.test('dishIcon answers nothing rather than a wrong picture', () => {
  eq(dishIcon(resolvedAs('Mixed plate')), null, 'nothing in the table fires')
})

// THE assertion. `iconFor` scans longest phrase first, which is right for a
// catalogue descriptor and wrong for a plate: "fried chicken" is a longer phrase
// than "nasi lemak", so the first real scan through this code drew a bucket of
// fried chicken over a nasi lemak.
Deno.test('dishIcon names the dish, not what came with it', () => {
  eq(dishIcon(resolvedAs('Nasi lemak with fried chicken'))?.name, 'nasi-lemak', 'with')
  eq(dishIcon(resolvedAs('Roti canai and teh tarik'))?.name, 'roti-canai', 'and')
  eq(dishIcon(resolvedAs('Nasi goreng + telur'))?.name, 'nasi-goreng', 'a plus sign')
  eq(dishIcon(resolvedAs('Mee goreng dengan ayam'))?.name, 'mee-goreng', 'in Malay')
})

// And the whole string is still read, for a head that names nothing we draw.
Deno.test('dishIcon falls back to the rest of the label', () => {
  eq(dishIcon(resolvedAs('A plate with chicken rice'))?.name, 'chicken-rice', 'the tail answers')
})

// The other half of the head rule, and the reason it asks for two words. A
// one-word head is an ingredient, and `icon-match`'s table has entries written
// for exactly this shape — `with rice` is a plate of rice with something on it.
// Letting a leading ingredient reach past them is how "Chicken with rice"
// became a grilled chicken breast.
Deno.test('dishIcon does not let a leading ingredient outrank the whole plate', () => {
  eq(dishIcon(resolvedAs('Chicken with rice'))?.name, 'plate-rice', 'the compound phrase holds')
  eq(dishIcon(resolvedAs('Rice with fried chicken'))?.name, 'fried-chicken-bucket', 'one word')
  eq(dishIcon(resolvedAs('Bread and butter pudding'))?.name, 'pudding', 'it is a pudding')
})

// ---------------------------------------------------------------------------
// `productFromLabel`: what a photographed panel has to look like before it is
// allowed into the catalogue under somebody's barcode.
//
// This is the one place in the scan pipeline where a model's reading is written
// where other people will find it, so every guard below is about a stranger's
// diary rather than the photographer's. The cost of refusing is that the packet
// stays a miss, which is where it already was.
// ---------------------------------------------------------------------------

const PANEL_CODE = '09556001315694'

const labelPanel = (over: Partial<NutritionLabel> = {}): NutritionLabel => ({
  name: 'Jacobs Cream Crackers',
  // A panel that agrees with itself: 4/4/9 on these macros is 157 kcal.
  kcal: 157,
  carbs_g: 22.3,
  protein_g: 3.1,
  fat_g: 6.1,
  fibre_g: 1.8,
  sugar_g: 0.2,
  sodium_mg: 32,
  serving: '3 pcs (30 g)',
  ...over,
})

const labelRow = (label: NutritionLabel) => {
  const judged = productFromLabel(PANEL_CODE, label)
  if ('reason' in judged) throw new Error(`expected a row, got: ${judged.reason}`)
  return judged.product
}
const labelRefusal = (label: NutritionLabel) => {
  const judged = productFromLabel(PANEL_CODE, label)
  if (!('reason' in judged)) throw new Error('expected a refusal, got a row')
  return judged.reason
}

Deno.test('productFromLabel writes a panel that reads like a panel', () => {
  const product = labelRow(labelPanel())
  eq(product.barcode, 9556001315694, 'the code is the row key')
  eq(product.name, 'Jacobs Cream Crackers', 'the name is the panel name')
  eq(product.kcal, 157, 'energy is rounded to a whole kcal')
  eq(product.carbs_g, 22.3, 'macros keep one decimal')
  eq(product.serving_g, 30, 'the parenthesised weight is the serving')
  eq(product.source, 'user_label', 'and it is marked as a contribution')
})

// The brand is on the FRONT of the box. A panel photographed from the back has
// no brand in it, and inventing one out of the product name is how a catalogue
// grows rows attributed to companies that never made them.
Deno.test('productFromLabel does not guess a brand', () => {
  eq(labelRow(labelPanel()).brand, null, 'brand stays null')
})

// "1 sachet" with no weight is a real serving and a common one. The row is
// still one serving of the thing; only the gram figure is unknown.
Deno.test('productFromLabel keeps a serving it cannot weigh', () => {
  eq(labelRow(labelPanel({ serving: '1 sachet' })).serving_g, null, 'no grams, still a row')
})

// A close-up of the panel has no product name in it, so what comes back is the
// table's own heading or the model shrugging. This function reads the RAW label
// rather than the renamed one `resolveByLabel` hands the diary, so these are the
// strings it actually meets — checking only for "Packaged food" passed the test
// and let a product called "Nutrition Facts" into the catalogue.
Deno.test('productFromLabel refuses a panel with no product name', () => {
  const no = 'no product name on the panel'
  eq(labelRefusal(labelPanel({ name: 'Nutrition Facts' })), no, 'the table heading')
  eq(labelRefusal(labelPanel({ name: 'Nutritional Information' })), no, 'the other heading')
  eq(labelRefusal(labelPanel({ name: 'Unidentified Food Product' })), no, 'the model shrugging')
  eq(labelRefusal(labelPanel({ name: 'Packaged food' })), no, 'the fallback name itself')
  eq(labelRefusal(labelPanel({ name: '  ' })), no, 'whitespace')
})

// And it does not refuse a real product whose name happens to contain one of
// those words in passing.
Deno.test('productFromLabel keeps a real name that reads like a heading', () => {
  eq(labelRow(labelPanel({ name: 'Nutrition Bar' })).name, 'Nutrition Bar', 'a bar is a product')
})

// A zero means the model found the table and not the numbers in it.
Deno.test('productFromLabel refuses an energy figure that cannot be right', () => {
  eq(labelRefusal(labelPanel({ kcal: 0 })).startsWith('implausible energy'), true, 'zero')
  eq(
    labelRefusal(labelPanel({ kcal: 2600 })).startsWith('implausible energy'),
    true,
    'a whole packet',
  )
})

Deno.test('productFromLabel refuses a panel missing a macro', () => {
  eq(labelRefusal(labelPanel({ fat_g: Number.NaN })), 'panel is missing a macro', 'not a number')
  eq(labelRefusal(labelPanel({ protein_g: -1 })), 'panel is missing a macro', 'negative')
})

// THE assertion this function exists for. A misplaced decimal point does not
// throw and does not look wrong on its own: "6.1 g fat" read as "61 g" is a
// perfectly ordinary number. It stops matching the energy the same label
// prints, and that is the only signal there is.
Deno.test('productFromLabel refuses a panel that disagrees with itself', () => {
  const reason = labelRefusal(labelPanel({ fat_g: 61 }))
  eq(reason.startsWith('panel disagrees with itself'), true, 'a decimal point slipped')
})

// And it does not refuse an honest one. Real labels round every row on their
// own and carry fibre and polyols that Atwater does not price the same way, so
// the band has to be loose enough for a panel that is simply a label.
Deno.test('productFromLabel tolerates ordinary label rounding', () => {
  eq(labelRow(labelPanel({ kcal: 140 })).kcal, 140, '11% under Atwater is still a label')
  eq(labelRow(labelPanel({ kcal: 195 })).kcal, 195, '24% over is too')
})

/**
 * The dish tier against a stubbed catalogue and model, out of mock mode. Every
 * call takes 40 ms, so calls that overlap show in `most` and in the order they
 * started.
 */
async function dishScan(
  answers: { pick: unknown; estimates: unknown[] },
  foods: SearchRow[] = [row('Spaghetti bolognese', 450, '1 plate')],
) {
  const env = {
    CATALOGUE_URL: 'https://catalogue.test',
    CATALOGUE_TOKEN: 'token',
    OPENROUTER_API_KEY: 'test-key',
    MOCK_AI: undefined,
  }
  const saved = Object.keys(env).map((key) => [key, Deno.env.get(key)] as const)
  const savedFetch = globalThis.fetch
  const set = (key: string, value: string | undefined) =>
    value === undefined ? Deno.env.delete(key) : Deno.env.set(key, value)
  for (const [key, value] of Object.entries(env)) set(key, value)

  const calls: string[] = []
  let running = 0
  let most = 0
  let estimates = 0
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).startsWith('https://catalogue.test')) return Response.json({ ok: true, foods })
    const picking = String(init?.body).includes('Catalogue entries:')
    calls.push(picking ? 'pick' : 'estimate')
    most = Math.max(most, ++running)
    await new Promise((resolve) => setTimeout(resolve, 40))
    running--
    const answer = picking
      ? answers.pick
      : answers.estimates[Math.min(estimates++, answers.estimates.length - 1)]
    if (answer instanceof Error) return new Response(answer.message, { status: 400 })
    return Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] })
  }) as typeof fetch
  const db = {
    from: () => ({ insert: () => Promise.resolve({ error: null }) }),
  } as unknown as Parameters<typeof resolveItem>[0]
  const meter: Meter = { record() {}, spent: () => 0, observe() {} }
  const item: VisionItem = {
    name: 'Spaghetti bolognese',
    specific_query: 'spaghetti bolognese',
    generic_query: 'spaghetti',
    count: 1,
    components: [],
    grams: null,
    serving_hint: null,
    kcal_low: 400,
    kcal_high: 500,
    confidence: 0.8,
    suggested_edits: [],
    icon: null,
  }
  try {
    const resolved = await resolveItem(db, 'scan', item, undefined, meter)
    // Let a call nobody waited for finish before the stub goes away.
    while (running > 0) await new Promise((resolve) => setTimeout(resolve, 10))
    return { resolved, calls, most }
  } finally {
    globalThis.fetch = savedFetch
    for (const [key, value] of saved) set(key, value)
  }
}

const estimate = { kcal: 460, carbs_g: 57, protein_g: 23, fat_g: 15 }

Deno.test('a dish the verifier turns down is priced by the estimate sent beside it', async () => {
  const { resolved, calls, most } = await dishScan({
    pick: { choice: null },
    estimates: [estimate],
  })
  eq(resolved?.tier, 4, 'tier')
  eq(resolved?.food.kcal, 460, 'kcal')
  eq(calls.sort().join(), 'estimate,pick', 'one call of each')
  eq(most, 2, 'calls at once')
})

Deno.test('a dish the verifier accepts keeps the catalogue row, even if the estimate fails', async () => {
  for (const early of [estimate, new Error('refused')]) {
    const { resolved } = await dishScan({ pick: { choice: 0 }, estimates: [early] })
    eq(resolved?.tier === 4, false, 'priced by the estimate')
    eq(resolved?.food.kcal, 450, 'kcal')
  }
})

Deno.test('an early estimate that contradicts itself is asked for once more', async () => {
  const { resolved, calls } = await dishScan({
    pick: { choice: null },
    estimates: [{ ...estimate, kcal: 900 }, estimate],
  })
  eq(resolved?.food.kcal, 460, 'kcal')
  eq(calls.filter((call) => call === 'estimate').length, 2, 'estimates')
})

Deno.test('with nothing to verify the estimate is asked for once', async () => {
  const { resolved, calls } = await dishScan({ pick: { choice: 0 }, estimates: [estimate] }, [])
  eq(resolved?.tier, 4, 'tier')
  eq(calls.join(), 'estimate', 'calls')
})

/**
 * The widening backlog is for dishes the catalogue lacks, so a search that never
 * got an answer must not land on it. During one bad minute on 2026-10-20 every
 * timed-out search did, and "spaghetti", "shrimp" and "lettuce" went on the list
 * of foods to go and find.
 */
async function missesFor(
  answer: () => Response | Error,
  overrides: Partial<VisionItem> = {},
  tier = 4,
): Promise<string[]> {
  const saved = {
    fetch: globalThis.fetch,
    url: Deno.env.get('CATALOGUE_URL'),
    token: Deno.env.get('CATALOGUE_TOKEN'),
    mock: Deno.env.get('MOCK_AI'),
  }
  Deno.env.set('CATALOGUE_URL', 'https://catalogue.test')
  Deno.env.set('CATALOGUE_TOKEN', 'token')
  // Tier 4 answers from the mock, so the scan still resolves with no model.
  Deno.env.set('MOCK_AI', 'true')
  globalThis.fetch = (() => {
    const outcome = answer()
    return outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome)
  }) as typeof fetch

  const misses: string[] = []
  const db = {
    from: (table: string) => ({
      insert: (rows: Array<{ query: string }>) => {
        if (table === 'food_scan_misses') misses.push(...rows.map((r) => r.query))
        return Promise.resolve({ error: null })
      },
    }),
  } as unknown as Parameters<typeof resolveItem>[0]
  const meter: Meter = { record() {}, spent: () => 0, observe() {} }
  const item: VisionItem = {
    name: 'Spaghetti bolognese',
    specific_query: 'spaghetti bolognese',
    generic_query: 'spaghetti',
    count: 1,
    components: [],
    grams: 300,
    serving_hint: null,
    kcal_low: 400,
    kcal_high: 500,
    confidence: 0.8,
    suggested_edits: [],
    icon: null,
    ...overrides,
  }

  try {
    const resolved = await resolveItem(db, 'scan', item, undefined, meter)
    eq(resolved?.tier, tier, 'tier')
    return misses
  } finally {
    globalThis.fetch = saved.fetch
    for (const [key, value] of [
      ['CATALOGUE_URL', saved.url],
      ['CATALOGUE_TOKEN', saved.token],
      ['MOCK_AI', saved.mock],
    ] as const) {
      if (value === undefined) Deno.env.delete(key)
      else Deno.env.set(key, value)
    }
  }
}

const empty = () => Response.json({ ok: true, foods: [] })
const timedOut = () => new DOMException('The signal has been aborted', 'AbortError')

/** Plays its answers in order, then repeats the last. */
const inTurn = (...answers: Array<() => Response | Error>) => {
  let next = 0
  return () => answers[Math.min(next++, answers.length - 1)]()
}

const plate: Partial<VisionItem> = {
  components: [
    {
      name: 'Fried noodles',
      count: 1,
      grams: 250,
      kcal: 300,
      carbs_g: null,
      protein_g: null,
      fat_g: null,
    },
    {
      name: 'Fried egg',
      count: 1,
      grams: 60,
      kcal: 150,
      carbs_g: null,
      protein_g: null,
      fat_g: null,
    },
  ],
}

const dumplings: Partial<VisionItem> = {
  name: 'Har gow',
  specific_query: 'har gow',
  generic_query: 'shrimp dumplings',
  count: 4,
  grams: 30,
}

const part = (name: string, kcal: number) => ({
  name,
  count: 1,
  grams: 100,
  kcal,
  carbs_g: null,
  protein_g: null,
  fat_g: null,
})

// The catalogue search folds a name to a-z0-9, so there is nothing to ask it
// about "豆浆". The part was skipped for it, and with it the whole breakdown.
Deno.test('a part the search cannot spell is priced by the model, not dropped', async () => {
  for (const names of [
    ['馒头', '豆浆'],
    ['toast', '豆浆'],
    ['ข้าวสวย', 'ไข่ดาว'],
  ]) {
    await missesFor(empty, { components: names.map((name) => part(name, 225)) }, 2)
  }
})

Deno.test('a search the catalogue answered empty is a miss', async () => {
  const misses = await missesFor(empty)
  eq(misses.join(', '), 'spaghetti bolognese, spaghetti', 'misses')
})

Deno.test('a part the catalogue answered empty is a miss', async () => {
  const misses = await missesFor(empty, plate, 2)
  eq(misses.join(', '), 'fried noodles, fried egg', 'misses')
})

Deno.test('a count the catalogue answered empty is a miss', async () => {
  const misses = await missesFor(empty, dumplings)
  eq(misses.join(', '), 'shrimp dumplings', 'misses')
})

// The count tier keeps one miss per item, and a timeout on the query after it
// used to take back the empty answer before it.
Deno.test('an empty answer stays a miss when the next query times out', async () => {
  const misses = await missesFor(inTurn(empty, timedOut), dumplings)
  eq(misses.join(', '), 'har gow', 'misses')
})

// Last in this file: two unreachable searches pause searching in this isolate,
// so any search after these is not sent at all.
Deno.test('a search that never got an answer is not a miss', async () => {
  const misses = await missesFor(() => new TypeError('error sending request'))
  eq(misses.length, 0, 'misses')
})

Deno.test('a part or a count that never got an answer is not a miss', async () => {
  eq((await missesFor(timedOut, plate, 2)).length, 0, 'parts')
  eq((await missesFor(timedOut, dumplings)).length, 0, 'count')
})

// An entry the app measured in a unit counts grams by the hundred or spoons, so
// "half" of 15 g is 7.5 g and "double" 500 g is 1 kg. The servings clamp made
// the first 25 g.
Deno.test('unitQuantity scales a measured entry inside the column, not the servings clamp', () => {
  eq(unitQuantity(0.15 * 0.5), 0.08, 'half of 15 g')
  eq(unitQuantity(5 * 2), 10, 'double 500 g')
  eq(unitQuantity(300), 20, 'the ceiling every store build steps to')
  eq(unitQuantity(0), 0.01, 'never nothing')
})

// The app steps both its own unit portions and a catalogue row that is only a
// unit as amounts of that unit, so the refine has to recognise both.
Deno.test('isMeasuredServing reads the app ids and the bare unit labels', () => {
  eq(isMeasuredServing('measure:g', '100 g'), true, 'the app measure id')
  eq(isMeasuredServing('food:100g', '100 g'), true, 'a catalogue 100 g row')
  eq(isMeasuredServing('food:tbsp', '1.0 Tbsp'), true, 'a catalogue tablespoon')
  eq(isMeasuredServing('food:pb', '2 tbsp (32 g)'), false, 'a portion that is measured')
  eq(isMeasuredServing('food:plate', '1 plate'), false, 'a plate')
  eq(isMeasuredServing(null, '250 ml'), false, 'a 250 ml glass is a portion')
})

// Production, 22 Nov: scan-meal's parts insert was refused by
// `food_log_ingredients_grams_check` (grams > 0 and <= 20000, numeric(7,1)),
// and the whole breakdown was deleted, leaving a two-part plate as one row.
Deno.test('writeIngredients keeps the breakdown when one weight is out of range', async () => {
  const inserted: Record<string, unknown>[][] = []
  let deleted = false
  const db = {
    from: () => ({
      insert: (rows: Record<string, unknown>[]) => {
        // What Postgres does: numeric(7,1) rounds, then the check runs.
        const refused = rows.some((r) => {
          if (r.grams === null || r.grams === undefined) return false
          const stored = Math.round(Number(r.grams) * 10) / 10
          return !(stored > 0 && stored <= 20000)
        })
        if (!refused) inserted.push(rows)
        return Promise.resolve({
          error: refused
            ? { message: 'violates check constraint "food_log_ingredients_grams_check"' }
            : null,
        })
      },
      delete: () => ({
        eq: () => {
          deleted = true
          return Promise.resolve({ error: null })
        },
      }),
    }),
  } as unknown as Parameters<typeof writeIngredients>[0]
  const part = (name: string, grams: number | null) => ({
    food: {
      id: null,
      name,
      brand: null,
      kcal: 100,
      carbs: 10,
      protein: 5,
      fat: 4,
      fibre: null,
      sugar: null,
      sodium: null,
      place: null,
      servingLabel: '1 serving',
      servingGrams: null,
      serving_id: null,
      icon: null,
    },
    quantity: 1,
    displayLabel: null,
    grams,
  })
  const written = await writeIngredients(db, 'entry', [
    part('rice', 150),
    part('sambal', 0),
    part('egg', 0.04),
    part('anchovies', 25000),
    part('cucumber', 12.34),
  ])
  eq(deleted, false, 'breakdown deleted')
  eq(written.length, 5, 'parts written')
  eq(inserted[0]?.map((r) => r.grams).join(','), '150,,,,12.3', 'stored weights')
})

Deno.test('inBatches keeps the order and never runs more than the limit at once', async () => {
  let running = 0
  let most = 0
  const started: number[] = []
  const results = inBatches([30, 5, 20, 1, 10], 3, async (ms) => {
    started.push(ms)
    running++
    most = Math.max(most, running)
    await new Promise((resolve) => setTimeout(resolve, ms))
    running--
    return ms * 2
  })
  eq((await Promise.all(results)).join(), '60,10,40,2,20', 'results in order')
  eq(most, 3, 'most running at once')
  eq(started.join(), '30,5,20,1,10', 'started in order')
})
