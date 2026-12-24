import { DishPhoto } from "@/components/dish-photo";
import { type CatalogueFood, REGION_DISHES } from "@/lib/catalogue";
import { type Country, dishesFor } from "@/lib/countries";
import { plainName, printed } from "@/lib/dish";
import { pictureFor, scaleOf } from "@/lib/plates";

const POINTS = [
  {
    body: "One bowl, half a plate, two pieces with curry, five sticks. The portions people actually order.",
    title: "Portions you recognise",
  },
  {
    body: "Search 48,000 dishes by the names you use for them, or scan any of 3,228,419 packets.",
    title: "Food you actually eat",
  },
  {
    body: "Go over and RiceCal simply says so. It will nudge, never nag.",
    title: "A calmer tracker",
  },
];

/** Words after a number that measure food rather than say how it is served. */
const NOT_A_PORTION = /^(g|ml|half|large|medium|quarter|regular|serving|set|sizzling|small|tablespoon|tall)s?$/;

/** "1 plate" out of "1 plate (350 g) with rice", or nothing worth setting large. */
function portionWords(food: CatalogueFood): string | null {
  const [, count, word] = food.serving_label?.match(/^([\d/]+) ([a-z]+)/) ?? [];
  if (!word || NOT_A_PORTION.test(word)) return null;
  return `${count.replace("1/2", "½").replace("1/4", "¼")} ${word}`;
}

/**
 * Four of a country's dishes, no two served the same way if it can be helped.
 * The words are the catalogue's own serving labels, so they are what the app asks.
 */
function portionsFor(country?: Country) {
  const dishes = country ? dishesFor(country.slug) : REGION_DISHES.asia;
  const all = dishes.flatMap((food) => {
    const portion = portionWords(food);
    return portion ? [{ food, portion }] : [];
  });
  const wordOf = (portion: string) => portion.split(" ")[1].replace(/s$/, "");
  const first = all.filter(
    (one, index) =>
      all.findIndex((other) => wordOf(other.portion) === wordOf(one.portion)) === index,
  );
  return [...first, ...all.filter((one) => !first.includes(one))].slice(0, 4);
}

/** The case for the app, in words. A country's page adds where people eat there. */
export function Why({ country }: { country?: Country }) {
  const points = country
    ? [
        ...POINTS,
        { body: `${country.contexts.join(", ")}.`, title: "Wherever you eat" },
      ]
    : POINTS;

  return (
    <section className="section" id="features">
      <div className="wrap">
        <div className="md:text-center">
          <h2>Made for how Asia eats</h2>
          <p className="lede md:mx-auto">
            Other trackers ask you to weigh 180 g of cooked rice. RiceCal asks
            whether it was a bowl or a plate, and moves on.
          </p>
        </div>

        {/* Side by side at the sizes they really are, near enough. */}
        <ul className="mt-6 grid grid-cols-2 gap-x-3 gap-y-8 text-center md:mt-10 md:gap-x-6 lg:grid-cols-4">
          {portionsFor(country).map(({ food, portion }) => (
            <li key={food.slug}>
              <div className="mx-auto grid aspect-square max-w-[320px] place-items-center">
                <DishPhoto
                  className="h-auto w-[calc(100%*var(--size))]"
                  food={food}
                  sizes="(width < 1024px) 46vw, 300px"
                  style={{ "--size": scaleOf(pictureFor(food)) }}
                />
              </div>
              <p className="text-[25px] leading-tight font-[500] tracking-[-0.025em] md:text-[31px]">
                {portion}
              </p>
              <p className="mt-1 text-[15px] leading-snug text-soft md:text-[17px]">
                {plainName(food.name)},{" "}
                <span className="whitespace-nowrap">{printed(food.kcal)} kcal</span>
              </p>
            </li>
          ))}
        </ul>

        <dl
          className={`mt-14 grid gap-x-10 gap-y-7 sm:grid-cols-2 md:mt-24 ${
            points.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"
          }`}
        >
          {points.map((point) => (
            <div className="border-t border-rule pt-4" key={point.title}>
              <dt className="font-[600]">{point.title}</dt>
              <dd className="mt-1 max-w-[32em] text-soft">{point.body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
