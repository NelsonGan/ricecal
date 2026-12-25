import { mergeFields, mergeIngredients, type RecipeFields, type StagedIngredient } from '../merge'

jest.mock('@/lib/supabase', () => ({ supabase: {} }))
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }))

const row = (key: string, name: string, amount = 100): StagedIngredient => ({
  key,
  name,
  amount,
  unit: 'g',
  perUnit: { kcal: 1, carbs: 0, protein: 0, fat: 0 },
})
const base = [row('1', 'Chicken'), row('2', 'Santan')]
/** The same rows after another save: new keys, as they have new ids. */
const stored = [row('a', 'Chicken'), row('b', 'Santan')]
const merge = (mine: StagedIngredient[], theirs: StagedIngredient[], from = base) =>
  mergeIngredients(from, mine, theirs).map((item) => `${item.name} ${item.amount}`)

describe('mergeIngredients', () => {
  it('brings in what the other phone added, beside what was added here', () => {
    expect(merge([...base, row('3', 'Salt', 5)], [...stored, row('c', 'Lime', 20)])).toEqual([
      'Chicken 100',
      'Santan 100',
      'Salt 5',
      'Lime 20',
    ])
  })

  it('keeps an amount changed here and takes one changed there', () => {
    const mine = [row('1', 'Chicken', 700), base[1]]
    expect(merge(mine, [row('a', 'Chicken', 300), row('b', 'Santan', 250)])).toEqual([
      'Chicken 700',
      'Santan 250',
    ])
  })

  it('leaves out what either phone removed', () => {
    expect(merge([base[1]], stored)).toEqual(['Santan 100'])
    expect(merge([...base], [stored[1]])).toEqual(['Santan 100'])
  })

  it('keeps something changed here even when the other phone removed it', () => {
    expect(merge([row('1', 'Chicken', 700), base[1]], [stored[1]])).toEqual([
      'Chicken 700',
      'Santan 100',
    ])
  })

  it('drops nothing when the stored list is empty, which a half-done save leaves', () => {
    expect(merge([...base], [])).toEqual(['Chicken 100', 'Santan 100'])
  })

  it('adds nothing twice when the newer save was this one, with its answer lost', () => {
    const mine = [row('1', 'Tofu', 80), base[1], row('3', 'Salt', 5)]
    const theirs = [row('a', 'Tofu', 80), row('b', 'Santan'), row('c', 'Salt', 5)]
    expect(merge(mine, theirs)).toEqual(['Tofu 80', 'Santan 100', 'Salt 5'])
  })

  it('tells two rows of the same name apart', () => {
    const two = [row('1', 'Oil', 10), row('2', 'Oil', 20)]
    const theirs = [row('a', 'Oil', 10), row('b', 'Oil', 20), row('c', 'Oil', 30)]
    expect(merge(two, theirs, two)).toEqual(['Oil 10', 'Oil 20', 'Oil 30'])
  })

  it('matches every unchanged row, removed ones too, before going by name', () => {
    const two = [row('1', 'Oil', 10), row('2', 'Oil', 20)]
    const theirs = [row('a', 'Oil', 10), row('b', 'Oil', 25)]
    expect(merge([two[1]], theirs, two)).toEqual(['Oil 25'])
  })

  it('gives a changed row of a repeated name to the one still here', () => {
    const two = [row('1', 'Oil', 10), row('2', 'Oil', 20)]
    expect(merge([two[1]], [row('b', 'Oil', 25)], two)).toEqual(['Oil 25'])
    expect(merge([two[1]], [row('a', 'Oil', 15), row('b', 'Oil', 25)], two)).toEqual(['Oil 25'])
  })

  it('keeps a row put back to how it was after the save was sent', () => {
    const sent = [row('1', 'Chicken', 700), base[1]]
    const theirs = [row('a', 'Chicken', 300), row('b', 'Santan')]
    const merged = mergeIngredients(base, base, theirs, sent)
    expect(merged.map((item) => item.amount)).toEqual([100, 100])
  })

  // The amount being typed and an open Replace sheet both hold on to the key.
  it('keeps the keys of the rows on the form, and gives them to the next base', () => {
    const theirs = [row('a', 'Chicken', 300), row('b', 'Santan'), row('c', 'Lime')]
    const merged = mergeIngredients(base, base, theirs)
    expect(merged.map((item) => item.key)).toEqual(['1', '2', 'c'])
    expect(theirs.map((item) => item.key)).toEqual(['1', '2', 'c'])
  })

  it('leaves the kept one of two identical rows when the other was removed', () => {
    const two = [row('1', 'Oil', 2), row('2', 'Oil', 2)]
    expect(merge([two[1]], [row('a', 'Oil', 2)], two)).toEqual(['Oil 2'])
  })

  it('can be done again against the list it was merged with', () => {
    const first = mergeIngredients(base, [row('1', 'Chicken', 700), base[1]], stored)
    const later = [row('x', 'Chicken'), row('y', 'Santan', 300)]
    expect(merge(first, later, stored)).toEqual(['Chicken 700', 'Santan 300'])
  })
})

it('follows the stored recipe only in the fields left alone here', () => {
  const from: RecipeFields = {
    name: 'Kari',
    servings: 4,
    steps: '',
    picture: { icon: { set: 'food', name: 'cooking-pot' }, photoPath: null },
    prep: '',
    cook: '',
    tags: [],
    source: '',
  }
  const photo = { icon: null, photoPath: 'meals/cook/new.jpg' }
  expect(
    mergeFields(
      from,
      { ...from, name: 'Kari ayam' },
      { ...from, name: 'Curry', servings: 6, picture: photo },
    ),
  ).toEqual({ ...from, name: 'Kari ayam', servings: 6, picture: photo })
})
