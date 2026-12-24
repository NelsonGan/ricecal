"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { DishArt } from "@/components/dish-art";
import { DishPanel } from "@/components/dish-panel";
import { REGION_DISHES } from "@/lib/catalogue";
import {
  macrosOf,
  namesIn,
  plainName,
  portionOf,
  printed,
  shortPortion,
} from "@/lib/dish";
import { plateFor, tintOf } from "@/lib/plates";
import type { RegionSlug } from "@/lib/regions";
import { ROWS, useFoodSearch } from "@/lib/use-food-search";
import { useRegion } from "@/lib/use-region";

/** A pointer crossing a dish on its way elsewhere is not a question. */
const POINT_MS = 90;

/**
 * The dish a region opens on, where its first is not the best picture of it.
 * Everything else opens on its first.
 */
const OPENS_ON: Partial<Record<RegionSlug, string>> = {
  asia: "nasi-lemak-ayam-goreng",
};

const COUNT_FORMATTER = new Intl.NumberFormat("en-US");

/** An empty plate, for a dish nobody has heard of. */
const NOTHING = { icon_name: "empty-plate", icon_set: "food" };

/**
 * The top of the home page: a search of the real catalogue, and the dish it
 * finds.
 *
 * The rest of the page claims RiceCal already knows this food. This is the one
 * place a reader can check that claim rather than take it: type a dish, and the
 * figure the app would give you is the largest thing on the screen. Pointing at
 * any of the five answers shows that one, and each links to its own page.
 *
 * The first five are baked, from `REGION_DISHES`, so landing here fires no
 * search. D1 bills rows read and one search reads about 1,500 of them, so
 * querying on mount would charge us for every visitor who scrolled past. Only
 * typing touches the network.
 */
export function FoodSearch({
  children,
  stores,
}: {
  /** The headline and what follows it. */
  children: React.ReactNode;
  stores: React.ReactNode;
}) {
  const { region } = useRegion();
  const inputId = useId();

  const dishes = REGION_DISHES[region] ?? REGION_DISHES.asia;
  const seed = dishes.slice(0, ROWS);

  /*
   * This market's own dishes, the ones after the five on show: something to
   * press for a reader who cannot think of a dish to type.
   */
  const suggestions = dishes.slice(ROWS, ROWS + 3).map((food) => food.name);

  const { answer, ask, followed, pending, searchCount, searching, trimmed } =
    useFoodSearch();

  /*
   * The browser owns the text in the box and React only hears about it. This
   * page is read on slow phones, where somebody can finish typing before the
   * scripts arrive: a controlled input empties itself when they do, and this
   * one is asked what is already in it.
   */
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (box.current?.value) ask(box.current.value, "typed");
  }, [ask]);

  /*
   * In one column the keyboard covers whatever is under the box. So a search
   * brings the box to the top, and the answers come straight after it, ahead of
   * the dish.
   */
  useEffect(() => {
    if (searching && window.matchMedia("(max-width: 1023px)").matches) {
      box.current?.scrollIntoView();
    }
  }, [searching]);

  const showing = searching ? (answer?.foods ?? []) : seed;
  const names = namesIn(showing);

  /*
   * Which of them is in the panel. Kept with the list it was chosen from, so a
   * new answer (or a new country) starts from its own first dish without an
   * effect to reset anything.
   */
  const list = searching ? `find:${trimmed}` : region;
  const [choice, setChoice] = useState({ index: 0, list: "" });
  const opener = searching
    ? 0
    : Math.max(0, seed.findIndex((food) => food.slug === OPENS_ON[region]));
  const index = choice.list === list ? choice.index : opener;
  const show = (next: number) => setChoice({ index: next, list });

  // While the catalogue thinks, or if it cannot be reached, the dish already
  // there stays there. A new one settles into place if the reader asked for it,
  // not if the page did, on arrival or on working out the country.
  const found = showing[index];
  const [panel, setPanel] = useState({ food: found ?? seed[opener], settle: false });
  if (found && found !== panel.food) {
    const settle =
      found.slug === panel.food.slug ? panel.settle : searching || choice.list !== "";
    setPanel({ food: found, settle });
  }
  const last = panel.food;
  const missing = Boolean(answer && !answer.failed && !answer.foods.length);

  /*
   * The pictures of the rest of the list, fetched before anybody points at one,
   * or the panel stands empty for as long as the file takes. Not on a phone,
   * where pressing a dish opens its page instead.
   */
  const pictures = showing.map((food) => plateFor(food).src).join(" ");
  useEffect(() => {
    if (!pictures || !window.matchMedia("(hover: hover)").matches) return;
    for (const src of pictures.split(" ")) {
      const picture = new Image();
      picture.fetchPriority = "low";
      picture.src = src;
    }
  }, [pictures]);

  /** Pointing at a dish shows it, once the pointer has settled. */
  const pointing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(pointing.current), []);

  return (
    <section className="wrap grid grid-cols-[minmax(0,1fr)] gap-x-14 lg:grid-cols-2 lg:grid-rows-[1fr_repeat(4,auto)_1fr] lg:pt-2">
      <div className="pt-3 lg:row-start-2 lg:pt-0">{children}</div>

      <div className="mt-6 lg:row-start-3 lg:mt-7">
        <div className="relative">
          <svg
            aria-hidden
            className="pointer-events-none absolute top-[21px] left-[18px] h-5 w-5 text-soft"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="2.4"
            viewBox="0 0 24 24"
          >
            <circle cx="10.5" cy="10.5" r="7" />
            <path d="m20.5 20.5-4.8-4.8" />
          </svg>
          <input
            aria-label="Search Asian dishes"
            autoComplete="off"
            className="h-[62px] w-full scroll-mt-20 rounded-[12px] border-2 border-fore bg-page pt-1 pr-4 pl-[50px] text-[20px] placeholder:text-soft focus:border-accent"
            enterKeyHint="search"
            id={inputId}
            onChange={(event) => ask(event.target.value, "typed")}
            onKeyDown={(event) => {
              // There is nothing to send, so on a phone the key that says
              // "search" puts the keyboard away.
              if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
              if (window.matchMedia("(hover: none)").matches) event.currentTarget.blur();
            }}
            placeholder="Search 48,000 dishes"
            ref={box}
            type="search"
          />
        </div>

        <div className="mt-2.5 flex justify-between gap-6 text-[16px] text-soft">
          <p className="min-w-0 truncate">
            Try{" "}
            {suggestions.map((name, position) => (
              // A phone has room beside the count for one of them.
              <span className={position ? "max-sm:hidden" : ""} key={name}>
                {position ? ", " : ""}
                <button
                  className="link"
                  // No event of its own: a suggestion is a search somebody did
                  // not have to think of, so it is the same search with a
                  // different origin.
                  onClick={() => {
                    if (box.current) box.current.value = name;
                    ask(name, "chip");
                  }}
                  type="button"
                >
                  {name}
                </button>
              </span>
            ))}
          </p>
          <label
            aria-atomic="true"
            aria-live="polite"
            className="shrink-0 tabular-nums"
            htmlFor={inputId}
          >
            {searchCount === null
              ? "\u00a0"
              : `${COUNT_FORMATTER.format(searchCount)} ${searchCount === 1 ? "search" : "searches"} so far`}
          </label>
        </div>
      </div>

      {missing ? (
        <div className="mt-6 flex h-[min(104vw,430px)] flex-col rounded-[28px] bg-panel max-lg:order-1 lg:col-start-2 lg:row-span-6 lg:row-start-1 lg:mt-0 lg:h-[clamp(560px,100svh-124px,800px)]">
          <DishArt className="dish-shadow min-h-0 flex-1 p-[12%]" food={NOTHING} />
          <p className="p-5 text-[21px] font-[620] lg:p-9">
            No dish by that name.
            <span className="block text-[18px] font-[450] text-soft">
              In the app you can photograph the plate instead.
            </span>
          </p>
        </div>
      ) : (
        <DishPanel
          className={`mt-6 h-[min(104vw,430px)] lg:col-start-2 lg:row-span-6 lg:row-start-1 lg:mt-0 lg:h-[clamp(560px,100svh-124px,800px)] ${
            searching ? "max-lg:order-1" : ""
          }`}
          food={last}
          priority
          settle={panel.settle}
        >
          <div className="mt-4 flex justify-between gap-6 text-[17px] @lg:mt-6 @lg:text-[18px]">
            <p className="min-w-0 truncate font-[620]">
              {plainName(last.name)}
              <span className="font-[450] text-soft">, {portionOf(last)}</span>
            </p>
            <p className="hidden shrink-0 text-soft @xl:block">
              {macrosOf(last)
                .map((macro) => `${macro.grams} g ${macro.label.toLowerCase()}`)
                .join(", ")}
            </p>
          </div>
        </DishPanel>
      )}

      {/* Polite, and on the wrapper rather than each dish: a screen reader
          should hear the answer once it settles, not every keystroke. As tall
          as five answers whatever is in it, so nothing below it moves. */}
      <div aria-live="polite" className="mt-3 h-[230px] lg:row-start-4 lg:-mx-4">
        {answer?.failed ? (
          <p className="p-4 text-soft">Search is not answering. Try again shortly.</p>
        ) : missing ? (
          <p className="p-4 text-soft">Nothing found for that.</p>
        ) : (
          <ul aria-busy={pending}>
            {pending
              ? Array.from({ length: ROWS }, (_, row) => (
                  <li aria-hidden className="flex h-[46px] items-center px-4" key={row}>
                    <span className="h-3 w-2/5 rounded bg-panel" />
                  </li>
                ))
              : showing.map((food, rank) => (
                  <li key={food.slug}>
                    <Link
                      className={`grid h-[46px] grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-[12px] px-4 pt-1 tabular-nums ${
                        rank === index ? "tint" : ""
                      }`}
                      href={`/food/${food.slug}`}
                      onClick={() => followed(food.slug, rank, showing.length)}
                      onFocus={() => show(rank)}
                      onPointerEnter={(event) => {
                        if (event.pointerType !== "mouse") return;
                        clearTimeout(pointing.current);
                        pointing.current = setTimeout(() => show(rank), POINT_MS);
                      }}
                      onPointerLeave={() => clearTimeout(pointing.current)}
                      style={rank === index ? tintOf(food) : undefined}
                    >
                      <span className="truncate font-[600]">
                        {names[rank]}
                        <span className="ml-2.5 font-[450] text-soft">{shortPortion(food)}</span>
                      </span>
                      <span className="font-[640]">
                        {printed(food.kcal)}
                        <span className="sr-only"> kcal</span>
                      </span>
                    </Link>
                  </li>
                ))}
          </ul>
        )}
      </div>

      <div className="mt-4 max-lg:order-2 lg:row-start-5">{stores}</div>
    </section>
  );
}
