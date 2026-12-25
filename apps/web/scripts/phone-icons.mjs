/**
 * Makes the pictures the phone screens on the home page draw.
 *
 *     node apps/web/scripts/phone-icons.mjs
 *
 * Each is an app icon from `public/icons` or `public/dishes`, no larger than a
 * 3x screen can show it: a full icon is up to 100 KB, and 15 to 26 points of it
 * are drawn. They go in `public/dishes/phone` because `/dishes/*` is served
 * without the Worker and cached for a day. The output is committed. A new icon
 * on a phone is added to the lists here. sharp is the App Studio's.
 */

import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

/** The furniture, drawn at 26 points at most. */
export const CONTROLS = [
  "icons/body/dumbbell",
  "icons/body/flame-burn",
  "icons/body/running-shoe",
  "icons/body/trend-down",
  "icons/body/water-drop",
  "icons/system/camera",
  "icons/system/sparkle",
  "icons/system/users-group",
  "icons/ui/calendar-view",
  "icons/ui/chevron-right",
  "icons/ui/home",
  "icons/ui/plus",
  "icons/ui/profile",
  "icons/ui/search",
  "icons/ui/trends",
];

/** The food, drawn at up to 100 points: all of the 256 px there are. */
export const FOOD = [
  "dishes/bak-kut-teh",
  "dishes/char-kuey-teow",
  "dishes/ikan-bakar",
  "dishes/laksa",
  "dishes/mee-goreng",
  "dishes/nasi-kandar",
  "dishes/nasi-lemak",
  "icons/food/chicken-drumstick",
  "icons/food/coconut",
  "icons/food/cooking-pot",
  "icons/food/portion-plate",
  "icons/food/potato",
];

if (import.meta.main) {
  const web = join(import.meta.dirname, "..");
  const sharp = createRequire(join(web, "../app-studio/package.json"))("sharp");
  const out = join(web, "public/dishes/phone");
  mkdirSync(out, { recursive: true });

  for (const [icons, size] of [[CONTROLS, 80], [FOOD, 256]]) {
    for (const icon of icons) {
      await sharp(join(web, "public", `${icon}.png`))
        .resize(size, size)
        .webp({ alphaQuality: 100, effort: 6, quality: 80 })
        .toFile(join(out, `${icon.split("/").at(-1)}.webp`));
    }
  }
}
