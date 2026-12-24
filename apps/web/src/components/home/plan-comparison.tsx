/**
 * How many plates a free account may photograph in a day.
 *
 * A copy: the original is `FREE_DAILY_SCANS` in the app's `@ricecal/shared`
 * and Postgres' `free_daily_scans()` enforces it. This site cannot import
 * either, so the three have to be changed together — a page promising two a
 * day while the database allows five is a support thread.
 */
const FREE_DAILY_SCANS = 2;

/**
 * The same again: `FREE_RECIPES`, enforced by `free_recipe_limit()`. The app
 * calls one a "food" on screen and a recipe everywhere in its code, which is
 * why this constant and that column disagree.
 */
const FREE_RECIPES = 3;

type Cell = { kind: "yes" } | { kind: "no" } | { kind: "text"; text: string };

const YES = { kind: "yes" } as const;
const NO = { kind: "no" } as const;
const text = (value: string): Cell => ({ kind: "text", text: value });

/**
 * What each tier gets, row by row — `PLAN_FEATURES` from the app's
 * `paywall/PlanTable.tsx`, in the same order and the same words, so the two
 * have to be changed together.
 *
 * Most of the free column is a tick, and that is the argument: the table says
 * "you already have a working diary, here is what it does not do yet".
 *
 * Ordered by use rather than by what is gated — the ways a meal gets in, then
 * what the app does with it, then what it does over time. Sorting the dashes
 * to the top would read as a list of complaints.
 */
const ROWS: { free: Cell; label: string; pro: Cell }[] = [
  // Text on both sides: two a day against unlimited is the whole offer, and a
  // tick in both columns would hide it.
  {
    free: text(`${FREE_DAILY_SCANS}/day`),
    label: "Snap a plate",
    pro: text("Unlimited"),
  },
  { free: NO, label: "Say what you ate, in words", pro: YES },
  { free: YES, label: "Scan a packet", pro: YES },
  { free: YES, label: "Search the food database", pro: YES },
  { free: NO, label: "Fix a meal by describing it", pro: YES },
  {
    free: text(`${FREE_RECIPES} foods`),
    label: "Save what you cook",
    pro: text("Unlimited"),
  },
  { free: NO, label: "Fill a food in from a photo", pro: YES },
  { free: YES, label: "A calorie budget that fits you", pro: YES },
  { free: YES, label: "Apple Health and Health Connect", pro: YES },
  { free: YES, label: "Meal reminders", pro: YES },
  { free: text("7 days"), label: "Trends", pro: text("Up to a year") },
  {
    free: text("Latest week"),
    label: "Weekly and monthly reviews",
    pro: text("Unlimited"),
  },
  { free: text("30 days"), label: "Your meal photos", pro: text("Unlimited") },
];

/**
 * Free against Pro, in a table of its own rather than as a list inside each
 * price card: a card's job is to say what a plan costs, and only a two-column
 * table can say "you already have this" about a row.
 */
export function PlanComparison() {
  return (
    <section className="scroll-mt-20 pt-14 md:pt-20" id="free-vs-pro">
      <div className="wrap grid gap-x-14 gap-y-4 lg:grid-cols-2">
        <h3 className="text-[clamp(28px,2.8vw,40px)] tracking-[-0.025em] lg:sticky lg:top-28 lg:self-start" id="comparison">
          Free vs Pro
        </h3>
        <table aria-labelledby="comparison" className="w-full table-fixed border-collapse">
          <thead>
            <tr className="border-b-2 border-fore text-left">
              <td className="w-1/2" />
              <th className="py-2 font-[620]" scope="col">
                Free
              </th>
              <th className="py-2 font-[620]" scope="col">
                Pro
              </th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr className="border-b border-rule" key={row.label}>
                <th className="py-3 pr-4 text-left leading-snug font-[560]" scope="row">
                  {row.label}
                </th>
                <Value cell={row.free} />
                <Value cell={row.pro} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/**
 * One value: a tick, a dash, or a few words.
 *
 * A dash rather than a cross for "not included" — a cross is a mark against
 * the thing beside it, and the free column is what somebody already has, not a
 * list of failings.
 */
function Value({ cell }: { cell: Cell }) {
  if (cell.kind === "yes") {
    return (
      <td className="py-3 text-accent">
        <svg
          aria-label="Included"
          className="h-5 w-5"
          fill="none"
          role="img"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="3"
          viewBox="0 0 24 24"
        >
          <path d="m4 12.5 5.5 5.5L20 6.5" />
        </svg>
      </td>
    );
  }

  if (cell.kind === "no") {
    return (
      <td className="py-3 text-soft">
        {/* An en dash, not an em: the mark for an empty cell, not a pause. */}
        <span aria-hidden>–</span>
        <span className="sr-only">Not included</span>
      </td>
    );
  }

  return <td className="py-3 leading-snug">{cell.text}</td>;
}
