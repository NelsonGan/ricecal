import type { CSSProperties } from "react";

import { DishArt } from "@/components/dish-art";
import { emsOf, Figure } from "@/components/figure";
import type { CatalogueFood } from "@/lib/catalogue";
import { tintOf } from "@/lib/plates";

/**
 * One dish, standing on what a portion of it costs, in a room its own colour.
 * On the home page it shows whichever dish the reader is on; a dish's own page
 * shows itself.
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
  /** Has to give it a height: the number is sized from both sides of the box. */
  className?: string;
  food: CatalogueFood;
  priority?: boolean;
  /** For a dish the reader has just chosen. The one a page opens on is still. */
  settle?: boolean;
}) {
  return (
    <div
      className={`tint overflow-hidden rounded-[28px] [container-type:size] ${className}`}
      style={tintOf(food)}
    >
      <div
        className="dish-panel flex h-full flex-col p-[var(--pad)] pt-0"
        style={{ "--ems": emsOf(food.kcal) } as CSSProperties}
      >
        {/* Down past the top of the digits, which start a little under their
            line, so the plate touches them. */}
        <div className="relative z-10 min-h-0 flex-1">
          <DishArt
            className={`dish-shadow absolute inset-x-[9%] top-[9%] -bottom-[calc(var(--figure)*0.075)] origin-bottom ${settle ? "land" : ""}`}
            food={food}
            key={food.slug}
            priority={priority}
            stand
          />
        </div>

        {/* A comma hangs below the line and needs room over the caption. */}
        <p
          className={`flex items-baseline gap-2 leading-none text-[var(--tint-ink)] ${
            food.kcal >= 1000 ? "mb-[calc(var(--figure)*0.09)]" : ""
          }`}
        >
          <b className="text-[length:var(--figure)] leading-[0.74] font-[700] tracking-[-0.035em]">
            <Figure moving={settle} value={food.kcal} />
          </b>
          <span className="text-[20px] font-[600] @lg:text-[28px]">kcal</span>
        </p>
        {children}
      </div>
    </div>
  );
}
