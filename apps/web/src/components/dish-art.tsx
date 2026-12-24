import Image from "next/image";

import { plateFor } from "@/lib/plates";

/**
 * The app's own render of a dish, from the same catalogue row as the number
 * beside it. `lib/plates.ts` knows which have a large copy. One without is drawn
 * at half the size of its box rather than blurred up to fill it.
 */
export function DishArt({
  className = "",
  food,
  priority,
  stand,
  thumb,
}: {
  /** The box it stands in. The picture is fitted inside. */
  className?: string;
  food: Parameters<typeof plateFor>[0];
  priority?: boolean;
  /** On the floor of the box rather than in the middle of it. */
  stand?: boolean;
  /** Always the small file, for somewhere a dish is under 100px. */
  thumb?: boolean;
}) {
  const { large, src } = plateFor(food, thumb);
  const size = large ? 640 : 192;

  return (
    <span className={`grid grid-cols-[100%] grid-rows-[100%] justify-items-center ${stand ? "items-end" : "items-center"} ${className}`}>
      <Image
        alt=""
        className={`dish-art ${stand ? "object-bottom" : ""} ${large || thumb ? "h-full w-full" : "h-1/2 w-1/2"}`}
        draggable={false}
        height={size}
        priority={priority}
        src={src}
        width={size}
      />
    </span>
  );
}
