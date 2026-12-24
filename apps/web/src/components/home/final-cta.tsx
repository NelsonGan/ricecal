import type { CSSProperties } from "react";

import { DishPhoto } from "@/components/dish-photo";
import { StoreButtons } from "@/components/store-buttons";
import type { Picture } from "@/lib/pictures";
import { scaleOf } from "@/lib/plates";

/** Along the near side of the table, right to left. */
const SPREAD: Picture[] = ["biryani", "laksa", "soup-dumplings", "bibimbap", "teh-tarik"];

/**
 * The other end of the table the page began at. Where `/download` sends a device
 * it cannot place: both badges, side by side.
 */
export function FinalCta() {
  return (
    <section
      className="table-end mt-[104px] scroll-mt-16 pb-[calc(var(--edge)+var(--rim)+var(--dish)*0.5+40px)] text-center md:mt-[128px] md:pb-[calc(var(--edge)+var(--rim)+var(--dish)*0.5+8px)]"
      id="get"
    >
      <div className="relative z-10 px-5 md:pt-10">
        <h2 className="text-[clamp(44px,5.4vw,84px)] leading-none tracking-[-0.04em]">
          Get RiceCal
        </h2>
        <p className="lede mx-auto">Free on iPhone and Android.</p>
        <div className="mt-7 flex justify-center">
          <StoreButtons placement="final-cta" />
        </div>
      </div>

      <ul aria-hidden className="susan">
        {SPREAD.map((dish, index) => (
          <li
            data-front={index === 2 || undefined}
            key={dish}
            style={{ "--at": index - 2, "--size": scaleOf(dish) } as CSSProperties}
          >
            <DishPhoto food={dish} sizes="(width < 768px) 36vw, 17vw" />
          </li>
        ))}
      </ul>
    </section>
  );
}
