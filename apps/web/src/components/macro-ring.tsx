import type { macrosOf } from "@/lib/dish";

/** Where the ring runs: just outside the crockery, which stops at 40. */
const RADIUS = 46.5;
/** Between two arcs, in hundredths of the way round. */
const GAP = 1.6;

/**
 * Where a dish's calories come from, drawn round the dish: an arc each for its
 * carbohydrate, protein and fat, from the top. The table beside it has the same
 * three in figures, so a reader who cannot see this loses nothing.
 */
export function MacroRing({ macros }: { macros: ReturnType<typeof macrosOf> }) {
  const total = macros.reduce((sum, macro) => sum + macro.share, 0);
  if (!total) return null;

  const shares = macros.map((macro) => (macro.share / total) * 100);

  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
      fill="none"
      strokeLinecap="round"
      strokeWidth="1"
      viewBox="0 0 100 100"
    >
      {macros.map((macro, index) => {
        const share = shares[index];
        const from = shares.slice(0, index).reduce((sum, one) => sum + one, 0);
        // Under this a gap is all there would be of it.
        if (share <= GAP) return null;

        return (
          <circle
            cx="50"
            cy="50"
            key={macro.key}
            pathLength={100}
            r={RADIUS}
            stroke={`var(--${macro.label.toLowerCase()})`}
            strokeDasharray={`${share - GAP} ${100 - share + GAP}`}
            strokeDashoffset={-(from + GAP / 2)}
          />
        );
      })}
    </svg>
  );
}
