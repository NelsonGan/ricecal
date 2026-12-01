/** A partial name must identify one ingredient, never whichever row comes first. */
export function matchingRefineParts<T>(
  parts: T[],
  wanted: string | null,
  nameOf: (part: T) => string,
): T[] {
  const normalize = (name: string) =>
    name
      .toLowerCase()
      .normalize('NFKC')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
      .replace(/^(?:the|a|an) /, '')
  const needle = normalize(wanted ?? '')
  if (!needle) return []
  const named = parts.map((part) => ({ part, name: normalize(nameOf(part)) }))
  const exact = named.filter((row) => row.name === needle)
  if (exact.length) return exact.map((row) => row.part)
  const matches = named.filter(
    ({ name }) =>
      name && (` ${name} `.includes(` ${needle} `) || ` ${needle} `.includes(` ${name} `)),
  )
  return matches.map((row) => row.part)
}

export function findRefinePart<T>(
  parts: T[],
  wanted: string | null,
  nameOf: (part: T) => string,
): T | undefined {
  const matches = matchingRefineParts(parts, wanted, nameOf)
  return matches.length === 1 ? matches[0] : undefined
}

/** What a gram of alcohol is worth. No macro carries it, so Atwater cannot see it. */
const ETHANOL_KCAL_PER_G = 7

/**
 * Whether the estimator's price for a swapped-in part can be written. The check
 * is the model agreeing with itself, which is what catches a slipped decimal
 * point: 900 kcal over 10 g of each macro.
 *
 * Two kinds of real food failed it on every try, and a person who wrote "it was
 * a Tiger beer" or "plain water, not teh tarik" was told the correction could
 * not be applied. A drink with nothing in it is 0 kcal, which a ratio cannot be
 * taken of, and black coffee's 2 kcal against 0.3 g of protein is rounding, not
 * disagreement, so a few calories either way always pass. Alcohol is 7 kcal a
 * gram that no macro holds: beer's carbohydrate is a third of its energy, and
 * soju has none at all.
 *
 * Energy above the macros is read as alcohol only when it is most of the
 * energy, the part has no fat, and there is no more of it than a real drink of
 * that weight holds: 15% of the weight for anything sweet (sake and strong wine
 * sit just under), 45% for a spirit, which has next to no sugar. A slipped
 * decimal on fruit or rice is far more than that. Without a weight the cap is
 * 40 g, two large drinks.
 */
export function pricedReplacement(
  nutrition: { kcal: number; carbs_g: number; protein_g: number; fat_g: number },
  grams: number | null,
): boolean {
  const { kcal, carbs_g, protein_g, fat_g } = nutrition
  if (!(kcal >= 0 && kcal <= 20000)) return false
  if (grams != null && kcal > grams * 9) return false
  const atwater = carbs_g * 4 + protein_g * 4 + fat_g * 9
  const unexplained = kcal - atwater
  if (Math.abs(unexplained) <= Math.max(kcal * 0.25, 10)) return true
  if (unexplained < atwater || fat_g > 1) return false
  const alcohol = unexplained / ETHANOL_KCAL_PER_G
  if (grams == null) return alcohol <= 40
  const strength = carbs_g <= grams * 0.02 ? 0.45 : 0.15
  return alcohol <= grams * strength
}
