import { printed } from "@/lib/dish";

/**
 * A calorie count set large. When it changes, the digits that are different
 * come up into place and the ones that are the same stay where they are.
 */
export function Figure({
  moving,
  value,
}: {
  /** Once somebody has changed it. The number a page arrives with is still. */
  moving?: boolean;
  value: number;
}) {
  const text = printed(value);

  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden className="whitespace-nowrap">
        {Array.from(text, (character, index) => (
          <span
            className={`inline-block ${moving ? "tick" : ""}`}
            // Counted from the right, so 95 to 105 keeps its last digit.
            key={`${text.length - index}${character}`}
            style={{ animationDelay: `${index * 35}ms` }}
          >
            {character}
          </span>
        ))}
      </span>
    </>
  );
}

/** How many ems wide a printed number is, near enough to size it to a box. */
export function emsOf(value: number): number {
  return Array.from(printed(value)).reduce(
    (sum, character) => sum + (character === "," ? 0.24 : 0.52),
    0,
  );
}
