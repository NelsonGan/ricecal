"use client";

import { useState } from "react";

import { DishArt } from "@/components/dish-art";
import { printed } from "@/lib/dish";

export type PlateItem = {
  /** `null` where the catalogue has no weight for the portion. */
  grams: number | null;
  icon_name: string | null;
  icon_set: string | null;
  kcal: number;
  name: string;
  slug: string;
  unit: string;
};

/** On the plate when the page arrives. */
const SERVED = 5;

/** What the steppers move by, and as far as they go. */
const STEP = 0.5;
const MOST = 3;

const HALVES: Record<string, string> = { "0.5": "½", "1.5": "1½", "2.5": "2½" };

/** "½ scoop, 50 g": the portion in the word for it, and as a weight. */
function portion(item: PlateItem, amount: number): string {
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
  disabled?: boolean;
  label: string;
  onClick: (event: React.MouseEvent) => void;
}) {
  return (
    <button
      // Not `disabled`, which drops the focus of whoever has just pressed it.
      aria-disabled={disabled}
      aria-label={label}
      className="relative h-9 w-9 rounded-[9px] bg-panel pt-0.5 text-[22px] leading-none font-[600] after:absolute after:-inset-y-1 after:inset-x-0 aria-disabled:cursor-default aria-disabled:opacity-35"
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

/**
 * A mixed plate and what it adds up to, for the reader to put things on and
 * take things off. It is the part of the app a sentence cannot show: every
 * item is its own line, and any line can be put right.
 */
export function PlateLog({ items }: { items: PlateItem[] }) {
  const [amounts, setAmounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(items.slice(0, SERVED).map((item) => [item.slug, 1])),
  );

  const served = items.filter((item) => amounts[item.slug]);
  const total = served.reduce(
    (sum, item) => sum + Math.round(item.kcal * amounts[item.slug]),
    0,
  );
  const set = (slug: string, amount: number) =>
    setAmounts((now) => ({ ...now, [slug]: Math.min(MOST, Math.max(0, amount)) }));

  return (
    <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-8 md:mt-12 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div
        aria-label="On the plate"
        className="grid grid-cols-4 gap-y-3 self-start rounded-[20px] bg-panel px-2 py-6 sm:px-6 sm:py-9 lg:sticky lg:top-24"
        role="group"
      >
        {items.map((item) => {
          const on = Boolean(amounts[item.slug]);

          return (
            <button
              aria-pressed={on}
              className="group flex flex-col items-center gap-2 rounded-[12px] px-1 py-2 text-[15px] leading-tight font-[560] sm:text-[17px]"
              id={`plate-${item.slug}`}
              key={item.slug}
              onClick={() => set(item.slug, on ? 0 : 1)}
              type="button"
            >
              <DishArt
                className={`h-[62px] w-full transition-opacity sm:h-[118px] ${
                  on ? "dish-shadow" : "opacity-25 group-hover:opacity-50"
                }`}
                food={item}
              />
              <span className={on ? "" : "text-soft"}>{item.name}</span>
            </button>
          );
        })}
      </div>

      <div>
        <ul aria-live="polite" className="tabular-nums lg:min-h-[320px]">
          {served.map((item) => {
            const amount = amounts[item.slug];

            return (
              <li
                className="grid h-16 grid-cols-[minmax(0,1fr)_auto_3.2rem] items-center gap-3 border-b border-rule"
                key={item.slug}
              >
                <span className="truncate font-[600]">
                  {item.name}
                  <span className="block text-[16px] leading-tight font-[450] text-soft">
                    {portion(item, amount)}
                  </span>
                </span>
                <span className="flex gap-1.5">
                  <Step
                    label={`Less ${item.name.toLowerCase()}`}
                    onClick={(event) => {
                      set(item.slug, amount - STEP);
                      if (amount > STEP) return;
                      // The row goes, and this button with it. Focus moves to
                      // the item on the plate, which is what puts it back. A
                      // press by hand (`detail`) must not scroll the page there.
                      document
                        .getElementById(`plate-${item.slug}`)
                        ?.focus({ preventScroll: event.detail > 0 });
                    }}
                  >
                    −
                  </Step>
                  <Step
                    disabled={amount === MOST}
                    label={`More ${item.name.toLowerCase()}`}
                    onClick={() => set(item.slug, amount + STEP)}
                  >
                    +
                  </Step>
                </span>
                <span className="text-right font-[640]">
                  {printed(item.kcal * amount)}
                </span>
              </li>
            );
          })}
        </ul>

        <p aria-live="polite" className="mt-6 flex items-baseline justify-between">
          <span className="font-[600]">Total</span>
          <span>
            <b className="text-[76px] leading-[0.8] font-[660] tracking-[-0.035em] md:text-[96px]">
              {printed(total)}
            </b>
            <span className="ml-2 text-[20px] font-[600]">kcal</span>
          </span>
        </p>
      </div>
    </div>
  );
}
