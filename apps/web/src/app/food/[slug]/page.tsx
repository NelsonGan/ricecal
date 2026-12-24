import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Breadcrumb } from "@/components/breadcrumb";
import { CountryLinks } from "@/components/country-links";
import { DishList } from "@/components/dish-list";
import { DishPhoto } from "@/components/dish-photo";
import { MacroRing } from "@/components/macro-ring";
import { Footer, Header } from "@/components/site-chrome";
import { StoreButtons } from "@/components/store-buttons";
import { macrosOf, plainName, printed } from "@/lib/dish";
import { bakedFoods, foodBySlug, relatedFoods } from "@/lib/food";
import { jsonLd, pageMetadata } from "@/lib/seo";
import { SITE_NAME, SITE_URL } from "@/lib/site";

/**
 * One dish, and what it costs you. The long tail of the site: somebody who
 * types "char kuey teow" into Google is asking a question with a number for an
 * answer, and there are 52,000 of these pages to answer it.
 *
 * The first 3,000 are built with the site and the rest render per request
 * on this same route, which is what `dynamicParams` allows. See `lib/food.ts`.
 */

export const dynamicParams = true;

/*
 * Baked dishes cannot change until the next deploy, because their data is in
 * the Worker bundle, so their prerendered page is served as-is until then.
 * Unbaked slugs render per request; foodBySlug caches only their catalogue
 * response, for one day, and the rendered page is never stored.
 */
export const revalidate = false;

export function generateStaticParams() {
  return bakedFoods().map((food) => ({ slug: food.slug }));
}

/**
 * What to call the dishes next door. `relatedFoods` keeps to one `place`, so
 * the heading can name it rather than say "you may also like". A `place` the
 * catalogue grows later falls back to {@link RELATED_FALLBACK}.
 */
const RELATED_HEADING: Record<string, string> = {
  hawker: "More hawker dishes",
  home: "More home-cooked dishes",
  kopitiam: "More kopitiam orders",
  mamak: "More mamak plates",
  packaged: "More packaged foods",
};

const RELATED_FALLBACK = "More from the catalogue";

/**
 * "1 plate · 450 g" out of a label and a weight that may each be missing.
 *
 * The weight is appended only when the label has not already given one, in any
 * unit. Plenty of labels carry their own — "1 serving (22.5 g)" — and pasting
 * the column onto that reads as two different portions; the drinks measured in
 * millilitres would have got "· 500 g" after "(500 ml)".
 */
function portion(food: { serving_g: number | null; serving_label: string | null }) {
  const base = food.serving_label ?? "1 serving";
  if (!food.serving_g || /\d\s*(g|kg|ml|l)\b/i.test(base)) return base;
  return `${base} · ${Math.round(food.serving_g)} g`;
}

export async function generateMetadata({
  params,
}: PageProps<"/food/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const food = await foodBySlug(slug);
  if (!food) return {};

  /*
   * The title is the search somebody typed, not a headline: "Nasi Lemak
   * calories" is the query, while "Nasi Lemak" alone competes with every
   * recipe page for the dish.
   *
   * No hreflang `cluster`: a dish has no per-country variant to be an
   * alternate of.
   */
  return pageMetadata({
    description:
      `${food.name} has ${food.kcal} calories per ${portion(food)}, with ` +
      `${Math.round(food.carbs_g)} g carbs, ${Math.round(food.protein_g)} g protein ` +
      `and ${Math.round(food.fat_g)} g fat. From the RiceCal catalogue of 48,000 Asian dishes.`,
    /*
     * Not for the index. A dish page is a name, a portion and four numbers in
     * one template, 52,000 times over; Google left 2,988 of the 3,096 in the
     * sitemap as "discovered, not indexed", and in the September 2026 spam
     * update the whole site, brand name included, stopped appearing in results
     * while staying indexed. That is how a site is scored for scaled content,
     * and it is the dish pages that make it one. They stay for readers who
     * search the catalogue or come in from a country's dish table.
     */
    indexable: false,
    keywords: [
      `${food.name} calories`,
      `${food.name} nutrition`,
      `calories in ${food.name}`,
      `${food.name} macros`,
    ],
    path: `/food/${food.slug}`,
    /*
     * "calories", not "calories and macros". Nobody types the longer phrase,
     * and its eleven characters are not a rounding error in a sixty-character
     * result: dish names carry local aliases and country tags — "Beef, brain,
     * raw Baka utak(PH)" — so the longer suffix had Google truncating 159 of
     * the 3,096 built titles mid-name, against 12 with this one.
     *
     * Trimming the name to fit instead would be worse: everything past the
     * comma is the local term somebody actually searches for.
     */
    title: `${food.name} calories`,
  });
}

export default async function FoodPage({ params }: PageProps<"/food/[slug]">) {
  const { slug } = await params;
  const food = await foodBySlug(slug);
  if (!food) notFound();

  const url = `${SITE_URL}/food/${food.slug}`;
  const related = relatedFoods(food);

  const macros = macrosOf(food);

  /* Only the ones the catalogue carries — a dash is not a fact. */
  const extras = [
    { label: "Fibre", value: food.fibre_g == null ? null : `${food.fibre_g} g` },
    { label: "Sugar", value: food.sugar_g == null ? null : `${food.sugar_g} g` },
    { label: "Sodium", value: food.sodium_mg == null ? null : `${food.sodium_mg} mg` },
  ].filter((row) => row.value !== null);

  const graph = [
    {
      "@context": "https://schema.org",
      "@type": "MenuItem",
      name: food.name,
      nutrition: {
        "@type": "NutritionInformation",
        calories: `${food.kcal} calories`,
        carbohydrateContent: `${food.carbs_g} g`,
        fatContent: `${food.fat_g} g`,
        proteinContent: `${food.protein_g} g`,
        ...(food.fibre_g == null ? {} : { fiberContent: `${food.fibre_g} g` }),
        ...(food.sodium_mg == null ? {} : { sodiumContent: `${food.sodium_mg} mg` }),
        ...(food.sugar_g == null ? {} : { sugarContent: `${food.sugar_g} g` }),
        servingSize: portion(food),
      },
      url,
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", item: SITE_URL, name: SITE_NAME, position: 1 },
        { "@type": "ListItem", item: url, name: food.name, position: 2 },
      ],
    },
  ];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(graph) }}
      />
      <Header />

      <main className="flex-1">
        <section className="wrap grid gap-x-16 gap-y-6 pt-6 md:pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center">
          <div>
            <Breadcrumb here={plainName(food.name)} />
            <h1 className="mt-4 text-[clamp(34px,4vw,58px)]">{plainName(food.name)}</h1>
            <p className="mt-3 text-[18px] text-soft">
              {food.brand ?? food.place[0].toUpperCase() + food.place.slice(1)},{" "}
              {portion(food)}
              {food.verified ? ". Verified." : ""}
            </p>

            <p className="mt-6">
              <b className="text-[clamp(60px,6.6vw,96px)] leading-none font-[500] tracking-[-0.045em]">
                {printed(food.kcal)}
              </b>{" "}
              <span className="text-[21px] text-soft">kcal</span>
            </p>

            <table className="mt-6 w-full max-w-[460px] border-t border-rule tabular-nums">
              <caption className="sr-only">Where the calories come from</caption>
              <tbody>
                {macros.map((macro) => (
                  <tr className="border-b border-rule" key={macro.key}>
                    <th className="py-2.5 text-left font-[450]" scope="row">
                      <span
                        aria-hidden
                        className="mr-3 inline-block h-2.5 w-2.5 rounded-full"
                        style={{ background: `var(--${macro.label.toLowerCase()})` }}
                      />
                      {macro.label}
                    </th>
                    <td className="text-right font-[600]">{macro.grams} g</td>
                    <td className="w-[8.5em] text-right text-soft">
                      {macro.share}% of kcal
                    </td>
                  </tr>
                ))}
                {extras.map((row) => (
                  <tr className="border-b border-rule" key={row.label}>
                    <th className="py-2.5 pl-[22px] text-left font-[450]" scope="row">
                      {row.label}
                    </th>
                    <td className="text-right font-[600]">{row.value}</td>
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>

            <p className="mt-8 max-w-[32em]">
              Log {plainName(food.name)} in two taps: snap the plate, describe it,
              scan a barcode or search 48,000 dishes by their local names.
            </p>
            <StoreButtons className="mt-5" placement="dish" />

            {/* Required, not decoration: a quarter of the catalogue comes
                from Open Food Facts, whose licence makes the credit travel
                with the numbers. So this prints whatever the row carries. */}
            <p className="mt-7 max-w-[38em] text-[15px] text-soft">
              {food.source_attribution
                ? food.source_attribution
                : food.source_name
                  ? `Source: ${food.source_name}.`
                  : null}{" "}
              Figures are estimates for a typical portion, for general wellness
              rather than medical advice.
            </p>
          </div>

          <div className="relative order-first mx-auto aspect-square w-full max-w-[min(78vw,340px)] lg:order-none lg:max-w-[min(100%,72svh)] lg:self-start">
            <DishPhoto
              className="h-full w-full"
              food={food}
              priority
              sizes="(width < 1024px) 340px, 640px"
            />
            <MacroRing macros={macros} />
          </div>
        </section>

        {related.length ? (
          <section className="section">
            <div className="wrap">
              <h2>{RELATED_HEADING[food.place] ?? RELATED_FALLBACK}</h2>
              <DishList className="mt-8" dishes={related} />
            </div>
          </section>
        ) : null}

        <CountryLinks title="Dishes by country" />
        <div className="pb-24 md:pb-36" />
      </main>

      <Footer />
    </>
  );
}
