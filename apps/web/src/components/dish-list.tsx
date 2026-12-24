import Link from "next/link";

import { DishPhoto } from "@/components/dish-photo";
import type { CatalogueFood } from "@/lib/catalogue";
import { macrosOf, plainName, portionOf, printed } from "@/lib/dish";

/** Dish, three macros, calories. A phone has room for the first and the last. */
const COLUMNS =
  "grid grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-x-3 md:grid-cols-[84px_minmax(0,1fr)_6rem_6rem_6rem_6rem] md:gap-x-5";

/**
 * A table of dishes, one to a row.
 *
 * Every row links to that dish's own page, which is where the things that do
 * not fit go: the portion in grams, the fibre and sodium, and the attribution
 * some of these rows require.
 */
export function DishList({
  className = "",
  dishes,
  heading: Name = "h3",
}: {
  className?: string;
  dishes: CatalogueFood[];
  /** One level under whatever the table hangs from. */
  heading?: "h2" | "h3";
}) {
  return (
    <div className={`tabular-nums ${className}`}>
      <div
        aria-hidden
        className={`${COLUMNS} border-b border-fore pb-2.5 text-[15px] text-soft md:text-right`}
      >
        <span className="col-span-2 text-left">Dish</span>
        <span className="hidden md:block">Carbs</span>
        <span className="hidden md:block">Protein</span>
        <span className="hidden md:block">Fat</span>
        <span>kcal</span>
      </div>

      <ul>
        {dishes.map((dish) => (
          <li className="border-b border-rule" key={dish.slug}>
            <Link className={`${COLUMNS} group py-1.5`} href={`/food/${dish.slug}`}>
              <DishPhoto className="h-16 w-16 md:h-[84px] md:w-[84px]" food={dish} sizes="84px" thumb />
              <span className="min-w-0 leading-snug">
                <Name className="text-[17px] leading-[1.3] font-[600] tracking-normal group-hover:underline group-hover:decoration-1 group-hover:underline-offset-3 md:text-[18px]">
                  {plainName(dish.name)}
                </Name>
                <span className="block text-[15px] text-soft">{portionOf(dish)}</span>
              </span>
              {macrosOf(dish).map((macro) => (
                <span className="hidden text-right text-soft md:block" key={macro.key}>
                  <span className="sr-only">{macro.label} </span>
                  {macro.grams} g
                </span>
              ))}
              <span className="text-right text-[18px] font-[600]">
                {printed(dish.kcal)}
                <span className="sr-only"> kcal</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
