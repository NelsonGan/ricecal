import { FoodSearch } from "@/components/home/food-search";
import { StoreButtons } from "@/components/store-buttons";
import type { Country } from "@/lib/countries";

/**
 * The top of the home page, generic or localised.
 *
 * With a `country` this is `/my` rather than `/`, and the headline and
 * paragraph come from that country's own editorial in `lib/countries.ts`, the
 * same words its food page is written from.
 *
 * The words are passed in rather than written inside {@link FoodSearch}, so
 * they stay on the server while the search, the list and the dish, which are
 * one thing, share their state in the browser.
 */
export function Hero({ country }: { country?: Country }) {
  return (
    <FoodSearch stores={<StoreButtons placement="hero" />}>
      <h1>{country ? country.title : "Calorie counter for Asian food"}</h1>

      <p className="mt-4 max-w-[27em] text-[19px] text-soft lg:text-[20px]">
        {country
          ? country.intro
          : "Phở, ramen, nasi lemak, bibimbap, biryani. Counted the way they are served."}
      </p>

      {/* The local-language name for the category — the one thing the page
          cannot say anywhere else. Only the markets with a term to show get
          this line; see `native` in `lib/countries.ts`.

          `country.name` rather than `label`, because the article is part of
          the phrase: "for the Philippines", not "for Philippines". */}
      {country?.native ? (
        <p className="mt-3 text-[17px] text-soft">
          Calorie tracker for {country.name}:{" "}
          <span lang={country.native.lang}>{country.native.term}</span>
        </p>
      ) : null}
    </FoodSearch>
  );
}
