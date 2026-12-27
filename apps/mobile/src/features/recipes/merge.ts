import type { IconRef, Recipe, RecipeIngredientInput, RecipeTag } from '@/data'
import { ingredientName, storedAmount } from '@/data/recipes'
import { normaliseSourceUrl, parseMinutes } from './cooking'

/**
 * Bringing a half-edited recipe up to date with a save made on another phone.
 *
 * Three versions: what the form started from, what is in it now, and what is
 * stored. Whatever the cook changed here stays; whatever they left alone follows
 * the stored one. Nothing typed is ever dropped.
 *
 * `sent` is what the refused save carried. Anything that differs from it was
 * touched while that save was out, so it counts as changed here even when it was
 * put back to how it started.
 */

/** A staged ingredient. The key is local, and survives edits and replacing. */
export type StagedIngredient = RecipeIngredientInput & { key: string }

/** The form's fields apart from the ingredients, as the screen holds them. */
export type RecipeFields = {
  name: string
  servings: number
  steps: string
  /** One answer, not two: a photo replaces the drawing and the other way round. */
  picture: { icon: IconRef | null; photoPath: string | null }
  prep: string
  cook: string
  tags: RecipeTag[]
  source: string
}

/** A stored recipe as the form shows it. */
export function recipeFields(recipe: Recipe, defaultIcon: IconRef): RecipeFields {
  return {
    name: recipe.name,
    servings: recipe.servings,
    steps: recipe.steps ?? '',
    picture: {
      // A recipe saved before there was a default has neither, and it gets the
      // default now rather than an empty box: the picture is answerable in one
      // tap and there is no reading of "no picture" that is a choice.
      icon: recipe.icon ?? (recipe.photoPath ? null : defaultIcon),
      photoPath: recipe.photoPath ?? null,
    },
    prep: recipe.prepMinutes != null ? String(recipe.prepMinutes) : '',
    cook: recipe.cookMinutes != null ? String(recipe.cookMinutes) : '',
    tags: recipe.tags,
    source: recipe.sourceUrl ?? '',
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function mergeFields(
  base: RecipeFields,
  mine: RecipeFields,
  stored: RecipeFields,
  sent: RecipeFields = mine,
): RecipeFields {
  const merged = { ...mine }
  const follow = <K extends keyof RecipeFields>(key: K) => {
    if (same(mine[key], base[key]) && same(mine[key], sent[key])) merged[key] = stored[key]
  }
  for (const key of Object.keys(base) as (keyof RecipeFields)[]) follow(key)
  return merged
}

/** Only what is saved, as the columns keep it and in one order, so two rows compare by what they say. */
const content = (item: RecipeIngredientInput) => [
  ingredientName(item.name),
  item.foodId,
  storedAmount(item.amount),
  item.unit,
  item.displayUnit,
  ...[item.perUnit.kcal, item.perUnit.carbs, item.perUnit.protein, item.perUnit.fat].map(
    (value) => Math.round(value * 10_000) / 10_000,
  ),
]

/**
 * The ingredient list, the same way. Stored rows have new ids after every save,
 * so they are paired by what they say: every exact match first, rows removed here
 * included, and only then by name. By name alone, one of two oils took the
 * other's row.
 *
 * A row on the form keeps its key, which a half-typed amount and an open Replace
 * sheet hold on to. Its stored row is given that key instead, so `stored` is the
 * next merge's `base`.
 *
 * An empty stored list removes nothing: a released app deletes the list before
 * writing the new one, and a save that failed in between looks the same.
 */
export function mergeIngredients(
  base: readonly StagedIngredient[],
  mine: readonly StagedIngredient[],
  stored: readonly StagedIngredient[],
  sent: readonly StagedIngredient[] = mine,
): StagedIngredient[] {
  const left = [...stored]
  /** By key: a row the form started with, or one added here, and its stored row. */
  const pairs = new Map<string, StagedIngredient>()
  const pair = (item: StagedIngredient, matches: (row: StagedIngredient) => boolean) => {
    if (pairs.has(item.key)) return
    const index = left.findIndex(matches)
    if (index >= 0) pairs.set(item.key, left.splice(index, 1)[0])
  }
  const exactly = (item: StagedIngredient) => (row: StagedIngredient) =>
    same(content(row), content(item))
  const nameOf = (item: StagedIngredient) => ingredientName(item.name)
  const byName = (item: StagedIngredient) => (row: StagedIngredient) => nameOf(row) === nameOf(item)

  const untouched = (item: StagedIngredient) =>
    [base, sent].every((list) => {
      const before = list.find((row) => row.key === item.key)
      return before !== undefined && same(content(before), content(item))
    })
  const changed = mine.filter((item) => !untouched(item))

  // Of two identical rows, the one still here goes before the one removed here.
  const here = new Set(mine.map((item) => item.key))
  for (const row of base) if (here.has(row.key)) pair(row, exactly(row))
  for (const row of base) pair(row, exactly(row))
  // The stored row may be this very one, saved by an attempt whose answer never
  // arrived.
  for (const item of changed) pair(item, exactly(item))
  for (const row of base) {
    const rivals = base.filter((other) => !pairs.has(other.key) && nameOf(other) === nameOf(row))
    // With fewer stored rows than there were, one still here goes before one
    // removed here, or it would lose its row and leave the list.
    const short = left.filter(byName(row)).length < rivals.length
    const kept = rivals.filter((other) => here.has(other.key))
    for (const other of short ? [...kept, ...rivals] : rivals) pair(other, byName(other))
  }
  for (const item of changed) pair(item, byName(item))

  const merged: StagedIngredient[] = []
  for (const item of mine) {
    const row = pairs.get(item.key)
    if (changed.includes(item)) merged.push(item)
    else if (row) merged.push({ ...row, key: item.key })
    else if (stored.length === 0) merged.push(item)
  }
  for (const [key, row] of pairs) row.key = key
  return [...merged, ...left]
}

/** Whether two lists would be saved as the same thing. */
export const sameIngredients = (
  a: readonly RecipeIngredientInput[],
  b: readonly RecipeIngredientInput[],
) => same(a.map(content), b.map(content))

/** The fields as a save leaves them on the server, so a form compares with a stored recipe. */
const asSaved = (fields: RecipeFields) => [
  fields.name.trim(),
  fields.servings,
  fields.steps.trim(),
  fields.picture.icon?.set,
  fields.picture.icon?.name,
  fields.picture.photoPath,
  parseMinutes(fields.prep),
  parseMinutes(fields.cook),
  fields.tags,
  // A link that cannot be saved is a change too, one the form has to speak up about.
  normaliseSourceUrl(fields.source) ?? fields.source.trim(),
]

/**
 * Whether two sets of fields would be saved as the same thing. A name the
 * keyboard left a space after is stored without it, and that is no change.
 */
export const sameFields = (a: RecipeFields, b: RecipeFields) => same(asSaved(a), asSaved(b))

type Form = { fields: RecipeFields; items: StagedIngredient[] }

/** Whether the stored recipe is what this form sent, so a save that reported a failure landed. */
export const isStored = (sent: Form, stored: Form) =>
  sameFields(sent.fields, stored.fields) && sameIngredients(sent.items, stored.items)
