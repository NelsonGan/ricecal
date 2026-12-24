import Link from "next/link";

import { DishArt } from "@/components/dish-art";
import {
  COUNTRIES,
  type Country,
  countryCode,
  dishesFor,
  label,
} from "@/lib/countries";
import { tintOf } from "@/lib/plates";

/** The dish that stands for a country, where its first is not the one. */
const PICTURED: Record<string, string> = {
  china: "xie-fen-xiaolongbao",
  india: "mysore-masala-dosa",
  indonesia: "nasi-goreng-jawa",
  myanmar: "ohn-no-khao-swe",
  pakistan: "nihari",
  philippines: "halo-halo",
  taiwan: "lu-rou-fan",
  thailand: "tom-yum-goong-nam-khon",
};

function dishOf(country: Country) {
  const dishes = dishesFor(country.slug);
  return dishes.find((food) => food.slug === PICTURED[country.slug]) ?? dishes[0];
}

/**
 * The internal links into the fifteen markets. Without them those pages are
 * orphans: a sitemap gets them crawled, but nothing tells Google they matter
 * or passes the home page's authority to them.
 *
 * Two links per country, because there are two pages per market: the name goes
 * to `/{code}` and the line under it to `/{code}/food`. Nothing else a crawler
 * follows reaches the localised home pages — the footer picker is a `<select>`
 * and hreflang is a hint rather than a link.
 *
 * The anchor text is the query, "Malaysia calorie tracker" rather than
 * "Malaysia", since a link's own words are most of what they say about the
 * page on the other end.
 */
export function Countries() {
  return (
    <section className="section">
      <div className="wrap">
        <h2>Counted across Asia</h2>
        <p className="mt-4 text-[19px] text-soft md:text-[21px]">
          Pick a country to see its dishes and their calories.
        </p>

        <ul className="mt-6 grid grid-cols-2 gap-x-3 sm:grid-cols-3 md:mt-10 md:gap-x-5 lg:grid-cols-5">
          {COUNTRIES.map((country) => {
            const dish = dishOf(country);

            return (
              <li
                className="tint group relative mt-14 rounded-[20px] px-4 pb-4 md:mt-20 md:rounded-[24px] md:px-5 md:pb-5"
                key={country.slug}
                style={tintOf(dish)}
              >
                <DishArt
                  className="dish-shadow -mt-10 mb-4 h-[104px] w-full origin-bottom transition-transform duration-300 ease-out group-focus-within:-translate-y-2 group-focus-within:-rotate-3 group-hover:-translate-y-2 group-hover:-rotate-3 md:-mt-14 md:mb-5 md:h-[142px]"
                  food={dish}
                  stand
                />
                {/* The name's link covers the tile; the other sits on top. */}
                <Link
                  className="block leading-tight font-[620] text-[var(--tint-ink)] after:absolute after:inset-0 after:rounded-[inherit] md:text-[19px]"
                  href={`/${countryCode(country)}`}
                >
                  {label(country)} <span className="block">calorie tracker</span>
                </Link>
                <Link
                  className="link relative z-10 mt-2 inline-block text-[16px] leading-snug text-soft"
                  href={`/${countryCode(country)}/food`}
                >
                  {country.adjective} food calories
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
