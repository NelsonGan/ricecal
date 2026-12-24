import { type PlateItem, PlateLog } from "@/components/home/plate-log";
import { bakedFoods } from "@/lib/food";

/**
 * What can go on the plate. The rows are the catalogue's own, by slug, so the
 * total is what the app would log. `name` and `unit` are the short words for a
 * line in a list; the calories and the weight are never written here.
 */
const PLATE: (Pick<PlateItem, "drawing" | "name" | "served" | "slug" | "unit">)[] = [
  { drawing: "tray-rice", name: "Rice", served: true, slug: "nasi-putih-sesenduk", unit: "scoop" },
  { drawing: "tray-chicken", name: "Fried chicken", served: true, slug: "ayam-goreng-paha-atas", unit: "thigh" },
  { drawing: "tray-egg", name: "Fried egg", served: true, slug: "fried-egg-chinese-style", unit: "egg" },
  { drawing: "tray-greens", name: "Kangkung", served: true, slug: "kangkung-goreng", unit: "serving" },
  { drawing: "tray-prawns", name: "Prawns", served: false, slug: "udang-goreng", unit: "serving" },
  { drawing: "tray-tofu", name: "Tofu", served: false, slug: "tauhu-putih", unit: "piece" },
  { drawing: "tray-rendang", name: "Rendang", served: false, slug: "rendang-padang", unit: "serving" },
  { drawing: "tray-fish", name: "Fried fish", served: true, slug: "ikan-goreng-kepingan", unit: "slice" },
];

/**
 * Read on the server, because the baked catalogue is a megabyte and the plate
 * needs eight rows of it. A slug the catalogue has dropped fails the build
 * rather than serving a plate with a hole in it.
 */
function plateItems(): PlateItem[] {
  const foods = new Map(bakedFoods().map((food) => [food.slug, food]));

  return PLATE.map(({ drawing, name, served, slug, unit }) => {
    const food = foods.get(slug);
    if (!food) throw new Error(`The plate wants "${slug}", which is not baked.`);

    return {
      drawing,
      grams: food.serving_g,
      kcal: food.kcal,
      name,
      served,
      slug,
      unit,
    };
  });
}

export function Plate() {
  return (
    <section className="section">
      <div className="wrap">
        <h2>Every item on the plate, counted</h2>
        <p className="mt-4 max-w-[34em] text-[19px] text-soft md:text-[21px]">
          Take a photo. RiceCal names each item and reads its portion as a
          weight, and you can change anything it got wrong.
        </p>
        <PlateLog items={plateItems()} />
      </div>
    </section>
  );
}
