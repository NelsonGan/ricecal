"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { EVENTS, track } from "@/lib/analytics";
import type { CatalogueFood } from "@/lib/catalogue";

const ENDPOINT = "https://catalogue.ricecal.app/public/search";

/** The catalogue Worker owns both the searches and their one-row counter. */
const COUNT_ENDPOINT = "https://catalogue.ricecal.app/public/search-count";

/** Close enough to feel live without reading D1 while a tab sits in the back. */
const COUNT_POLL_MS = 5_000;

/**
 * How long the box waits for the typing to stop before it searches.
 *
 * 140ms, which this used to be, is shorter than the gap an ordinary typist
 * leaves between two letters, so "nasi lemak" billed D1 for most of its ten
 * characters on the way to the one query the reader meant. A search is worth
 * making once somebody has finished a word, not while they are still on it.
 */
const DEBOUNCE_MS = 320;

/** A chip is a finished query in one press, so there is nothing to wait out. */
const CHIP_DEBOUNCE_MS = 0;

/**
 * How many answers a session keeps. Small: the value is in the query somebody
 * just backspaced out of, not in one from ten searches ago.
 */
const CACHE_LIMIT = 32;

/** Two, because one character is the start of a search rather than a search. */
const MIN_QUERY = 2;

/**
 * One number for the seeded dishes, the skeleton and the search limit, so the
 * strip does not collapse and grow on every search. The only movement left is
 * a query with genuinely fewer answers.
 */
export const ROWS = 5;

/**
 * How much of a query is sent to PostHog. No dish name comes near this long,
 * and the cap is what stops a paste into a public text box becoming an event
 * property.
 */
const QUERY_LIMIT = 80;

function isSearchCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/** Oldest query out first, so a long session cannot grow the cache forever. */
function remember(
  cache: Map<string, CatalogueFood[]>,
  query: string,
  foods: CatalogueFood[],
) {
  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }

  cache.set(query, foods);
}

/** The last search that finished, and which query it was an answer to. */
type Answer = { failed: boolean; foods: CatalogueFood[]; query: string };

export type SearchOrigin = "chip" | "typed";

/** What a query looks like in an event: capped, and one spelling per word. */
function forEvent(query: string): string {
  return query.slice(0, QUERY_LIMIT).toLowerCase();
}

/**
 * Asking the catalogue, live, from a public page.
 *
 * Everything about when it is worth asking, what is remembered and what is
 * counted lives here. `components/home/food-search.tsx` decides what an answer
 * looks like.
 */
export function useFoodSearch() {
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [searchCount, setSearchCount] = useState<number | null>(null);

  /*
   * Other visitors' searches arrive on a short poll. A recursive timeout
   * cannot overlap itself, and a hidden tab stops reading D1 until it becomes
   * visible again. The count still updates immediately for this visitor from
   * the search response below.
   */
  useEffect(() => {
    let active = true;
    let refreshing = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const schedule = () => {
      if (!active) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(refresh, COUNT_POLL_MS);
    };

    const refresh = async () => {
      if (refreshing) return;
      if (document.visibilityState !== "visible") {
        schedule();
        return;
      }

      refreshing = true;

      try {
        const response = await fetch(COUNT_ENDPOINT, {
          cache: "no-store",
        });
        if (!response.ok) throw new Error(String(response.status));

        const body = (await response.json()) as { search_count?: number };
        if (active && isSearchCount(body.search_count)) {
          setSearchCount(body.search_count);
        }
      } catch (error) {
        if ((error as Error).name !== "AbortError") {
          // The search itself should stay useful when its social proof cannot
          // be refreshed. The next poll quietly tries again.
        }
      } finally {
        refreshing = false;
        schedule();
      }
    };

    const refreshWhenVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (timer) clearTimeout(timer);
      void refresh();
    };

    document.addEventListener("visibilitychange", refreshWhenVisible);
    void refresh();

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);

  /*
   * Whether the query was typed or came from a chip — which is how we find out
   * if the chips earn the row they occupy. A ref rather than state, because
   * nothing renders differently for it.
   */
  const origin = useRef<SearchOrigin>("typed");

  /*
   * Every answer this session has already paid D1 for, keyed by the exact
   * query that was sent. A ref rather than state: a hit is read inside the
   * effect below and never renders on its own.
   */
  const cache = useRef(new Map<string, CatalogueFood[]>());

  const trimmed = query.trim();
  const searching = trimmed.length >= MIN_QUERY;

  /*
   * Nothing is set synchronously here, which keeps "not searching" derived
   * rather than stored. One controller per run, aborted by the run's own
   * cleanup: typing "nasi" starts four effects and cancels three of them.
   *
   * The wait is what decides how many of those four ever reach the network.
   * Only the query still in the box when the typing settles is sent, so a word
   * typed at speed is one search rather than one per letter.
   */
  useEffect(() => {
    if (trimmed.length < MIN_QUERY) return;

    /*
     * A query we have answered already costs nothing to answer again — no
     * request, no wait, and no row read. Backspacing a letter and typing it
     * back, correcting a typo into a word already tried, or pressing the same
     * chip twice all land here, and all of them used to be a fresh search.
     *
     * No event either: `foodSearched` counts what the catalogue was asked, and
     * this was asked once already.
     */
    const remembered = cache.current.get(trimmed);
    if (remembered) {
      setAnswer({ failed: false, foods: remembered, query: trimmed });
      return;
    }

    const controller = new AbortController();

    /*
     * One event per answer, not one per keystroke: sent beside the `setAnswer`
     * calls, which is exactly where a request finished, so aborted runs never
     * reach it.
     *
     * `results: 0` is the row worth reading — a person naming a dish they
     * expected us to know is the catalogue's gaps saying so out loud.
     */
    const report = (results: number, failed: boolean) =>
      track(EVENTS.foodSearched, {
        failed,
        query: forEvent(trimmed),
        results,
        source: origin.current,
      });

    // Typing is what the wait exists for. A chip is a whole query arriving in
    // one press, and making somebody watch a skeleton after it would be the
    // debounce charging for something it did not save.
    const wait = origin.current === "chip" ? CHIP_DEBOUNCE_MS : DEBOUNCE_MS;

    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `${ENDPOINT}?q=${encodeURIComponent(trimmed)}&limit=${ROWS}`,
          { signal: controller.signal },
        );
        // 429 included: the honest answer to "you are going too fast" is to say
        // so, not to leave the last query's results sitting there looking live.
        if (!response.ok) throw new Error(String(response.status));

        const body = (await response.json()) as {
          foods?: CatalogueFood[];
          search_count?: number;
        };
        const foods = body.foods ?? [];

        remember(cache.current, trimmed, foods);

        setAnswer({ failed: false, foods, query: trimmed });
        if (isSearchCount(body.search_count)) {
          setSearchCount(body.search_count);
        }
        report(foods.length, false);
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
        // Deliberately not remembered: a failure is the network's answer, not
        // the catalogue's, and the next attempt at this query should be real.
        setAnswer({ failed: true, foods: [], query: trimmed });
        report(0, true);
      }
    }, wait);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed]);

  // An answer counts only for the query it was asked about; while it is behind
  // the box, the strip says it is still working rather than showing the last
  // word somebody typed.
  const current = answer?.query === trimmed ? answer : null;

  /** A query in the box, and who put it there. */
  const ask = useCallback((next: string, from: SearchOrigin) => {
    origin.current = from;
    setQuery(next);
  }, []);

  /*
   * The rank is the point: a page view says a dish was read, this says the
   * search put it in front of somebody and where — the only way to tell a
   * search that works from one that is merely used. `seeded` separates the
   * baked dishes, which are browsing rather than searching.
   *
   * Plain `track`: the dish is a `Link` to our own page, so the reader stays in
   * this JS context and the batch carries it.
   */
  const followed = (slug: string, rank: number, results: number) =>
    track(EVENTS.searchResultClicked, {
      query: searching ? forEvent(trimmed) : "",
      rank: rank + 1,
      results,
      seeded: !searching,
      slug,
      source: searching ? origin.current : "seeded",
    });

  return {
    answer: current,
    ask,
    /** Tells analytics that a result was opened. */
    followed,
    /** Asked, with nothing back yet. */
    pending: searching && !current,
    searchCount,
    searching,
    trimmed,
  };
}
