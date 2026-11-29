import type { AvatarCrop } from './AvatarFigure'
import { AVATAR_LAYERS, type AvatarLayerName } from './layers.generated'
import { type AvatarBase, BASES, itemsFor, type Outfit, SLOTS, type Slot } from './wardrobe'

/**
 * The part of the figure each slot's tiles show, on the avatar canvas: the
 * head for hair, the feet for shoes. Square, because the tiles are. The head
 * slots are centred on the face (x 248); an extra's crop once sat to the right
 * for a flower behind the ear and left the head against the tile's left edge.
 */
export const CROPS: Record<Slot, AvatarCrop> = {
  hair: { x: 58, y: 0, w: 380, h: 380 },
  face: { x: 98, y: 100, w: 300, h: 300 },
  headwear: { x: 58, y: 0, w: 380, h: 380 },
  accessory: { x: 58, y: 0, w: 380, h: 380 },
  top: { x: 108, y: 330, w: 280, h: 280 },
  bottom: { x: 108, y: 470, w: 280, h: 280 },
  shoes: { x: 138, y: 548, w: 220, h: 220 },
  held: { x: 165, y: 368, w: 300, h: 300 },
}

/** Room left around a piece that does not fit its slot's crop. */
const TILE_MARGIN = 10

/** The layers that show a piece on its own, for working out its tile. */
function pieceLayers(slot: Slot, item: string): AvatarLayerName[] {
  const names: Partial<Record<Slot, string[]>> = {
    hair: [`hair-${item}-front`, `hair-${item}-back`],
    face: [`mark-${item}`],
    headwear: [`hat-${item}`],
    accessory: [`acc-${item}`],
    held: [`held-${item}`],
  }
  return (names[slot] ?? []).filter((name): name is AvatarLayerName => name in AVATAR_LAYERS)
}

/**
 * `crop` grown into the smallest square that also holds every layer, kept
 * centred on what it had to take in. Hair is shown on the head: long hair down
 * the back runs off the bottom of its tile on purpose, and only its sides and
 * crown must fit.
 */
function grow(crop: AvatarCrop, layers: AvatarLayerName[], clipBottom: boolean): AvatarCrop {
  if (layers.length === 0) return crop
  const boxes = layers.map((name) => AVATAR_LAYERS[name])
  const left = Math.min(...boxes.map((box) => box.x))
  const top = Math.min(...boxes.map((box) => box.y))
  const right = Math.max(...boxes.map((box) => box.x + box.w))
  const lowest = Math.max(...boxes.map((box) => box.y + box.h))
  const bottom = clipBottom ? Math.min(crop.y + crop.h, lowest) : lowest
  const fits =
    left >= crop.x && top >= crop.y && right <= crop.x + crop.w && bottom <= crop.y + crop.h
  if (fits) return crop
  const x0 = Math.min(crop.x, left - TILE_MARGIN)
  const y0 = Math.min(crop.y, top - TILE_MARGIN)
  const x1 = Math.max(crop.x + crop.w, right + TILE_MARGIN)
  const y1 = Math.max(crop.y + crop.h, bottom + TILE_MARGIN)
  const side = Math.max(x1 - x0, y1 - y0)
  return {
    x: x0 - (side - (x1 - x0)) / 2,
    y: y0 - (side - (y1 - y0)) / 2,
    w: side,
    h: side,
  }
}

/** Each base's crop per slot, grown to hold every piece that base is offered. */
const SLOT_CROPS = Object.fromEntries(
  BASES.map((base) => [
    base,
    Object.fromEntries(
      SLOTS.map((slot) => [
        slot,
        grow(
          CROPS[slot],
          (itemsFor(base, slot) as readonly string[]).flatMap((item) => pieceLayers(slot, item)),
          slot === 'hair',
        ),
      ]),
    ),
  ]),
) as Record<AvatarBase, Record<Slot, AvatarCrop>>

/**
 * The one window every tile of a slot shows: the slot's crop, grown into a
 * larger square that holds the widest and tallest pieces the base is offered
 * (pigtails, a straw hat, bunny ears, a beard). Every tile in the grid shares
 * it, so the head sits at the same size and place in each and only the piece
 * changes; a crop fitted to each piece zoomed the beard out beside a close-up
 * moustache. A hat tile also fits the extra still worn under it, so the None
 * tile does not cut the tips off bunny ears.
 */
export function tileCrop(slot: Slot, worn: Outfit): AvatarCrop {
  const crop = SLOT_CROPS[worn.base][slot]
  if (slot !== 'headwear' || !worn.accessory) return crop
  return grow(crop, pieceLayers('accessory', worn.accessory), false)
}
