import type { CSSProperties } from "react";

import type { CatalogueFood } from "@/lib/catalogue";
import { TINTS } from "@/lib/tints";

/**
 * Which of the app's food renders also have a large copy.
 *
 * The app ships them at 192px, which is right for a row in a list and mush at
 * half a screen. These were enlarged to 640px (README, *Large renders*) and
 * live in `/public/dishes/large`, which Cloudflare serves without waking the
 * Worker. The rest of the icons keep their 192px file and are drawn smaller.
 */
const DISHES = [
  "air-mata-kucing",
  "ais-kacang",
  "apam-balik",
  "asam-pedas",
  "ayam-goreng",
  "ayam-masak-merah",
  "ayam-penyet",
  "ayam-percik",
  "bak-chang",
  "bak-kut-teh",
  "banana-leaf-rice",
  "banh-mi",
  "bibimbap",
  "bubur-cha-cha",
  "cendol",
  "chapati",
  "char-kuey-teow",
  "char-siu-rice",
  "chee-cheong-fun",
  "chicken-rice",
  "claypot-rice",
  "cucur",
  "cucur-udang",
  "curry-mee",
  "curry-puff",
  "dim-sum",
  "durian",
  "fish-head-curry",
  "fried-chicken-bucket",
  "gulai",
  "half-boiled-eggs",
  "hokkien-mee",
  "ikan-bakar",
  "kaya-toast",
  "kerabu",
  "keropok-lekor",
  "ketupat",
  "kolo-mee",
  "kopi-o",
  "kuey-teow-soup",
  "kuih-lapis",
  "kuih-lapis-sarawak",
  "laksa",
  "laksam",
  "loh-bak",
  "lontong",
  "lor-mee",
  "masak-lemak",
  "mee-goreng",
  "mee-hoon-goreng",
  "mee-kolok",
  "mee-rebus",
  "mee-siam",
  "milo-ais",
  "moo-ping",
  "murtabak",
  "nasi-briyani",
  "nasi-campur",
  "nasi-dagang",
  "nasi-goreng",
  "nasi-kandar",
  "nasi-kerabu",
  "nasi-lemak",
  "nasi-tomato",
  "nasi-ulam",
  "ondeh-ondeh",
  "otak-otak",
  "pad-thai",
  "pan-mee",
  "pau",
  "pau-daging",
  "pisang-goreng",
  "popiah",
  "pulut-panggang",
  "ramly-burger",
  "rendang",
  "roast-duck-rice",
  "rojak",
  "roti-canai",
  "roti-jala",
  "roti-john",
  "roti-telur",
  "sambal-udang",
  "samosa",
  "satay-celup",
  "sirap-limau",
  "soto",
  "sup-kambing",
  "sup-tulang",
  "tauhu-bakar",
  "teh-o-ais-limau",
  "teh-tarik",
  "thosai",
  "tomyam",
  "wantan-mee",
  "yong-tau-foo",
];

const FOOD = [
  "baguette",
  "beef-slices",
  "boiled-egg",
  "bun",
  "chicken-drumstick",
  "chicken-nugget",
  "chilli",
  "chopsticks",
  "coconut",
  "coffee",
  "cooking-pot",
  "crab",
  "crepe",
  "custard-tart",
  "duck",
  "dumpling",
  "egg-noodles",
  "empty-plate",
  "fish",
  "fish-cake",
  "fish-fillet",
  "flat-rice-noodles",
  "fried-egg",
  "frying-pan",
  "glass-noodles",
  "glutinous-rice",
  "grilled-chicken",
  "kitchen-scale",
  "lentils",
  "mango",
  "measuring-cup",
  "meatball",
  "noodle-bowl",
  "omelette",
  "pancakes",
  "papaya",
  "peanuts",
  "pineapple-tart",
  "plate-rice",
  "pork-belly",
  "porridge",
  "portion-plate",
  "prawn",
  "rice-bowl",
  "rice-grains",
  "rice-vermicelli",
  "roti",
  "sambal-jar",
  "satay",
  "shaved-ice",
  "spring-roll",
  "steamer",
  "straw-cup",
  "sushi-roll",
  "takeaway-packet",
  "teapot",
  "tiffin-carrier",
  "toast",
  "tofu",
  "tray",
  "vegetables",
  "water-glass",
];

const LARGE = new Set([
  ...DISHES.map((name) => `dishes/${name}`),
  ...FOOD.map((name) => `food/${name}`),
]);

/**
 * Better pictures for the dishes this site shows big.
 *
 * The catalogue picks an icon for a 40px row, where a dish and what it is made
 * of look alike: pad thai has the stack of rice noodles, gimbap a few grains
 * of rice, chilli crab a chilli. At half a screen those are a pile of towels,
 * some pebbles and a chilli. So the market tables' dishes are drawn here as
 * the nearest plated one in the same set. The numbers are never touched.
 */
const PLATED: Record<string, string> = {
  "adobong-manok": "dishes/ayam-percik",
  "ambul-thiyal": "dishes/ikan-bakar",
  "bakso-malang": "dishes/yong-tau-foo",
  "banh-mi-thit-nguoi": "dishes/banh-mi",
  "banh-xeo-mien-trung": "dishes/apam-balik",
  "bbq-chicken-yangnyeom": "dishes/ayam-masak-merah",
  "beijing-zhajiang-mian": "dishes/pan-mee",
  "bicol-express": "dishes/gulai",
  "braised-stinky-tofu": "dishes/tauhu-bakar",
  "bukkake-udon": "dishes/mee-rebus",
  "bulgogi-deopbap": "dishes/char-siu-rice",
  "bun-cha-ca-quy-nhon": "dishes/kuey-teow-soup",
  "chamchi-gimbap": "food/sushi-roll",
  "chamchi-kimchi-jjigae": "dishes/tomyam",
  "chicken-kottu-roti": "dishes/nasi-goreng",
  "chilli-crab": "food/crab",
  "chongqing-xiaomian": "dishes/curry-mee",
  "dal-makhani": "dishes/claypot-rice",
  "dan-dan-mian": "dishes/kolo-mee",
  "danzai-noodles": "dishes/kolo-mee",
  "doenjang-jjigae": "dishes/claypot-rice",
  "egg-hopper": "dishes/roti-telur",
  "fried-carrot-cake-black-chai-tow-kway": "dishes/tauhu-bakar",
  "gado-gado": "dishes/rojak",
  "gaeng-massaman-neua": "dishes/sup-kambing",
  "goi-cuon-chay": "dishes/popiah",
  "gua-bao": "dishes/pau-daging",
  "gudeg-komplit": "dishes/nasi-campur",
  "halwa-puri": "dishes/chapati",
  "hiyashi-chuka": "dishes/wantan-mee",
  "hong-kong-curry-beef-brisket-rice": "dishes/nasi-kandar",
  "hong-kong-french-toast": "dishes/kaya-toast",
  "hong-kong-milk-tea": "dishes/teh-tarik",
  "hong-kong-roast-goose": "food/duck",
  huiguorou: "dishes/loh-bak",
  "idli-podi": "dishes/pau",
  "japchae-bap": "dishes/mee-hoon-goreng",
  "jeyuk-deopbap": "dishes/roast-duck-rice",
  "kare-kare": "dishes/masak-lemak",
  "ketoprak-jakarta": "dishes/tauhu-bakar",
  "khao-niao-mamuang": "food/mango",
  "khao-pad-poo": "dishes/nasi-goreng",
  "kung-po-chicken": "dishes/ayam-masak-merah",
  laziji: "dishes/ayam-goreng",
  "lechon-kawali": "dishes/loh-bak",
  "ma-po-tofu": "dishes/tauhu-bakar",
  "masala-chai": "dishes/teh-tarik",
  "mi-quang": "dishes/pan-mee",
  "okonomiyaki-osaka": "dishes/murtabak",
  "pad-krapao-moo-sap": "food/plate-rice",
  "pad-see-ew-moo": "dishes/char-kuey-teow",
  "pad-thai-moo": "dishes/pad-thai",
  "pancit-canton-eb25914b": "dishes/mee-hoon-goreng",
  "paneer-butter-masala": "dishes/masak-lemak",
  "pecel-madiun": "dishes/kerabu",
  "phuc-long-ca-phe-sua-a": "dishes/milo-ais",
  "plain-hopper": "food/crepe",
  "pork-katsu-curry-rice": "dishes/nasi-kandar",
  "portuguese-chicken-rice": "dishes/chicken-rice",
  "roast-duck": "food/duck",
  "roghni-naan": "dishes/chapati",
  "satay-bee-hoon": "dishes/mee-rebus",
  "shanghai-hongshao-tipang": "dishes/ayam-percik",
  "sinigang-na-baboy": "dishes/bak-kut-teh",
  "sisig-na-baboy": "food/frying-pan",
  "som-tam-pu": "dishes/kerabu",
  "sri-lankan-dhal-curry": "dishes/masak-lemak",
  "string-hopper-pilaf": "dishes/mee-hoon-goreng",
  "sushiro-salmon-nigiri": "food/sushi-roll",
  "taiwanese-beef-noodle-soup": "dishes/curry-mee",
  "taiwanese-fried-chicken-cutlet": "dishes/ayam-goreng",
  "taiwanese-scallion-pancake": "dishes/roti-telur",
  tteokbokki: "dishes/chee-cheong-fun",
  "yuxiang-rousi": "dishes/rendang",
};

/** The same, for a raw ingredient standing in for any dish somebody types. */
const COOKED: Record<string, string> = {
  "food/egg-noodles": "dishes/mee-kolok",
  "food/flat-rice-noodles": "dishes/char-kuey-teow",
  "food/glass-noodles": "dishes/mee-hoon-goreng",
  "food/rice-grains": "food/rice-bowl",
  "food/rice-vermicelli": "dishes/mee-hoon-goreng",
};

/** What a dish with no drawing of its own is served on. */
const FALLBACK = "food/portion-plate";

/** The slug is what earns a dish its better picture; an icon alone still works. */
type Drawn = Pick<CatalogueFood, "icon_name" | "icon_set"> & { slug?: string };

/** `set/name`, the way both tables above are keyed. */
function iconFor({ icon_name, icon_set, slug }: Drawn): string {
  const plated = slug ? PLATED[slug] : undefined;
  if (plated) return plated;
  if (!icon_name || !icon_set) return FALLBACK;

  const icon = `${icon_set}/${icon_name}`;
  return COOKED[icon] ?? icon;
}

/** The picture for a catalogue row, and whether it can be drawn big. */
export function plateFor(
  food: Drawn,
  thumb = false,
): { large: boolean; src: string } {
  const icon = iconFor(food);

  return !thumb && LARGE.has(icon)
    ? { large: true, src: `/dishes/large/${icon.split("/")[1]}.webp` }
    : { large: false, src: `/icons/${icon}.png` };
}

/**
 * The colour a dish brings with it, for whatever it is standing on: the hue
 * `.tint` in `globals.css` is mixed from. One with no large picture has none,
 * and `.tint` falls back to the page's own.
 */
export function tintOf(food: Drawn): CSSProperties {
  const hue = TINTS[iconFor(food).split("/")[1]];
  return hue === undefined ? {} : ({ "--hue": hue } as CSSProperties);
}
