import { COUNTRIES, countryBySlug, countryCode, label } from "@/lib/countries";

/**
 * What the home page shows a reader who has told us nothing about themselves.
 *
 * The country pages under `/[code]` are one page per market, crawled as
 * itself. The home page is one URL for the whole region instead: it ships the
 * pan-Asian set in its HTML and swaps to a local one in the browser once there
 * is something to go on, so Google indexes the generic page while a reader in
 * Seoul sees tteokbokki.
 *
 * Detection is by IANA time zone rather than by IP or `navigator.language`.
 * Language says what someone reads, not where they eat, and an IP lookup would
 * make the page dynamic for a guess the footer picker exists to correct.
 */

/** The fifteen markets by their editorial key, and the whole region. */
const REGIONS = [
  "asia",
  "china",
  "hong-kong",
  "india",
  "indonesia",
  "japan",
  "malaysia",
  "myanmar",
  "pakistan",
  "philippines",
  "singapore",
  "south-korea",
  "sri-lanka",
  "taiwan",
  "thailand",
  "vietnam",
] as const;

export type RegionSlug = (typeof REGIONS)[number];

export const DEFAULT_REGION = "asia" satisfies RegionSlug;

/**
 * Time zones that mean a country we have a set for. Anything else, including
 * every zone outside Asia, falls back to the pan-Asian set — a reader in
 * London gets the same page Google indexes.
 */
const TIME_ZONES: Record<string, RegionSlug> = {
  "Asia/Bangkok": "thailand",
  "Asia/Calcutta": "india",
  "Asia/Chongqing": "china",
  "Asia/Colombo": "sri-lanka",
  "Asia/Dhaka": "india",
  "Asia/Harbin": "china",
  "Asia/Ho_Chi_Minh": "vietnam",
  "Asia/Hong_Kong": "hong-kong",
  "Asia/Jakarta": "indonesia",
  "Asia/Jayapura": "indonesia",
  "Asia/Karachi": "pakistan",
  "Asia/Kashgar": "china",
  "Asia/Kathmandu": "india",
  "Asia/Kolkata": "india",
  "Asia/Kuala_Lumpur": "malaysia",
  "Asia/Kuching": "malaysia",
  "Asia/Macau": "hong-kong",
  "Asia/Makassar": "indonesia",
  "Asia/Manila": "philippines",
  "Asia/Pontianak": "indonesia",
  "Asia/Rangoon": "myanmar",
  "Asia/Saigon": "vietnam",
  "Asia/Seoul": "south-korea",
  "Asia/Shanghai": "china",
  "Asia/Singapore": "singapore",
  "Asia/Taipei": "taiwan",
  "Asia/Tokyo": "japan",
  "Asia/Urumqi": "china",
  "Asia/Yangon": "myanmar",
};

export function isRegion(value: string): value is RegionSlug {
  return REGIONS.some((region) => region === value);
}

export function regionFromTimeZone(timeZone: string | undefined): RegionSlug {
  if (!timeZone) return DEFAULT_REGION;
  return TIME_ZONES[timeZone] ?? DEFAULT_REGION;
}

export function regionLabel(slug: RegionSlug): string {
  const country = countryBySlug(slug);
  return country ? label(country) : "Asia";
}

const CODES = new Set(COUNTRIES.map(countryCode));

/**
 * The part of a path that comes after the country: `/my/food` → `"food"`.
 *
 * Empty for `/my`, and empty for anything that is not a country path at all —
 * the legal pages are single, unprefixed copies, so `/privacy` has no
 * Malaysian counterpart to carry the reader across to.
 */
export function pathAfterRegion(pathname: string): string {
  const [first, ...rest] = pathname.split("/").filter(Boolean);
  return first && CODES.has(first) ? rest.join("/") : "";
}

/**
 * Where a region lives, keeping the reader in the section they are in:
 * `/my`, or `/my/food` when they came from another country's dish table.
 *
 * The pan-Asian default is always `/`. There is no country-less dish table for
 * it to land on, and inventing one would mean a sixteenth page saying what the
 * fifteen already say.
 */
export function regionPath(slug: RegionSlug, suffix = ""): string {
  const country = countryBySlug(slug);
  if (!country) return "/";

  const base = `/${countryCode(country)}`;
  return suffix ? `${base}/${suffix}` : base;
}

/**
 * Every option the footer picker offers, the default first.
 *
 * A country with no dish set of its own drops out rather than offering a
 * choice that would change nothing, so adding a market to `COUNTRIES` and
 * adding one here stay independent.
 */
export const REGION_OPTIONS: Array<{ label: string; slug: RegionSlug }> = [
  { label: "All of Asia", slug: DEFAULT_REGION },
  ...COUNTRIES.flatMap((country) =>
    isRegion(country.slug) ? [{ label: label(country), slug: country.slug }] : [],
  ),
];
