import Link from "next/link";

import { COUNTRIES, countryCode, label } from "@/lib/countries";

/**
 * Into every country's dish table, from the pages that show dishes. Not to the
 * other home pages: a link across a cluster is worth more than one out of it.
 */
export function CountryLinks({ except, title }: { except?: string; title: string }) {
  return (
    <section className="section">
      <div className="wrap">
        <h2>{title}</h2>
        <ul className="mt-6 flex flex-wrap gap-x-7 gap-y-2.5 text-[18px]">
          {COUNTRIES.filter((country) => country.slug !== except).map((country) => (
            <li key={country.slug}>
              <Link className="link" href={`/${countryCode(country)}/food`}>
                {label(country)}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
