import { Countries } from "@/components/home/countries";
import { Features } from "@/components/home/features";
import { FinalCta } from "@/components/home/final-cta";
import { Hero } from "@/components/home/hero";
import { PlanComparison } from "@/components/home/plan-comparison";
import { Plate } from "@/components/home/plate";
import { Pricing } from "@/components/home/pricing";
import { Reviews } from "@/components/home/reviews";
import { Why } from "@/components/home/why";
import type { Country } from "@/lib/countries";

/**
 * The home page's body, shared by `/` and by every `/{code}`.
 *
 * One layout, two ways of deciding whose food is in it: on `/` the search and
 * the phone screens ask the browser, and on `/my` they are pinned by
 * `RegionLock` in the page above, with `country` localising the words. Keeping
 * it one component is what stops the fifteen pages drifting apart.
 */
export function HomeMain({ country }: { country?: Country }) {
  return (
    <main className="flex-1">
      <Hero country={country} />
      <Features />
      <Plate />
      <Why country={country} />
      <Reviews />
      <Countries />
      <Pricing />
      <PlanComparison />
      <FinalCta />
    </main>
  );
}
