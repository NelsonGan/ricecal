import Link from "next/link";

import { DishPhoto } from "@/components/dish-photo";
import {
  COUNTRIES,
  type Country,
  countryCode,
  dishesFor,
  label,
} from "@/lib/countries";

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
        <p className="lede">Pick a country to see its dishes and their calories.</p>

        <ul className="mt-9 grid gap-x-10 sm:grid-cols-2 md:mt-14 lg:grid-cols-3">
          {COUNTRIES.map((country) => (
            <li
              className="group relative flex items-center gap-4 border-t border-rule py-2 md:gap-5 md:py-3"
              key={country.slug}
            >
              <DishPhoto
                className="h-[76px] w-[76px] shrink-0 transition-transform duration-500 ease-out group-focus-within:rotate-12 group-hover:rotate-12 md:h-[104px] md:w-[104px]"
                food={dishOf(country)}
                sizes="104px"
                thumb
              />
              <div className="leading-snug">
                {/* The name's link covers the row; the other sits on top. */}
                <Link
                  className="font-[600] after:absolute after:inset-0 md:text-[18px]"
                  href={`/${countryCode(country)}`}
                >
                  {label(country)} calorie tracker
                </Link>
                <br />
                <Link
                  className="link relative z-10 mt-1 inline-block text-[15px] text-soft md:text-[16px]"
                  href={`/${countryCode(country)}/food`}
                >
                  {country.adjective} food calories
                </Link>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
