import type { EntryIngredient } from '@/data/scan'
import {
  amountIn,
  partFace,
  partUnit,
  partUnits,
  perUnitMl,
  quantityIn,
  shownIn,
  stepIn,
} from '../partUnits'

/**
 * A plate's part read in kitchen units. The amount is always the stored
 * quantity of the serving; these are the faces it can wear and the arithmetic
 * back to it.
 */

const part = (over: Partial<EntryIngredient> = {}): EntryIngredient => ({
  id: 'soy',
  name: 'dark soy sauce',
  quantity: 2,
  servingLabel: '1 tbsp (15 ml)',
  kcal: 20,
  grams: 36,
  carbs: 3,
  protein: 1.8,
  fat: 0,
  position: 0,
  displayUnit: null,
  ...over,
})

const rice = part({
  id: 'rice',
  name: 'steamed rice',
  quantity: 1,
  servingLabel: 'serving',
  grams: 180,
})

it('reads the millilitres a serving label states', () => {
  expect(perUnitMl(part())).toBe(15)
  expect(perUnitMl(rice)).toBeNull()
})

it('offers weights for a weighed part and volumes only where the label says one', () => {
  // Rice is counted too ("serving" is a thing, not a measure): see below.
  expect(partUnits(rice, 'metric')).toEqual(['g', 'piece'])
  expect(partUnits(rice, 'imperial')).toEqual(['oz', 'g', 'piece'])
  expect(partUnits(part(), 'metric')).toEqual(['g', 'ml', 'tsp', 'tbsp'])
})

it('leaves out a unit the amount is lost in', () => {
  // Two tablespoons is an eighth of a cup, under the quarter a cup steps by.
  expect(partUnits(part(), 'metric')).not.toContain('cup')
  // Unless it is the one in use.
  expect(partUnits(part({ displayUnit: 'cup' }), 'metric')).toContain('cup')
})

it('does not read a drink weighed in millilitres as grams', () => {
  const tea = part({ servingLabel: 'Regular (350 ml)', quantity: 1, grams: 350 })
  // And not in spoons either: 350 ml is 71 teaspoons, past what a spoon steps to.
  expect(partUnits(tea, 'metric')).toEqual(['ml', 'cup'])
  expect(partUnit(tea, 'metric')).toBe('ml')
})

it('opens on the picked unit, then the serving’s own, then grams', () => {
  expect(partUnit(part({ displayUnit: 'ml' }), 'metric')).toBe('ml')
  expect(partUnit(part(), 'metric')).toBe('tbsp')
  expect(partUnit(rice, 'metric')).toBe('g')
  // A unit the part can no longer be read in falls back rather than lying.
  expect(partUnit(part({ displayUnit: 'oz', grams: null }), 'metric')).toBe('tbsp')
  // Nothing weighed, no volume: the count.
  expect(partUnit(part({ grams: null, servingLabel: 'piece' }), 'metric')).toBeNull()
})

it('converts the amount both ways through the stored quantity', () => {
  expect(shownIn(part(), 'ml')).toBe(30)
  expect(shownIn(part(), 'g')).toBe(36)
  expect(amountIn(part(), 'tbsp')).toBeCloseTo(2.029, 3)
  expect(shownIn(part(), 'tbsp')).toBe(2)
  // 45 ml of a 15 ml serving is three of it.
  expect(quantityIn(part(), 'ml', 45)).toBe(3)
  expect(quantityIn(part({ grams: null }), 'g', 10)).toBeNull()
})

it('steps on the unit’s own marks and both ways from a converted amount', () => {
  const soy = part({ quantity: quantityIn(part(), 'tbsp', 2.5) ?? 0, grams: null })
  expect(shownIn(soy, 'tbsp')).toBe(2.5)
  const less = stepIn(soy, 'tbsp', -1)
  const more = stepIn(soy, 'tbsp', 1)
  expect(less).not.toBeNull()
  expect(more).not.toBeNull()
  expect(amountIn({ ...soy, quantity: less ?? 0 }, 'tbsp')).toBeCloseTo(2, 2)
  expect(amountIn({ ...soy, quantity: more ?? 0 }, 'tbsp')).toBeCloseTo(3, 2)
})

it('stops at a quarter of the part rather than removing it', () => {
  const floor = part({ quantity: 0.25, grams: 4.5 })
  expect(stepIn(floor, 'g', -1)).toBeNull()
  expect(stepIn(rice, 'g', 1)).toBeCloseTo(190 / 180, 4)
})

it('keeps a row in its unit when the amount leaves the list’s range', () => {
  // Twenty-five tablespoons is past what a spoon steps to, so tablespoons
  // would not be offered fresh, but the row reading in them keeps them.
  const lots = part({ quantity: quantityIn(part(), 'tbsp', 25) ?? 0 })
  expect(partUnit(lots, 'metric')).toBe('tbsp')
  expect(partUnits(lots, 'metric')).toContain('tbsp')
  // And its plus stops there rather than stepping further.
  expect(stepIn(lots, 'tbsp', 1)).toBeNull()
})

it('still reads a drink in volumes once its grams are rounded mid-edit', () => {
  // A 330 ml can staged at a quarter: 82.5 ml, drawn as 83 g before the server
  // answers. Not a density.
  const can = part({ servingLabel: 'Can (330 ml)', quantity: 0.25, grams: 83 })
  expect(partUnits(can, 'metric')).not.toContain('g')
  expect(partUnit(can, 'metric')).toBe('ml')
  // A spoon stored at a round 15 g is a spoon, not 15 g of anything.
  const spoon = part({ servingLabel: '1 tbsp', quantity: 1, grams: 15 })
  expect(partUnits(spoon, 'metric')).not.toContain('g')
})

const prawns = part({
  id: 'prawn',
  name: 'prawn',
  servingLabel: '1 prawn (15 g)',
  quantity: 70 / 15,
  grams: 70,
})

it('opens a small counted part in pieces and anything else in its measure', () => {
  expect(partFace(prawns, 'metric')).toBe('piece')
  // A helping is weighed: one more bowl of rice would double it.
  expect(partFace(rice, 'metric')).toBe('g')
  // A measured serving keeps its measure: a count of "1 tbsp" is tablespoons.
  expect(partFace(part(), 'metric')).toBe('tbsp')
  expect(partFace(part({ servingLabel: '100 g', quantity: 0.3, grams: 30 }), 'metric')).toBe('g')
  // A pick wins both ways.
  expect(partFace({ ...prawns, displayUnit: 'g' }, 'metric')).toBe('g')
  expect(partFace({ ...rice, displayUnit: 'piece' }, 'metric')).toBe('piece')
  // Pieces of something that cannot be counted fall back to its measure.
  expect(partFace(part({ displayUnit: 'piece' }), 'metric')).toBe('tbsp')
})

it('opens a small helping in grams unless the scan counted several', () => {
  // 20 g of sambal as "1 serving" is a spoonful: one more would double it.
  const sambal = part({ servingLabel: '1 serving', quantity: 1, grams: 20 })
  expect(partFace(sambal, 'metric')).toBe('g')
  // Four prawns the model priced as four "servings" are still four prawns.
  const guessed = part({ servingLabel: '1 serving', quantity: 4, grams: 60 })
  expect(partFace(guessed, 'metric')).toBe('piece')
  // Still offered either way.
  expect(partUnits(sambal, 'metric')).toContain('piece')
})

it('treats a pick the part can no longer be read in as no pick', () => {
  // Ounces picked under imperial, then the account went metric.
  expect(partFace({ ...prawns, displayUnit: 'oz' }, 'metric')).toBe('piece')
  expect(partFace({ ...prawns, displayUnit: 'oz' }, 'imperial')).toBe('oz')
})

it('offers pieces beside the weights only where the part can be counted', () => {
  expect(partUnits(prawns, 'metric')).toEqual(['g', 'piece'])
  expect(partUnits(rice, 'imperial')).toEqual(['oz', 'g', 'piece'])
  expect(partUnits(part(), 'metric')).not.toContain('piece')
  const tea = part({ servingLabel: 'Regular (350 ml)', quantity: 1, grams: 350 })
  expect(partUnits(tea, 'metric')).not.toContain('piece')
})

it('reads the cards in the weight even when the part is counted in pieces', () => {
  expect(partUnit({ ...prawns, displayUnit: 'piece' }, 'metric')).toBe('g')
  expect(partUnit(prawns, 'metric')).toBe('g')
})

it('steps pieces by whole ones from the count on screen', () => {
  // The prawns that read 4, 5¼, 4¾, 5¼ under taps meant to add one.
  expect(shownIn(prawns, 'piece')).toBe(4.75)
  expect(stepIn(prawns, 'piece', 1)).toBe(5)
  expect(stepIn(prawns, 'piece', -1)).toBe(4)
  const five = { ...prawns, quantity: 5, grams: 75 }
  expect(stepIn(five, 'piece', 1)).toBe(6)
  expect(stepIn(five, 'piece', -1)).toBe(4)
  // Typed as a count, written on the quarter it is shown at.
  expect(quantityIn(prawns, 'piece', 7)).toBe(7)
  expect(quantityIn(prawns, 'piece', 1.1)).toBe(1)
  expect(quantityIn(prawns, 'piece', 12)).toBe(12)
  expect(quantityIn(prawns, 'piece', 40)).toBe(20)
})

it('moves pieces in quarters below one and stops at the floor and ceiling', () => {
  const one = part({ servingLabel: '1 serving', quantity: 1, grams: 30 })
  expect(stepIn(one, 'piece', -1)).toBe(0.75)
  expect(stepIn(one, 'piece', 1)).toBe(2)
  expect(stepIn({ ...one, quantity: 0.5, grams: 15 }, 'piece', 1)).toBe(0.75)
  expect(stepIn({ ...one, quantity: 0.25, grams: 7.5 }, 'piece', -1)).toBeNull()
  expect(stepIn({ ...one, quantity: 10, grams: 300 }, 'piece', 1)).toBe(11)
  expect(stepIn({ ...one, quantity: 20, grams: 600 }, 'piece', 1)).toBeNull()
})

it('keeps grams on ten-gram steps whatever the piece weighs', () => {
  // Read in grams on purpose, prawns move by ten grams like anything else.
  expect(stepIn(prawns, 'g', 1)).toBeCloseTo(80 / 15, 4)
  expect(stepIn(rice, 'g', 1)).toBeCloseTo(190 / 180, 4)
})
