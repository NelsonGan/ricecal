/**
 * Every picture of food on the site, and how it is put together.
 *
 * `[hue, draw]`. The hue is the colour the dish gives to whatever it stands on,
 * in OKLCH degrees: usually something on the plate other than its browns, so a
 * page of cooked food is not a page of beige. 25 chilli, 55 broth, 85 egg yolk,
 * 130 leaf, 165 mint, 235 indigo, 350 rose syrup.
 *
 * `node scripts/dishes/draw.mjs` turns them into `public/dishes/drawn`.
 */
import * as k from "./kit.mjs";

const { at, rnd, scatter } = k;

const TEAL = "#2f8f83";
const RED = "#d8542f";
const BLUE = "#2f7fa8";
const GOLD = "#d9a32e";

const SAMBAL = "#b3261b";
const CURRY = "#d98324";
const DARK_MEAT = "#7a3a18";

/* ---- What several dishes share */

/** `[x, y, drawing, turn, size]` */
const on = (...things) =>
  things.map(([x, y, drawing, rotate = 0, scale = 1]) => at(x, y, drawing, { rotate, scale })).join("");
const strew = (count, x, y, rx, ry, draw) => scatter(count, x, y, rx, ry, (px, py) => at(px, py, draw(), { rotate: rnd(-80, 80) }));

const cucumbers = (x, y) => on([x + 6, y - 20, k.cucumber(), 0, 1.2], [x - 8, y + 2, k.cucumber(), 0, 1.2], [x + 16, y + 16, k.cucumber(), 0, 1.2]);
const spring = (x, y, count = 12) => strew(count, x, y, 60, 14, () => k.ring("#5aa843", 6));
const chillies = (x, y, count = 6) => strew(count, x, y, 50, 14, () => k.ring());
const slices = (x, y, count, colour, options, step = 24) =>
  Array.from({ length: count }, (_, i) => at(x + i * step, y + (i % 2) * 3, k.slice(colour, options), { rotate: -68, scale: 1.2 })).join("");
const chunks = (count, x, y, rx, ry, colour, options) => scatter(count, x, y, rx, ry, (px, py) => at(px, py, k.chunk(colour, options), { rotate: rnd(-25, 25) }));

const mound = (options) => k.rice(200, 208, 126, 112, options);
const friedRice = (colour, extras = [], top = "") =>
  k.plate(mound({ colour, count: 330, grains: [k.light(colour, 0.45), k.dark(colour, 0.12), k.light(colour, 0.7), k.dark(colour, 0.2), colour, ...extras] }) + top + cucumbers(76, 196), { band: TEAL });
/** Rice at the back, and whatever is had with it in front. */
const riceWith = (food, { colour, leaf, ...options } = {}) =>
  k.plate((leaf ? k.leafMat() : "") + k.rice(186, 176, 92, 92, { colour, count: 210 }) + food, options);

const friedNoodles = (colour, thick, food, options = {}) =>
  k.plate(k.noodles(200, 172, 142, 68, { colour, thick, count: 42 }) + food, { band: RED, ...options });
const noodleSoup = (soup, colour, food, { thick = 8, ...options } = {}) =>
  k.bowl(k.noodles(200, 132, 116, 33, { colour, thick, count: 28 }) + food, { band: BLUE, soup, ...options });
const curry = (soup, food, options = {}) => k.bowl(food, { band: TEAL, soup, ...options });
const griddle = (count, options, food = "") =>
  k.plate(Array.from({ length: count }, (_, i) => k.flatbread(184 + (i % 2) * 14, 196 - i * 16, 136 - i * 5, 58, options)).join("") + food, { band: TEAL });
const parcels = (colour, r = 48, top = () => "") =>
  k.steamer([[114, 150], [286, 150], [200, 134], [154, 188], [248, 188]].map(([x, y]) => at(x, y, k.parcel(colour, r) + top())).join(""));
const rolls = (colour, options, count = 4) =>
  k.plate(k.leafMat(200, 184, 150, 66) + Array.from({ length: count }, (_, i) => at(176 + (i % 2) * 26, 150 + i * 23, k.roll(colour, { length: 170, r: 21, ...options }), { rotate: -7 })).join(""), { band: RED });
const sweets = (layers, count = 3) =>
  k.plate(k.leafMat(200, 186, 150, 66) + on(...[[126, 160], [268, 158], [190, 192]].slice(0, count).map(([x, y]) => [x, y, k.slab(layers)])), { band: GOLD });
const small = (food, options) => k.plate(food, { band: TEAL, ...options });
const cubes = (count, colour, x, y, rx, ry, size = 20, top) => scatter(count, x, y, rx, ry, (px, py) => at(px, py, k.cube(colour, size, top)));
const spoonable = (soup, food, options) => k.bowl(food, { dots: "#e27a9b", soup, ...options });
const fruitOf = (colour, options) => at(200, 186, k.fruit(colour, options));
const pile = (count, draw, { rx = 104, ry = 40, y = 172 } = {}) => k.plate(scatter(count, 200, y, rx, ry, (px, py) => at(px, py, draw(), { rotate: rnd(-40, 40) })), { band: TEAL });

export const RECIPES = {
  /* ---- Rice */
  "nasi-lemak": [85, () =>
    k.plate(k.leafMat() + cucumbers(84, 172) + k.rice(192, 178, 86, 98, { count: 210 }) + on([296, 156, k.egg(), 8, 1.35], [284, 204, k.sauce(SAMBAL, { rx: 58, ry: 28 })], [138, 206, k.drumstick(), -4, 1.35]) + strew(16, 262, 238, 32, 7, k.peanut), { band: TEAL })],
  "nasi-lemak-rendang": [130, () =>
    k.plate(k.leafMat() + cucumbers(84, 172) + k.rice(192, 178, 86, 98, { count: 210 }) + on([298, 160, k.egg(), 8, 1.35]) + chunks(5, 158, 214, 46, 13, DARK_MEAT) + on([272, 212, k.sauce(SAMBAL, { rx: 48, ry: 23 })]), { band: TEAL })],
  "chicken-rice": [165, () => riceWith(slices(146, 206, 7, "#fbecc9", { edge: "#e8b865" }) + on([72, 186, k.cucumber(), 0, 1.3], [84, 206, k.cucumber(), 0, 1.3], [322, 178, k.dip("#d9412c"), 0, 0.95], [226, 184, k.herb()]), { band: TEAL, colour: "#fbefcb" })],
  "char-siu-rice": [25, () => riceWith(slices(136, 206, 7, "#d5503a", { edge: "#7d1f16" }) + on([312, 168, k.greens(), 0, 1.25], [86, 176, k.egg(), 0, 1.15]), { band: RED })],
  "roast-duck-rice": [55, () => riceWith(slices(140, 206, 7, "#d99f78", { edge: "#8a3413" }) + on([316, 176, k.greens(), 0, 1.25], [80, 186, k.dip("#5a2c14"), 0, 0.85]), { band: RED })],
  "nasi-kandar": [55, () => riceWith(on([190, 122, k.sauce(CURRY, { rx: 62, ry: 26 })], [288, 172, k.fish("#a8622a"), 14, 0.62], [104, 196, k.greens("#5d8f35"), 0, 1.1]) + chunks(4, 204, 214, 54, 11, "#b5611c"), { band: TEAL, colour: "#fdf0cc" })],
  "nasi-campur": [130, () => riceWith(chunks(4, 116, 206, 32, 13, DARK_MEAT) + on([302, 160, k.greens(), 0, 1.3], [286, 206, k.sauce("#d9582a", { rx: 46, ry: 22 })], [204, 218, k.egg(), 0, 1.2]), { leaf: true })],
  "banana-leaf-rice": [130, () => riceWith(on([190, 116, k.sauce("#cf8f1f", { rx: 56, ry: 23 })], [88, 194, k.sauce("#e7c23a", { rx: 38, ry: 21 })], [302, 160, k.sauce("#5f9a3c", { rx: 42, ry: 22 })], [286, 208, k.sauce("#b5411f", { rx: 46, ry: 21 })], [170, 222, k.triangle("#efbf5c", 26), -8, 1.3], [208, 220, k.triangle("#efbf5c", 26), 14, 1.3]), { leaf: true })],
  "nasi-goreng": [85, () => friedRice("#e6a94a", ["#6fa83f", "#e2502c"], on([204, 118, k.friedEgg(), 0, 1.3], [318, 196, k.prawn(), 20, 1.3]))],
  "crab-fried-rice": [130, () => friedRice("#f2d58f", ["#6fa83f", "#ff8f62"], on([210, 116, k.crab(), 0, 0.5], [318, 200, k.lime(), 0, 1.2]))],
  "nasi-briyani": [55, () => k.plate(mound({ colour: "#f1b844", count: 320, grains: ["#f9d777", "#e3932a", "#fff2c9", "#d96c22", "#fffaf0"] }) + on([222, 150, k.drumstick("#a8501c"), -10, 1.6], [128, 196, k.egg(), 0, 1.25], [156, 134, k.herb(), 0, 1.3], [308, 208, k.dip("#fbf3e2"), 0, 0.9]), { band: GOLD })],
  "nasi-kerabu": [235, () => riceWith(on([298, 166, k.fish("#c98b46"), 12, 0.56], [98, 178, k.greens(), 0, 1.1], [120, 214, k.egg(), 0, 1.2], [274, 214, k.sauce(SAMBAL, { rx: 40, ry: 20 })]) + strew(9, 196, 206, 34, 12, k.sprout), { band: BLUE, colour: "#8fb4e6" })],
  "nasi-tomato": [25, () => riceWith(chunks(5, 236, 208, 66, 14, "#b93a1e") + cucumbers(84, 180), { band: RED, colour: "#f3a071" })],
  "nasi-ulam": [130, () => friedRice("#dfe0a0", ["#4d9440", "#6fb04a", "#b7418a"], strew(9, 204, 140, 70, 24, () => k.leaf("#4aa049", 24)) + on([308, 200, k.lime(), 0, 1.3]))],
  "nasi-dagang": [55, () => riceWith(on([274, 200, k.slice("#c58a5c", { edge: "#7a4020", h: 54, w: 96 }), -10], [110, 206, k.egg(), 0, 1.25], [282, 158, k.greens(), 0, 1]), { colour: "#e9c9b0", leaf: true })],
  "rice-plate": [85, () => riceWith(on([204, 206, k.friedEgg(), 0, 1.15], [306, 166, k.greens(), 0, 1.25]) + cucumbers(80, 182), { band: TEAL })],
  "basil-pork-rice": [130, () => riceWith(on([190, 106, k.friedEgg(), 0, 1.2]) + chunks(26, 250, 204, 66, 22, "#8a4a24", { rx: 13, ry: 9 }) + strew(9, 250, 200, 62, 20, () => k.leaf("#3f8f3f", 30)) + chillies(250, 202, 7), { band: RED })],
  "katsu-curry": [55, () => k.plate(k.rice(118, 180, 92, 84, { count: 180 }) + on([258, 192, k.sauce("#a35f1c", { rx: 100, ry: 52 })]) + slices(180, 176, 7, "#fdf0d8", { edge: "#c9822f", h: 30, w: 82 }, 20) + on([318, 206, k.cube("#f08a2c", 13)], [292, 222, k.cube("#f3d06a", 13)]))],
  "beans-rice": [25, () => riceWith(on([264, 196, k.sauce("#8a2f18", { rx: 82, ry: 42 })]) + strew(26, 264, 194, 66, 30, () => k.chunk("#9b3420", { rx: 11, ry: 7, rough: 0.05 })) + on([230, 170, k.herb(), 0, 1.2]), { band: GOLD })],
  "pork-chop-rice": [85, () => riceWith(on([262, 204, k.slice("#c57a3c", { edge: "#7a3a14", h: 62, marks: "#6a3010", w: 128 }), -8], [104, 206, k.friedEgg(), 0, 0.95]) + cucumbers(292, 158), { band: TEAL })],
  "rice": [165, () => k.bowl(k.rice(200, 146, 140, 112, { count: 330 }), { band: TEAL })],
  "congee": [85, () => k.bowl(on([156, 134, k.egg(), 0, 1.15], [250, 140, k.roll("#d9973f", { length: 70, r: 13 }), 14], [292, 126, k.roll("#d9973f", { length: 60, r: 13 }), -22]) + spring(204, 144, 16), { band: BLUE, soup: "#fbf3df" })],
  "beef-bowl": [25, () => k.bowl(k.rice(200, 140, 146, 60, { count: 150 }) + chunks(17, 200, 116, 104, 26, "#8f4c28", { rx: 32, ry: 12, rough: 0.24 }) + on([204, 100, k.egg(), 0, 1.15]) + spring(212, 118, 16), { band: RED })],
  "cutlet-bowl": [85, () => k.bowl(k.rice(200, 140, 146, 50, { count: 90 }) + on([200, 116, k.sauce("#f3c04a", { rx: 122, ry: 36 })]) + slices(134, 108, 6, "#fdf0d8", { edge: "#c9822f", h: 30, w: 70 }, 25) + spring(212, 122, 14), { band: BLUE })],
  "pork-rice-bowl": [55, () => k.bowl(k.rice(200, 142, 146, 66, { count: 170 }) + chunks(36, 188, 106, 88, 22, DARK_MEAT, { rx: 15, ry: 10 }) + on([274, 128, k.egg(), 14, 1.2], [122, 130, k.greens(), 0, 0.85]), { band: RED })],
  "clay-pot-rice": [25, () => k.pot(k.rice(200, 152, 142, 54, { colour: "#f4dfb8", count: 160 }) + slices(118, 128, 4, "#c4382a", { edge: "#7d1f16", h: 22, w: 48 }, 22) + chunks(5, 262, 136, 50, 14, DARK_MEAT) + spring(200, 146, 12))],
  "bibimbap": [130, () => k.pot(k.rice(200, 152, 142, 46, { count: 80 }) + on([100, 138, k.greens(), 0, 1.15], [302, 142, k.greens("#5d8f35"), 180, 1]) + chunks(5, 270, 116, 34, 9, DARK_MEAT, { rx: 20, ry: 11 }) + strew(16, 140, 110, 38, 10, () => k.roll("#f08a2c", { length: 34, r: 3.4 })) + strew(10, 150, 162, 34, 8, k.sprout) + on([238, 164, k.sauce(SAMBAL, { rx: 30, ry: 13 })], [204, 128, k.friedEgg(), 0, 1.1]))],
  "rice-ball": [165, () => small(on([200, 164, k.triangle("#fffdf6", 98)]) + scatter(90, 200, 178, 56, 38, (x, y) => k.oval(x, y, 4.8, 2.2, "#e6dcc6", `transform="rotate(${Math.round(rnd(-60, 60))} ${Math.round(x)} ${Math.round(y)})"`)) + k.shape("M166 172H234V230H166Z", "#26352b") + on([318, 208, k.dip("#5a2c14"), 0, 0.8]))],

  /* ---- Fried and dry noodles */
  "char-kuey-teow": [55, () => friedNoodles("#b06a34", 15, strew(12, 200, 164, 104, 38, k.sprout) + on([126, 168, k.prawn(), -10, 1.4], [232, 138, k.prawn(), 40, 1.4], [276, 196, k.prawn(), 120, 1.4], [182, 206, k.leaf("#4a9440", 46), 10, 1.1], [170, 140, k.leaf("#4a9440", 46), -24, 1.1]) + slices(206, 178, 2, "#c4382a", { edge: "#7d1f16", h: 24, w: 38 }) + chillies(196, 178))],
  "mee-goreng": [25, () => friedNoodles("#e0812c", 8, cubes(5, "#e8b24e", 200, 168, 96, 34, 15) + on([214, 126, k.egg(), 6, 1.3], [304, 200, k.lime(), 0, 1.3], [120, 184, k.greens(), 0, 0.9]) + chillies(196, 176, 9))],
  "bee-hoon": [130, () => friedNoodles("#f0d9a0", 4.6, strew(12, 200, 166, 100, 36, k.sprout) + on([150, 154, k.prawn(), 0, 1.3], [252, 190, k.prawn(), 80, 1.3], [226, 140, k.greens(), 10, 0.9]) + strew(14, 200, 170, 96, 34, () => k.roll("#f08a2c", { length: 26, r: 3 })))],
  "pad-thai": [25, () => friedNoodles("#e2a15a", 9, on([150, 142, k.prawn(), -10, 1.5], [244, 160, k.prawn(), 60, 1.5], [320, 190, k.lime(), 0, 1.4], [88, 190, k.herb(), 0, 1.4]) + strew(14, 206, 186, 80, 22, k.sprout) + strew(20, 206, 172, 92, 30, k.peanut), { band: BLUE })],
  "dry-noodles": [85, () => friedNoodles("#f6dc8e", 7, chunks(16, 206, 144, 56, 18, "#9b4a26", { rx: 13, ry: 9 }) + slices(110, 194, 3, "#d5503a", { edge: "#7d1f16" }) + on([300, 180, k.greens(), 0, 1.15]) + spring(210, 172, 14))],
  "wantan-noodles": [130, () => friedNoodles("#efcf74", 5.4, slices(120, 156, 5, "#d5503a", { edge: "#7d1f16" }) + on([290, 170, k.greens(), 0, 1.3], [166, 212, k.parcel("#fbe9bf", 28)], [232, 214, k.parcel("#fbe9bf", 28)]))],
  "glass-noodles": [130, () => friedNoodles("#a88862", 6, on([118, 170, k.greens(), 0, 1], [282, 176, k.greens("#5d8f35"), 180, 0.9]) + chunks(7, 206, 150, 70, 20, DARK_MEAT, { rx: 24, ry: 11 }) + strew(18, 200, 176, 100, 30, () => k.roll("#f08a2c", { length: 32, r: 3.4 })), { band: BLUE })],
  "cold-noodles": [165, () => friedNoodles("#f3d06a", 7, strew(12, 130, 164, 34, 24, () => k.roll("#7dbb48", { length: 40, r: 3.6 })) + strew(12, 268, 160, 34, 24, () => k.roll("#f8d34c", { length: 40, r: 3.6 })) + slices(178, 206, 3, "#f29a93", { edge: "#e2766e" }) + on([200, 132, k.egg(), 0, 1.25]), { band: BLUE })],
  "spaghetti": [25, () => friedNoodles("#f3d58a", 6, on([200, 142, k.sauce("#b93a1e", { rx: 76, ry: 36 })]) + chunks(9, 200, 138, 50, 18, "#7a3018", { rx: 15, ry: 11 }) + on([214, 124, k.herb(), 0, 1.3]))],
  "rice-rolls": [25, () => small(on([150, 162, k.roll("#fffaf0", { filling: "#fffaf0", length: 190, r: 24 }), -6], [208, 188, k.roll("#fffaf0", { filling: "#fffaf0", length: 190, r: 24 }), -6], [176, 214, k.sauce("#9b3a1c", { rx: 74, ry: 17 })]) + spring(210, 170, 12))],
  "rice-cakes": [25, () => small(on([200, 184, k.sauce("#c9301c", { rx: 142, ry: 62 })]) + scatter(14, 200, 172, 104, 36, (x, y) => at(x, y, k.roll("#ea5a34", { filling: "#f8a27c", length: 82, r: 15 }), { rotate: rnd(-50, 50) })) + spring(200, 168, 18), { band: RED })],

  /* ---- Noodles in soup */
  "laksa": [25, () => noodleSoup("#ee8038", "#fbf1d6", on([122, 114, k.egg(), -10, 1.35], [262, 108, k.prawn(), 10, 1.5], [196, 98, k.herb(), 0, 1.4], [300, 142, k.sauce(SAMBAL, { rx: 28, ry: 12 })]) + cubes(3, "#edb95c", 204, 146, 44, 9, 16))],
  "curry-noodles": [85, () => noodleSoup("#f0a02e", "#f7dc7c", chunks(4, 256, 116, 42, 13, "#c4782c") + cubes(4, "#edb95c", 142, 118, 42, 16, 17) + on([204, 98, k.herb(), 0, 1.4], [216, 146, k.egg(), 0, 1.15]))],
  "pho": [130, () => noodleSoup("#dba55e", "#fffaf0", chunks(8, 162, 116, 62, 16, "#b9705a", { rx: 32, ry: 13, rough: 0.2 }) + on([270, 110, k.herb(), 0, 1.7], [246, 132, k.herb(), 90, 1.4], [306, 134, k.lime(), 0, 1.05]) + spring(204, 142, 16) + chillies(260, 146, 4))],
  "ramen": [55, () => noodleSoup("#e4b06c", "#f7dd8e", slices(112, 116, 3, "#e8b79a", { edge: "#a8562c", h: 38, w: 68 }, 30) + on([238, 114, k.egg(), 6, 1.45]) + k.shape("M282 66L346 80L330 150L272 134Z", "#24332a") + k.shape("M288 72L340 84L334 110L284 96Z", "#3f5548", `opacity=".6"`) + spring(224, 144, 20), { band: RED })],
  "udon": [85, () => noodleSoup("#b9793a", "#fff7e2", on([200, 108, k.friedEgg(), 0, 0.95], [292, 124, k.roll("#d9973f", { length: 84, r: 16 }), -28]) + spring(160, 134, 18), { thick: 13 })],
  "tempura-noodles": [55, () => noodleSoup("#a5652c", "#b08a62", on([160, 104, k.roll("#e2a94c", { length: 130, r: 18 }), -16], [232, 112, k.roll("#e2a94c", { length: 130, r: 18 }), -10]) + spring(204, 146, 18))],
  "prawn-noodles": [25, () => noodleSoup("#c94f24", "#f3cf62", on([140, 108, k.prawn(), 0, 1.6], [234, 104, k.prawn(), 30, 1.6], [300, 128, k.egg(), 0, 1.1], [196, 138, k.greens(), 0, 0.8]) + spring(204, 146, 8))],
  "clear-noodles": [165, () => noodleSoup("#ead39c", "#fffaf0", on([128, 118, k.ball("#e6d3b4", 22)], [174, 104, k.ball("#e6d3b4", 22)], [262, 122, k.greens(), 0, 1.05]) + slices(208, 114, 2, "#f0c9ae", { edge: "#c98a62" }) + spring(204, 146, 18))],
  "beef-noodles": [25, () => noodleSoup("#9b4a1c", "#fbeec9", chunks(6, 160, 114, 56, 14, "#6d3216", { rx: 32, ry: 21 }) + on([272, 114, k.greens(), 0, 1.15]) + spring(206, 144, 16) + chillies(236, 144, 4), { band: RED })],
  "sauce-noodles": [55, () => noodleSoup("#a8671f", "#f3cf62", on([140, 112, k.egg(), 0, 1.3], [298, 134, k.lime(), 0, 1.1]) + cubes(4, "#edb95c", 234, 116, 44, 13, 17) + spring(204, 142, 12) + chillies(204, 140, 5), { thick: 9 })],
  "sichuan-noodles": [25, () => noodleSoup("#c0341a", "#f7e2a4", chunks(24, 196, 112, 68, 18, "#7a3a18", { rx: 14, ry: 9 }) + strew(12, 214, 116, 60, 16, k.peanut) + on([290, 128, k.greens(), 0, 0.85]) + spring(196, 142, 14), { band: RED })],
  "ice-noodles": [235, () => noodleSoup("#cfdfe0", "#a8968a", on([144, 116, k.cucumber(), 0, 1.35], [172, 126, k.cucumber(), 0, 1.35], [248, 112, k.egg(), 0, 1.4]) + slices(284, 134, 2, "#fdf3ee", { edge: "#e9b9b0" }), { colour: "#d9e2e4" })],
  "fish-noodles": [85, () => noodleSoup("#dd9a3c", "#fff7e2", on([138, 112, k.egg(), 0, 1.3], [260, 114, k.herb(), 0, 1.5], [304, 134, k.lime(), 0, 1.05]) + chunks(4, 206, 110, 28, 12, "#e7d3ae", { rx: 22, ry: 14 }) + chillies(204, 144, 7))],

  /* ---- Soups and curries */
  "chicken-soup": [85, () => curry("#e8b64a", chunks(4, 158, 124, 48, 14, "#efd39e") + on([254, 120, k.egg(), 0, 1.3], [216, 138, k.herb(), 0, 1.3], [302, 140, k.lime(), 0, 1]) + strew(9, 200, 146, 80, 14, k.sprout) + spring(204, 146, 12))],
  "herbal-soup": [55, () => k.pot(chunks(5, 184, 134, 80, 14, "#a86a42", { rx: 36, ry: 23 }) + on([292, 138, k.ball("#d08a4c", 18)], [138, 156, k.ball("#7d4a2a", 14)], [234, 116, k.herb(), 0, 1.4]), { soup: "#6a3516" })],
  "bone-soup": [55, () => curry("#b05a22", chunks(3, 200, 132, 74, 10, "#8a4a24", { rx: 42, ry: 26 }) + k.line("M150 122L104 66M252 122L298 62", "#efe2c8", 21) + on([102, 62, k.ball("#f8efdc", 15)], [300, 58, k.ball("#f8efdc", 15)], [208, 104, k.herb(), 0, 1.4]) + spring(204, 146, 12))],
  "tom-yum": [25, () => curry("#e2552a", on([144, 112, k.prawn(), 0, 1.7], [244, 108, k.prawn(), 30, 1.7], [198, 140, k.ball("#f3e6cf", 17)], [280, 138, k.ball("#e23a2a", 16)], [206, 92, k.herb(), 0, 1.4], [116, 142, k.lime(), 0, 1]) + chillies(200, 146, 6), { band: RED })],
  "kimchi-stew": [25, () => k.pot(cubes(4, "#fdf6e3", 208, 132, 74, 14, 22) + chunks(6, 158, 144, 66, 13, "#d9431f", { rx: 29, ry: 14, rough: 0.25 }) + spring(214, 142, 16), { soup: "#c9331a" })],
  "soybean-stew": [85, () => k.pot(cubes(4, "#fdf6e3", 170, 136, 66, 14, 22) + on([270, 128, k.cucumber(), 0, 1.45], [294, 146, k.cucumber(), 0, 1.35]) + chillies(222, 148, 6) + spring(206, 144, 12), { soup: "#b9782c" })],
  "meatball-soup": [85, () => curry("#e0b86a", on([138, 116, k.ball("#a86a42", 28)], [204, 104, k.ball("#a86a42", 28)], [264, 124, k.ball("#a86a42", 26)], [186, 140, k.ball("#b47a50", 24)], [302, 140, k.greens(), 0, 0.75]) + spring(214, 148, 14), { band: BLUE })],
  "mixed-soup": [165, () => curry("#e3cf9c", cubes(3, "#edb95c", 140, 122, 28, 11, 20) + on([204, 108, k.ball("#f3e6cf", 23)], [252, 122, k.ball("#f3e6cf", 23)], [294, 138, k.greens(), 0, 0.85], [196, 142, k.slice("#7dbb48", { h: 28, w: 60 }), 6]) + spring(214, 148, 12), { band: BLUE })],
  "chicken-curry": [55, () => curry(CURRY, chunks(4, 178, 118, 62, 13, "#b5611c", { rx: 40, ry: 26 }) + chunks(2, 272, 130, 24, 11, "#eec35c", { rx: 28, ry: 21 }) + on([208, 90, k.herb(), 0, 1.4]))],
  "butter-chicken": [25, () => curry("#ea7430", chunks(5, 196, 122, 84, 14, "#d55a1e", { rx: 34, ry: 22 }) + k.line("M112 138Q160 160 206 144T300 140", "#fff3dc", 8) + on([206, 100, k.herb(), 0, 1.4]), { band: GOLD })],
  "green-curry": [130, () => curry("#a9c46c", chunks(4, 160, 118, 52, 13, "#eedcb0", { rx: 33, ry: 21 }) + on([260, 116, k.ball("#8fbf5a", 21)], [288, 138, k.ball("#8fbf5a", 18)], [208, 96, k.herb(), 0, 1.5]) + chillies(216, 144, 7))],
  "beef-curry": [55, () => curry("#a8531c", chunks(5, 172, 120, 66, 14, "#6d3216", { rx: 35, ry: 24 }) + chunks(2, 278, 130, 20, 11, "#eec35c", { rx: 28, ry: 21 }) + strew(14, 208, 128, 70, 15, k.peanut) + on([212, 92, k.herb(), 0, 1.2]))],
  "white-curry": [165, () => curry("#f6e6b4", chunks(4, 166, 120, 56, 13, "#c9945a", { rx: 33, ry: 21 }) + on([262, 122, k.greens(), 0, 1.15]) + chillies(206, 144, 8))],
  "lentil-curry": [85, () => curry("#e3a32a", strew(60, 200, 136, 122, 28, () => k.chunk("#eebf55", { rx: 8, ry: 5.4, rough: 0.05 })) + on([204, 112, k.herb(), 0, 1.6], [262, 138, k.chilli(), 0, 0.85]), { band: GOLD })],
  "black-lentils": [25, () => curry("#7a2f16", strew(60, 200, 136, 122, 28, () => k.chunk("#5a2412", { rx: 9, ry: 6, rough: 0.05 })) + k.line("M120 134Q168 158 210 140T292 138", "#fff3dc", 8) + on([206, 112, k.herb(), 0, 1.4]), { band: GOLD })],
  "fish-curry": [25, () => curry("#d4501f", on([192, 112, k.fish("#b0683a"), -4, 0.92], [296, 142, k.ball("#e23a2a", 17)], [206, 84, k.herb(), 0, 1.2]) + strew(5, 140, 146, 50, 8, () => k.slice("#6fa83f", { h: 16, w: 34 })))],
  "minced-tofu": [25, () => curry("#b9301a", cubes(11, "#fdf3dc", 196, 126, 94, 20, 21) + chunks(14, 206, 132, 88, 20, "#7a3a18", { rx: 11, ry: 8 }) + spring(204, 130, 20), { band: RED })],

  /* ---- Meat, fish and eggs */
  "satay": [55, () => small(on([182, 132, k.skewer("#a2541c", { length: 226 }), -6, 1.05], [186, 162, k.skewer("#a2541c", { length: 226 }), -4, 1.05], [188, 194, k.skewer("#a2541c", { length: 226 }), -2, 1.05], [316, 220, k.dip("#b4702c"), 0, 1.05]) + cucumbers(100, 222))],
  "pork-skewers": [25, () => small(k.leafMat() + on([188, 136, k.skewer("#b04a1e", { length: 230 }), -6, 1.1], [190, 172, k.skewer("#b04a1e", { length: 230 }), -4, 1.1], [194, 208, k.skewer("#b04a1e", { length: 230 }), -2, 1.1]))],
  "minced-skewers": [130, () => small(k.leafMat() + on([188, 142, k.roll("#9b5326", { filling: "#7a3a18", length: 200, r: 23 }), -6], [198, 194, k.roll("#9b5326", { filling: "#7a3a18", length: 200, r: 23 }), -4], [320, 196, k.lime(), 0, 1.2], [104, 212, k.ring("#b7418a", 18)], [130, 224, k.ring("#b7418a", 16)]))],
  "fried-chicken": [85, () => small(on([136, 146, k.drumstick("#cf8128"), 4, 1.7], [264, 150, k.drumstick("#c4741f"), -14, 1.7], [196, 200, k.drumstick("#cf8128"), 6, 1.8], [322, 212, k.lime(), 0, 1.2]), { band: RED })],
  "grilled-chicken": [55, () => small(k.leafMat() + on([148, 164, k.drumstick("#a8501c"), 4, 1.9], [252, 184, k.drumstick("#994414"), -10, 1.9]) + cucumbers(312, 176) + chillies(120, 216, 4), { band: TEAL })],
  "red-chicken": [25, () => small(on([200, 188, k.sauce("#c0341a", { rx: 138, ry: 58 })]) + chunks(8, 200, 164, 88, 32, "#c9401f", { rx: 38, ry: 27 }) + on([206, 118, k.herb(), 0, 1.5]) + spring(200, 180, 12), { band: RED })],
  "smashed-chicken": [25, () => small(k.leafMat() + on([158, 166, k.drumstick("#b8651f"), 4, 2.1], [276, 184, k.sauce(SAMBAL, { rx: 58, ry: 29 })], [298, 140, k.greens(), 0, 1.05]) + cucumbers(100, 212))],
  "nuggets": [85, () => small(chunks(13, 190, 166, 92, 34, "#dc9a3c", { crust: "#c47a22", rx: 34, ry: 22 }) + on([318, 208, k.dip("#c9331a"), 0, 0.95]) + strew(7, 196, 158, 80, 26, () => k.leaf("#3f8f3f", 24)))],
  "rendang": [130, () => small(k.leafMat() + chunks(9, 200, 174, 88, 34, "#6a3216", { crust: "#8f5426", rx: 36, ry: 25 }) + on([200, 116, k.herb(), 0, 1.5]) + strew(8, 200, 178, 90, 30, () => k.leaf("#3f7a35", 22)))],
  "pork-belly": [350, () => small(slices(116, 172, 8, "#f1b7a0", { edge: "#a24a26", h: 34, marks: "#fdeee2", w: 90 }) + on([316, 208, k.dip("#5a2c14"), 0, 0.9], [96, 220, k.herb(), 0, 1.5]))],
  "braised-pork": [55, () => small(on([200, 192, k.sauce("#7a3212", { rx: 134, ry: 54 })], [186, 156, k.chunk("#9b4418", { rx: 86, ry: 54, rough: 0.07 })], [300, 184, k.greens(), 0, 1.3]) + spring(190, 150, 14), { band: RED })],
  "roast-pork": [25, () => small(slices(108, 170, 9, "#d5503a", { edge: "#7d1f16", h: 32, w: 86 }, 23) + on([318, 206, k.dip("#7a3212"), 0, 0.9], [92, 218, k.herb(), 0, 1.4]), { band: RED })],
  "roast-duck": [55, () => small(slices(106, 168, 9, "#dba57e", { edge: "#8a3413", h: 34, w: 88 }, 23) + on([318, 208, k.dip("#b04a1e"), 0, 0.9]) + cucumbers(92, 212), { band: GOLD })],
  "stir-fried-pork": [25, () => small(on([200, 188, k.sauce("#a8321a", { rx: 132, ry: 54 })]) + chunks(22, 200, 168, 100, 34, "#b0522a", { rx: 30, ry: 12, rough: 0.22 }) + strew(9, 200, 166, 92, 32, () => k.leaf("#5aa843", 34)) + strew(7, 200, 166, 90, 32, () => k.chilli("#e3342b")), { band: RED })],
  "kung-pao": [25, () => small(on([200, 188, k.sauce("#a8401a", { rx: 132, ry: 54 })]) + chunks(17, 200, 166, 96, 34, "#b8621f", { rx: 23, ry: 17 }) + strew(22, 200, 168, 92, 32, k.peanut) + strew(6, 200, 162, 88, 28, () => k.chilli("#c9271d")) + spring(200, 170, 16), { band: RED })],
  "chilli-chicken": [25, () => small(chunks(17, 200, 168, 96, 34, "#c9782a", { crust: "#a8501c", rx: 23, ry: 17 }) + strew(13, 200, 162, 108, 38, () => k.chilli("#c9271d")), { band: RED })],
  "sizzling-pork": [55, () => k.pot(chunks(26, 200, 138, 112, 24, "#a8602c", { rx: 18, ry: 12 }) + on([204, 122, k.friedEgg(), 0, 1.05], [314, 144, k.lime(), 0, 0.95]) + chillies(180, 148, 9))],
  "meatballs": [55, () => pile(12, () => k.ball("#9b5a30", 31))],
  "patties": [55, () => small(on([138, 158, k.chunk("#8f4c22", { crust: "#6d3216", rx: 66, ry: 36, rough: 0.07 })], [256, 182, k.chunk("#8f4c22", { crust: "#6d3216", rx: 68, ry: 38, rough: 0.07 })], [118, 214, k.ring("#b7418a", 20)], [150, 226, k.ring("#b7418a", 17)], [308, 136, k.lime(), 0, 1.2]))],
  "sausages": [25, () => small(on([192, 148, k.roll("#b8452a", { filling: "#e08a6a", length: 210, r: 23 }), -8], [208, 194, k.roll("#b8452a", { filling: "#e08a6a", length: 210, r: 23 }), -5]))],
  "steak": [25, () => small(on([188, 174, k.chunk("#8a3a20", { rx: 112, ry: 52, rough: 0.1 })], [308, 152, k.greens(), 0, 1.2]) + k.line("M118 154L150 196M160 140L200 204M210 138L250 196", "#4a1c0c", 7, `opacity=".6"`))],
  "grilled-fish": [130, () => small(k.leafMat() + on([198, 162, k.fish("#a8622a"), 0, 1.16], [308, 216, k.lime(), 0, 1.3], [186, 210, k.sauce(SAMBAL, { rx: 70, ry: 19 })], [134, 130, k.herb(), 0, 1.3]))],
  "fish": [235, () => small(on([196, 170, k.fish("#7ea3b4"), 0, 1.18], [312, 218, k.lime(), 0, 1.3], [92, 218, k.herb(), 0, 1.4]), { band: BLUE })],
  "fish-fillet": [55, () => small(on([192, 170, k.slice("#f59a6c", { edge: "#d9683c", h: 84, marks: "#ffd9c2", w: 218 }), -6], [312, 206, k.lime(), 0, 1.4], [116, 220, k.herb(), 0, 1.4]), { band: BLUE })],
  "fish-cakes": [85, () => small(k.leafMat() + on([132, 158, k.chunk("#cf8c3a", { crust: "#b06a22", rx: 56, ry: 32, rough: 0.06 })], [256, 154, k.chunk("#cf8c3a", { crust: "#b06a22", rx: 56, ry: 32, rough: 0.06 })], [196, 200, k.chunk("#cf8c3a", { crust: "#b06a22", rx: 60, ry: 34, rough: 0.06 })], [312, 206, k.dip("#d9412c"), 0, 0.85]))],
  "chilli-prawns": [25, () => small(on([200, 190, k.sauce("#b8281a", { rx: 138, ry: 56 })], [116, 158, k.prawn(), -10, 1.8], [204, 136, k.prawn(), 20, 1.8], [288, 164, k.prawn(), 50, 1.8], [164, 204, k.prawn(), 0, 1.8], [248, 208, k.prawn(), 80, 1.7]) + spring(200, 176, 10), { band: RED })],
  "prawns": [25, () => small(on([122, 158, k.prawn(), -10, 1.9], [212, 136, k.prawn(), 20, 1.9], [292, 170, k.prawn(), 50, 1.9], [180, 204, k.prawn(), 0, 2], [86, 210, k.lime(), 0, 1.2]))],
  "chilli-crab": [25, () => small(on([200, 196, k.sauce("#cf3a1a", { rx: 146, ry: 58 })], [200, 158, k.crab(), 0, 1.12]) + strew(16, 200, 206, 124, 24, () => k.ring("#5aa843", 7)), { band: BLUE })],
  "shellfish": [235, () => pile(13, () => k.chunk("#6f7f8c", { rx: 34, ry: 22, rough: 0.05 }) + k.oval(3, 1, 18, 9, "#f6c98a"))],
  "half-boiled-eggs": [85, () => k.bowl(k.oval(200, 134, 146, 41, "#fffaf0", `opacity=".9"`) + on([146, 130, k.oval(0, 0, 40, 23, "#fb9a1c") + k.oval(-12, -9, 13, 5, "#ffe9a8")], [252, 134, k.oval(0, 0, 40, 23, "#fb9a1c") + k.oval(-12, -9, 13, 5, "#ffe9a8")]) + strew(16, 200, 142, 110, 24, () => k.oval(0, 0, 2.6, 2, "#4a2412")), { band: "#3b8a55", soup: "#f7ecd2" })],
  "fried-egg": [85, () => small(on([200, 178, k.friedEgg(), 0, 2.15]))],
  "boiled-egg": [85, () => small(on([140, 176, k.egg(), -8, 2.1], [264, 182, k.egg(), 10, 2.1]))],
  "omelette": [85, () => small(on([200, 178, k.chunk("#f5c03a", { rx: 136, ry: 54, rough: 0.05 })]) + scatter(14, 200, 176, 104, 34, (x, y) => at(x, y, k.chunk("#c9822a", { rx: 11, ry: 5 }))) + spring(200, 172, 22) + on([312, 214, k.dip("#c9331a"), 0, 0.85]))],

  /* ---- Greens, tofu and salads */
  "greens": [130, () => small(on([136, 150, k.greens(), -8, 1.9], [252, 156, k.greens("#4d9440"), 6, 1.9], [182, 196, k.greens("#368238"), -2, 2.1]) + chillies(200, 180, 9) + strew(8, 200, 180, 80, 24, () => k.oval(0, 0, 5, 3.4, "#fbeecb")))],
  "tofu": [165, () => small(cubes(6, "#fdf6e3", 200, 170, 84, 28, 34) + spring(200, 150, 14))],
  "fried-tofu": [85, () => small(cubes(9, "#d99a3c", 190, 166, 88, 30, 28, "#efbf68") + on([316, 208, k.dip("#b8401c"), 0, 0.95], [88, 216, k.herb(), 0, 1.4]))],
  "peanut-salad": [130, () => small(on([112, 162, k.greens(), 0, 1.4], [284, 160, k.greens("#5d8f35"), 180, 1.3], [142, 206, k.egg(), 0, 1.35]) + cubes(5, "#d99a3c", 212, 158, 50, 20, 23, "#efbf68") + on([214, 184, k.sauce("#b4702c", { rx: 82, ry: 30 })]) + strew(20, 216, 178, 66, 20, k.peanut))],
  "papaya-salad": [130, () => small(k.noodles(200, 176, 128, 58, { colour: "#e6e8a0", count: 46, thick: 6 }) + on([126, 164, k.ball("#e23a2a", 20)], [262, 144, k.ball("#e23a2a", 20)], [312, 204, k.lime(), 0, 1.3], [204, 128, k.herb(), 0, 1.5]) + strew(7, 200, 170, 90, 30, () => k.chilli()) + strew(18, 206, 184, 86, 26, k.peanut))],
  "herb-salad": [165, () => small(strew(18, 200, 172, 110, 42, () => k.leaf("#4aa049", 48)) + strew(18, 200, 168, 100, 36, k.sprout) + strew(8, 200, 168, 94, 34, () => k.ring("#b7418a", 14)) + chillies(200, 166, 10))],
  "fruit-salad": [350, () => small(on([200, 190, k.sauce("#6d2f12", { rx: 132, ry: 52 })]) + chunks(5, 142, 160, 52, 22, "#f3c93e", { rx: 26, ry: 18 }) + chunks(5, 250, 164, 52, 22, "#8cc05a", { rx: 26, ry: 18 }) + cubes(4, "#d99a3c", 198, 184, 80, 20, 18) + strew(26, 200, 170, 104, 34, k.peanut))],
  "sauce": [25, () => k.bowl(on([200, 130, k.sauce(SAMBAL, { rx: 132, ry: 36 })], [232, 108, k.chilli(), -14, 1.5]), { band: RED })],
  "coconut-relish": [25, () => k.bowl(k.rice(200, 140, 132, 66, { colour: "#f49a62", count: 240, grains: ["#fbd0ae", "#e2602c", "#fff3e2", "#c9401f"] }) + on([242, 96, k.leaf("#3f7a35", 34), -20], [160, 100, k.chilli(), -14, 1.05]), { band: GOLD })],

  /* ---- Breads, pancakes and rolls */
  "roti-canai": [85, () => griddle(2, {}, on([306, 206, k.dip("#d98a24"), 0, 1.25]))],
  "chapati": [55, () => griddle(4, { colour: "#e3b878" })],
  "naan": [85, () => griddle(2, { colour: "#f3d195", spots: "#a8622a" }, strew(12, 200, 176, 90, 30, () => k.leaf("#4aa049", 15)))],
  "puri-set": [85, () => small(on([122, 154, k.ball("#e2a94c", 58)], [208, 142, k.ball("#e8b458", 54)], [292, 170, k.dip("#c9782a"), 0, 1.15], [212, 212, k.dip("#7a3a18"), 0, 1.15]))],
  "dosa": [85, () => small(on([188, 168, k.roll("#dca049", { filling: "#f3cf62", length: 312, r: 37 }), -8], [306, 216, k.dip("#f7f1df"), 0, 0.95], [218, 230, k.dip("#d98a24"), 0, 0.95]), { band: GOLD })],
  "lace-pancake": [85, () => small(on([190, 170, k.roll("#f3cc4c", { filling: "#fbe38a", length: 190, r: 27 }), -6], [208, 204, k.roll("#f3cc4c", { filling: "#fbe38a", length: 190, r: 27 }), -4]) + k.noodles(196, 184, 100, 40, { colour: "#f7d867", count: 24, thick: 4 }) + on([314, 206, k.dip("#d98a24"), 0, 0.95]))],
  "stuffed-pancake": [55, () => small(on([136, 164, k.slab(["#c98a3a", "#8f5426", "#f3cf62", "#dca049"], { h: 50, w: 124 })], [252, 172, k.slab(["#c98a3a", "#8f5426", "#f3cf62", "#dca049"], { h: 50, w: 124 })], [316, 222, k.dip("#d98a24"), 0, 0.8]) + cucumbers(92, 218))],
  "folded-pancake": [130, () => small(k.shape("M58 196C62 98 338 98 342 196Q200 232 58 196Z", "#c9861f") + k.shape("M58 186C62 88 338 88 342 186Q200 222 58 186Z", "#f0b93a") + strew(14, 200, 194, 122, 13, k.sprout) + on([146, 202, k.prawn(), 0, 1.1], [248, 204, k.prawn(), 30, 1.1], [92, 216, k.herb(), 0, 1.3], [308, 214, k.herb(), 0, 1.3]) + scatter(15, 200, 150, 96, 28, (x, y) => at(x, y, k.chunk("#c4781f", { rx: 9, ry: 5 }))))],
  "peanut-pancake": [85, () => small(on([134, 170, k.shape("M-82 26C-78 -58 78 -58 82 26Z", "#c98a3a") + k.shape("M-82 16C-78 -64 78 -64 82 16Z", k.across([0, "#f8d078"], [0.5, "#e8b04a"], [1, "#bd7a2a"])) + scatter(9, 0, -14, 46, 18, (px, py) => k.oval(px, py, rnd(2, 6), rnd(1.4, 3), "#c98a34", `opacity=".6"`))], [264, 182, k.shape("M-82 26C-78 -58 78 -58 82 26Z", "#c98a3a") + k.shape("M-82 16C-78 -64 78 -64 82 16Z", k.across([0, "#f8d078"], [0.5, "#e8b04a"], [1, "#bd7a2a"])) + scatter(9, 0, -14, 46, 18, (px, py) => k.oval(px, py, rnd(2, 6), rnd(1.4, 3), "#c98a34", `opacity=".6"`))]) + strew(18, 134, 194, 64, 7, k.peanut) + strew(18, 264, 206, 64, 7, k.peanut))],
  "pancakes": [85, () => griddle(5, { colour: "#e8b05a", spots: "#c07a2c" }, on([200, 126, k.slab(["#fbe38a", "#fff0a8"], { h: 18, w: 36 })]))],
  "topped-pancake": [55, () => small(k.flatbread(200, 184, 140, 62, { colour: "#d9a04c" }) + k.line("M92 168Q110 206 140 164T196 164T252 164T312 176", "#6d2f12", 9) + k.line("M98 190Q118 220 148 186T206 188T262 186T306 196", "#fffaf0", 6) + strew(18, 200, 172, 100, 34, () => k.leaf("#4d8f45", 14)) + strew(12, 200, 168, 90, 30, () => k.chunk("#edc0a0", { rx: 15, ry: 6, rough: 0.25 })))],
  "hopper": [55, () => k.bowl(k.oval(200, 126, 162, 54, "#c9862f") + k.oval(200, 130, 150, 47, "#f8e4b4") + k.oval(200, 140, 112, 32, "#fff8e8"), { colour: "#d99a45" })],
  "egg-hopper": [85, () => k.bowl(k.oval(200, 126, 162, 54, "#c9862f") + k.oval(200, 130, 150, 47, "#f8e4b4") + on([200, 134, k.friedEgg(), 0, 1.25]), { colour: "#d99a45" })],
  "toast": [85, () => small(on([132, 160, k.toast("#6fa83f")], [258, 176, k.toast("#6fa83f")]), { band: "#3b8a55" })],
  "french-toast": [55, () => small(on([188, 172, k.slab(["#c98438", "#e8b04a", "#e0a03c"], { h: 78, w: 170 })], [196, 118, k.slab(["#fbe38a", "#fff0a8"], { h: 20, w: 40 })]) + k.line("M126 134Q136 172 132 194M240 150V196", "#b8601a", 9))],
  "bread": [55, () => small(on([148, 164, k.slab(["#b8702a", "#f6dcae", "#f6dcae"], { h: 88, w: 128 })], [262, 178, k.slab(["#b8702a", "#f6dcae", "#f6dcae"], { h: 88, w: 128 })]))],
  "filled-baguette": [130, () => at(200, 196, k.loaf("#d08c3e", strew(16, 0, -2, 140, 9, () => k.leaf("#5aa843", 28)) + strew(9, 0, 6, 130, 8, () => k.slice("#e79a84", { edge: "#c9634a", h: 18, w: 46 })) + strew(14, 0, 8, 136, 9, () => k.roll("#f08a2c", { length: 38, r: 4 })) + strew(5, 0, 2, 124, 7, () => k.chilli())), { scale: 1.08 })],
  "baguette": [55, () => at(200, 200, k.loaf(), { scale: 1.08 })],
  "bun": [55, () => at(200, 206, k.bun("#d9964a", { r: 122 }))],
  "pineapple-bun": [85, () => at(200, 206, k.bun("#e0a03a", { r: 122 }) + [-54, -18, 18, 54].map((x) => k.line(`M${x - 20} ${-56 + Math.abs(x) * 0.42}L${x + 34} ${-6 + Math.abs(x) * 0.1}M${x + 20} ${-56 + Math.abs(x) * 0.42}L${x - 34} ${-6 + Math.abs(x) * 0.1}`, "#b8701f", 4)).join(""))],
  "burger": [130, () => at(200, 190, k.bun("#d08c3e", { filling: at(0, 48, k.chunk("#7a3a18", { rx: 104, ry: 21, rough: 0.04 })) + k.shape("M-100 32L100 32L58 56L24 34L-24 60Z", "#f8b92e") + at(0, 24, k.frill(210)), r: 112, seeds: "#fff3d2" }))],
  "bean-bun-set": [25, () => small(on([128, 152, k.bun("#d9964a", { r: 58 })], [212, 134, k.bun("#d9964a", { r: 54 })], [252, 204, k.dip("#c9431c"), 0, 1.6]))],
  "folded-bun": [130, () => at(200, 186, k.oval(8, 76, 124, 17, "#3a1206", `opacity=".2"`) + k.shape("M-128 6C-128 84 128 84 128 6Z", "#e9dcc4") + slices(-74, -16, 6, "#b8602c", { edge: "#7a3212", h: 34, w: 84 }, 30) + strew(12, 0, -28, 92, 9, () => k.leaf("#4aa049", 30)) + strew(20, 0, -20, 90, 9, k.peanut) + k.shape("M-128 0C-134 -34 -70 -8 0 -8S134 -34 128 0C124 66 -124 66 -128 0Z", "#fffaf0"))],
  "steamed-buns": [350, () => parcels("#fffaf0", 54)],
  "soup-dumplings": [55, () => parcels("#fdf0d6", 50)],
  "siu-mai": [85, () => parcels("#f3cf62", 44, () => at(0, -31, k.chunk("#e79a6c", { rx: 25, ry: 12 }) + k.oval(0, -4, 7, 5, "#f0622c")))],
  "dumplings": [165, () => small([[118, 156], [212, 138], [296, 168], [156, 204], [250, 208]].map(([x, y]) => at(x, y, k.parcel("#f7e3b8", 48))).join("") + on([82, 216, k.dip("#5a2c14"), 0, 0.75]))],
  "rice-cakes-white": [165, () => small([[122, 160], [214, 144], [300, 172], [172, 204]].map(([x, y]) => at(x, y, k.oval(3, 10, 54, 28, "#3a1206", `opacity=".2"`) + k.oval(0, 6, 54, 28, "#e6dcc8") + k.oval(0, 0, 54, 27, "#fffdf6"))).join("") + scatter(46, 200, 172, 108, 36, (x, y) => k.oval(x, y, 2.4, 1.8, "#d9582a")))],
  "fried-rolls": [85, () => rolls("#cf8a35")],
  "fresh-rolls": [165, () => rolls("#fbf0d9", { filling: "#8cc05a" })],
  "samosas": [55, () => small(on([128, 154, k.triangle("#d98f37", 66)], [262, 156, k.triangle("#d08530", 66)], [192, 196, k.triangle("#dd9a42", 68)], [316, 222, k.dip("#4d9440"), 0, 0.85]))],
  "samosa-salad": [130, () => small(on([148, 148, k.triangle("#d98f37", 64)], [250, 150, k.triangle("#d08530", 64)], [198, 192, k.sauce("#fbf3e2", { rx: 100, ry: 32 })], [160, 200, k.sauce("#4d9440", { rx: 38, ry: 14 })], [244, 200, k.sauce("#9b3418", { rx: 40, ry: 14 })], [204, 170, k.herb(), 0, 1.5]) + strew(16, 200, 194, 92, 22, k.peanut))],
  "curry-puffs": [85, () => small([[136, 160], [264, 156], [200, 202]].map(([x, y]) => at(x, y, k.shape("M-66 24C-62 -46 62 -46 66 24Q0 42 -66 24Z", "#b8661f") + k.shape("M-66 16C-62 -52 62 -52 66 16Q0 34 -66 16Z", k.across([0, "#f5c877"], [0.5, "#e0a045"], [1, "#b8702a"])) + scatter(8, 0, -8, 38, 16, (px, py) => k.oval(px, py, rnd(2, 5), rnd(1.4, 3), "#c47f2c", `opacity=".6"`)) + k.line("M-62 16q8 11 16 2q8 12 16 3q8 11 16 3q8 11 16 2q8 10 16 0q8 9 16 -3q8 6 14 -7", "#f6cf84", 6))).join(""))],
  "leaf-parcel": [130, () => small(on([194, 156, k.roll("#7d9a45", { filling: "#e2823c", length: 214, r: 27 }), -8], [208, 206, k.roll("#728f3e", { filling: "#e2823c", length: 214, r: 27 }), -5]))],
  "leaf-pyramid": [130, () => small(on([140, 176, k.wrapped(), 0, 0.92], [266, 186, k.wrapped("#93a350"), 0, 0.92]))],
  "rice-cubes": [165, () => small(k.leafMat() + cubes(7, "#f3f0d6", 200, 170, 84, 28, 33) + on([314, 212, k.dip("#b4702c"), 0, 0.9]))],
  "crackers": [55, () => pile(17, () => k.chunk("#e3b06c", { rx: 42, ry: 21, rough: 0.2 }))],
  "sushi": [25, () => small(on([132, 164, k.nigiri(), -4, 1.2], [262, 176, k.nigiri(), -4, 1.2], [92, 222, k.sauce("#8cc05a", { rx: 20, ry: 11 })], [320, 224, k.dip("#5a2c14"), 0, 0.75]), { band: BLUE })],
  "seaweed-roll": [130, () => small([[104, 164], [166, 148], [230, 148], [294, 164], [148, 204], [214, 208]].map(([x, y]) => at(x, y, k.maki(), { scale: 1.08 })).join(""), { band: BLUE })],
  "wrap": [130, () => small(on([192, 160, k.roll("#efd09a", { filling: "#7dbb48", length: 218, r: 31 }), -12], [214, 206, k.roll("#efd09a", { filling: "#7dbb48", length: 218, r: 31 }), -8]))],
  "pizza": [25, () => small(at(200, 176, k.shape("M-118 -44C-60 -76 60 -76 118 -44L4 76Z", "#c9862f") + k.shape("M-104 -40C-54 -64 54 -64 104 -40L4 66Z", "#f8c84c") + on([-46, -28, k.oval(0, 0, 19, 12, "#c9341f")], [36, -32, k.oval(0, 0, 19, 12, "#c9341f")], [-2, 6, k.oval(0, 0, 18, 12, "#c9341f")], [10, -44, k.herb(), 0, 0.9])))],

  /* ---- Sweet */
  "layer-cake": [350, () => sweets(["#ef7f9c", "#fff3e2", "#ef7f9c", "#fff3e2", "#7dbb6a", "#fff3e2", "#e05a7e"])],
  "striped-cake": [85, () => sweets(["#8f4c22", "#f3cf62", "#8f4c22", "#f3cf62", "#8f4c22", "#f3cf62"])],
  "green-cake": [165, () => sweets(["#fffaf0", "#fffaf0", "#5fae5a"])],
  "cake": [350, () => sweets(["#e8b878", "#fff6e6", "#e8b878", "#fff6e6"], 2)],
  "coconut-balls": [165, () => small(k.leafMat() + [[122, 168], [196, 144], [276, 164], [164, 204], [240, 208]].map(([x, y]) => at(x, y, k.ball("#62ad55", 37) + scatter(22, 0, 0, 30, 28, (px, py) => k.line(`M${Math.round(px)} ${Math.round(py)}l${Math.round(rnd(-6, 6))} ${Math.round(rnd(-4, 4))}`, "#fffdf6", 2.6)))).join(""))],
  "fried-bananas": [85, () => small(on([136, 154, k.roll("#dc9a35", { filling: "#f8dc8a", length: 144, r: 25 }), -28], [226, 160, k.roll("#d58f2c", { filling: "#f8dc8a", length: 150, r: 25 }), -22], [246, 206, k.roll("#dc9a35", { filling: "#f8dc8a", length: 150, r: 25 }), -10]))],
  "fritters": [85, () => pile(9, () => k.chunk("#d08a2e", { crust: "#b0661c", rx: 42, ry: 31 }))],
  "egg-tart": [85, () => small([[132, 168], [258, 180]].map(([x, y]) => at(x, y, k.shape("M-64 -4L-48 38Q0 56 48 38L64 -4Z", "#c98a3a") + k.oval(0, -4, 66, 29, "#efc27a") + k.oval(0, -4, 53, 21, "#fbc02e") + k.oval(-14, -9, 19, 6, "#ffe48a") + scatter(5, 6, 0, 32, 11, (px, py) => k.oval(px, py, 8, 4, "#c9782a", `opacity=".7"`)))).join(""))],
  "pineapple-cake": [85, () => small(on([132, 164, k.slab(["#d9a04c", "#f0b52e", "#e8bc6c"], { h: 56, w: 108 })], [260, 178, k.slab(["#d9a04c", "#f0b52e", "#e8bc6c"], { h: 56, w: 108 })]))],
  "biscuits": [55, () => small([0, 1, 2, 3].map((i) => at(146 + (i % 2) * 6, 206 - i * 21, k.oval(0, 8, 66, 30, "#a8642a") + k.oval(0, 0, 66, 30, "#e0a855"))).join("") + at(272, 200, k.oval(0, 8, 66, 30, "#a8642a") + k.oval(0, 0, 66, 30, "#e0a855") + scatter(9, 0, 0, 46, 18, (x, y) => k.oval(x, y, 4, 2.6, "#a8642a"))))],
  "chocolate": [25, () => small(cubes(6, "#6d3216", 200, 172, 78, 28, 36, "#8f4c26"))],
  "doughnut": [350, () => small(at(200, 176, k.oval(4, 18, 106, 50, "#3a1206", `opacity=".22"`) + k.oval(0, 12, 106, 52, "#c9822f") + k.oval(0, -2, 100, 46, "#f08aa8") + k.oval(0, 0, 32, 13, "#a8622a") + scatter(26, 0, -4, 90, 38, (x, y) => k.line(`M${Math.round(x)} ${Math.round(y)}l${Math.round(rnd(-7, 7))} ${Math.round(rnd(-4, 4))}`, k.pick(["#ffd84c", "#fffdf6", "#5fae5a", "#4aa0d0"]), 4.4))))],
  "mango-sticky-rice": [85, () => small(k.leafMat() + k.rice(128, 188, 72, 66, { count: 130 }) + slices(202, 174, 5, "#fbb524", { edge: "#f39a12", h: 32, w: 104 }, 26) + scatter(14, 126, 146, 40, 9, (x, y) => k.oval(x, y, 3, 2, "#e2a83c")))],
  "shaved-ice": [350, () => k.bowl(on([200, 130, k.ice("#f7fcff", 126, 110) + k.syrup("#e2356a", -58, -14, 126, 110) + k.syrup("#6fb844", -10, 22, 126, 110) + k.syrup("#8f4c22", 26, 60, 126, 110)]) + strew(9, 128, 140, 40, 12, () => k.chunk("#8a2c1c", { rx: 11, ry: 7, rough: 0.05 })) + strew(9, 270, 140, 40, 12, () => k.oval(0, 0, 9, 6, "#fbd44c")) + cubes(4, "#58b070", 200, 148, 38, 7, 11), { band: BLUE, colour: "#e3f0f3" })],
  "red-bean-ice": [25, () => k.bowl(on([200, 130, k.ice("#fbfdff", 126, 108), 0, 1], [200, 46, k.sauce("#6d2412", { rx: 60, ry: 25 })]) + strew(20, 200, 44, 44, 13, () => k.chunk("#8a2c1c", { rx: 11, ry: 7, rough: 0.05 })) + cubes(5, "#fffaf0", 200, 136, 92, 11, 13), { band: BLUE, colour: "#e3f0f3" })],
  "cendol": [130, () => spoonable("#f8efda", on([196, 116, k.ice("#ffffff", 82, 58)]) + k.line("M112 138Q168 162 214 142T296 138", "#7a3a14", 14) + strew(26, 200, 136, 108, 22, () => k.roll("#5fb04a", { filling: "#5fb04a", length: 34, r: 5.4 })) + strew(11, 256, 128, 34, 11, () => k.chunk("#8a2c1c", { rx: 10, ry: 7, rough: 0.05 })), { band: "#3b8a55", dots: undefined })],
  "coconut-pudding": [350, () => spoonable("#fbf1f3", cubes(5, "#f2933c", 152, 124, 48, 13, 15) + cubes(5, "#8f6ac0", 244, 128, 48, 13, 15) + cubes(4, "#ef7f9c", 200, 146, 56, 7, 12) + strew(16, 200, 140, 104, 18, () => k.oval(0, 0, 6.4, 4.6, "#ffffff", `opacity=".9"`)))],
  "pudding": [55, () => small(at(200, 172, k.shape("M-84 62C-76 -20 -60 -56 -52 -62H52C60 -56 76 -20 84 62Q0 88 -84 62Z", "#f6d07a") + k.oval(0, -60, 54, 21, "#a8521a") + k.shape("M-54 -60Q-60 -22 -44 -26T-14 -20T18 -26T46 -22T54 -60Z", "#a8521a") + k.line("M-50 -4Q-58 22 -60 46", "#fff3cf", 8, `opacity=".7"`)))],
  "jelly": [165, () => small(cubes(4, "#62b98a", 144, 162, 38, 18, 28, "#9adbb6") + cubes(4, "#ef7f9c", 254, 176, 38, 18, 28, "#fbb6c6"))],
  "ice-cream": [350, () => k.glass([[0.3, "#fbe6c4"], [0.55, "#ef9ab2"]]) + on([174, 82, k.ball("#fbe6c4", 46)], [232, 82, k.ball("#ef7f9c", 45)], [204, 40, k.ball("#8f5426", 40)])],
  "yogurt": [235, () => spoonable("#fffdf8", on([150, 128, k.ball("#5a6fc0", 15)], [184, 116, k.ball("#5a6fc0", 15)], [236, 126, k.ball("#e2355a", 19)], [274, 134, k.ball("#e2355a", 16)], [214, 104, k.herb(), 0, 1.1]))],
  "cereal": [85, () => k.bowl(scatter(46, 200, 128, 124, 28, (x, y) => at(x, y, k.ring(k.pick(["#e0a040", "#c98228", "#edb95c"]), 12))), { band: BLUE, soup: "#fffaf0" })],
  "grains": [85, () => k.bowl(k.rice(200, 142, 140, 96, { colour: "#e6bd78", count: 330 }), { band: GOLD })],
  "beans": [130, () => k.bowl(scatter(72, 200, 122, 122, 38, (x, y) => at(x, y, k.chunk(k.pick(["#8fb84a", "#7ba53c", "#a6c862"]), { rx: 14, ry: 9, rough: 0.05 }))), { band: TEAL })],
  "red-beans": [25, () => k.bowl(scatter(72, 200, 122, 122, 38, (x, y) => at(x, y, k.chunk(k.pick(["#8a2c1c", "#9b3420", "#742214"]), { rx: 14, ry: 9, rough: 0.05 }))), { band: TEAL })],
  "nuts": [55, () => k.bowl(scatter(84, 200, 118, 122, 38, (x, y) => at(x, y, k.peanut(), { rotate: rnd(0, 180), scale: 2.5 })), { band: GOLD })],

  /* ---- Fruit and vegetables */
  "orange": [55, () => fruitOf("#f58a1f")],
  "apple": [25, () => fruitOf("#d9342b")],
  "green-fruit": [130, () => fruitOf("#8fc04a")],
  "pink-fruit": [350, () => fruitOf("#f08a86")],
  "purple-fruit": [325, () => fruitOf("#7a4a9b")],
  "tomato": [25, () => fruitOf("#e2402c", { squash: 0.84 })],
  "lemon": [100, () => fruitOf("#f7d02e", { squash: 0.8 })],
  "lime": [130, () => small(on([140, 172, k.lime(), -8, 2.5], [262, 184, k.lime(), 8, 2.5]))],
  "berries": [350, () => pile(17, () => k.ball(k.pick(["#e2355a", "#c9274a", "#7a3a8f"]), 25))],
  "banana": [85, () => small([0, 1, 2].map((i) => k.line(`M${84 + i * 6} ${132 + i * 34}Q190 ${206 + i * 32} 314 ${112 + i * 34}`, "#c98f16", 35) + k.line(`M${85 + i * 6} ${128 + i * 34}Q190 ${198 + i * 32} 312 ${108 + i * 34}`, "#fbd23a", 26) + k.line(`M314 ${110 + i * 34}l13 -11`, "#7a5a24", 11)).join(""))],
  "mango": [85, () => small(slices(122, 176, 7, "#fbb524", { edge: "#ee9210", h: 42, w: 112 }, 26) + on([92, 216, k.herb(), 0, 1.4]))],
  "papaya": [25, () => small(slices(122, 176, 7, "#f5793a", { edge: "#e8a83a", h: 42, w: 112 }, 26) + scatter(20, 200, 176, 74, 12, (x, y) => k.oval(x, y, 4.6, 3.6, "#3a2a20")))],
  "melon": [25, () => small([[128, 170], [262, 184]].map(([x, y]) => at(x, y, k.shape("M-86 -20C-76 56 76 56 86 -20Z", "#2f8a45") + k.shape("M-78 -20C-68 45 68 45 78 -20Z", "#eaf6d2") + k.shape("M-71 -20C-62 37 62 37 71 -20Z", "#ee4b4a") + scatter(9, 0, -2, 44, 12, (px, py) => k.oval(px, py, 3.4, 5, "#2a1a10")))).join(""))],
  "pineapple": [85, () => at(200, 190, k.oval(0, 10, 78, 92, "#e2a42a") + scatter(44, 0, 10, 66, 80, (x, y) => k.shape(`M${Math.round(x)} ${Math.round(y - 8)}l9 8l-9 8l-9 -8Z`, k.pick(["#c4821c", "#f3c24c"]))) + [-52, -26, 0, 26, 52].map((turn) => at(0, -76, k.leaf("#3f9a45", 92), { rotate: turn - 90 })).join(""))],
  "durian": [130, () => at(200, 180, k.shape("M-126 18C-126 -78 126 -78 126 18C126 98 -126 98 -126 18Z", "#7d8f35") + scatter(74, 0, 12, 112, 74, (x, y) => k.shape(`M${Math.round(x - 11)} ${Math.round(y + 7)}L${Math.round(x)} ${Math.round(y - 15)}L${Math.round(x + 11)} ${Math.round(y + 7)}Z`, k.pick(["#98a848", "#6d7f2c", "#aebc5c"]))) + on([-40, 26, k.chunk("#f8d355", { rx: 47, ry: 34, rough: 0.06 })], [46, 32, k.chunk("#f8d355", { rx: 47, ry: 34, rough: 0.06 })]))],
  "coconut": [165, () => at(200, 188, k.oval(0, 6, 108, 92, "#6d4324") + scatter(60, 0, 16, 98, 78, (x, y) => k.line(`M${Math.round(x)} ${Math.round(y)}l${Math.round(rnd(-9, 9))} 13`, "#8f6238", 2.6)) + k.oval(0, -26, 96, 48, "#fffdf6") + k.oval(0, -22, 76, 35, "#e3ecdf"))],
  "carrot": [55, () => small([0, 1, 2].map((i) => at(152 + i * 26, 144 + i * 32, k.shape("M-82 0C-76 -29 -44 -26 118 0C-44 26 -76 29 -82 0Z", ["#f2852a", "#ea7a20", "#f2852a"][i]) + k.line("M-52 -12V8M-20 -12V6M14 -8V4", "#c9601a", 3.4) + at(-80, 0, k.herb("#4aa049"), { rotate: 176, scale: 1.8 }), { rotate: -7 })).join(""))],
  "potato": [55, () => pile(6, () => k.chunk("#cf9c58", { rx: 58, ry: 41, rough: 0.08 }))],
  "purple-root": [325, () => pile(6, () => k.chunk("#8f6aa8", { rx: 56, ry: 37, rough: 0.08 }))],
  "aubergine": [325, () => small([0, 1].map((i) => at(178 + i * 26, 150 + i * 50, k.shape("M-92 0C-92 -30 24 -46 104 -32C150 -20 150 26 104 34C24 46 -92 30 -92 0Z", i ? "#5a2f7a" : "#6b3a8f") + k.line("M-40 -17Q30 -30 92 -22", "#c9a6e0", 8, `opacity=".6"`) + k.shape("M-98 0L-62 -26L-68 0L-60 26Z", "#4d9440"), { rotate: -7 })).join(""))],
  "peppers": [25, () => at(200, 192, k.shape("M-96 -44C-124 44 -76 94 -34 88C-14 96 14 96 34 88C76 94 124 44 96 -44C74 -82 32 -68 0 -54C-32 -68 -74 -82 -96 -44Z", "#d9342b") + k.line("M-34 -52C-48 0 -42 56 -34 84M34 -52C48 0 42 56 34 84", "#a81f1c", 5) + k.line("M-74 -36Q-90 8 -72 44", "#ffd2c4", 10, `opacity=".6"`) + k.line("M0 -54Q0 -86 18 -98", "#4d9440", 17))],
  "chillies": [25, () => pile(13, () => at(0, 0, k.chilli(k.pick(["#e3342b", "#c9271d", "#4d9440"])), { scale: 1.7 }))],
  "corn": [85, () => small([0, 1].map((i) => at(196, 152 + i * 48, k.shape("M-122 0C-122 -34 70 -42 126 0C70 42 -122 34 -122 0Z", "#e9a91f") + scatter(105, -4, 0, 108, 26, (x, y) => k.oval(x, y, 8, 6, k.pick(["#fbd23a", "#f7c42a", "#ffe06a"]))) + at(-104, 0, k.leaf("#5aa843", 84), { rotate: 198 }) + at(-104, 6, k.leaf("#6fb84f", 80), { rotate: 160 }), { rotate: -5 })).join(""))],
  "mushrooms": [55, () => small([[124, 170], [208, 152], [288, 180], [180, 210]].map(([x, y]) => at(x, y, k.shape("M-17 0H17L21 42Q0 52 -21 42Z", "#f3e6cf") + k.shape("M-58 6C-58 -56 58 -56 58 6Q0 24 -58 6Z", "#b07a4c") + k.line("M-34 -15Q-20 -33 6 -34", "#f3d9b8", 6, `opacity=".6"`))).join(""))],
  "onions": [325, () => small([[134, 172], [262, 180]].map(([x, y]) => at(x, y, k.shape("M0 -76C10 -50 74 -34 74 14C74 52 34 58 0 58S-74 52 -74 14C-74 -34 -10 -50 0 -76Z", "#b04a86") + k.line("M0 -66C-32 -30 -40 14 -22 54M0 -66C32 -30 40 14 22 54M0 -66V56", "#d98ab8", 4))).join(""))],
  "seaweed": [165, () => small([0, 1, 2, 3].map((i) => at(182 + i * 11, 198 - i * 15, k.shape("M-112 -22L92 -48L118 20L-90 48Z", i % 2 ? "#24382c" : "#31503c") + k.line("M-90 -14L84 -36", "#5d8a6c", 3))).join(""))],

  /* ---- To drink */
  "teh-tarik": [55, () => k.glass([[0.84, "#c9773a"]], { foam: "#f5dfba" })],
  "iced-milk-tea": [55, () => k.glass([[0.92, "#cf8a4e"]], { ice: 5, straw: RED })],
  "iced-lime-tea": [55, () => k.glass([[0.92, "#b4551c"]], { garnish: at(244, 48, k.lime(), { rotate: 24, scale: 1.25 }), ice: 5, straw: "#4d9440" })],
  "chocolate-malt": [55, () => k.glass([[0.82, "#8a4f2a"]], { foam: "#d9b48a", ice: 4, straw: "#4d9440" })],
  "layered-coffee": [55, () => k.glass([[0.24, "#fbeccb"], [0.92, "#6a3816"]], { ice: 5, straw: BLUE })],
  "rose-milk": [350, () => k.glass([[0.92, "#f7a6bd"]], { ice: 5, straw: "#e2356a" })],
  "rose-lime": [350, () => k.glass([[0.92, "#e2355a"]], { garnish: at(244, 48, k.lime(), { rotate: 24, scale: 1.25 }), ice: 5, straw: "#4d9440" })],
  "lime-juice": [130, () => k.glass([[0.92, "#cfe08a"]], { garnish: at(244, 48, k.lime(), { rotate: 24, scale: 1.25 }), ice: 5, straw: "#4d9440" })],
  "orange-juice": [55, () => k.glass([[0.92, "#fb9a24"]], { garnish: at(244, 48, k.lime("#f58a1f"), { rotate: 24, scale: 1.25 }), ice: 4, straw: RED })],
  "smoothie": [350, () => k.glass([[0.92, "#ef6f8c"]], { foam: "#fbc0cd", straw: "#e2356a" })],
  "green-juice": [130, () => k.glass([[0.92, "#a8c25a"]], { ice: 5, straw: "#4d9440" })],
  "water": [235, () => k.glass([[0.9, "#bfe0ec"]], { ice: 5 })],
  "soy-milk": [85, () => k.glass([[0.9, "#fbf0d6"]], { straw: "#4d9440" })],
  "bubble-tea": [55, () => k.glass([[0.92, "#d3a06a"]], { garnish: scatter(24, 200, 242, 42, 21, (x, y) => at(x, y, k.ball("#3a1a10", 8.6))), ice: 3, straw: "#e2356a" })],
  "cola": [25, () => k.glass([[0.86, "#4a1f10"]], { foam: "#b98a62", ice: 5, straw: RED })],
  "beer": [85, () => k.glass([[0.8, "#f3a81f"]], { foam: "#fffaf0" })],
  "coffee": [55, () => k.cup("#4a2510", { band: "#3b8a55" })],
  "tea": [85, () => k.cup("#c9742a", { band: BLUE })],
  "milk-tea": [55, () => k.cup("#c98a58", { band: RED })],
  "young-coconut": [130, () => at(200, 186, k.shape("M-104 -44C-120 44 -72 98 0 98S120 44 104 -44Z", "#6fae4c") + k.shape("M30 -44C48 34 30 88 0 98C72 98 120 44 104 -44Z", "#3f7a35", `opacity=".45"`) + k.oval(0, -44, 104, 38, "#fdf8e6") + k.oval(0, -42, 58, 20, "#dbe9e2") + k.line("M12 -40L52 -134", "#e2356a", 11))],

  /* ---- From a shop */
  "packet": [25, () => k.packet("#dd4a34", k.chunk("#e2a248", { rx: 42, ry: 28 }))],
  "crisps": [85, () => k.packet("#f0b429", k.chunk("#f3cd62", { rx: 44, ry: 27, rough: 0.2 }))],
  "instant-noodles": [55, () => k.packet("#ef7a2a", k.noodles(0, 0, 46, 32, { count: 18, thick: 6 }))],
  "powder": [235, () => k.packet("#4a86b8", k.rice(0, 18, 42, 38, { count: 60 }))],
  "bar": [55, () => k.packet("#7a4a2a", k.slab(["#c98a3a", "#6d3216", "#8f4c26"], { h: 34, w: 62 }))],
  "milk": [235, () => k.carton("#4a90c4", k.oval(0, 0, 27, 27, "#e6f1f7") + k.shape("M0 -20C9 -5 14 2 14 8A14 14 0 0 1 -14 8C-14 2 -9 -5 0 -20Z", "#4a90c4"))],
  "juice-box": [55, () => k.carton("#f08a24", at(0, 0, k.fruit("#f58a1f", { r: 25 })))],
  "soft-drink": [25, () => k.can("#d9342b", k.oval(0, 0, 27, 27, "#d9342b"))],
  "canned-food": [165, () => k.can("#3f8f83", at(-8, 0, k.fish("#7ea3b4"), { scale: 0.3 }))],
  "bottled-water": [235, () => k.bottle("#a9d3e6", { cap: "#2f7fa8" })],
  "soy-sauce": [55, () => k.bottle("#3f1c0e")],
  "oil": [85, () => k.bottle("#f0b52e", { cap: "#4d9440" })],
  "ketchup": [25, () => k.bottle("#d4301f", { cap: "#fff4da" })],
  "sweet-jar": [55, () => k.jar("#d98a1f")],
  "berry-jar": [350, () => k.jar("#b8243f", { lid: "#b8243f" })],
  "cream-jar": [85, () => k.jar("#fbeecb", { lid: BLUE })],
  "chocolate-jar": [55, () => k.jar("#5a2c14", { lid: "#fff4da" })],

  /* ---- On the tray, where the well is the plate */
  "tray-rice": [165, () => k.rice(200, 232, 158, 186, { count: 420 })],
  "tray-chicken": [85, () => on([148, 132, k.drumstick("#cf8128"), 0, 2.5], [226, 208, k.drumstick("#c4741f"), -6, 2.6])],
  "tray-egg": [85, () => on([200, 172, k.friedEgg(), 0, 2.75])],
  "tray-greens": [130, () => on([176, 112, k.greens(), -8, 3], [226, 166, k.greens("#4d9440"), 6, 3], [176, 218, k.greens("#368238"), -2, 3.1]) + chillies(200, 172, 9)],
  "tray-prawns": [25, () => on([120, 116, k.prawn(), -10, 2.6], [256, 104, k.prawn(), 24, 2.6], [288, 204, k.prawn(), 50, 2.6], [150, 220, k.prawn(), 0, 2.7])],
  "tray-tofu": [165, () => cubes(5, "#fdf6e3", 200, 168, 96, 56, 54) + spring(200, 126, 12)],
  "tray-rendang": [130, () => chunks(9, 200, 174, 112, 64, "#6a3216", { crust: "#8f5426", rx: 54, ry: 39 }) + strew(8, 200, 176, 110, 60, () => k.leaf("#4a8f40", 30))],
  "tray-fish": [235, () => on([192, 168, k.fish("#b0703a"), -4, 1.3], [326, 246, k.lime(), 0, 1.6], [92, 238, k.herb(), 0, 1.8])],

  /* ---- Anything else */
  "empty-plate": [165, () => k.plate("", { band: TEAL })],
  "home-plate": [130, () => riceWith(chunks(4, 130, 208, 40, 13, "#a8562a") + on([298, 172, k.greens(), 0, 1.35], [230, 214, k.egg(), 0, 1.2]), { band: TEAL })],
};
