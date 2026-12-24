import Image from "next/image";
import Link from "next/link";

import { DownloadLink } from "@/components/download-link";
import { RegionPicker } from "@/components/region-picker";
import { COUNTRIES, countryCode, label } from "@/lib/countries";
import { SITE_NAME } from "@/lib/site";

const NAV_LINKS = [
  { href: "/#features", label: "Features" },
  { href: "/#reviews", label: "Reviews" },
  { href: "/#pricing", label: "Pricing" },
];

/** Apple wants these reachable from every page. */
const FOOTER_LINKS = [
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/data-deletion", label: "Data deletion" },
  { href: "/contact", label: "Support" },
];

/**
 * The mark and the name, set in Baloo as the app and both store listings set
 * them. The site around it has its own type; the logo is not the site's to
 * redraw.
 */
export function Wordmark() {
  return (
    <Link
      className="flex items-center gap-2.5 font-display text-[23px] leading-none font-extrabold md:text-[24px]"
      href="/"
    >
      <Image
        alt=""
        className="h-9 w-9 rounded-[22.5%]"
        height={128}
        priority
        src="/icon-128.png"
        width={128}
      />
      {SITE_NAME}
    </Link>
  );
}

export function Header() {
  return (
    <header className="sticky top-0 z-50 bg-page">
      <div className="wrap flex h-16 items-center justify-between gap-6 md:h-[76px]">
        <Wordmark />

        <div className="flex items-center gap-7">
          <nav
            aria-label="Main"
            className="hidden items-center gap-7 pt-0.5 font-[550] md:flex"
          >
            {NAV_LINKS.map((link) => (
              <Link className="hover:underline" key={link.href} href={link.href}>
                {link.label}
              </Link>
            ))}
          </nav>

          {/* The only call to action on every page. `DownloadLink` owns the
              redirect and the event, so the header and the price cards cannot
              disagree about what a download click is. */}
          <DownloadLink className="btn h-11 px-[18px]" placement="header">
            Get the app
          </DownloadLink>
        </div>
      </div>
    </header>
  );
}

/**
 * The fifteen localised home pages, linked from every page on the site. The
 * region picker below does the same job for a reader and none of it for a
 * crawler, since a `<select>` calling `router.push` is not a link to follow.
 *
 * The heading carries the phrase so each link does not have to: "Calorie
 * tracker by country" above a row of country names says the same as fifteen
 * anchors reading "Malaysia calorie tracker", without reading like a footer
 * written for a machine. Those exact anchors are on the home page, in
 * `home/countries.tsx`.
 */
function CountryNav() {
  return (
    <nav aria-labelledby="footer-countries">
      <h2 className="text-[17px] tracking-normal" id="footer-countries">
        Calorie tracker by country
      </h2>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-soft">
        {COUNTRIES.map((country) => (
          <li key={country.slug}>
            <Link className="hover:underline" href={`/${countryCode(country)}`}>
              {label(country)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-rule text-[17px]">
      <div className="wrap pt-10 pb-12">
        <CountryNav />

        <div className="mt-10 flex flex-col gap-6 text-soft lg:flex-row lg:items-center lg:justify-between">
          <p>
            {SITE_NAME}, made in Kuala Lumpur, {new Date().getFullYear()}
          </p>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
            {FOOTER_LINKS.map((link) => (
              <Link className="hover:underline" href={link.href} key={link.href}>
                {link.label}
              </Link>
            ))}
            <RegionPicker />
          </div>
        </div>
      </div>
    </footer>
  );
}
