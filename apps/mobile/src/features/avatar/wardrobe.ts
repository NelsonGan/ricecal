import type { Json } from '@/lib/database.types'

/**
 * What the avatar can wear (README: The avatar on Today).
 *
 * Every item is one or two images on the shared canvas in `layers.generated.ts`,
 * and an id here is the stable name saved in `user_settings.avatar`. Renaming
 * an id is deleting it: an outfit saved under the old name falls back to that
 * slot's default on every phone.
 */

export type AvatarBase = 'guy' | 'girl'

export const BASES: readonly AvatarBase[] = ['guy', 'girl']

/** The slots in the order the customise screen offers them. */
export const SLOTS = [
  'hair',
  'face',
  'top',
  'bottom',
  'shoes',
  'headwear',
  'accessory',
  'held',
] as const
export type Slot = (typeof SLOTS)[number]

/** Every item id per slot, both bases together, in display order. */
export const WARDROBE = {
  hair: [
    'bedhead',
    'side-part',
    'buzz',
    'curtain',
    'curly',
    'spiky',
    'quiff',
    'two-block',
    'afro',
    'bowl',
    'slick-back',
    'mullet',
    'chopstick-bun',
    'long',
    'bob',
    'braids',
    'ponytail',
    'wavy',
    'pigtails',
    'space-buns',
    'pixie',
    'hime',
    'side-braid',
    'half-up',
    'curls',
  ],
  face: [
    'freckles',
    'sunburn',
    'beauty-mark',
    'blush-lines',
    'glitter',
    'bindi',
    'stubble',
    'moustache',
    'handlebar',
    'goatee',
    'beard',
    'milk-moustache',
    'rice',
    'sambal',
    'plaster',
    'nose-plaster',
    'star-sticker',
    'heart-sticker',
    'whiskers',
    'sport-paint',
    'flag-paint',
  ],
  top: [
    'tee',
    'batik',
    'hibiscus',
    'stripe',
    'overshirt',
    'raglan',
    'jersey',
    'gingham',
    'puff',
    'hoodie',
    'polo',
    'singlet',
    'tie-dye',
    'flannel',
    'denim-jacket',
    'varsity',
    'cardigan',
    'sweater-vest',
    'sailor',
    'chef',
    'baju-melayu',
    'kurta',
    'kurung',
    'kebaya',
    'cheongsam',
  ],
  bottom: [
    'shorts',
    'denim',
    'track',
    'chinos',
    'cargo',
    'board-shorts',
    'swim',
    'bike-shorts',
    'jeans',
    'joggers',
    'corduroy',
    'wide-leg',
    'pajama',
    'harem',
    'culottes',
    'sarong',
    'samping',
    'veshti',
    'skirt',
    'denim-skirt',
    'tennis-skirt',
    'plaid-skirt',
    'tiered-skirt',
    'maxi-skirt',
    'kain-batik',
  ],
  shoes: [
    'sneakers',
    'green',
    'yellow',
    'black',
    'pink',
    'gold',
    'high-tops',
    'running',
    'slip-on',
    'platform',
    'loafers',
    'boots',
    'hiking',
    'rain-boots',
    'football',
    'mary-janes',
    'flats',
    'selipar',
    'sandals',
    'socks-sandals',
    'slides',
    'jelly',
    'clogs',
    'terompah',
    'slippers',
  ],
  headwear: [
    'cap',
    'back-cap',
    'bucket',
    'flower-bucket',
    'frog',
    'beanie',
    'cat-beanie',
    'bobble',
    'beret',
    'newsboy',
    'fedora',
    'cowboy',
    'straw',
    'terendak',
    'bandana',
    'helmet',
    'chef',
    'graduation',
    'songkok',
    'kopiah',
    'tengkolok',
    'tudung',
    'tudung-navy',
    'tudung-sage',
    'tudung-cream',
  ],
  accessory: [
    'glasses',
    'square-glasses',
    'cat-eye',
    'monocle',
    'shades',
    'aviators',
    'heart-shades',
    'star-shades',
    'goggles',
    'sleep-mask',
    'headphones',
    'sweatband',
    'headband',
    'bow',
    'hair-clips',
    'cat-ears',
    'bunny-ears',
    'flower',
    'frangipani',
    'jasmine',
    'flower-crown',
    'hoops',
    'pencil',
    'halo',
    'sprout',
  ],
  held: [
    'teh-tarik',
    'ice-bag',
    'bubble-tea',
    'water-bottle',
    'satay',
    'drumstick',
    'corn',
    'karipap',
    'apam-balik',
    'nasi-lemak',
    'ketupat',
    'chopsticks',
    'ais-krim',
    'ice-cream',
    'lollipop',
    'cotton-candy',
    'mango',
    'banana',
    'durian',
    'spatula',
    'dumbbell',
    'badminton',
    'flag',
    'sunflower',
    'lantern',
  ],
} as const satisfies Record<Slot, readonly string[]>

export type ItemId<S extends Slot> = (typeof WARDROBE)[S][number]

type Wardrobe = { readonly [S in Slot]: readonly ItemId<S>[] }

/** Everything in a slot except what one base leaves out, in display order. */
function except<S extends Slot>(slot: S, left: readonly ItemId<S>[]): readonly ItemId<S>[] {
  return (WARDROBE[slot] as readonly ItemId<S>[]).filter((item) => !left.includes(item))
}

/** The guy's hairstyles and the girl's: each keeps the ones drawn for them. */
const GUY_HAIR: readonly ItemId<'hair'>[] = [
  'bedhead',
  'side-part',
  'buzz',
  'curtain',
  'curly',
  'spiky',
  'quiff',
  'two-block',
  'afro',
  'bowl',
  'slick-back',
  'mullet',
]

/**
 * What each base can wear. The two share one body, so any piece would fit
 * either, but a wardrobe is a choice of what the character would wear: no
 * skirt or tudung on the guy, no kain pelikat or songkok on the girl, a beard
 * only on the guy, and each keeps the hairstyles drawn for them.
 */
const FOR_BASE: Record<AvatarBase, Wardrobe> = {
  guy: {
    hair: GUY_HAIR,
    face: except('face', ['glitter', 'bindi']),
    top: except('top', ['puff', 'cardigan', 'sailor', 'kurung', 'kebaya', 'cheongsam']),
    bottom: except('bottom', [
      'culottes',
      'skirt',
      'denim-skirt',
      'tennis-skirt',
      'plaid-skirt',
      'tiered-skirt',
      'maxi-skirt',
      'kain-batik',
    ]),
    shoes: except('shoes', ['platform', 'mary-janes', 'flats', 'jelly']),
    headwear: except('headwear', ['tudung', 'tudung-navy', 'tudung-sage', 'tudung-cream']),
    accessory: except('accessory', [
      'cat-eye',
      'headband',
      'bow',
      'hair-clips',
      'flower',
      'jasmine',
      'flower-crown',
      'hoops',
    ]),
    held: WARDROBE.held,
  },
  girl: {
    hair: except('hair', GUY_HAIR),
    face: except('face', ['stubble', 'moustache', 'handlebar', 'goatee', 'beard']),
    top: except('top', ['baju-melayu', 'kurta']),
    bottom: except('bottom', ['sarong', 'samping', 'veshti']),
    shoes: WARDROBE.shoes,
    headwear: except('headwear', ['songkok', 'kopiah', 'tengkolok']),
    accessory: WARDROBE.accessory,
    held: WARDROBE.held,
  },
}

/** The items a base can wear in a slot, in display order. */
export function itemsFor<S extends Slot>(base: AvatarBase, slot: S): readonly ItemId<S>[] {
  return FOR_BASE[base][slot] as readonly ItemId<S>[]
}

/** Slots that can be empty. The rest always draw something. */
export const OPTIONAL: Record<Slot, boolean> = {
  hair: false,
  face: true,
  top: false,
  bottom: false,
  shoes: false,
  headwear: true,
  accessory: true,
  held: true,
}

/** Headwear that covers the hair, the ears and the neck. */
export const HIDES_HAIR: ReadonlySet<string> = new Set([
  'tudung',
  'tudung-navy',
  'tudung-sage',
  'tudung-cream',
])

/**
 * Extras worn on the crown or the forehead, where every hat sits: under one
 * they showed as ear tips or a bow poking out past the brim, or a goggle strap
 * across the face of a tudung, so a hat hides them.
 */
const ON_CROWN: ReadonlySet<string> = new Set([
  'goggles',
  'sleep-mask',
  'sweatband',
  'headband',
  'hair-clips',
  'bow',
  'flower-crown',
  'cat-ears',
  'bunny-ears',
  'halo',
  'sprout',
])

/**
 * Extras on the hair or the ears, which a tudung covers too: with one they
 * showed as fragments at the edge of the hood.
 */
const ON_EARS: ReadonlySet<string> = new Set(['flower', 'frangipani', 'jasmine', 'hoops', 'pencil'])

/**
 * What a brim or a cuff over the ears covers. A straw hat or a terendak left a
 * pencil, a flower or jasmine as a fragment under its edge and drew a
 * headphone band as a ring floating around the crown; a bucket, frog or knit
 * hat's edge or a mortarboard's tassel leaves only the tip of a pencil, while
 * a flower still reads as tucked under it. Hoops hang below every brim.
 */
const BEHIND_EAR = ['flower', 'frangipani', 'jasmine', 'pencil']
const UNDER_BRIM: Readonly<Record<string, ReadonlySet<string>>> = {
  straw: new Set([...BEHIND_EAR, 'headphones']),
  terendak: new Set([...BEHIND_EAR, 'headphones']),
  bucket: new Set(['pencil']),
  'flower-bucket': new Set(['pencil']),
  frog: new Set(['pencil']),
  beanie: new Set(['pencil']),
  graduation: new Set(['pencil']),
}

/** Whether this headwear hides this extra, which is then kept but not drawn. */
export function hidesAccessory(headwear: string | null, accessory: string | null): boolean {
  if (headwear === null || accessory === null) return false
  return (
    ON_CROWN.has(accessory) ||
    (HIDES_HAIR.has(headwear) && ON_EARS.has(accessory)) ||
    (UNDER_BRIM[headwear]?.has(accessory) ?? false)
  )
}

/**
 * Hairstyles gathered into buns on top of the head, which a hat hides whole:
 * they are cut along the hat's flat hair line. Every other hairstyle is cut
 * along the hat's own lower edge, so hair wider than the hat comes out from
 * under it instead of being sliced flat where the line crossed it; a bun cut
 * that way left its loose strands standing up beside the hat.
 * `scripts/avatar-clips.mjs` reads this list.
 */
export const BUNS: ReadonlySet<string> = new Set(['chopstick-bun', 'space-buns'])

/**
 * Hairstyles tied in bunches beside the head, which stand whole beside a hat
 * rather than being cut where it ends. Every other hairstyle is hidden above
 * the hat's edge across the hat's whole width: let out beside the crown, its
 * side tufts stood above the brim like horns. `scripts/avatar-clips.mjs`
 * reads this list.
 */
export const BUNCHES: ReadonlySet<string> = new Set(['pigtails', 'ponytail'])

/**
 * Bunches that rise from behind the head, over which a hat is simply drawn:
 * nothing of them is hidden. Cut where the crown ends, a ponytail was chopped
 * straight down its root; drawn whole, it rises from behind the hat.
 */
export const BEHIND_HAT: ReadonlySet<string> = new Set(['ponytail'])

export type Outfit = {
  base: AvatarBase
  hair: ItemId<'hair'>
  face: ItemId<'face'> | null
  top: ItemId<'top'>
  bottom: ItemId<'bottom'>
  shoes: ItemId<'shoes'>
  headwear: ItemId<'headwear'> | null
  accessory: ItemId<'accessory'> | null
  held: ItemId<'held'> | null
}

/** Each base's own hair: the chill guy's bedhead and the girl's chopstick bun. */
const DEFAULT_HAIR: Record<AvatarBase, ItemId<'hair'>> = {
  guy: 'bedhead',
  girl: 'chopstick-bun',
}

/** The plain outfit from the brief: pandan tee, brown shorts, white sneakers. */
export function defaultOutfit(base: AvatarBase): Outfit {
  return {
    base,
    hair: DEFAULT_HAIR[base],
    face: null,
    top: 'tee',
    bottom: 'shorts',
    shoes: 'sneakers',
    headwear: null,
    accessory: null,
    held: null,
  }
}

function pick<S extends Slot>(base: AvatarBase, slot: S, value: unknown): ItemId<S> | undefined {
  return typeof value === 'string' && (itemsFor(base, slot) as readonly string[]).includes(value)
    ? (value as ItemId<S>)
    : undefined
}

/**
 * The stored object, read defensively. An id this build does not know, one the
 * base does not wear, or anything malformed falls back to the slot's default
 * rather than drawing nothing.
 */
export function parseOutfit(stored: unknown, fallbackBase: AvatarBase): Outfit {
  const value = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}
  const record = value as Record<string, unknown>
  const base: AvatarBase =
    record.base === 'guy' || record.base === 'girl' ? record.base : fallbackBase
  const fallback = defaultOutfit(base)
  return {
    base,
    hair: pick(base, 'hair', record.hair) ?? fallback.hair,
    face: pick(base, 'face', record.face) ?? null,
    top: pick(base, 'top', record.top) ?? fallback.top,
    bottom: pick(base, 'bottom', record.bottom) ?? fallback.bottom,
    shoes: pick(base, 'shoes', record.shoes) ?? fallback.shoes,
    headwear: pick(base, 'headwear', record.headwear) ?? null,
    accessory: pick(base, 'accessory', record.accessory) ?? null,
    held: pick(base, 'held', record.held) ?? null,
  }
}

/**
 * What is stored: the outfit as it is shown, slot by slot, laid over what was
 * stored before. A slot left as it was keeps its stored value even when this
 * build does not know it, and so does a slot this build has never heard of: a
 * later version's beard or lantern reads here as nothing, and saving a new
 * base from this phone must not wipe it from the account.
 *
 * `touched` names the slots chosen on this phone, which are written even when
 * the choice reads the same as the stored value (the default picked over an
 * unknown hairstyle). A hat and an extra are written together, because one can
 * hide the other: a kept hat this build cannot see must not hide the extra
 * chosen under it.
 */
export function serialiseOutfit(
  outfit: Outfit,
  stored?: unknown,
  touched: ReadonlySet<string> = new Set(),
): Json {
  const before =
    stored && typeof stored === 'object' && !Array.isArray(stored)
      ? (stored as { [key: string]: Json | undefined })
      : {}
  const read = parseOutfit(before, outfit.base)
  const out: { [key: string]: Json | undefined } = { ...before }
  const paired = touched.has('headwear') || touched.has('accessory')
  for (const key of Object.keys(outfit) as (keyof Outfit)[]) {
    const chosen = touched.has(key) || (paired && (key === 'headwear' || key === 'accessory'))
    if (chosen || !(key in before) || outfit[key] !== read[key]) out[key] = outfit[key]
  }
  return out
}

/**
 * The outfit on another base. What the new base also wears stays on; the rest
 * becomes its default (the guy's bedhead for the girl's bun, shorts for a
 * skirt, no tudung).
 */
export function withBase(outfit: Outfit, base: AvatarBase): Outfit {
  if (base === outfit.base) return outfit
  return parseOutfit({ ...outfit, base }, base)
}

/** The outfit with one slot changed. */
export function withItem(outfit: Outfit, slot: Slot, item: string | null): Outfit {
  return { ...outfit, [slot]: item } as Outfit
}

/** How many tiles a free account may choose in each slot: the grid's first row. */
export const FREE_TILES = 4

/**
 * What a slot offers, tile by tile, in the order the customise grid draws it:
 * "none" first where the slot can be empty, then the base's pieces.
 */
export function tilesFor(base: AvatarBase, slot: Slot): (string | null)[] {
  return [...(OPTIONAL[slot] ? [null] : []), ...(itemsFor(base, slot) as readonly string[])]
}

/**
 * Whether a free account may wear `item`: it is in the first row of its
 * slot's grid. Each slot's default is its first tile, so the plain outfit is
 * always free. Postgres holds the same list (`private.avatar_free_items`) and
 * enforces it on the outfit other people see; a test keeps the two in step.
 */
export function isFreeItem(base: AvatarBase, slot: Slot, item: string | null): boolean {
  return tilesFor(base, slot).slice(0, FREE_TILES).includes(item)
}

/**
 * What a free account wears: whatever of the saved outfit is in each slot's
 * first row, and the slot's default for the rest. The saved outfit is kept,
 * so the rest comes back the day the subscription does.
 */
export function freeOutfit(outfit: Outfit): Outfit {
  const fallback = defaultOutfit(outfit.base)
  const out = { ...outfit }
  for (const slot of SLOTS) {
    if (!isFreeItem(outfit.base, slot, outfit[slot])) Object.assign(out, { [slot]: fallback[slot] })
  }
  return out
}

/**
 * What a free account saves: the outfit saved before (on the base now
 * chosen), with the slots changed on this screen laid over it. A Pro piece
 * saved under a subscription that has lapsed stays saved, rather than being
 * written over by the default the screen shows in its place.
 */
export function freeSave(
  saved: Outfit,
  shown: Outfit,
  current: Outfit,
  touched: ReadonlySet<string>,
): Outfit {
  const from = withBase(shown, current.base)
  const out = { ...withBase(saved, current.base) }
  for (const slot of SLOTS) {
    if (touched.has(slot) || current[slot] !== from[slot])
      Object.assign(out, { [slot]: current[slot] })
  }
  // A hat chosen here over a Pro extra kept from before (a bucket over a
  // pencil) would hide it unseen, as `choose` never lets a save do; the same
  // for an extra chosen under a kept Pro hat.
  if (hidesAccessory(out.headwear, out.accessory)) {
    if (touched.has('headwear') && !touched.has('accessory')) out.accessory = null
    else if (touched.has('accessory') && !touched.has('headwear')) out.headwear = null
  }
  return out
}
