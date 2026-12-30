import Image from "next/image";
import Link from "next/link";

import { DownloadLink } from "@/components/download-link";
import { RegionPicker } from "@/components/region-picker";
import { COUNTRIES, countryCode, label } from "@/lib/countries";
import { COMPANY, SITE_NAME } from "@/lib/site";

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
  { href: "/contact", label: "Contact" },
];

/**
 * The mark and the name, set in Baloo as the app and both store listings set
 * them. The site around it has its own type; the logo is not the site's to
 * redraw.
 */
export function Wordmark() {
  return (
    <Link
      className="flex items-center gap-2.5 font-display text-[21px] leading-none font-extrabold md:text-[22px]"
      href="/"
    >
      <Image
        alt=""
        className="h-8 w-8 rounded-[22.5%]"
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
    <header className="site-header sticky top-0 z-50">
      <div className="wrap flex h-full items-center justify-between gap-6">
        <Wordmark />

        <div className="flex items-center gap-7">
          <nav
            aria-label="Main"
            className="hidden items-center gap-7 text-[16px] md:flex"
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
          <DownloadLink className="btn h-10 px-[18px] text-[16px]" placement="header">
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
      <h2 className="text-[16px] font-[600] tracking-normal" id="footer-countries">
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

/** Kete is not in the stores yet; its site says when it is. */
const STUDIO_APPS = [
  { name: "Money2Time", href: "https://money2time.com", icon: "/money2time-128.png" },
  { name: "Kete", href: "https://kete.my", icon: "/kete-128.png" },
];

/** Who makes RiceCal, and their other apps. Money2Time's and Kete's footers end the same way. */
function Studio() {
  return (
    <div className="mt-8 flex flex-wrap items-center justify-between gap-x-8 gap-y-4 border-t border-rule pt-7 text-soft">
      <a className="flex items-center gap-3" href="https://hellotinkers.com">
        Made by
        <Image alt="Hello Tinkers" height={30} src="/hellotinkers.svg" unoptimized width={145} />
      </a>
      <div className="studio-apps">
        <span>Also by us</span>
        {STUDIO_APPS.map(({ name, href, icon }) => (
          <a className="font-[600] text-fore hover:underline" href={href} key={name}>
            <Image alt="" className="rounded-[22.5%]" height={28} src={icon} width={28} />
            <b>{name}</b>
          </a>
        ))}
      </div>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="bg-floor text-[16px]">
      <div className="wrap pt-12 pb-12">
        <CountryNav />

        <div className="mt-10 flex flex-col gap-6 text-soft lg:flex-row lg:items-center lg:justify-between">
          <p>
            © {new Date().getFullYear()} {COMPANY}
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

        <Studio />
      </div>
    </footer>
  );
}
