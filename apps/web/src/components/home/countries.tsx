import Link from "next/link";

import { DishArt } from "@/components/dish-art";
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
        <p className="mt-4 text-[19px] text-soft md:text-[21px]">
          Pick a country to see its dishes and their calories.
        </p>

        <ul className="mt-8 grid gap-x-10 gap-y-6 sm:grid-cols-2 md:mt-12 lg:grid-cols-3">
          {COUNTRIES.map((country) => (
            <li className="flex items-center gap-5" key={country.slug}>
              <DishArt className="h-16 w-20 shrink-0" food={dishOf(country)} thumb />
              <div>
                <Link className="font-[620] hover:underline" href={`/${countryCode(country)}`}>
                  {label(country)} calorie tracker
                </Link>
                <br />
                <Link className="link text-[17px] text-soft" href={`/${countryCode(country)}/food`}>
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
