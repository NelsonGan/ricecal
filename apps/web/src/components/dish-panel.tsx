import { DishArt } from "@/components/dish-art";
import type { CatalogueFood } from "@/lib/catalogue";
import { printed } from "@/lib/dish";

/**
 * One dish and what a portion of it costs. On the home page it shows whichever
 * dish the reader is on; a dish's own page shows itself.
 */
export function DishPanel({
  children,
  className = "",
  food,
  priority,
  settle,
}: {
  /** What is written under the number. */
  children?: React.ReactNode;
  className?: string;
  food: CatalogueFood;
  priority?: boolean;
  /** For a dish the reader has just chosen. The one a page opens on is still. */
  settle?: boolean;
}) {
  return (
    <div className={`@container flex flex-col rounded-[20px] bg-panel ${className}`}>
      <div className="relative min-h-0 flex-1">
        <DishArt
          className={`dish-shadow absolute inset-x-[17%] top-[9%] bottom-[3%] ${settle ? "settle" : ""}`}
          food={food}
          key={food.slug}
          priority={priority}
        />
      </div>

      <div className="p-5 @lg:p-9">
        <p className="flex items-baseline gap-2 leading-none">
          <b className="text-[min(28cqi,188px)] leading-[0.74] font-[660] tracking-[-0.035em]">
            {printed(food.kcal)}
          </b>
          <span className="text-[20px] font-[600] @lg:text-[28px]">kcal</span>
        </p>
        {children}
      </div>
    </div>
  );
}
