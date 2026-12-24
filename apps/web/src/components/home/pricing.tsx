"use client";

import { useState } from "react";

import { DownloadLink } from "@/components/download-link";
import {
  formatMoney,
  type MarketPricing,
  type Money,
  perMonth,
  pricingFor,
  yearlySaving,
} from "@/lib/pricing";
import { useRegion } from "@/lib/use-region";

/**
 * How many plates a free account may photograph in a day. A copy of the app's
 * `FREE_DAILY_SCANS`, which Postgres enforces; `PlanComparison` holds the
 * other copy on this site and all three have to move together. It is what an
 * account made today gets; older accounts may keep three, which this page,
 * written for people who have not signed up, has no need to say.
 */
const FREE_DAILY_SCANS = 2;

/**
 * The three ways to buy Pro. One is shown at a time, behind a picker: they are
 * one product at three billing periods, and a reader deciding whether to pay
 * at all needs one paid number to hold against the free column rather than
 * three to rank first.
 */
type PlanName = "Lifetime" | "Monthly" | "Yearly";

/**
 * What the card opens on. Named rather than taken as the first entry below, so
 * the picker's order and the recommended period can change apart.
 */
const DEFAULT_PLAN: PlanName = "Yearly";

type ProPlan = {
  /** What this period has over the others, said beside its price. */
  badge?: string;
  name: PlanName;
  period: string;
  price: Money;
  sub: string;
};

/**
 * The billing periods, priced in the reader's own currency from
 * `lib/pricing.ts`. Which market that is follows the same rule as the rest of
 * the page: the URL on `/jp`, the reader's own choice on `/`.
 */
function proPlansFor(pricing: MarketPricing): ProPlan[] {
  const plans: ProPlan[] = [
    {
      badge: `Save ${yearlySaving(pricing)}%`,
      name: "Yearly",
      period: "a month",
      price: perMonth(pricing.yearly),
      sub: `${formatMoney(pricing.yearly)} a year`,
    },
    {
      name: "Monthly",
      period: "a month",
      price: pricing.monthly,
      sub: "Billed monthly",
    },
  ];

  /*
   * Every market has a lifetime price today, so this branch always runs. It
   * stays a branch so a market added before its price is set gets no lifetime
   * option rather than a figure no store will honour.
   */
  if (pricing.lifetime) {
    plans.push({
      name: "Lifetime",
      period: "once",
      price: pricing.lifetime,
      sub: "One payment, no renewals",
    });
  }

  return plans;
}

const CARD = "@container flex flex-col rounded-[28px] p-6 md:p-10";
/** From the width of its card, so "Rp1,249,000" fits the smallest phone. */
const PRICE =
  "mt-6 text-[min(17cqi,112px)] leading-none font-[700] tracking-[-0.035em]";

export function Pricing() {
  const { region } = useRegion();
  const [plan, setPlan] = useState<PlanName>(DEFAULT_PLAN);

  const pricing = pricingFor(region);
  const proPlans = proPlansFor(pricing);

  /*
   * The fallback covers a market with no lifetime price. The option cannot be
   * chosen there, but it can be chosen elsewhere and still be selected when
   * the reader changes country in the footer.
   */
  const selected = proPlans.find((one) => one.name === plan) ?? proPlans[0];

  return (
    <section className="section" id="pricing">
      <div className="wrap">
        <h2>Pricing</h2>

        {/* The cards stretch to each other and the sentence takes up the
            slack, so both buttons sit on one line whichever says less. */}
        <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-4 md:mt-12 md:gap-5 lg:grid-cols-2">
          <article className={`${CARD} bg-panel`}>
            <h3 className="flex h-11 items-center">Free</h3>
            <p className={PRICE}>
              {/* Nothing is nothing: "US$0" and not "US$0.00". */}
              {formatMoney({ amount: 0, currency: pricing.monthly.currency }).replace(/\.0+$/, "")}
            </p>
            <p className="mt-3 font-[600]">No card needed</p>
            {/* It names the daily figure, because "log your meals" reads as no
                limit at all. */}
            <p className="mt-1 mb-8 max-w-[27em] flex-1 text-soft">
              {FREE_DAILY_SCANS} photo meals a day, the barcode scanner and the
              whole catalogue.
            </p>
            <DownloadLink className="btn btn-line sm:self-start" placement="pricing" plan="free">
              Download free
            </DownloadLink>
          </article>

          <article className={`${CARD} leaf`}>
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4">
              <h3>Pro</h3>

              <fieldset>
                <legend className="sr-only">Billing period</legend>
                <div className="flex rounded-[11px] bg-[color-mix(in_srgb,var(--fore)_14%,transparent)] p-1 text-[16px] font-[600]">
                  {proPlans.map((one) => (
                    <label
                      className="relative cursor-pointer rounded-[8px] px-2.5 pt-2.5 pb-1.5 leading-none text-soft sm:px-3 has-checked:bg-fore has-checked:text-page has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
                      key={one.name}
                    >
                      <input
                        checked={one.name === selected.name}
                        className="absolute inset-0 cursor-pointer opacity-0"
                        name="billing-period"
                        onChange={() => setPlan(one.name)}
                        type="radio"
                        value={one.name}
                      />
                      {one.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>

            <div aria-live="polite" className="flex flex-1 flex-col">
              <p className={PRICE}>{formatMoney(selected.price)}</p>
              <p className="mt-3 font-[600]">
                {selected.period === "once" ? "Once" : "A month"}. {selected.sub}.
                {selected.badge ? (
                  <span className="text-accent"> {selected.badge}.</span>
                ) : null}
              </p>
              {/* The free card's sentence, answered. Every claim here is a row
                  of `PlanComparison` below, so the two cannot drift apart. */}
              <p className="mt-1 mb-8 max-w-[27em] flex-1 text-soft">
                Unlimited photo meals, meals described in words, and a year of
                trends.
              </p>
            </div>

            <DownloadLink className="btn sm:self-start" placement="pricing" plan="pro">
              Get RiceCal Pro
            </DownloadLink>
          </article>
        </div>

        <p className="mt-5 text-[16px] text-soft">
          App Store prices for your country, and they may change. You will see
          the exact figure before you confirm.
        </p>
      </div>
    </section>
  );
}
