import { AVATAR_LAYERS, type AvatarLayerName, HAT_HAIR_CLIP } from './layers.generated'
import type { Pose } from './mood'
import type { Bone } from './rig'
import { HIDES_HAIR, hidesAccessory, type Outfit } from './wardrobe'

export type StackEntry = {
  name: AvatarLayerName
  /** Draw order; lower is further back. Layers of one rank stack in arrival order. */
  z: number
  bone: Bone
  /** Canvas row above which this layer is hidden: hair under a hat. */
  clipTop?: number
}

/** Extras drawn under the front hair, rising out of it. */
const ROOTED: ReadonlySet<string> = new Set(['sprout'])

function has(name: string): name is AvatarLayerName {
  return name in AVATAR_LAYERS
}

/**
 * How far above the canvas this outfit reaches, in canvas units: a chef's
 * toque or bunny ears. A figure sized to fill its box leaves this much room
 * over the head, so the piece is not cut off by whatever is above it.
 */
export function headroom(outfit: Outfit): number {
  let top = 0
  const extra = hidesAccessory(outfit.headwear, outfit.accessory) ? null : outfit.accessory
  for (const name of [`hat-${outfit.headwear}`, `acc-${extra}`]) {
    if (has(name)) top = Math.min(top, AVATAR_LAYERS[name].y)
  }
  return -top
}

/**
 * The layers bottom to top, and the bone each moves with. The order is the
 * whole trick of the figure:
 *
 *   hair behind, body, head, ears, arms where a sleeve covers them, shoes,
 *   bottom, top, a tudung's drape, what the hand holds, arms in front of the
 *   clothes, face, face details, hair in front, glasses, headwear, the spoon
 *   and the eating arm, effects
 *
 * An arm at rest is cut in two (README: The avatar on Today, *How the layers
 * fit*): the part a sleeve covers sits under the top and the hand in front of
 * the body over it, so any top works with any pose. The eating arm is one
 * piece, raised in front of everything.
 */
export function buildStack(outfit: Outfit, pose: Pose): StackEntry[] {
  const out: StackEntry[] = []
  let z = 0
  const push = (name: string, bone: Bone = 'root', clipTop?: number) => {
    z += 1
    if (has(name)) out.push({ name, z, bone, clipTop })
  }
  const hat = outfit.headwear
  const hidesHair = hat !== null && HIDES_HAIR.has(hat)
  const clip = hat && !hidesHair ? (HAT_HAIR_CLIP[hat] ?? undefined) : undefined
  const eating = pose.armR === 'eat'
  push(hidesHair ? '' : `hair-${outfit.hair}-back`, 'head', clip)
  push('body')
  push('head', 'head')
  push(hidesHair ? '' : 'ears', 'head')
  push(`arm-L-${pose.armL}-under`)
  push(eating ? '' : `arm-R-${pose.armR}-under`)
  push(`shoes-${outfit.shoes}`)
  push(`bottom-${outfit.bottom}`)
  push(`top-${outfit.top}`)
  // A tudung's drape lies on the shoulders like another garment and stays with
  // the body; only the hood turns with the head. It goes under the hands, so a
  // thumbs up or a satay in front of the chest is not hidden behind it.
  push(hat ? `hat-${hat}-drape` : '')
  // The holding hand's wrist goes behind what it holds and the fist in front,
  // so a corn cob or a racquet passes in front of the forearm. Drawn whole over
  // the item, the forearm cut a straight line across anything that reached it.
  push(eating ? '' : `arm-R-${pose.armR}-wrist`)
  push(pose.armR === 'hold' && outfit.held ? `held-${outfit.held}` : '')
  push(`arm-L-${pose.armL}-over`)
  push(eating ? '' : `arm-R-${pose.armR}-over`)
  push(`face-${outfit.base}-${pose.face}`, 'head')
  // Freckles, a beard or a sticker sit on whichever expression the mood draws,
  // under a fringe that falls over the forehead.
  push(outfit.face ? `mark-${outfit.face}` : '', 'head')
  const covered = hidesAccessory(hat, outfit.accessory)
  const extra = outfit.accessory && !covered ? `acc-${outfit.accessory}` : ''
  // A sprout grows out of the hair: its stem runs down under the front hair,
  // so it stands on a bun or a flat buzz alike instead of floating at one height.
  const rooted = outfit.accessory !== null && ROOTED.has(outfit.accessory)
  push(rooted ? extra : '', 'head')
  push(hidesHair ? '' : `hair-${outfit.hair}-front`, 'head', clip)
  push(rooted ? '' : extra, 'head')
  push(hat ? `hat-${hat}` : '', 'head')
  // The spoon and the hand raised to the mouth are in front of everything,
  // hair falling over a shoulder and glasses included.
  push(eating && pose.spoon ? `held-spoon-${pose.spoon}` : '', 'armR')
  push(eating ? 'arm-R-eat-over' : '', 'armR')
  push(pose.effect ? `fx-${pose.effect}` : '', 'fx')
  return out
}
