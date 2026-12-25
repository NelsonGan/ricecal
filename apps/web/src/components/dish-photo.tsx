import type { CSSProperties } from "react";

import type { Picture } from "@/lib/pictures";
import { pictureFor, srcOf } from "@/lib/plates";

/**
 * A dish, from straight above. The frame is square and the crockery fills four
 * fifths of it; the rest is the shadow it throws, so nothing may clip the box.
 */
export function DishPhoto({
  className = "",
  food,
  priority,
  sizes,
  style,
  thumb,
}: {
  className?: string;
  /** A row of the catalogue, or one of the pictures by name. */
  food: Picture | Parameters<typeof pictureFor>[0];
  priority?: boolean;
  /** How wide it is drawn, for the browser to pick a file by. */
  sizes: string;
  /** Custom properties for `className` to use. */
  style?: Record<`--${string}`, number | string>;
  /** In a list, at a size where the smallest file is enough. */
  thumb?: boolean;
}) {
  const picture = typeof food === "string" ? food : pictureFor(food);

  const image = (
    // Not `next/image`: there is no optimizer behind it here, so it would write
    // one `src` and no `srcset`, and a phone would fetch the largest file.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt=""
      className={className}
      decoding="async"
      draggable={false}
      fetchPriority={priority ? "high" : undefined}
      height={800}
      loading={priority ? "eager" : "lazy"}
      sizes={sizes}
      src={srcOf(picture, thumb ? "small" : "medium")}
      // Two of the three files: offered the smallest for a large picture, a
      // browser takes it.
      srcSet={
        thumb
          ? `${srcOf(picture, "small")} 192w, ${srcOf(picture, "medium")} 480w`
          : `${srcOf(picture, "medium")} 480w, ${srcOf(picture, "large")} 800w`
      }
      style={style as CSSProperties}
      width={800}
    />
  );

  /*
   * React preloads every eager picture in a page it is sent, and a page is sent
   * when a link to it is only on the screen. Seven dishes on the home page would
   * fetch seven large pictures nobody asked for. It leaves a `picture` alone.
   */
  return priority ? <picture className="contents">{image}</picture> : image;
}
