import type { CSSProperties } from "react";

import { DishArt } from "@/components/dish-art";
import { StoreButtons } from "@/components/store-buttons";
import type { Drawing } from "@/lib/drawings";

/**
 * Standing on the top edge of the panel, left to right. `drift` is how far behind the
 * page each one starts, so they come up onto the table one after another.
 */
const SPREAD: { box: string; dish: Drawing; drift: number }[] = [
  { box: "h-[92px] w-[24%] md:h-[170px] md:w-[18%]", drift: 34, dish: "laksa" },
  { box: "hidden h-[150px] w-[17%] md:block", drift: 70, dish: "satay" },
  { box: "h-[118px] w-[34%] md:h-[218px] md:w-[23%]", drift: 20, dish: "banana-leaf-rice" },
  { box: "hidden h-[176px] w-[9%] md:block", drift: 84, dish: "teh-tarik" },
  { box: "h-[92px] w-[24%] md:h-[170px] md:w-[17%]", drift: 46, dish: "bibimbap" },
  { box: "hidden h-[136px] w-[15%] lg:block", drift: 64, dish: "siu-mai" },
];

/** Where `/download` sends a device it cannot place: both badges, side by side. */
export function FinalCta() {
  return (
    <section
      className="scroll-mt-0 pt-[180px] pb-0 md:pt-[310px] md:pb-5"
      id="get"
    >
      {/* `flow-root`, or the row's margin would pull the panel up with it. */}
      <div className="leaf flow-root md:mx-5 md:rounded-[36px]">
        <div
          aria-hidden
          className="mx-auto -mt-[88px] flex max-w-[1320px] items-end justify-around px-3 md:-mt-[170px] md:px-10"
        >
          {SPREAD.map(({ box, dish, drift }) => (
            <div
              className={`drift shrink-0 ${box}`}
              key={dish}
              style={{ "--drift": `${drift}px` } as CSSProperties}
            >
              <DishArt className="dish-shadow h-full w-full" food={dish} stand />
            </div>
          ))}
        </div>

        <div className="wrap flex flex-col gap-8 pt-14 pb-14 md:flex-row md:items-end md:justify-between md:pt-20 md:pb-16">
          <div>
            <h2 className="text-[clamp(56px,8.6vw,124px)] leading-[0.86] tracking-[-0.04em]">
              Get RiceCal
            </h2>
            <p className="mt-4 text-[19px] text-soft md:mt-6 md:text-[21px]">
              Free on iPhone and Android.
            </p>
          </div>
          <StoreButtons placement="final-cta" />
        </div>
      </div>
    </section>
  );
}
