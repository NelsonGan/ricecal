"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { DishPhoto } from "@/components/dish-photo";
import { EmptyTable, LONG, RoundTable } from "@/components/home/round-table";
import { type CatalogueFood, REGION_DISHES } from "@/lib/catalogue";
import { namesIn, plainName, printed, shortPortion } from "@/lib/dish";
import type { RegionSlug } from "@/lib/regions";
import { ROWS, useFoodSearch } from "@/lib/use-food-search";
import { useRegion } from "@/lib/use-region";

/**
 * The dish a region opens on, where its first is not the best picture of it.
 * Everything else opens on its first.
 */
const OPENS_ON: Partial<Record<RegionSlug, string>> = {
  asia: "nasi-lemak-ayam-goreng",
};

const COUNT_FORMATTER = new Intl.NumberFormat("en-US");

/** What is on the table, and what it is there for. */
type Laid = { answers: boolean; foods: CatalogueFood[]; id: string };

/**
 * The top of the home page: a table laid with a country's food, and a search of
 * the real catalogue in the middle of it.
 *
 * The rest of the page claims RiceCal already knows this food. This is the one
 * place a reader can check that claim rather than take it: type a dish, and the
 * table is laid again with what was found, each with the figure the app would
 * give you. The same answers are listed under the box, with their portions.
 *
 * The first table is baked, from `REGION_DISHES`, so landing here fires no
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

  /*
   * Two of this market's own dishes: something to press for a reader who cannot
   * think of a dish to type. From round the back, not the ones in front of them,
   * and the two with the shortest names, so that both fit on a line.
   */
  const suggestions = dishes
    .slice(ROWS)
    .map((food) => plainName(food.name))
    .sort((a, b) => a.length - b.length)
    .slice(0, 2);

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
   * On a phone the keyboard covers whatever is under the box. So a search brings
   * the box to the top, and the answers open straight under it.
   */
  useEffect(() => {
    if (searching && window.matchMedia("(width < 1024px)").matches) {
      box.current?.scrollIntoView();
    }
  }, [searching]);

  const found = answer?.foods ?? [];
  const missing = Boolean(answer && !answer.failed && !found.length);
  const names = namesIn(found);

  /*
   * The table is laid again when there is something new to put on it. While the
   * catalogue thinks, or if it cannot be reached, what is there stays there.
   */
  const next: Laid | null = !searching
    ? { answers: false, foods: dishes, id: region }
    : found.length
      ? { answers: true, foods: found, id: `find:${trimmed}` }
      : null;
  const [laid, setLaid] = useState<Laid>(next ?? { answers: false, foods: dishes, id: region });
  if (next && next.id !== laid.id) setLaid(next);

  /** The answer being pointed at, which its dish on the table picks up. */
  const [lit, setLit] = useState<number | null>(null);

  return (
    <section
      className="table-top"
      data-long={dishes.some((food) => plainName(food.name).length > LONG) || undefined}
    >
      <div className="table-words mx-auto max-w-[860px] px-5 md:w-[58vw] md:px-0">
        {children}

        <div className="relative mx-auto mt-7 max-w-[540px]">
          <svg
            aria-hidden
            className="pointer-events-none absolute top-[19px] left-[22px] h-5 w-5 text-soft"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="2"
            viewBox="0 0 24 24"
          >
            <circle cx="10.5" cy="10.5" r="7" />
            <path d="m20.5 20.5-4.8-4.8" />
          </svg>
          <input
            aria-label="Search Asian dishes"
            autoComplete="off"
            className="h-[58px] w-full scroll-mt-[84px] rounded-full bg-panel pr-6 pl-[54px] text-[18px] shadow-[var(--lift)] placeholder:text-soft"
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

          {/* Polite, and on the wrapper rather than each dish: a screen reader
              should hear the answer once it settles, not every keystroke. */}
          <div aria-live="polite">
            {searching ? (
              <div className="answers">
                {answer?.failed ? (
                  <p className="px-4 py-3.5 text-soft">
                    Search is not answering. Try again shortly.
                  </p>
                ) : missing ? (
                  <p className="px-4 py-3.5">
                    No dish by that name.
                    <span className="block text-soft">
                      In the app you can photograph the plate instead.
                    </span>
                  </p>
                ) : (
                  <ul aria-busy={pending} className="tabular-nums">
                    {pending
                      ? Array.from({ length: ROWS }, (_, row) => (
                          <li aria-hidden className="flex h-[60px] items-center gap-3.5 px-3" key={row}>
                            <span className="h-10 w-10 rounded-full bg-page" />
                            <span className="h-3 w-2/5 rounded-full bg-page" />
                          </li>
                        ))
                      : found.map((food, rank) => (
                          <li key={food.slug}>
                            <Link
                              className="flex min-h-[60px] items-center gap-2 rounded-[20px] px-2 py-1 outline-offset-[-2px] hover:bg-page focus-visible:bg-page"
                              href={`/food/${food.slug}`}
                              onBlur={() => setLit(null)}
                              onClick={() => followed(food.slug, rank, found.length)}
                              onFocus={() => setLit(rank)}
                              onPointerEnter={() => setLit(rank)}
                              onPointerLeave={() => setLit(null)}
                            >
                              <DishPhoto className="h-[54px] w-[54px] shrink-0" food={food} sizes="54px" thumb />
                              <span className="min-w-0 flex-1 leading-snug">
                                <b className="block font-[550]">{names[rank]}</b>
                                <span className="block text-[15px] text-soft">
                                  {shortPortion(food)}
                                </span>
                              </span>
                              <span className="shrink-0 pr-2">{printed(food.kcal)} kcal</span>
                            </Link>
                          </li>
                        ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>
        </div>

        <div className="mx-auto mt-3.5 flex max-w-[540px] flex-wrap justify-center gap-x-6 text-[15px] text-soft lg:justify-between lg:px-5">
          <p className="flex flex-wrap justify-center gap-x-1">
            <span>Try</span>
            {suggestions.map((name, position) => (
              <span key={name}>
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
                {position ? "" : ","}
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

        <div className="mt-6 flex justify-center">{stores}</div>
      </div>

      {missing ? (
        <EmptyTable />
      ) : (
        <RoundTable
          answers={laid.answers}
          foods={laid.foods}
          key={laid.id}
          lit={laid.answers ? lit : null}
          onFollow={followed}
          opensOn={
            laid.answers
              ? 0
              : Math.max(0, laid.foods.findIndex((food) => food.slug === OPENS_ON[region]))
          }
        />
      )}
    </section>
  );
}
