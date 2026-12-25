import type { CatalogueFood } from "@/lib/catalogue";

/** "1,120". A dish over a thousand gets its comma, as the app writes it. */
export function printed(kcal: number): string {
  return Math.round(kcal).toLocaleString("en-US");
}

/**
 * The name without the two-letter country tag some catalogue rows end on. The
 * tag tells two rows apart in the app's search; on a page it is noise.
 */
export function plainName(name: string): string {
  return name.replace(/\s*\([A-Z]{2}\)$/, "");
}

/**
 * Names for a list somebody chooses from. One keeps its tag where another would
 * read the same without it.
 */
export function namesIn(foods: Pick<CatalogueFood, "name">[]): string[] {
  const plain = foods.map((food) => plainName(food.name));
  return plain.map((name, index) =>
    plain.indexOf(name) === plain.lastIndexOf(name) ? name : foods[index].name,
  );
}

/**
 * "1 plate", after whose it is if the name does not already say: "Mister Potato,
 * 1 packet (45 g)".
 */
export function portionOf(
  food: Pick<CatalogueFood, "brand" | "name" | "serving_label">,
): string {
  const brand = food.brand && !food.name.includes(food.brand) ? food.brand : null;
  return [brand, food.serving_label ?? "1 serving"].filter(Boolean).join(", ");
}

/** The same without its weight, for a line in a list: "Starbucks, 1 piece". */
export function shortPortion(food: Parameters<typeof portionOf>[0]): string {
  return portionOf(food).replace(/\s*\([^)]*\)$/, "");
}

const MACROS = [
  { energy: 4, key: "carbs_g", label: "Carbs" },
  { energy: 4, key: "protein_g", label: "Protein" },
  { energy: 9, key: "fat_g", label: "Fat" },
] as const;

/**
 * Grams of each macro, and its share of the dish's own calories. Not of a daily
 * goal: a page has no idea what the reader's goal is. 4 kcal a gram of
 * carbohydrate and of protein, 9 of fat.
 */
export function macrosOf(
  food: Pick<CatalogueFood, "carbs_g" | "fat_g" | "protein_g">,
) {
  const energies = MACROS.map((macro) => food[macro.key] * macro.energy);
  const total = energies.reduce((sum, energy) => sum + energy, 0);

  return MACROS.map(({ key, label }, index) => ({
    // Rounded: a decimal gram on a stall portion is false precision.
    grams: Math.round(food[key]),
    key,
    label,
    share: total > 0 ? Math.round((energies[index] / total) * 100) : 0,
  }));
}
