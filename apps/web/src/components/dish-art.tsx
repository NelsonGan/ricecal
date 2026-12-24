import Image from "next/image";

import type { Drawing } from "@/lib/drawings";
import { drawingOf, pictureOf } from "@/lib/plates";

/**
 * A dish, drawn. It is fitted inside the box it is given, and is a drawing at
 * every size, so there is one file whether it fills a panel or a table row.
 */
export function DishArt({
  className = "",
  food,
  priority,
  stand,
}: {
  /** The box it stands in. */
  className?: string;
  /** A row of the catalogue, or one of the drawings by name. */
  food: Drawing | Parameters<typeof drawingOf>[0];
  priority?: boolean;
  /** On the floor of the box rather than in the middle of it. */
  stand?: boolean;
}) {
  return (
    <span className={`block ${className}`}>
      <Image
        alt=""
        className={`dish-art h-full w-full ${stand ? "object-bottom" : ""}`}
        draggable={false}
        height={584}
        priority={priority}
        src={pictureOf(typeof food === "string" ? food : drawingOf(food))}
        width={800}
      />
    </span>
  );
}
