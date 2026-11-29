import type { AvatarCrop } from './AvatarFigure'
import { AVATAR_LAYERS, type AvatarLayerName } from './layers.generated'
import { hidesAccessory, type Outfit, type Slot } from './wardrobe'

/**
 * The part of the figure each slot's tiles show, on the avatar canvas: the
 * head for hair, the feet for shoes. Square, because the tiles are.
 */
export const CROPS: Record<Slot, AvatarCrop> = {
  hair: { x: 58, y: 0, w: 380, h: 380 },
  face: { x: 98, y: 100, w: 300, h: 300 },
  headwear: { x: 58, y: 0, w: 380, h: 380 },
  accessory: { x: 96, y: 70, w: 380, h: 380 },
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
 * The slot's crop, grown into a larger square where a piece reaches past it:
 * a chef's toque or bunny ears above the head, a long lantern below the hand.
 * A piece that fits keeps the slot's crop, so a flower is not shown tiny.
 * Pigtails past the sides and a beard below the chin grow it too. A hat tile
 * also fits the extra still worn under it (`worn`), so the None tile does not
 * cut the tips off bunny ears.
 */
export function tileCrop(slot: Slot, item: string | null, worn?: Outfit): AvatarCrop {
  const crop = CROPS[slot]
  const extra =
    slot === 'headwear' && worn?.accessory && !hidesAccessory(item, worn.accessory)
      ? pieceLayers('accessory', worn.accessory)
      : []
  const layers = [...(item ? pieceLayers(slot, item) : []), ...extra]
  if (layers.length === 0) return crop
  const boxes = layers.map((name) => AVATAR_LAYERS[name])
  const left = Math.min(...boxes.map((box) => box.x))
  const top = Math.min(...boxes.map((box) => box.y))
  const place = {
    x: left,
    y: top,
    w: Math.max(...boxes.map((box) => box.x + box.w)) - left,
    // Hair is shown on the head: long hair down the back runs off the bottom
    // of its tile on purpose, and only its sides and crown must fit.
    h:
      (slot === 'hair'
        ? Math.min(crop.y + crop.h, Math.max(...boxes.map((box) => box.y + box.h)))
        : Math.max(...boxes.map((box) => box.y + box.h))) - top,
  }
  const fits =
    place.x >= crop.x &&
    place.y >= crop.y &&
    place.x + place.w <= crop.x + crop.w &&
    place.y + place.h <= crop.y + crop.h
  if (fits) return crop
  const x0 = Math.min(crop.x, place.x - TILE_MARGIN)
  const y0 = Math.min(crop.y, place.y - TILE_MARGIN)
  const x1 = Math.max(crop.x + crop.w, place.x + place.w + TILE_MARGIN)
  const y1 = Math.max(crop.y + crop.h, place.y + place.h + TILE_MARGIN)
  const side = Math.max(x1 - x0, y1 - y0)
  return {
    x: x0 - (side - (x1 - x0)) / 2,
    y: y0 - (side - (y1 - y0)) / 2,
    w: side,
    h: side,
  }
}
