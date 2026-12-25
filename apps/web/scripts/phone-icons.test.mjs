// The phone screens must draw the sized copies in public/dishes/phone. They
// once drew the app's own icons, over a megabyte of them on a country page.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { CONTROLS, FOOD } from "./phone-icons.mjs";

const web = join(import.meta.dirname, "..");
const read = (path) => readFileSync(join(web, path), "utf8");
const folder = join(web, "public/dishes/phone");
const nameOf = (icon) => `${icon.split("/").at(-1)}.webp`;
const made = [...CONTROLS, ...FOOD].map(nameOf).sort();

const SOURCES = [
  "src/components/home/phone.tsx",
  "src/components/home/screens.tsx",
  "src/lib/dish-icons.ts",
  "src/lib/region-preview.ts",
];

test("a phone draws every icon phone-icons.mjs makes, and no other picture", () => {
  const drawn = SOURCES.flatMap((path) =>
    [...read(path).matchAll(/"(\/[^"\s]+\.(?:png|webp|jpe?g|svg|avif))"/g)].map(([, src]) => src),
  );
  assert.deepEqual(
    [...new Set(drawn)].sort(),
    made.map((name) => `/dishes/phone/${name}`),
    "add the icon to scripts/phone-icons.mjs, run it, and draw /dishes/phone/<name>.webp",
  );
  assert.deepEqual(readdirSync(folder).sort(), made);
});

test("each is as wide as it says and small to fetch", () => {
  for (const [icons, size, most] of [[CONTROLS, 80, 5_000], [FOOD, 256, 20_000]]) {
    for (const icon of icons) {
      const file = readFileSync(join(folder, nameOf(icon)));
      // A WebP with transparency opens with a VP8X chunk, its width at byte 24.
      assert.equal(file.toString("latin1", 12, 16), "VP8X", icon);
      assert.equal(file.readUIntLE(24, 3) + 1, size, icon);
      assert.ok(file.length < most, `${icon} is ${file.length} bytes`);
    }
  }
});

test("a control is never drawn larger than 3x its file allows", () => {
  const glyphs = SOURCES.slice(0, 2).flatMap((path) => [
    ...read(path).matchAll(/<Glyph\s+className="h-\[(\d+)px\][^"]*"[^>]*?src="([^"]+)"/g),
  ]);
  assert.ok(glyphs.length > 10);
  const controls = new Set(CONTROLS.map((icon) => `/dishes/phone/${nameOf(icon)}`));
  for (const [, drawn, src] of glyphs) {
    if (controls.has(src)) assert.ok(drawn * 3 <= 80, `${src} at ${drawn}px`);
  }
});
