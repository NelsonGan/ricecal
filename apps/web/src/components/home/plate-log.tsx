"use client";

import { type CSSProperties, useState } from "react";

import { Figure } from "@/components/figure";
import { printed } from "@/lib/dish";

export type PlateItem = {
  /** `null` where the catalogue has no weight for the portion. */
  grams: number | null;
  kcal: number;
  /** Where the line from its label stops, from the label's side of the picture. */
  line: number;
  /** Where it stands on the plate, across and down. */
  middle: [number, number];
  name: string;
  /** Its picture in `public/dishes/plate`: the thing alone, where it stands. */
  picture: string;
  /** On the plate when the page arrives. */
  served: boolean;
  /** Which side of the plate its label is on. */
  side: "left" | "right";
  slug: string;
  unit: string;
};

/**
 * How big a portion is drawn. Three scoops drawn at three times the size of one
 * would fill the plate, and half of one would be a crumb.
 */
const sizeOf = (amount: number) => amount ** 0.26;

/** How far into the picture the plate begins at a height. It is 0.45 in radius. */
const rimAt = (down: number) => 0.5 - Math.sqrt(0.45 ** 2 - (down - 0.5) ** 2);

/** What the steppers move by, and as far as they go. */
const STEP = 0.5;
const MOST = 2;

const HALVES: Record<string, string> = { "0.5": "½", "1.5": "1½" };

/** "½ scoop, 50 g": the portion in the word for it, and as a weight. */
function portion(item: PlateItem, amount: number): string {
  if (!amount) return "Not on the plate";
  const unit = amount > 1 ? `${item.unit}s` : item.unit;
  const weight = item.grams ? `, ${Math.round(item.grams * amount)} g` : "";
  return `${HALVES[amount] ?? amount} ${unit}${weight}`;
}

function Step({
  children,
  disabled,
  label,
  onClick,
}: {
  children: string;
  disabled: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      // Not `disabled`, which drops the focus of whoever has just pressed it.
      aria-disabled={disabled}
      aria-label={label}
      className="relative grid h-8 w-8 place-items-center rounded-full bg-panel text-[18px] leading-none shadow-[0_0_0_1px_var(--rule)] transition-shadow after:absolute after:-inset-1.5 hover:shadow-[0_0_0_1px_var(--soft)] aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:shadow-[0_0_0_1px_var(--rule)]"
      onClick={onClick}
      type="button"
    >
      <span aria-hidden>{children}</span>
    </button>
  );
}

/**
 * A mixed plate and what it adds up to, for the reader to put things on and
 * take things off. It is the part of the app a sentence cannot show: every item
 * has its own line, and any line can be put right.
 *
 * The plate is one picture and each thing on it another, all in the same frame,
 * so a thing is put on the plate by showing its picture over the rest.
 */
export function PlateLog({ items }: { items: PlateItem[] }) {
  const [amounts, setAmounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(items.map((item) => [item.slug, item.served ? 1 : 0])),
  );

  // The total only counts up once somebody has changed it.
  const [touched, setTouched] = useState(false);

  const total = items.reduce(
    (sum, item) => sum + Math.round(item.kcal * amounts[item.slug]),
    0,
  );
  const set = (slug: string, amount: number) => {
    setTouched(true);
    setAmounts((now) => ({ ...now, [slug]: Math.min(MOST, Math.max(0, amount)) }));
  };

  return (
    <div className="plate mt-6 lg:mt-4">
      <div className="plate-stage">
        <div aria-hidden className="plate-pictures">
          {/* eslint-disable-next-line @next/next/no-img-element -- as in `DishPhoto` */}
          <img alt="" draggable={false} loading="lazy" src="/dishes/plate/empty.webp" />
          {items.map((item) => {
            const amount = amounts[item.slug];
            const [across, down] = item.middle;

            return (
              // eslint-disable-next-line @next/next/no-img-element -- as in `DishPhoto`
              <img
                alt=""
                draggable={false}
                key={item.slug}
                loading="lazy"
                src={`/dishes/plate/${item.picture}.webp`}
                style={{
                  opacity: amount ? 1 : 0,
                  transform: `scale(${amount ? sizeOf(amount) : 0.86})`,
                  transformOrigin: `${across * 100}% ${down * 100}%`,
                }}
              />
            );
          })}
        </div>

        <ul className="max-lg:border-t max-lg:border-rule">
          {items.map((item) => {
            const amount = amounts[item.slug];
            const name = item.name.toLowerCase();

            return (
              <li
                className="callout grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 tabular-nums max-lg:border-b max-lg:border-rule lg:pt-2.5"
                data-off={amount ? undefined : ""}
                data-side={item.side}
                key={item.slug}
                style={
                  {
                    "--rim": rimAt(item.middle[1]),
                    "--x": item.line,
                    "--y": item.middle[1],
                  } as CSSProperties
                }
              >
                <b className={`text-left font-[550] ${amount ? "" : "text-soft"}`}>{item.name}</b>
                <span className={`text-right ${amount ? "" : "invisible"}`}>
                  {printed(item.kcal * amount)} kcal
                </span>
                <span className="text-[15px] text-soft">{portion(item, amount)}</span>
                <span className="flex gap-2">
                  <Step
                    disabled={!amount}
                    label={`Less ${name}`}
                    onClick={() => set(item.slug, amount - STEP)}
                  >
                    −
                  </Step>
                  <Step
                    disabled={amount === MOST}
                    label={`More ${name}`}
                    // From nothing, a whole one: nobody adds half an egg first.
                    onClick={() => set(item.slug, amount ? amount + STEP : 1)}
                  >
                    +
                  </Step>
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <p aria-live="polite" className="mt-6 text-center lg:mt-0">
        <span className="block text-soft">Total</span>
        <b className="text-[56px] leading-none font-[500] tracking-[-0.04em] md:text-[72px]">
          <Figure moving={touched} value={total} />
        </b>{" "}
        <span className="text-[19px] text-soft">kcal</span>
      </p>
    </div>
  );
}
