import { type PlateItem, PlateLog } from "@/components/home/plate-log";
import { bakedFoods } from "@/lib/food";

/**
 * What can go on the plate. The rows are the catalogue's own, by slug, so the
 * total is what the app would log. `name` and `unit` are the short words for a
 * label; the calories and the weight are never written here.
 *
 * `middle` is where a thing stands in its picture, from the recipe it was made
 * by (`PLATE` in `scripts/dishes/recipes.py`), and `line` is where the line to
 * it stops, which is short of the middle. Both are shares of the picture.
 */
const PLATE: Omit<PlateItem, "grams" | "kcal">[] = [
  { line: 0.315, middle: [0.417, 0.467], name: "Rice", picture: "rice", served: true, side: "left", slug: "nasi-putih-sesenduk", unit: "scoop" },
  { line: 0.3, middle: [0.643, 0.337], name: "Fried chicken", picture: "chicken", served: true, side: "right", slug: "ayam-goreng-paha-bawah", unit: "drumstick" },
  { line: 0.328, middle: [0.613, 0.707], name: "Fried egg", picture: "egg", served: true, side: "right", slug: "fried-egg-chinese-style", unit: "egg" },
  { line: 0.29, middle: [0.313, 0.687], name: "Kangkung", picture: "greens", served: true, side: "left", slug: "kangkung-goreng", unit: "serving" },
  { line: 0.297, middle: [0.335, 0.215], name: "Prawns", picture: "prawns", served: false, side: "left", slug: "udang-goreng", unit: "serving" },
  { line: 0.235, middle: [0.74, 0.53], name: "Rendang", picture: "rendang", served: true, side: "right", slug: "rendang-padang", unit: "serving" },
];

/**
 * Read on the server, because the baked catalogue is a megabyte and the plate
 * needs six rows of it. A slug the catalogue has dropped fails the build rather
 * than serving a plate with a hole in it.
 */
function plateItems(): PlateItem[] {
  const foods = new Map(bakedFoods().map((food) => [food.slug, food]));

  return PLATE.map((item) => {
    const food = foods.get(item.slug);
    if (!food) throw new Error(`The plate wants "${item.slug}", which is not baked.`);
    return { ...item, grams: food.serving_g, kcal: food.kcal };
  });
}

export function Plate() {
  return (
    <section className="section">
      <div className="wrap">
        <div className="md:text-center">
          <h2>Every item on the plate, counted</h2>
          <p className="lede md:mx-auto">
            Take a photo. RiceCal names each item and reads its portion as a
            weight, and you can change anything it got wrong.
          </p>
        </div>
        <PlateLog items={plateItems()} />
      </div>
    </section>
  );
}
