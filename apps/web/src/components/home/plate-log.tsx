"use client";

import { useState } from "react";

import { DishArt } from "@/components/dish-art";
import { Figure } from "@/components/figure";
import { printed } from "@/lib/dish";
import type { Drawing } from "@/lib/drawings";

export type PlateItem = {
  /** The food alone: the well it lies in is its plate. */
  drawing: Drawing;
  /** `null` where the catalogue has no weight for the portion. */
  grams: number | null;
  kcal: number;
  name: string;
  /** On the tray when the page arrives. */
  served: boolean;
  slug: string;
  unit: string;
};

/**
 * How big a portion is drawn. Three scoops drawn at three times the size of one
 * would fill the tray, and half of one would be a crumb.
 */
const sizeOf = (amount: number) => amount ** 0.28;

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
    Object.fromEntries(items.filter((item) => item.served).map((item) => [item.slug, 1])),
  );

  // Nothing on the tray moves until somebody has changed it.
  const [touched, setTouched] = useState(false);

  const served = items.filter((item) => amounts[item.slug]);
  const total = served.reduce(
    (sum, item) => sum + Math.round(item.kcal * amounts[item.slug]),
    0,
  );
  const set = (slug: string, amount: number) => {
    setTouched(true);
    setAmounts((now) => ({ ...now, [slug]: Math.min(MOST, Math.max(0, amount)) }));
  };

  return (
    <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-8 md:mt-12 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      {/* A canteen tray. The rice and the fish get the long wells, at opposite
          corners, so it reads as a tray and not as a grid of pictures. */}
      <div
        aria-label="On the plate"
        className="grid grid-cols-4 gap-2 self-start rounded-[26px] bg-[var(--tray)] p-2.5 shadow-[var(--tray-shadow)] sm:grid-cols-5 sm:gap-3 sm:rounded-[36px] sm:p-5 lg:sticky lg:top-24"
        role="group"
      >
        {items.map((item) => {
          const amount = amounts[item.slug] ?? 0;
          const on = amount > 0;

          return (
            <button
              aria-pressed={on}
              className="group relative flex flex-col items-center gap-1.5 rounded-[16px] bg-[var(--well)] px-1 pt-3 pb-2 text-[14px] leading-tight font-[560] shadow-[var(--well-shadow)] first:sm:col-span-2 last:sm:col-span-2 sm:gap-2 sm:rounded-[22px] sm:pt-6 sm:pb-3.5 sm:text-[17px]"
              id={`plate-${item.slug}`}
              key={item.slug}
              onClick={() => set(item.slug, on ? 0 : 1)}
              type="button"
            >
              <span
                className={`served block h-[56px] w-full origin-[50%_85%] sm:h-[116px] ${
                  on ? "" : "opacity-20 group-hover:opacity-50"
                }`}
                style={{ transform: `scale(${on ? sizeOf(amount) : 0.8})` }}
              >
                <DishArt className={`h-full w-full ${on ? "dish-shadow" : ""}`} food={item.drawing} stand />
              </span>
              <span className={`relative ${on ? "" : "text-soft"}`}>{item.name}</span>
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
                className={`grid h-16 grid-cols-[minmax(0,1fr)_auto_3.2rem] items-center gap-3 border-b border-rule ${
                  touched ? "settle" : ""
                }`}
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

        <p aria-live="polite" className="mt-8 flex items-baseline justify-between">
          <span className="font-[600]">Total</span>
          <span>
            <b className="text-[92px] leading-[0.8] font-[700] tracking-[-0.035em] md:text-[136px]">
              <Figure moving={touched} value={total} />
            </b>
            <span className="ml-2 text-[20px] font-[600]">kcal</span>
          </span>
        </p>
      </div>
    </div>
  );
}
