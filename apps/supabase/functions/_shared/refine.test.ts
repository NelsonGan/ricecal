import { createMeter } from './entitlement.ts'
import { interpretInstruction, shapeEstimate, shapeInterpretation } from './llm.ts'
import { findRefinePart, matchingRefineParts, pricedReplacement } from './refine.ts'

const eq = (got: unknown, want: unknown) => {
  if (got !== want) throw new Error(`expected ${want}, got ${got}`)
}
const adjustment = {
  action: 'adjust',
  name: 'Chicken with rice',
  kcal_delta: -70,
  part: 'Grilled chicken',
  replaces: 'Grilled pork chop',
  part_kcal: 280,
}

Deno.test('a malformed swap is retried rather than turned into a pork reduction', () => {
  const answer = shapeInterpretation({ ...adjustment, part: 'Grilled pork chop' })
  eq(answer.action, 'none')
  if (answer.action === 'none') eq(answer.code, 'unusable')
  eq(shapeInterpretation({ ...adjustment, part: null }).action, 'none')
})
Deno.test('equal-calorie replacements still change ingredient identity', () => {
  const answer = shapeInterpretation({ ...adjustment, kcal_delta: 0 })
  eq(answer.action, 'adjust')
  if (answer.action === 'adjust') eq(answer.replaces, 'Grilled pork chop')
})
Deno.test('ingredient matching accepts a unique partial name with punctuation', () => {
  const parts = ['Grilled pork chop (170 g)', 'Steamed rice', 'Mixed vegetables']
  eq(
    findRefinePart(parts, 'the pork chop', (p) => p),
    parts[0],
  )
  eq(
    findRefinePart(parts, 'grilled pork chop, 170 g', (p) => p),
    parts[0],
  )
})
Deno.test('ingredient matching rejects ambiguity, blank names and substring collisions', () => {
  const parts = ['', 'Chicken breast', 'Chicken thigh', 'Rice', 'Rice noodles', 'Eggplant']
  eq(
    findRefinePart(parts, 'chicken', (p) => p),
    undefined,
  )
  eq(
    findRefinePart(parts, 'egg', (p) => p),
    undefined,
  )
  eq(
    findRefinePart(parts, 'pork chop', (p) => p),
    undefined,
  )
  eq(
    findRefinePart(parts, null, (p) => p),
    undefined,
  )
  eq(
    findRefinePart(parts, 'rice', (p) => p),
    'Rice',
  )
  eq(
    findRefinePart(['Rice', 'Rice'], 'rice', (p) => p),
    undefined,
  )
})

Deno.test('fractional ingredient counts survive interpretation', () => {
  for (const fields of [
    { total: 0.5, count: null },
    { total: null, count: -0.5 },
  ]) {
    const answer = shapeInterpretation({
      ...adjustment,
      part: 'Steamed rice',
      replaces: null,
      kcal_delta: -130,
      ...fields,
    })
    eq(answer.action, 'adjust')
    if (answer.action === 'adjust') {
      eq(answer.total, fields.total)
      eq(answer.count, fields.count)
    }
  }
})

for (const [label, firstContent] of [
  ['swap', JSON.stringify({ ...adjustment, part: adjustment.replaces })],
  ['JSON', '{'],
]) {
  Deno.test(`the interpreter retries malformed ${label} before returning a correction`, async () => {
    const previousFetch = globalThis.fetch
    const previousKey = Deno.env.get('OPENROUTER_API_KEY')
    const previousMock = Deno.env.get('MOCK_AI')
    let calls = 0
    try {
      Deno.env.set('OPENROUTER_API_KEY', 'test-key')
      Deno.env.delete('MOCK_AI')
      globalThis.fetch = (() => {
        calls++
        return Promise.resolve(
          Response.json({
            choices: [
              {
                message: {
                  content: calls === 1 ? firstContent : JSON.stringify(adjustment),
                },
              },
            ],
          }),
        )
      }) as typeof fetch
      const answer = await interpretInstruction(
        {
          name: 'Pork chop with rice',
          kcal: 610,
          quantity: 1,
          servingLabel: '1 plate',
          ingredients: [{ name: 'Grilled pork chop', quantity: 1, kcal: 350 }],
        },
        'This is not pork chop, but chicken',
        undefined,
        createMeter(),
      )
      eq(calls, 2)
      eq(answer.action, 'adjust')
      if (answer.action === 'adjust') eq(answer.part, 'Grilled chicken')
    } finally {
      globalThis.fetch = previousFetch
      if (previousKey === undefined) Deno.env.delete('OPENROUTER_API_KEY')
      else Deno.env.set('OPENROUTER_API_KEY', previousKey)
      if (previousMock === undefined) Deno.env.delete('MOCK_AI')
      else Deno.env.set('MOCK_AI', previousMock)
    }
  })
}
Deno.test('ambiguous additions are distinguishable from new ingredients', () => {
  const parts = ['Chicken breast', 'Chicken thigh']
  eq(matchingRefineParts(parts, 'chicken', (p) => p).length, 2)
  eq(matchingRefineParts(parts, 'egg', (p) => p).length, 0)
})

// What the estimator answered for each, 2026-12-02. Every drink was refused, so
// "it was a Tiger beer" or "plain water" could not be applied.
const priced = (kcal: number, carbs_g: number, protein_g: number, fat_g: number) => ({
  kcal,
  carbs_g,
  protein_g,
  fat_g,
})
Deno.test('a swap to a drink with nothing in it or alcohol in it is priced', () => {
  eq(pricedReplacement(priced(0, 0, 0, 0), 250), true) // plain water
  eq(pricedReplacement(priced(0, 0, 0, 0), 330), true) // diet coke
  eq(pricedReplacement(priced(2, 0, 0.3, 0), null), true) // black coffee
  eq(pricedReplacement(priced(143, 10.6, 1.6, 0), 330), true) // Tiger beer
  eq(pricedReplacement(priced(150, 13, 1.6, 0), null), true) // a beer, no weight
  eq(pricedReplacement(priced(127, 4.1, 0.1, 0), 150), true) // red wine
  eq(pricedReplacement(priced(117, 0, 0, 0), 50), true) // soju
  eq(pricedReplacement(priced(170, 14, 0, 0), 250), true) // gin and tonic
})
Deno.test('food is still priced only when its figures agree', () => {
  eq(pricedReplacement(priced(260, 57, 5, 0.5), 200), true) // steamed rice
  eq(pricedReplacement(priced(198, 0, 37, 4.3), 120), true) // chicken breast
  eq(pricedReplacement(priced(620, 68, 17, 30), 350), true) // nasi lemak
  // A slipped decimal point, the check's reason to exist.
  eq(pricedReplacement(priced(900, 10, 5, 5), null), false)
  eq(pricedReplacement(priced(900, 10, 5, 5), 300), false)
  // Fat-free and priced 40% over its macros: a wrong answer, not a drink.
  eq(pricedReplacement(priced(360, 57, 5, 0.5), 200), false)
  // Energy with fat beside it is not alcohol.
  eq(pricedReplacement(priced(400, 10, 5, 8), 200), false)
  // More alcohol than the part could hold.
  eq(pricedReplacement(priced(700, 0, 0, 0), 100), false)
  eq(pricedReplacement(priced(700, 0, 0, 0), null), false)
  // A decimal slipped on a fat-free food is more alcohol than a drink holds.
  eq(pricedReplacement(priced(900, 22.6, 1.8, 0.5), 300), false) // watermelon
  eq(pricedReplacement(priced(780, 57, 5, 0.5), 200), false) // rice, three times over
  // Macros with no energy, and more energy than the weight can hold.
  eq(pricedReplacement(priced(0, 20, 0, 0), 100), false)
  eq(pricedReplacement(priced(500, 100, 25, 0), 50), false)
})
Deno.test('an estimate with no energy in it is not a free food', () => {
  // `shapeNutrition` reads a missing figure as 0, which is plain water's price.
  eq(pricedReplacement(shapeEstimate({}), 200), false)
  eq(pricedReplacement(shapeEstimate({ kcal: 'about 300', carbs_g: 0 }), 200), false)
  eq(pricedReplacement(shapeEstimate({ kcal: null }), null), false)
  eq(pricedReplacement(shapeEstimate({ kcal: 0, carbs_g: 0, protein_g: 0, fat_g: 0 }), 250), true)
  eq(shapeEstimate({ kcal: '143', carbs_g: 10.6, protein_g: 1.6, fat_g: 0 }).kcal, 143)
})
Deno.test('an estimate with energy but no macros is not a spirit', () => {
  // Read as 0 g of each, all of the energy looked like alcohol, and fried
  // chicken was saved at 800 kcal with nothing in it.
  eq(pricedReplacement(shapeEstimate({ kcal: 800 }), 300), false)
  eq(pricedReplacement(shapeEstimate({ kcal: 280, carbs_g: null, fat_g: null }), null), false)
  eq(pricedReplacement(shapeEstimate({ kcal: 400, protein_g: 'lots' }), 150), false)
  // One macro stated is not enough: a fat left out read as 0 g opened the
  // alcohol reading again.
  eq(pricedReplacement(shapeEstimate({ kcal: 800, protein_g: 40 }), 300), false)
  eq(pricedReplacement(shapeEstimate({ kcal: 800, carbs_g: 5, protein_g: 40 }), 300), false)
  // A negative figure is no figure, not water.
  eq(pricedReplacement(shapeEstimate({ kcal: -800 }), 300), false)
  eq(
    pricedReplacement(shapeEstimate({ kcal: '-5', carbs_g: 0, protein_g: 0, fat_g: 0 }), 300),
    false,
  )
  // Nothing to explain: water and black coffee with their macros left out.
  eq(pricedReplacement(shapeEstimate({ kcal: 0 }), 250), true)
  eq(pricedReplacement(shapeEstimate({ kcal: 2, carbs_g: null }), null), true)
  // A spirit states its zeros.
  eq(pricedReplacement(shapeEstimate({ kcal: 104, carbs_g: 0, protein_g: 0, fat_g: 0 }), 45), true)
})
