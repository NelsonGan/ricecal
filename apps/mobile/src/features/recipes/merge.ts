import type { IconRef, Recipe, RecipeIngredientInput, RecipeTag } from '@/data'
import { ingredientName } from '@/data/recipes'

/**
 * Bringing a half-edited recipe up to date with a save made on another phone.
 *
 * Three versions: what the form started from, what is in it now, and what is
 * stored. Whatever the cook changed here stays; whatever they left alone follows
 * the stored one. Nothing typed is ever dropped.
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
): RecipeFields {
  const merged = { ...mine }
  const follow = <K extends keyof RecipeFields>(key: K) => {
    if (same(mine[key], base[key])) merged[key] = stored[key]
  }
  for (const key of Object.keys(base) as (keyof RecipeFields)[]) follow(key)
  return merged
}

/** Only what is saved, in one order, so two rows compare by what they say. */
const content = (item: RecipeIngredientInput) => [
  ingredientName(item.name),
  item.foodId,
  item.amount,
  item.unit,
  item.displayUnit,
  item.perUnit.kcal,
  item.perUnit.carbs,
  item.perUnit.protein,
  item.perUnit.fat,
]

/**
 * The ingredient list, the same way. Stored rows have new ids after every save,
 * so they are matched by name. A row that has a stored one takes its key, so
 * `stored` is the next merge's `base`.
 *
 * An empty stored list removes nothing: a released app deletes the list before
 * writing the new one, and a save that failed in between looks the same.
 */
export function mergeIngredients(
  base: readonly StagedIngredient[],
  mine: readonly StagedIngredient[],
  stored: readonly StagedIngredient[],
): StagedIngredient[] {
  const left = [...stored]
  /** Takes the matching row out of `left`, so what remains is new to this phone. */
  const take = (item: RecipeIngredientInput) => {
    const exact = left.findIndex((row) => same(content(row), content(item)))
    const index =
      exact >= 0
        ? exact
        : left.findIndex((row) => ingredientName(row.name) === ingredientName(item.name))
    return index >= 0 ? left.splice(index, 1)[0] : undefined
  }

  const merged: StagedIngredient[] = []
  for (const item of mine) {
    const started = base.find((row) => row.key === item.key)
    if (started && same(content(started), content(item))) {
      const row = take(started)
      if (row) merged.push(row)
      else if (stored.length === 0) merged.push(item)
    } else {
      // Added or changed here. The stored one may be this very row, saved by an
      // attempt whose answer never arrived.
      const row = take(item) ?? (started && take(started))
      merged.push(row ? { ...item, key: row.key } : item)
    }
  }
  // Removed here, so its stored row is not something new.
  for (const row of base) if (!mine.some((item) => item.key === row.key)) take(row)

  return [...merged, ...left]
}

/** Whether two lists would be saved as the same thing. */
export const sameIngredients = (
  a: readonly RecipeIngredientInput[],
  b: readonly RecipeIngredientInput[],
) => same(a.map(content), b.map(content))

export const sameFields = (a: RecipeFields, b: RecipeFields) => same(a, b)
