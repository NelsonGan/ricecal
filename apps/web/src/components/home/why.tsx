import type { Country } from "@/lib/countries";

const POINTS = [
  {
    body: "One bowl, half a plate, two pieces with curry, five sticks. The portions people actually order.",
    title: "Portions you recognise",
  },
  {
    body: "Search 48,000 dishes by the names you use for them, or scan any of 3,228,419 packets.",
    title: "Food you actually eat",
  },
  {
    body: "Go over and RiceCal simply says so. It will nudge, never nag.",
    title: "A calmer tracker",
  },
];

/** The case for the app, in words. A country's page adds where people eat there. */
export function Why({ country }: { country?: Country }) {
  const points = country
    ? [
        ...POINTS,
        { body: `${country.contexts.join(", ")}.`, title: "Wherever you eat" },
      ]
    : POINTS;

  return (
    <section className="section" id="features">
      <div className="wrap grid gap-x-14 gap-y-9 lg:grid-cols-2">
        <div>
          <h2>Made for how Asia eats</h2>
          <p className="mt-4 max-w-[26em] text-[19px] text-soft md:text-[21px]">
            Other trackers ask you to weigh 180 g of cooked rice. RiceCal asks
            whether it was a bowl or a plate, and moves on.
          </p>
        </div>

        <dl className="grid gap-8 lg:pt-2">
          {points.map((point) => (
            <div key={point.title}>
              <dt className="text-[21px] font-[620]">{point.title}</dt>
              <dd className="mt-1 max-w-[34em] text-soft">{point.body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
