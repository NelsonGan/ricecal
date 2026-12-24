/**
 * What the site's food is drawn with: crockery, and the things that go on it.
 *
 * Everything is a function from a place and a size to a string of SVG, seen from
 * a seat at the table and lit from the top left. A picture is 400 by 300 and
 * stands on its bottom edge. `recipes.mjs` puts them together into dishes.
 */

/* ---- Numbers and colour */

let state = 1;
/** Every picture starts from its own name, so drawing it again changes nothing. */
export function seed(name) {
  state = 2166136261;
  for (const character of name) state = Math.imul(state ^ character.charCodeAt(0), 16777619);
  state >>>= 0;
}
export function rnd(low = 0, high = 1) {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return low + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (high - low);
}
const pick = (list) => list[Math.floor(rnd(0, list.length))];
const times = (count, draw) => Array.from({ length: count }, (_, index) => draw(index)).join("");
const n = (value) => String(Math.round(value * 10) / 10);

function mix(from, to, amount) {
  const read = (hex) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  const [a, b] = [read(from), read(to)];
  return `#${a.map((value, index) => Math.round(value + (b[index] - value) * amount).toString(16).padStart(2, "0")).join("")}`;
}
/** Shade warms as it darkens: a grey shadow makes food look old. */
export const dark = (colour, amount = 0.2) => mix(colour, "#3a1206", amount);
export const light = (colour, amount = 0.3) => mix(colour, "#fffaf0", amount);

/* ---- Marks */

let defs = [];
export function start() {
  defs = [];
}
export const finish = () => defs.join("");

function gradient(kind, attributes, stops) {
  const id = `g${defs.length}`;
  defs.push(
    `<${kind} id="${id}" ${attributes}>${stops.map(([at, colour]) => `<stop offset="${at}" stop-color="${colour}"/>`).join("")}</${kind}>`,
  );
  return `url(#${id})`;
}
const across = (...stops) => gradient("linearGradient", `x1="0" y1="0" x2="1" y2=".25"`, stops);
const down = (...stops) => gradient("linearGradient", `x1="0" y1="0" x2="0" y2="1"`, stops);
const round = (...stops) => gradient("radialGradient", `cx=".36" cy=".28" r=".8"`, stops);

const oval = (x, y, rx, ry, fill, extra = "") =>
  `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}" ${extra}/>`;
const shape = (d, fill, extra = "") => `<path d="${d}" fill="${fill}" ${extra}/>`;
const line = (d, stroke, width, extra = "") =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
export const at = (x, y, inside, { rotate = 0, scale = 1 } = {}) =>
  `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(rotate)}) scale(${Math.round(scale * 100) / 100})">${inside}</g>`;

function clipped(clip, inside) {
  const id = `g${defs.length}`;
  defs.push(`<clipPath id="${id}">${clip}</clipPath>`);
  return `<g clip-path="url(#${id})">${inside}</g>`;
}

/** A closed, soft, slightly uneven outline round the origin. */
function lump(rx, ry, bumps = 8, rough = 0.12) {
  const points = Array.from({ length: bumps }, (_, index) => {
    const angle = (index / bumps) * Math.PI * 2;
    const reach = 1 + rnd(-rough, rough);
    return [Math.cos(angle) * rx * reach, Math.sin(angle) * ry * reach];
  });
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const first = mid(points.at(-1), points[0]);
  return `M${n(first[0])} ${n(first[1])}${points
    .map((point, index) => {
      const end = mid(point, points[(index + 1) % bumps]);
      return `Q${n(point[0])} ${n(point[1])} ${n(end[0])} ${n(end[1])}`;
    })
    .join("")}Z`;
}

/** Somewhere inside an oval, evenly spread. */
function inside(x, y, rx, ry) {
  const angle = rnd(0, Math.PI * 2);
  const reach = Math.sqrt(rnd());
  return [x + Math.cos(angle) * reach * rx, y + Math.sin(angle) * reach * ry];
}

/** Things thrown over an oval, the far ones first so the near ones overlap them. */
export function scatter(count, x, y, rx, ry, draw) {
  const placed = [];
  for (let index = 0; index < count; index += 1) {
    // Of a few places, the one with most room: food spreads out when it lands.
    let best;
    let room = -1;
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const place = inside(x, y, rx, ry);
      const gap = Math.min(...placed.map((other) => Math.hypot((place[0] - other[0]) / rx, (place[1] - other[1]) / ry)), 9);
      if (gap > room) [best, room] = [place, gap];
    }
    placed.push(best);
  }
  return placed
    .sort((a, b) => a[1] - b[1])
    .map(([px, py], index) => draw(px, py, index))
    .join("");
}

/* ---- Crockery */

/** A round plate. `band` is the line painted round its rim. */
export function plate(food, { band, colour = "#fbf6ea" } = {}) {
  return (
    oval(200, 266, 112, 23, dark(colour, 0.42)) +
    shape("M10 178C14 238 92 284 200 284S386 238 390 178Z", across([0, dark(colour, 0.12)], [1, dark(colour, 0.36)])) +
    oval(200, 178, 190, 98, across([0, light(colour, 0.6)], [1, dark(colour, 0.09)])) +
    (band ? oval(200, 178, 179, 91, "none", `stroke="${band}" stroke-width="4.5"`) : "") +
    oval(200, 181, 158, 77, dark(colour, 0.17)) +
    oval(200, 184, 156, 74, across([0, dark(colour, 0.07)], [1, light(colour, 0.3)])) +
    food
  );
}

/** A little dish of sauce, to stand on a plate. */
export const dip = (sauce, colour = "#fbf6ea") =>
  oval(2, 12, 45, 22, "#3a1206", `opacity=".2"`) +
  shape("M-44 -4C-40 18 -20 25 0 25S40 18 44 -4Z", across([0, light(colour, 0.2)], [1, dark(colour, 0.32)])) +
  oval(0, -5, 44, 19, light(colour, 0.5)) +
  oval(0, -3, 37, 14.5, across([0, light(sauce, 0.25)], [1, dark(sauce, 0.2)])) +
  line("M-24 -6Q-12 -13 4 -13", "#ffffff", 3, `opacity=".55"`);

/** A deep bowl, and what is in it. `soup` colours the surface the food sits in. */
export function bowl(food, { band, colour = "#fbf6ea", dots, soup } = {}) {
  const body = "M30 124C34 206 104 268 150 274L250 274C296 268 366 206 370 124Z";
  return (
    shape("M146 268L254 268L248 288Q200 296 152 288Z", dark(colour, 0.36)) +
    shape(body, across([0, light(colour, 0.25)], [0.45, colour], [1, dark(colour, 0.27)])) +
    clipped(
      `<path d="${body}"/>`,
      (band ? line("M26 158Q200 252 374 158", band, 9) + line("M26 176Q200 272 374 176", band, 3) : "") +
        (dots ? times(7, (i) => oval(62 + i * 46, 190 + Math.sin((i / 6) * Math.PI) * 42, 10, 11, dots)) : "") +
        shape("M58 150C70 206 104 244 132 258C96 236 70 200 58 150Z", "#ffffff", `opacity=".35"`),
    ) +
    oval(200, 124, 170, 58, across([0, light(colour, 0.65)], [1, dark(colour, 0.12)])) +
    oval(200, 127, 156, 49, dark(colour, 0.4)) +
    (soup
      ? oval(200, 134, 149, 43, across([0, light(soup, 0.18)], [1, dark(soup, 0.16)])) + sheen(soup)
      : oval(200, 134, 149, 43, dark(colour, 0.28))) +
    food
  );
}

/** Oil on a broth. */
function sheen(soup) {
  return scatter(15, 200, 138, 128, 32, (x, y) => {
    const size = rnd(2.5, 8);
    return oval(x, y, size, size * 0.42, light(soup, 0.34), `opacity=".7"`);
  });
}

/** A black stone or clay pot, squat, with a lip and two ears. */
export function pot(food, { colour = "#3b3431", soup } = {}) {
  return (
    shape("M84 270L316 270L306 290Q200 300 94 290Z", "#a4683c") +
    oval(28, 158, 24, 14, dark(colour, 0.3)) +
    oval(372, 158, 24, 14, dark(colour, 0.45)) +
    shape("M30 136C26 220 84 280 130 282L270 282C316 280 374 220 370 136Z", across([0, light(colour, 0.2)], [0.4, colour], [1, mix(colour, "#000000", 0.45)])) +
    oval(200, 134, 172, 58, across([0, light(colour, 0.32)], [1, colour])) +
    oval(200, 136, 154, 48, mix(colour, "#000000", 0.4)) +
    (soup ? oval(200, 142, 148, 42, across([0, light(soup, 0.15)], [1, dark(soup, 0.18)])) + sheen(soup) : oval(200, 142, 148, 42, dark(colour, 0.2))) +
    food
  );
}

/** A round bamboo steamer. */
export function steamer(food) {
  const wood = "#dba866";
  return (
    shape("M24 150V232C24 268 104 290 200 290S376 268 376 232V150Z", across([0, light(wood, 0.3)], [0.5, wood], [1, dark(wood, 0.34)])) +
    line("M24 196C24 232 104 252 200 252S376 232 376 196", dark(wood, 0.4), 6) +
    line("M24 186C24 222 104 242 200 242S376 222 376 186", light(wood, 0.32), 4) +
    oval(200, 150, 176, 66, across([0, light(wood, 0.45)], [1, dark(wood, 0.08)])) +
    oval(200, 153, 156, 54, dark(wood, 0.42)) +
    clipped(
      `<ellipse cx="200" cy="158" rx="152" ry="51"/>`,
      times(13, (i) => line(`M${40 + i * 27} 100V220`, light(wood, 0.12), 17)),
    ) +
    food
  );
}

/** A banana leaf cut to a plate's size, laid over whatever is under it. */
export function leafMat(x = 200, y = 184, rx = 158, ry = 73, colour = "#4c9a4a") {
  const outline = `M${-rx} ${n(ry * 0.1)}Q${n(-rx * 0.86)} ${n(-ry * 0.9)} 0 ${-ry}T${rx} ${n(-ry * 0.06)}Q${n(rx * 0.84)} ${n(ry * 0.94)} 0 ${ry}T${-rx} ${n(ry * 0.1)}Z`;
  return at(
    x,
    y,
    shape(outline, across([0, light(colour, 0.2)], [1, dark(colour, 0.14)])) +
      clipped(
        `<path d="${outline}"/>`,
        times(24, (i) => line(`M${n(-rx + Math.floor(i / 2) * (rx / 6))} 0q9 ${n((i % 2 ? -1 : 1) * ry * 0.7)} 26 ${n((i % 2 ? -1 : 1) * ry)}`, dark(colour, 0.13), 1.8, `opacity=".75"`)),
      ) +
      line(`M${-rx + 5} 2Q0 -7 ${rx - 6} 0`, light(colour, 0.42), 4),
  );
}

/** A tall glass. Layers are `[height from the bottom 0-1, colour]`, deepest first. */
export function glass(layers, { foam, garnish = "", ice = 0, straw } = {}) {
  const top = 38;
  const bottom = 278;
  const wall = (y) => 72 - ((y - top) / (bottom - top)) * 19;
  const yOf = (level) => bottom - 10 - level * (bottom - top - 30);
  const surface = yOf(layers.at(-1)[0]);
  const drink = `M${200 - wall(surface) + 5} ${n(surface)}L${200 - wall(bottom) + 6} ${bottom - 12}Q200 ${bottom + 4} ${200 + wall(bottom) - 6} ${bottom - 12}L${200 + wall(surface) - 5} ${n(surface)}Z`;
  const stops = [];
  let from = 0;
  for (const [level, colour] of layers) {
    const share = from / layers.at(-1)[0];
    stops.push([share + (from ? 0.07 : 0), colour], [Math.max(share, level / layers.at(-1)[0] - 0.07), colour]);
    from = level;
  }
  const fill = gradient("linearGradient", `x1="0" y1="1" x2="0" y2="0"`, stops);
  return (
    (straw ? line(`M222 ${n(surface + 40)}L258 4`, straw, 11) + line(`M219 ${n(surface + 40)}L255 4`, light(straw, 0.45), 3) : "") +
    shape(`M${200 - wall(top)} ${top}L${200 - wall(bottom)} ${bottom}Q200 ${bottom + 18} ${200 + wall(bottom)} ${bottom}L${200 + wall(top)} ${top}Z`, "#dfeceb", `opacity=".75"`) +
    shape(drink, fill) +
shape(drink, across([0.45, "rgb(58 18 6 / 0)"], [1, "rgb(58 18 6 / .28)"])) +
    oval(200, surface, wall(surface) - 5, 13, foam ?? light(layers.at(-1)[1], 0.22)) +
    (foam ? shape(`M${200 - wall(surface) + 5} ${n(surface)}v20Q200 ${n(surface + 44)} ${200 + wall(surface) - 5} ${n(surface + 20)}v-20Z`, foam) + scatter(16, 200, surface + 3, 50, 10, (x, y) => oval(x, y, rnd(2, 5), rnd(1.5, 3), light(foam, 0.6))) : "") +
    times(ice, (i) =>
      at(172 + (i % 3) * 27, surface + 12 + Math.floor(i / 3) * 34 + (i % 2) * 9, `<rect x="-15" y="-15" width="30" height="30" rx="7" fill="#ffffff" opacity=".5"/><path d="M-10 -9H5" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".85"/>`, { rotate: rnd(-25, 25) }),
    ) +
    garnish +
    line(`M${200 - wall(top) + 14} ${top + 26}L${200 - wall(bottom) + 13} ${bottom - 36}`, "#ffffff", 7, `opacity=".6"`) +
    oval(200, top, wall(top), 14, "none", `stroke="#f6fbfa" stroke-width="5"`) +
    line(`M${200 - wall(top)} ${top}Q200 ${top + 29} ${200 + wall(top)} ${top}`, "#c6d6d4", 1.6)
  );
}

/** A cup on its saucer. */
export function cup(drink, { band, colour = "#fbf6ea", foam } = {}) {
  return (
    oval(200, 262, 164, 27, dark(colour, 0.32)) +
    oval(200, 255, 164, 27, across([0, light(colour, 0.6)], [1, dark(colour, 0.12)])) +
    oval(200, 257, 96, 14, dark(colour, 0.22)) +
    line("M298 118C370 104 376 196 284 198", dark(colour, 0.2), 20) +
    line("M298 116C364 104 368 188 284 192", light(colour, 0.2), 11) +
    shape("M92 98C94 184 122 254 168 260L232 260C278 254 306 184 308 98Z", across([0, light(colour, 0.4)], [0.5, colour], [1, dark(colour, 0.26)])) +
    (band ? clipped(`<path d="M92 98C94 184 122 254 168 260L232 260C278 254 306 184 308 98Z"/>`, line("M88 142Q200 190 312 142", band, 12) + line("M88 162Q200 210 312 162", band, 3)) : "") +
    oval(200, 98, 108, 31, across([0, light(colour, 0.7)], [1, dark(colour, 0.1)])) +
    oval(200, 101, 97, 25, dark(colour, 0.36)) +
    oval(200, 104, 93, 21, across([0, light(drink, 0.22)], [1, dark(drink, 0.14)])) +
    (foam ? oval(196, 103, 72, 14, foam) + oval(184, 101, 40, 7, light(foam, 0.5)) : line("M130 98Q160 88 200 88", light(drink, 0.5), 4, `opacity=".7"`))
  );
}

/* ---- Rice and noodles */

/** A mound of rice, or of anything in grains. */
export function rice(x, y, rx, ry, { colour = "#fffdf6", grains, count } = {}) {
  const tones = grains ?? [light(colour, 0.9), dark(colour, 0.09), dark(colour, 0.15), light(colour, 0.6)];
  const outline = `M${n(x - rx)} ${n(y)}C${n(x - rx * 0.98)} ${n(y - ry * 0.85)} ${n(x - rx * 0.5)} ${n(y - ry)} ${n(x)} ${n(y - ry)}S${n(x + rx * 0.98)} ${n(y - ry * 0.85)} ${n(x + rx)} ${n(y)}C${n(x + rx * 0.9)} ${n(y + ry * 0.34)} ${n(x - rx * 0.9)} ${n(y + ry * 0.34)} ${n(x - rx)} ${n(y)}Z`;
  return (
    oval(x + 5, y + ry * 0.12, rx * 1.05, ry * 0.3, "#3a1206", `opacity=".16"`) +
    shape(outline, round([0, light(colour, 0.7)], [0.62, colour], [1, dark(colour, 0.24)])) +
    Array.from({ length: count ?? Math.round((rx * ry) / 40) }, () => {
      const px = rnd(-0.95, 0.95);
      const room = Math.sqrt(1 - px * px);
      return [x + px * rx, y + rnd(-ry * 0.95 * room, ry * 0.2 * room)];
    })
      .sort((a, b) => a[1] - b[1])
      .map(([px, py]) => oval(px, py, 4.6, 2, pick(tones), `transform="rotate(${n(rnd(-70, 70))} ${n(px)} ${n(py)})"`))
      .join("")
  );
}

/** A tangle: arcs of many sizes, each with its own shadow. */
export function noodles(x, y, rx, ry, { colour = "#f3cf73", count = 40, thick = 7 } = {}) {
  const tones = [colour, light(colour, 0.26), dark(colour, 0.08), light(colour, 0.12)];
  return (
    oval(x + 4, y + ry * 0.22, rx * 1.02, ry * 0.95, "#3a1206", `opacity=".18"`) +
    shape(lump(rx, ry, 14, 0.04), dark(colour, 0.3), `transform="translate(${n(x)} ${n(y)})"`) +
    clipped(
      `<ellipse cx="${n(x)}" cy="${n(y - 2)}" rx="${n(rx + 3)}" ry="${n(ry + 4)}"/>`,
      times(count, (index) => {
        const reach = 1 - (index / count) * 0.62;
        const w = rx * reach * rnd(0.5, 0.98);
        const h = ry * reach * rnd(0.55, 1);
        const cx = x + rnd(-1, 1) * (rx - w) * 0.8;
        const cy = y + rnd(-1, 0.8) * (ry - h) * 0.8 - (index / count) * ry * 0.2;
        const from = rnd(0, 6.28);
        const to = from + rnd(1.7, 3.6);
        const point = (angle) => `${n(cx + Math.cos(angle) * w)} ${n(cy + Math.sin(angle) * h)}`;
        const d = `M${point(from)}A${n(w)} ${n(h)} 0 ${to - from > Math.PI ? 1 : 0} 1 ${point(to)}`;
        return line(d, dark(colour, 0.36), thick + 2.4) + line(d, pick(tones), thick);
      }),
    )
  );
}

/* ---- What goes on top. Each is drawn round the origin, about 60 across. */

/** Any cooked lump: curry chicken, braised beef, a fritter. */
export function chunk(colour, { rx = 28, ry = 20, rough = 0.14, crust } = {}) {
  // Mince and beans come by the dozen, and are too small to want a gradient.
  if (rx < 16) {
    const bit = lump(rx, ry, 6, rough);
    return shape(bit, dark(colour, 0.4), `transform="translate(1 2.4)"`) + shape(bit, colour) + oval(-rx * 0.28, -ry * 0.36, rx * 0.34, ry * 0.2, light(colour, 0.5));
  }
  const outline = lump(rx, ry, 9, rough);
  return (
    shape(outline, "#3a1206", `opacity=".25" transform="translate(3 5)"`) +
    shape(outline, round([0, light(colour, 0.3)], [0.5, colour], [1, dark(colour, 0.4)])) +
    (crust ? scatter(14, 0, 0, rx * 0.78, ry * 0.76, (x, y) => oval(x, y, rnd(1.8, 4), rnd(1.4, 3), pick([light(crust, 0.35), dark(crust, 0.22), crust]))) : "") +
    line(`M${n(-rx * 0.56)} ${n(-ry * 0.34)}Q${n(-rx * 0.24)} ${n(-ry * 0.72)} ${n(rx * 0.18)} ${n(-ry * 0.64)}`, "#fff6e2", 3.6, `opacity=".55"`)
  );
}

export const ball = (colour, r = 18) =>
  oval(2, 5, r, r * 0.92, "#3a1206", `opacity=".25"`) +
  oval(0, 0, r, r * 0.94, round([0, light(colour, 0.5)], [0.5, colour], [1, dark(colour, 0.34)])) +
  oval(-r * 0.34, -r * 0.42, r * 0.26, r * 0.15, "#ffffff", `opacity=".65"`);

/** A slice of something laid flat: `edge` is its rind, its crust or its fat. */
export function slice(colour, { edge = dark(colour, 0.35), h = 26, marks, w = 62 } = {}) {
  return (
    `<rect x="${-w / 2 + 2}" y="${-h / 2 + 7}" width="${w}" height="${h}" rx="${h / 2.3}" fill="#3a1206" opacity=".25"/>` +
    `<rect x="${-w / 2}" y="${-h / 2 + 3}" width="${w}" height="${h}" rx="${h / 2.3}" fill="${dark(edge, 0.2)}"/>` +
    `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${h / 2.3}" fill="${edge}"/>` +
    `<rect x="${-w / 2 + 3.5}" y="${-h / 2 + 3.5}" width="${w - 7}" height="${h - 7}" rx="${(h - 7) / 2.3}" fill="${across([0, light(colour, 0.25)], [1, colour])}"/>` +
    (marks ? times(3, (i) => line(`M${n(-w / 4 + i * (w / 4.4))} ${n(-h / 2 + 7)}q5 ${n(h / 2 - 7)} 0 ${n(h - 14)}`, marks, 3)) : "")
  );
}

export const egg = () =>
  oval(2, 6, 34, 23, "#3a1206", `opacity=".22"`) +
  oval(0, 2, 34, 23, "#e9dfcb") +
  oval(0, 0, 34, 22, "#fffef9") +
  oval(1, 0, 18.5, 13.5, round([0, "#ffd257"], [0.6, "#fba11f"], [1, "#e47a10"])) +
  oval(-5, -4.5, 6, 3, "#fff3c4", `opacity=".9"`);

export const friedEgg = () => {
  const outline = lump(66, 38, 11, 0.13);
  return (
    shape(outline, "#3a1206", `opacity=".2" transform="translate(3 6)"`) +
    shape(outline, "#d79a4c") +
    shape(outline, "#fffdf6", `transform="scale(.94 .92)"`) +
    oval(8, 9, 40, 19, "#efe6d4", `opacity=".6"`) +
    oval(3, -1, 25, 19, dark("#fba11f", 0.2)) +
    oval(3, -4, 25, 18, round([0, "#ffd75e"], [0.55, "#fca81f"], [1, "#e87c10"])) +
    oval(-6, -11, 8, 4, "#fff6d2", `opacity=".95"`)
  );
};

export const prawn = (colour = "#f47b4a") => {
  const joints = Array.from({ length: 7 }, (_, index) => {
    const angle = -2.75 + index * 0.52;
    return [Math.cos(angle) * 23, Math.sin(angle) * 17, 13.5 - index * 1.15];
  });
  const [tx, ty] = joints.at(-1);
  return (
    joints.map(([x, y, r]) => oval(x + 2, y + 6, r, r * 0.86, "#3a1206", `opacity=".18"`)).join("") +
    shape(`M${n(tx)} ${n(ty)}l-21 -4l7 9l-8 10l23 -5Z`, dark(colour, 0.12)) +
    joints
      .map(([x, y, r], index) => oval(x, y, r, r * 0.88, index % 2 ? light(colour, 0.5) : colour) + oval(x - r * 0.2, y - r * 0.3, r * 0.5, r * 0.28, "#fff4e4", `opacity=".6"`))
      .reverse()
      .join("")
  );
};

export const cucumber = () =>
  oval(1, 5, 23, 15, "#3a1206", `opacity=".2"`) +
  oval(0, 2.5, 23, 15, "#2f7a35") +
  oval(0, 0, 23, 15, "#57a546") +
  oval(0, 0, 19.5, 12.2, "#e4f3c0") +
  oval(0, 0, 11, 6.6, "#cfe6a0") +
  times(6, (i) => oval(Math.cos(i * 1.05) * 8, Math.sin(i * 1.05) * 4.4, 2.5, 1.3, "#f7fbe4"));

export const lime = (colour = "#8cc63f") =>
  shape("M-29 -3A29 24 0 0 0 29 -3Z", "#3a1206", `opacity=".2" transform="translate(2 5)"`) +
  shape("M-29 -3A29 25 0 0 0 29 -3Z", dark(colour, 0.12)) +
  shape("M-29 -3A29 9 0 0 1 29 -3A29 9 0 0 1 -29 -3Z", "#f3f8d6") +
  shape("M-24 -3A24 6.6 0 0 1 24 -3A24 6.6 0 0 1 -24 -3Z", light(colour, 0.35)) +
  [-15, -5, 5, 15].map((x) => line(`M0 -3L${x * 1.4} ${Math.abs(x) > 10 ? -5 : -9}M0 -3L${x * 1.4} ${Math.abs(x) > 10 ? -1 : 3}`, "#f3f8d6", 1.5)).join("");

export const leaf = (colour = "#3f9a45", length = 34) =>
  shape(`M0 0C${n(length * 0.2)} ${n(-length * 0.42)} ${n(length * 0.76)} ${n(-length * 0.36)} ${length} 0C${n(length * 0.76)} ${n(length * 0.36)} ${n(length * 0.2)} ${n(length * 0.42)} 0 0Z`, across([0, light(colour, 0.22)], [1, dark(colour, 0.14)])) +
  line(`M2 0H${n(length * 0.86)}`, light(colour, 0.45), 1.6);

/** Two or three leaves on one stem: coriander, basil, mint. */
export const herb = (colour = "#4aa84c") =>
  at(0, 2, leaf(dark(colour, 0.12), 25), { rotate: 158 }) + at(0, 0, leaf(colour, 27), { rotate: 20 }) + at(0, 0, leaf(light(colour, 0.14), 27), { rotate: -84 });

/** Blanched greens: stems one way, leaves the other. */
export const greens = (colour = "#3f8f3f") =>
  times(5, (i) => {
    const stem = `M-40 ${n(-17 + i * 9)}Q-14 ${n(-15 + i * 7)} 10 ${n(-7 + i * 3.4)}`;
    return line(stem, dark(colour, 0.18), 7) + line(stem, light(colour, 0.46), 4.4);
  }) +
  times(5, (i) => at(2 + (i % 2) * 5, -11 + i * 5.4, leaf(i % 2 ? colour : dark(colour, 0.14), 40), { rotate: -26 + i * 13 }));

export const chilli = (colour = "#e3342b") =>
  line("M-24 9Q4 10 25 -9", "#3a1206", 9, `opacity=".18" transform="translate(2 5)"`) +
  shape("M-24 4Q2 4 27 -12Q9 17 -22 14Q-30 9 -24 4Z", across([0, light(colour, 0.2)], [1, dark(colour, 0.15)])) +
  line("M-16 7Q2 6 13 -1", "#ffd9cd", 2.4, `opacity=".8"`) +
  line("M-26 9Q-33 9 -36 2", "#4b8f3a", 4.5);

export const ring = (colour = "#e3342b", size = 7) =>
  oval(0, 0, size, size * 0.66, "none", `stroke="${colour}" stroke-width="${n(size * 0.5)}"`) + oval(0, 0, size * 0.22, size * 0.14, light(colour, 0.7));

/** A paste with a gloss on it: sambal, peanut sauce, gochujang. */
export const sauce = (colour = "#b3261b", { rx = 40, ry = 22 } = {}) => {
  const outline = lump(rx, ry, 10, 0.12);
  return (
    shape(outline, "#3a1206", `opacity=".22" transform="translate(2 5)"`) +
    shape(outline, round([0, light(colour, 0.24)], [0.55, colour], [1, dark(colour, 0.36)])) +
    scatter(12, 0, 2, rx * 0.7, ry * 0.62, (x, y) => oval(x, y, rnd(1.4, 3), rnd(1, 2), pick([light(colour, 0.36), dark(colour, 0.36)]))) +
    line(`M${n(-rx * 0.5)} ${n(-ry * 0.3)}Q${n(-rx * 0.1)} ${n(-ry * 0.78)} ${n(rx * 0.32)} ${n(-ry * 0.5)}`, "#ffe9dc", 4, `opacity=".6"`)
  );
};

export const cube = (colour = "#fdf6e3", size = 17, top) =>
  shape(`M0 ${-size}L${size * 1.2} ${-size * 0.42}V${size * 0.7}L0 ${size * 1.3}L${-size * 1.2} ${size * 0.7}V${-size * 0.42}Z`, "#3a1206", `opacity=".2" transform="translate(3 4)"`) +
  shape(`M${-size * 1.2} ${-size * 0.42}L0 ${size * 0.16}V${size * 1.3}L${-size * 1.2} ${size * 0.7}Z`, dark(colour, 0.1)) +
  shape(`M${size * 1.2} ${-size * 0.42}L0 ${size * 0.16}V${size * 1.3}L${size * 1.2} ${size * 0.7}Z`, dark(colour, 0.24)) +
  shape(`M0 ${-size}L${size * 1.2} ${-size * 0.42}L0 ${size * 0.16}L${-size * 1.2} ${-size * 0.42}Z`, top ?? light(colour, 0.4));

export const drumstick = (colour = "#b8651f") => {
  const meat = "M-44 -10C-46 -40 -4 -46 18 -20C30 -6 42 8 46 18C48 26 38 30 30 28C14 26 -8 24 -24 16C-38 10 -43 2 -44 -10Z";
  return (
    line("M36 18L66 34", "#d9c7a4", 13) +
    line("M36 17L66 32", "#f3e8d0", 9) +
    oval(69, 28, 8, 7, "#fbf4e4") +
    oval(66, 39, 8, 7, "#efe2c8") +
    shape(meat, "#3a1206", `opacity=".25" transform="translate(3 6)"`) +
    shape(meat, round([0, light(colour, 0.42)], [0.45, colour], [1, dark(colour, 0.46)])) +
    scatter(16, -8, -8, 26, 17, (x, y) => oval(x, y, rnd(1.6, 4.2), rnd(1.4, 3), pick([light(colour, 0.36), dark(colour, 0.24)]), `opacity=".85"`)) +
    line("M-32 -16Q-22 -33 -3 -31", "#fff0d2", 4.5, `opacity=".6"`)
  );
};

/** A stick of four, lying down. */
export const skewer = (colour = "#a2541c", { length = 200, pieces = 4, second } = {}) =>
  line(`M${-length / 2} 6L${length / 2 + 26} 6`, "#dcb878", 5) +
  times(pieces, (i) => at(-length / 2 + 26 + i * (length / (pieces + 0.6)), 3, chunk(second && i % 2 ? second : colour, { rx: length / (pieces * 2.1), ry: 17, rough: 0.1 }) + line("M-10 -8L-4 9M3 -10L9 7", dark(colour, 0.5), 3.4, `opacity=".55"`)));

export const peanut = () => oval(0.6, 1.6, 5.6, 3.8, "#8a5a24", `opacity=".5"`) + oval(0, 0, 5.4, 3.6, pick(["#e2a859", "#d2924a", "#edbb75"])) + oval(-1.6, -1.1, 1.8, 0.9, "#fff0cd");

export const sprout = () => line("M-13 5Q-2 -9 13 1", "#d9d2b4", 5.4) + line("M-13 4Q-2 -10 13 0", "#fffdf0", 3.8) + oval(-14, 4, 4.4, 3.2, "#e9d47a");

/** A fried or fresh roll, end on enough to show what is in it. */
export const roll = (colour = "#cf8a35", { filling = "#8cb65a", length = 96, r = 18 } = {}) =>
  // Thin ones are shreds and strands: a line and the light on it.
  r < 8 ? line(`M${-length / 2} 1Q0 ${n(-r * 1.6)} ${length / 2} 1`, dark(colour, 0.3), r * 2 + 1) + line(`M${-length / 2} 0Q0 ${n(-r * 1.6 - 1)} ${length / 2} 0`, colour, r * 1.7) :
  `<rect x="${-length / 2 + 2}" y="${-r + 7}" width="${length}" height="${r * 2}" rx="${r}" fill="#3a1206" opacity=".22"/>` +
  `<rect x="${-length / 2}" y="${-r}" width="${length}" height="${r * 2}" rx="${r}" fill="${down([0, light(colour, 0.4)], [0.45, colour], [1, dark(colour, 0.36)])}"/>` +
  times(5, (i) => line(`M${n(-length / 2 + 22 + i * (length / 7))} ${n(-r + 6)}q5 ${r - 5} -2 ${2 * r - 13}`, dark(colour, 0.24), 2, `opacity=".45"`)) +
  oval(length / 2 - r * 0.6, 0, r * 0.62, r * 0.94, dark(colour, 0.2)) +
  oval(length / 2 - r * 0.6, 0, r * 0.45, r * 0.74, filling) +
  scatter(6, length / 2 - r * 0.6, 0, r * 0.3, r * 0.54, (x, y) => oval(x, y, 2.6, 2.2, pick(["#ef8d3c", "#fdf3d5", "#5d9a3c", "#e4543a"])));

/** A steamed parcel gathered at the top. */
export const parcel = (colour = "#fff7e6", r = 40) =>
  shape(`M${-r} ${r * 0.34}C${-r * 1.04} ${-r * 0.5} ${-r * 0.3} ${-r * 0.66} 0 ${-r * 0.84}C${r * 0.3} ${-r * 0.66} ${r * 1.04} ${-r * 0.5} ${r} ${r * 0.34}C${r * 0.8} ${r * 0.78} ${-r * 0.8} ${r * 0.78} ${-r} ${r * 0.34}Z`, "#3a1206", `opacity=".22" transform="translate(3 5)"`) +
  shape(`M${-r} ${r * 0.34}C${-r * 1.04} ${-r * 0.5} ${-r * 0.3} ${-r * 0.66} 0 ${-r * 0.84}C${r * 0.3} ${-r * 0.66} ${r * 1.04} ${-r * 0.5} ${r} ${r * 0.34}C${r * 0.8} ${r * 0.78} ${-r * 0.8} ${r * 0.78} ${-r} ${r * 0.34}Z`, round([0, light(colour, 0.8)], [0.6, colour], [1, dark(colour, 0.25)])) +
  times(7, (i) => line(`M0 ${n(-r * 0.72)}Q${n((i - 3) * r * 0.2)} ${n(-r * 0.42)} ${n((i - 3) * r * 0.24)} ${n(-r * 0.04)}`, dark(colour, 0.2), 2.4)) +
  oval(0, -r * 0.76, r * 0.13, r * 0.09, dark(colour, 0.2));

/** A folded triangle of pastry. */
export const triangle = (colour = "#d98f37", size = 48) =>
  shape(`M0 ${-size * 0.86}Q${size * 0.1} ${-size * 0.9} ${size * 0.92} ${size * 0.44}Q${size} ${size * 0.64} ${size * 0.76} ${size * 0.66}H${-size * 0.76}Q${-size} ${size * 0.64} ${-size * 0.92} ${size * 0.44}Q${-size * 0.1} ${-size * 0.9} 0 ${-size * 0.86}Z`, "#3a1206", `opacity=".24" transform="translate(3 6)"`) +
  shape(`M0 ${-size * 0.86}Q${size * 0.1} ${-size * 0.9} ${size * 0.92} ${size * 0.44}Q${size} ${size * 0.64} ${size * 0.76} ${size * 0.66}H${-size * 0.76}Q${-size} ${size * 0.64} ${-size * 0.92} ${size * 0.44}Q${-size * 0.1} ${-size * 0.9} 0 ${-size * 0.86}Z`, across([0, light(colour, 0.4)], [0.5, colour], [1, dark(colour, 0.32)])) +
  scatter(12, 0, size * 0.16, size * 0.46, size * 0.36, (x, y) => oval(x, y, rnd(1.6, 4.4), rnd(1.2, 3), pick([light(colour, 0.45), dark(colour, 0.24)]), `opacity=".8"`)) +
  line(`M${n(-size * 0.62)} ${n(size * 0.5)}H${n(size * 0.62)}`, dark(colour, 0.26), 2.6);

/** Flat bread off a griddle, and its scorch marks. */
export function flatbread(x, y, rx, ry, { colour = "#edc383", spots = "#b06a2a" } = {}) {
  const outline = lump(rx, ry, 13, 0.05);
  return at(
    x,
    y,
    shape(outline, "#3a1206", `opacity=".22" transform="translate(3 9)"`) +
      shape(outline, dark(colour, 0.3), `transform="translate(0 6)"`) +
      shape(outline, across([0, light(colour, 0.42)], [1, dark(colour, 0.05)])) +
      scatter(Math.round(rx / 5), 0, 0, rx * 0.8, ry * 0.78, (px, py) => {
        const size = rnd(4, 12);
        return at(px, py, shape(lump(size, size * 0.5, 7, 0.25), spots, `opacity="${n(rnd(0.35, 0.8))}"`));
      }),
  );
}

/** A whole fish on its side, head to the left. */
export const fish = (colour = "#b98142") =>
  shape("M96 0L150 -34Q140 0 152 34Z", dark(colour, 0.22)) +
  shape("M-128 4C-104 -46 40 -58 108 -4C46 54 -100 50 -128 4Z", "#3a1206", `opacity=".25" transform="translate(4 9)"`) +
  shape("M-128 4C-104 -46 40 -58 108 -4C46 54 -100 50 -128 4Z", down([0, light(colour, 0.32)], [0.5, colour], [1, dark(colour, 0.36)])) +
  shape("M-30 -42Q8 -66 44 -34Z", dark(colour, 0.16)) +
  line("M-78 -30Q-62 2 -80 32", dark(colour, 0.36), 4) +
  oval(-98, -6, 7.5, 7, "#fff9ea") +
  oval(-98, -6, 3.6, 3.6, "#2a1a10") +
  times(4, (i) => line(`M${-46 + i * 32} -27Q${-34 + i * 32} -4 ${-48 + i * 32} 22`, dark(colour, 0.46), 6.5));

/* ---- Baked, sweet, raw and wrapped */

/** A slab with layers, bottom first: kuih, cake, a block of anything. */
export const slab = (layers, { h = 70, w = 104 } = {}) => {
  const each = h / layers.length;
  const deep = w * 0.36;
  return (
    shape(`M${-w / 2} ${h / 2}L${w * 0.2} ${h / 2 + deep * 0.5}L${w * 0.72} ${h / 2 - 6}L${w * 0.7} ${h / 2 + 10}L${w * 0.2} ${h / 2 + deep * 0.5 + 12}Z`, "#3a1206", `opacity=".2"`) +
    layers
      .map((colour, index) => {
        const y = h / 2 - index * each;
        return (
          shape(`M${-w / 2} ${n(y)}L${n(w * 0.2)} ${n(y + deep * 0.5)}V${n(y + deep * 0.5 - each - 0.6)}L${-w / 2} ${n(y - each - 0.6)}Z`, colour) +
          shape(`M${n(w * 0.2)} ${n(y + deep * 0.5)}L${n(w * 0.62)} ${n(y - 8)}V${n(y - 8 - each - 0.6)}L${n(w * 0.2)} ${n(y + deep * 0.5 - each - 0.6)}Z`, dark(colour, 0.2))
        );
      })
      .join("") +
    shape(`M${-w / 2} ${n(-h / 2)}L${n(w * 0.2)} ${n(-h / 2 + deep * 0.5)}L${n(w * 0.62)} ${n(-h / 2 - 8)}L${n(-w * 0.08)} ${n(-h / 2 - deep * 0.62)}Z`, light(layers.at(-1), 0.3))
  );
};

/** A round bun, plain or split round something. */
export const bun = (colour = "#d9964a", { filling = "", r = 100, seeds } = {}) =>
  oval(6, r * 0.5, r * 1.04, r * 0.2, "#3a1206", `opacity=".2"`) +
  shape(`M${-r * 0.96} ${r * 0.16}Q${-r * 0.96} ${r * 0.62} ${-r * 0.6} ${r * 0.62}H${r * 0.6}Q${r * 0.96} ${r * 0.62} ${r * 0.96} ${r * 0.16}Z`, down([0, light(colour, 0.3)], [1, dark(colour, 0.24)])) +
  filling +
  shape(`M${-r} ${r * 0.12}C${-r} ${-r * 0.86} ${r} ${-r * 0.86} ${r} ${r * 0.12}Q0 ${r * 0.3} ${-r} ${r * 0.12}Z`, round([0, light(colour, 0.5)], [0.5, colour], [1, dark(colour, 0.32)])) +
  line(`M${-r * 0.58} ${-r * 0.3}Q${-r * 0.3} ${-r * 0.52} ${r * 0.08} ${-r * 0.51}`, "#fff3d8", r * 0.07, `opacity=".6"`) +
  (seeds ? scatter(20, 0, -r * 0.26, r * 0.62, r * 0.22, (x, y) => oval(x, y, 4, 2.3, seeds)) : "");

/** Wavy lettuce, for the side of anything split. */
export const frill = (w = 190, colour = "#7dbb48") =>
  shape(`M${-w / 2} 0${times(9, () => `q${n(w / 36)} 16 ${n(w / 18)} 2q${n(w / 36)} -10 ${n(w / 18)} 0`)}V-9H${-w / 2}Z`, across([0, light(colour, 0.28)], [1, dark(colour, 0.12)]));

/** A long loaf, split along the top and filled. */
export const loaf = (colour = "#d08c3e", filling = "") =>
  oval(4, 52, 170, 21, "#3a1206", `opacity=".22"`) +
  shape("M-172 12C-176 52 -140 58 0 58S176 52 172 12Z", down([0, light(colour, 0.25)], [1, dark(colour, 0.34)])) +
  shape("M-166 4Q0 -34 166 4Q170 26 0 30T-166 4Z", "#fff1cf") +
  filling +
  shape("M-172 0C-170 -52 -90 -72 0 -72S170 -52 172 0C120 -26 60 -32 0 -32S-120 -26 -172 0Z", down([0, light(colour, 0.36)], [0.6, colour], [1, dark(colour, 0.16)])) +
  times(5, (i) => line(`M${-118 + i * 56} ${-36 - Math.sin(((i + 0.5) / 5) * Math.PI) * 16}q15 -10 25 5`, "#fbe0ae", 6));

/** A slice of toast, and what is between it and the next. */
export const toast = (spread) =>
  slab(["#c98438", "#f6d79c", ...(spread ? [spread, "#fff0a8"] : []), "#f6d79c", "#c98438"], { h: spread ? 62 : 38, w: 118 });

/** Snow, a scoop at a time. */
export const ice = (colour = "#f7fcff", rx = 116, ry = 100) =>
  shape(`M${-rx} 0C${-rx * 0.96} ${-ry * 0.62} ${-rx * 0.4} ${-ry} 0 ${-ry}S${rx * 0.96} ${-ry * 0.62} ${rx} 0Q0 ${ry * 0.34} ${-rx} 0Z`, round([0, "#ffffff"], [0.6, colour], [1, mix(colour, "#5f9dbd", 0.42)])) +
  times(70, () => {
    const px = rnd(-0.92, 0.92);
    const py = rnd(-0.94 * Math.sqrt(1 - px * px), 0.05);
    return shape(`M${n(px * rx)} ${n(py * ry)}l${n(rnd(3, 8))} ${n(rnd(-6, -2))}l${n(rnd(2, 6))} ${n(rnd(4, 8))}Z`, pick(["#ffffff", mix(colour, "#8fc0d8", 0.28)]), `opacity=".85"`);
  });

/** Syrup run down a side of the snow, `from` and `to` in degrees off the top. */
export const syrup = (colour, from, to, rx = 116, ry = 100) => {
  const point = (angle, reach) => `${n(Math.sin((angle * Math.PI) / 180) * rx * reach)} ${n(-Math.cos((angle * Math.PI) / 180) * ry * reach)}`;
  return shape(`M0 ${-ry * 0.99}Q${point((from + to) / 2, 1.04)} ${point(from, 0.97)}L${point(from * 0.96, 0.62)}Q${point((from + to) / 2, 0.42)} ${point(to, 0.6)}L${point(to, 0.96)}Z`, colour, `opacity=".72"`);
};

/** One fruit, whole. */
export const fruit = (colour, { leafy = true, r = 84, squash = 0.94 } = {}) =>
  oval(6, r * 0.9, r * 0.8, r * 0.17, "#3a1206", `opacity=".22"`) +
  oval(0, 0, r, r * squash, round([0, light(colour, 0.42)], [0.5, colour], [1, dark(colour, 0.36)])) +
  oval(-r * 0.36, -r * 0.42, r * 0.2, r * 0.12, "#ffffff", `opacity=".55"`) +
  (leafy ? line(`M0 ${n(-r * squash + 7)}Q2 ${n(-r * squash - 8)} 10 ${n(-r * squash - 20)}`, "#6d4a24", 7) + at(8, -r * squash - 8, leaf("#4aa049", 52), { rotate: -14 }) : "");

/** Two pieces, rice and what is on it. */
export const nigiri = (colour = "#f58a5e", stripe = "#ffd3bd") =>
  rice(0, 14, 58, 32) +
  shape("M-66 4C-58 -34 48 -40 68 -6C70 10 50 4 30 2S-40 16 -66 4Z", across([0, light(colour, 0.25)], [1, dark(colour, 0.12)])) +
  times(4, (i) => line(`M${-38 + i * 23} ${-21 - (i === 1 || i === 2 ? 4 : 0)}q9 11 3 23`, stripe, 4));

/** A cut roll, standing on its end. */
export const maki = (fillings = ["#f5a03c", "#5d9a3c", "#f3785a"]) =>
  shape("M-36 -12V20C-36 40 36 40 36 20V-12Z", across([0, "#3f5245"], [0.4, "#24332a"], [1, "#131d17"])) +
  oval(0, -12, 36, 20, "#24332a") +
  oval(0, -12, 32, 17, "#fffdf6") +
  scatter(18, 0, -12, 26, 13, (x, y) => oval(x, y, 3.6, 1.7, "#e8dfcc")) +
  fillings.map((colour, index) => oval(-8 + (index % 2) * 15, -16 + index * 4.4, 8, 5, colour)).join("");

export const crab = (colour = "#e2502c") =>
  [-1, 1].map((side) => times(3, (i) => line(`M${side * 62} ${2 + i * 17}Q${side * (112 + i * 6)} ${-14 + i * 24} ${side * (124 - i * 5)} ${28 + i * 22}`, dark(colour, 0.12), 12)) +
    line(`M${side * 58} -20Q${side * 112} -26 ${side * 112} -62`, colour, 19) +
    at(side * 112, -80, shape(`M${-side * 24} 22C${-side * 44} -26 ${-side * 6} -52 ${side * 12} -46L${-side * 2} -10L${side * 28} -34C${side * 40} -2 ${side * 24} 30 ${-side * 24} 22Z`, round([0, light(colour, 0.34)], [0.6, colour], [1, dark(colour, 0.24)])))).join("") +
  shape("M-86 6C-84 -52 -40 -62 0 -62S84 -52 86 6C78 48 40 62 0 62S-78 48 -86 6Z", round([0, light(colour, 0.4)], [0.5, colour], [1, dark(colour, 0.36)])) +
  oval(-22, -62, 6.5, 8, "#2a1a10") +
  oval(22, -62, 6.5, 8, "#2a1a10") +
  line("M-52 -26Q-26 -46 6 -45", "#fff0e2", 7, `opacity=".5"`) +
  scatter(12, 0, 6, 54, 32, (x, y) => oval(x, y, 3.6, 2.8, light(colour, 0.4)));

/** A leaf folded into a pyramid and tied: bak chang, nasi in a packet. */
export const wrapped = (colour = "#8a9a48", tie = "#efe0b4") =>
  shape("M0 -92C10 -92 98 46 98 58C98 78 -98 78 -98 58C-98 46 -10 -92 0 -92Z", "#3a1206", `opacity=".22" transform="translate(5 8)"`) +
  shape("M0 -92C10 -92 98 46 98 58C98 78 -98 78 -98 58C-98 46 -10 -92 0 -92Z", across([0, light(colour, 0.34)], [0.5, colour], [1, dark(colour, 0.32)])) +
  shape("M0 -92C10 -92 98 46 98 58C80 72 40 72 22 72C30 10 20 -40 0 -92Z", dark(colour, 0.18), `opacity=".6"`) +
  times(5, (i) => line(`M${-5 - i * 2} ${-68 + i * 6}Q${-26 - i * 13} 6 ${-32 - i * 13} 58`, dark(colour, 0.16), 2, `opacity=".7"`)) +
  line("M-66 12Q0 38 67 10M-60 22Q0 48 62 20", tie, 5);

/** Things from a shop. `mark` is the picture on the front. */
export const packet = (colour, mark = "") =>
  oval(204, 276, 104, 13, "#3a1206", `opacity=".22"`) +
  shape("M106 34L294 34L304 268Q200 284 96 268Z", across([0, light(colour, 0.3)], [0.45, colour], [1, dark(colour, 0.3)])) +
  shape("M102 22H298V46H102Z", across([0, light(colour, 0.5)], [1, dark(colour, 0.14)])) +
  times(12, (i) => line(`M${112 + i * 16} 26V42`, dark(colour, 0.22), 2)) +
  oval(200, 158, 70, 62, "#fffaf0") +
  at(200, 160, mark, { scale: 1.2 }) +
  line("M118 62L112 236", "#ffffff", 7, `opacity=".4"`);

export const carton = (colour, mark = "") =>
  oval(210, 278, 96, 12, "#3a1206", `opacity=".22"`) +
  shape("M122 92H236V282H122Z", "#fdfaf2") +
  shape("M236 92L284 76V262L236 282Z", dark("#fdfaf2", 0.2)) +
  shape("M122 190H236V282H122Z", colour) +
  shape("M236 190L284 174V262L236 282Z", dark(colour, 0.24)) +
  shape("M122 92L146 44H248L236 92Z", light(colour, 0.12)) +
  shape("M236 92L248 44L284 76Z", dark(colour, 0.22)) +
  shape("M142 24H250V46H142Z", dark(colour, 0.08)) +
  at(179, 150, mark);

export const can = (colour, mark = "") =>
  oval(206, 278, 74, 12, "#3a1206", `opacity=".22"`) +
  shape("M134 54V262Q200 294 266 262V54Z", across([0, light(colour, 0.4)], [0.4, colour], [1, dark(colour, 0.36)])) +
  shape("M134 54Q134 42 146 34H254Q266 42 266 54Q200 78 134 54Z", "#c9cfd0") +
  oval(200, 35, 55, 13, "#eef1f1") +
  oval(200, 37, 44, 8.5, "#b9c1c2") +
  oval(206, 37, 15, 4.5, "#e9eded") +
  oval(200, 162, 50, 50, "#fffaf0") +
  at(200, 164, mark) +
  line("M150 84V244", "#ffffff", 8, `opacity=".45"`);

export const bottle = (colour, { cap = "#c33a2c", label = "#fff4da" } = {}) =>
  oval(206, 280, 66, 11, "#3a1206", `opacity=".22"`) +
  shape("M172 50H228V88C228 112 262 118 262 156V262Q262 282 242 284H158Q138 282 138 262V156C138 118 172 112 172 88Z", across([0, light(colour, 0.34)], [0.45, colour], [1, dark(colour, 0.42)])) +
  `<rect x="164" y="20" width="72" height="34" rx="7" fill="${across([0, light(cap, 0.3)], [1, dark(cap, 0.24)])}"/>` +
  shape("M138 166Q200 180 262 166V240Q200 254 138 240Z", label) +
  shape("M138 190Q200 204 262 190V204Q200 218 138 204Z", cap) +
  line("M154 142V160M182 62V84", "#ffffff", 7, `opacity=".55"`);

export const jar = (colour, { lid = "#c9a23c" } = {}) =>
  oval(206, 278, 92, 13, "#3a1206", `opacity=".22"`) +
  shape("M112 92Q108 270 128 278Q200 294 272 278Q292 270 288 92Z", "#dfeceb") +
  shape("M119 116Q200 134 281 116Q282 262 266 270Q200 284 134 270Q118 262 119 116Z", across([0, light(colour, 0.3)], [0.5, colour], [1, dark(colour, 0.34)])) +
  `<rect x="106" y="48" width="188" height="44" rx="11" fill="${across([0, light(lid, 0.4)], [0.5, lid], [1, dark(lid, 0.3)])}"/>` +
  shape("M118 168Q200 184 282 168V230Q200 246 118 230Z", "#fffaf0") +
  line("M136 108V160", "#ffffff", 8, `opacity=".6"`);

export { across, clipped, down, line, oval, pick, shape, times };
