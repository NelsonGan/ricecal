import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Breadcrumb } from "@/components/breadcrumb";
import { CountryLinks } from "@/components/country-links";
import { DishPhoto } from "@/components/dish-photo";
import { DishList } from "@/components/dish-list";
import { FinalCta } from "@/components/home/final-cta";
import { Pricing } from "@/components/home/pricing";
import { Footer, Header } from "@/components/site-chrome";
import { StoreButtons } from "@/components/store-buttons";
import { jsonLd, marketApp, ogLocale, pageMetadata } from "@/lib/seo";
import {
  COUNTRIES,
  countryByCode,
  countryCode,
  countryKeywords,
  dishesFor,
  label,
} from "@/lib/countries";
import { pictureFor, scaleOf } from "@/lib/plates";
import { isRegion } from "@/lib/regions";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { RegionLock } from "@/lib/use-region";

/**
 * The dish table: `/my/food`, `/sg/food`.
 *
 * The calorie-lookup half of a market. `/{code}` above it is the product page;
 * this one answers the question somebody typed into Google — what does this
 * dish cost me. Keeping the H1, the title and the description on that question
 * is what keeps the two pages out of each other's results.
 */
export function generateStaticParams() {
  return COUNTRIES.map((country) => ({ code: countryCode(country) }));
}

export const dynamicParams = false;

function describe(code: string) {
  const country = countryByCode(code);
  if (!country) return null;
  const dishes = dishesFor(country.slug);
  return { country, dishes };
}

/** "Malaysian dishes and their calories" — the H1. */
function heading(adjective: string): string {
  return `${adjective} dishes and their calories`;
}

/**
 * The `<title>`, which leads on the phrase somebody types rather than on the
 * sentence that reads well above a table. Same split `/{code}` makes between
 * its H1 and its `searchTitle`.
 */
function searchHeading(adjective: string): string {
  return `${adjective} food calories, dish by dish`;
}

export async function generateMetadata({
  params,
}: PageProps<"/[code]/food">): Promise<Metadata> {
  const { code } = await params;
  const found = describe(code);
  if (!found) return {};

  const { country, dishes } = found;
  // Opens on "Calories in Malaysian food", because that is the query. Opening
  // on dish names read as a list of topics rather than as an answer.
  const description = `Calories in ${country.adjective} food: ${dishes
    .slice(0, 3)
    .map((dish) => dish.name)
    .join(", ")} and 48,000 more, each counted in the portion it is served in.`;

  return pageMetadata({
    cluster: "food",
    description,
    keywords: countryKeywords(country),
    locale: ogLocale(country.hreflang),
    path: `/${countryCode(country)}/food`,
    // The root layout's template appends "· RiceCal", so this must not.
    title: searchHeading(country.adjective),
  });
}

export default async function CountryFoodPage({
  params,
}: PageProps<"/[code]/food">) {
  const { code } = await params;
  const found = describe(code);
  if (!found) notFound();

  const { country, dishes } = found;

  // Every country in COUNTRIES has a dish set, but the type cannot know that.
  if (!isRegion(country.slug)) notFound();

  const url = `${SITE_URL}/${countryCode(country)}/food`;

  const graph = [
    marketApp({
      country,
      description: country.intro,
      name: `${SITE_NAME}: ${label(country)} Calorie Tracker`,
      url,
    }),
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", item: SITE_URL, name: SITE_NAME, position: 1 },
        {
          "@type": "ListItem",
          item: url,
          name: `${country.adjective} food calories`,
          position: 2,
        },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: country.faq.map((item) => ({
        "@type": "Question",
        acceptedAnswer: { "@type": "Answer", text: item.a },
        name: item.q,
      })),
    },
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      itemListElement: dishes.map((dish, index) => ({
        "@type": "ListItem",
        item: {
          "@type": "MenuItem",
          name: dish.name,
          nutrition: {
            "@type": "NutritionInformation",
            calories: `${dish.kcal} calories`,
            carbohydrateContent: `${dish.carbs_g} g`,
            fatContent: `${dish.fat_g} g`,
            proteinContent: `${dish.protein_g} g`,
            servingSize: dish.serving_label ?? "1 serving",
          },
        },
        position: index + 1,
      })),
      name: `${country.adjective} food calories, by the portion`,
      numberOfItems: dishes.length,
    },
  ];

  return (
    <RegionLock region={country.slug}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(graph) }}
      />
      <Header />

      <main className="flex-1">
        <section className="wrap pt-6 md:pt-10">
          <Breadcrumb
            here="Food"
            via={[{ href: `/${countryCode(country)}`, label: label(country) }]}
          />
          <div className="gap-x-10 lg:flex lg:items-center lg:justify-between">
            <div>
              <h1 className="mt-4 max-w-[11em]">{heading(country.adjective)}</h1>
              {/* Not `country.intro` — that is the pitch under the H1 on
                  `/{code}`. This page opens on the table. */}
              <p className="lede">
                {dishes.length} dishes, in the portions they are served in. These are
                the figures RiceCal gives you {country.preposition}, and each is
                searchable in the app by name.
              </p>
            </div>

            {/* The first three, at the sizes they really are, near enough. */}
            <div aria-hidden className="-mr-6 hidden shrink-0 items-center lg:flex">
              {dishes.slice(0, 3).map((dish, index) => (
                <DishPhoto
                  className={`h-auto w-[calc(17vw*var(--size))] max-w-[calc(250px*var(--size))] ${
                    index === 2 ? "max-xl:hidden" : ""
                  }`}
                  food={dish}
                  key={dish.slug}
                  priority
                  sizes="250px"
                  style={{ "--size": scaleOf(pictureFor(dish)) }}
                />
              ))}
            </div>
          </div>

          <DishList className="mt-10 md:mt-12" dishes={dishes} heading="h2" />

          <p className="mt-5 max-w-[48em] text-[15px] text-soft">
            {country.dishNote} Estimates for general wellness, not medical
            advice.
          </p>
          <StoreButtons className="mt-8" placement="country-dishes" />
        </section>

        <section className="section">
          <div className="wrap grid gap-x-14 gap-y-9 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <h2 className="max-w-[9em]">Questions from {country.name}</h2>
            <div className="grid gap-7">
              {country.faq.map((item) => (
                <div className="border-t border-rule pt-5" key={item.q}>
                  <h3>{item.q}</h3>
                  <p className="mt-1.5 max-w-[40em] text-soft">{item.a}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <CountryLinks except={country.slug} title="Somewhere else in Asia" />
        <Pricing />

        <FinalCta />
      </main>

      <Footer />
    </RegionLock>
  );
}
