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
 * they stay on the server while the search and the table, which are one thing,
 * share their state in the browser.
 */
export function Hero({ country }: { country?: Country }) {
  /*
   * "Calorie counter" over "for Malaysian food". The first line has a dish to
   * either side of it and has to stay the short one.
   */
  const [what, whose] = (country?.title ?? "Calorie counter for Asian food").split(/ (?=for )/);

  return (
    <FoodSearch stores={<StoreButtons placement="hero" />}>
      <h1>
        {what} <br className="max-md:hidden" />
        {whose}
      </h1>

      <p className="mx-auto mt-3 max-w-[39em] text-[16px] leading-[1.45] text-pretty text-soft md:mt-4 md:text-[17px] md:leading-[1.5]">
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
        <p className="mt-2 text-[15px] text-soft">
          Calorie tracker for {country.name}:{" "}
          <span lang={country.native.lang}>{country.native.term}</span>
        </p>
      ) : null}
    </FoodSearch>
  );
}
