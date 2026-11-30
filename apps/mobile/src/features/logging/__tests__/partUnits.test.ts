import type { EntryIngredient } from '@/data/scan'
import { amountIn, partUnit, partUnits, perUnitMl, quantityIn, shownIn, stepIn } from '../partUnits'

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
  expect(partUnits(rice, 'metric')).toEqual(['g'])
  expect(partUnits(rice, 'imperial')).toEqual(['oz', 'g'])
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

it('counts a small piece whole rather than weighing it by ten grams', () => {
  // The prawns that read 4, 5¼, 4¾, 5¼ under taps meant to add one.
  const prawns = part({
    id: 'prawn',
    name: 'prawn',
    servingLabel: '1 prawn (15 g)',
    quantity: 70 / 15,
    grams: 70,
  })
  expect(stepIn(prawns, 'g', 1)).toBe(5)
  expect(stepIn(prawns, 'g', -1)).toBe(4)
  // From a whole count, a whole prawn either way.
  const five = { ...prawns, quantity: 5, grams: 75 }
  expect(stepIn(five, 'g', 1)).toBe(6)
  expect(stepIn(five, 'g', -1)).toBe(4)
  // In ounces too: the piece is the handle, not the unit's marks.
  expect(stepIn(five, 'oz', 1)).toBe(6)
})

it('moves a piece in quarters below one and stops at the floor', () => {
  const one = part({ servingLabel: '1 serving', quantity: 1, grams: 30 })
  expect(stepIn(one, 'g', -1)).toBe(0.75)
  expect(stepIn(one, 'g', 1)).toBe(2)
  expect(stepIn({ ...one, quantity: 0.5, grams: 15 }, 'g', 1)).toBe(0.75)
  expect(stepIn({ ...one, quantity: 0.25, grams: 7.5 }, 'g', -1)).toBeNull()
  expect(stepIn({ ...one, quantity: 10, grams: 300 }, 'g', 1)).toBeNull()
})

it('keeps weighing a helping or a measured serving by ten grams', () => {
  // A 180 g helping of rice is no piece: one more would double it.
  expect(stepIn(rice, 'g', 1)).toBeCloseTo(190 / 180, 4)
  // "100 g" counted whole is just the grams again, in hundreds.
  const spinach = part({ servingLabel: '100 g', quantity: 0.3, grams: 30 })
  expect(stepIn(spinach, 'g', 1)).toBeCloseTo(0.4, 4)
})
