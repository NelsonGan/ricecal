import { EDGES, HAIR_CROWNS, HAIR_SCRAPS, SPANS } from './clips.generated'
import { AVATAR_LAYERS, type AvatarLayerName, HAT_HAIR_CLIP } from './layers.generated'
import type { ArmPose, Pose } from './mood'
import type { Bone } from './rig'
import { BEHIND_HAT, BUNS, HIDES_HAIR, hidesAccessory, type Outfit } from './wardrobe'

/**
 * The part of a layer another one covers, which is hidden rather than drawn
 * (`scripts/avatar-clips.mjs` measures it): hair under a hat, a boot under a
 * trouser leg.
 */
export type LayerClip = {
  /** Canvas row above which the layer is hidden: hair under a hat's flat line. */
  top?: number
  /** A drawing in `EDGES` whose lower edge the layer is hidden above. */
  edge?: string
  /**
   * For a hat's edge, the steps over the crown, where everything above it is
   * hidden; outside them only what the hat covers.
   */
  crown?: readonly [number, number]
  /** A bottom in `SPANS` the layer is hidden beside, row by row: the body's hips under it. */
  span?: string
  /** Canvas rectangles [x, y, w, h] hidden too: hair the cut left on its own. */
  scraps?: readonly (readonly [number, number, number, number])[]
}

export type StackEntry = {
  name: AvatarLayerName
  /** Draw order; lower is further back. Layers of one rank stack in arrival order. */
  z: number
  bone: Bone
  clip?: LayerClip
}

/**
 * How a hat cuts a hairstyle: above the hat's own lower edge over the crown,
 * or for buns above its flat hair line, less any scraps the cut leaves
 * floating. A ponytail rising from behind the head is not cut at all.
 */
function hairClip(hat: string | null, hair: string): LayerClip | undefined {
  const top = hat ? HAT_HAIR_CLIP[hat] : null
  if (!hat || top === null || top === undefined || BEHIND_HAT.has(hair)) return undefined
  const scraps = HAIR_SCRAPS[`${hat} ${hair}`]
  const edge = `hat-${hat}`
  if (!BUNS.has(hair) && edge in EDGES)
    return { edge, crown: HAIR_CROWNS[`${hat} ${hair}`], scraps }
  return { top, scraps }
}

/** Boots whose shaft rises past a long hem, hidden above the hem across the leg. */
const TALL_BOOTS: ReadonlySet<string> = new Set(['boots', 'hiking', 'rain-boots'])

/** Face details on the upper lip, drawn over glasses that reach down to it. */
const ON_LIP: ReadonlySet<string> = new Set(['moustache', 'handlebar', 'milk-moustache'])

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
  const push = (name: string, bone: Bone = 'root', clip?: LayerClip) => {
    z += 1
    if (has(name)) out.push(clip ? { name, z, bone, clip } : { name, z, bone })
  }
  const hat = outfit.headwear
  const hidesHair = hat !== null && HIDES_HAIR.has(hat)
  const clip = hidesHair ? undefined : hairClip(hat, outfit.hair)
  // A boot's shaft is hidden above the hem, so it never shows beside a leg narrower than it.
  const hem = `bottom-${outfit.bottom}`
  const boot = TALL_BOOTS.has(outfit.shoes) && `${hem}-boot` in EDGES
  const shoesClip = hem in EDGES ? { edge: boot ? `${hem}-boot` : hem } : undefined
  // A forearm drawn over the top goes under its sleeve, down to the hem. A
  // thumbs up is raised in front of the chest and the other sleeve, so it stays whole.
  const sleeves = `sleeves-top-${outfit.top}`
  const armClip = (arm: ArmPose) =>
    arm !== 'thumb' && sleeves in EDGES ? { edge: sleeves } : undefined
  // The body is hidden beside the bottom, so the briefs or a thigh never show past a slim one.
  const bodyClip = hem in SPANS ? { span: hem } : undefined
  const eating = pose.armR === 'eat'
  push(hidesHair ? '' : `hair-${outfit.hair}-back`, 'head', clip)
  push('body', 'root', bodyClip)
  push('head', 'head')
  push(hidesHair ? '' : 'ears', 'head')
  push(`arm-L-${pose.armL}-under`)
  push(eating ? '' : `arm-R-${pose.armR}-under`)
  push(`shoes-${outfit.shoes}`, 'root', shoesClip)
  push(`bottom-${outfit.bottom}`)
  push(`top-${outfit.top}`)
  // A tudung's drape lies on the shoulders like another garment and stays with
  // the body; only the hood turns with the head. It goes under the hands, so a
  // thumbs up or a satay in front of the chest is not hidden behind it.
  push(hat ? `hat-${hat}-drape` : '')
  // The holding hand's wrist goes behind what it holds and the fist in front,
  // so a corn cob or a racquet passes in front of the forearm. Drawn whole over
  // the item, the forearm cut a straight line across anything that reached it.
  // A rumbling tummy's marks sit beside the body, where a held dumbbell or
  // lollipop can be: drawn over everything they crossed it, so they go under
  // the hand and what it holds.
  // A dumbbell's plate sits right where they are, so with one in hand they are left out.
  const behind = pose.effect === 'rumble'
  const crowded = behind && pose.armR === 'hold' && outfit.held === 'dumbbell'
  push(behind && !crowded ? `fx-${pose.effect}` : '', 'fx')
  push(eating ? '' : `arm-R-${pose.armR}-wrist`, 'root', armClip(pose.armR))
  push(pose.armR === 'hold' && outfit.held ? `held-${outfit.held}` : '')
  push(`arm-L-${pose.armL}-over`, 'root', armClip(pose.armL))
  push(eating ? '' : `arm-R-${pose.armR}-over`, 'root', armClip(pose.armR))
  push(`face-${outfit.base}-${pose.face}`, 'head')
  // Freckles, a beard or a sticker sit on whichever expression the mood draws,
  // under a fringe that falls over the forehead. What sits on the upper lip
  // goes over glasses instead: a chibi's big lenses reach the lip, and under
  // them a milk moustache or a handlebar's curls were cut off by the rims.
  const onLip = outfit.face !== null && ON_LIP.has(outfit.face)
  push(outfit.face && !onLip ? `mark-${outfit.face}` : '', 'head')
  const covered = hidesAccessory(hat, outfit.accessory)
  const extra = outfit.accessory && !covered ? `acc-${outfit.accessory}` : ''
  // A sprout grows out of the hair: its stem runs down under the front hair,
  // so it stands on a bun or a flat buzz alike instead of floating at one height.
  const rooted = outfit.accessory !== null && ROOTED.has(outfit.accessory)
  push(rooted ? extra : '', 'head')
  push(hidesHair ? '' : `hair-${outfit.hair}-front`, 'head', clip)
  push(rooted ? '' : extra, 'head')
  push(onLip ? `mark-${outfit.face}` : '', 'head')
  push(hat ? `hat-${hat}` : '', 'head')
  // The spoon and the hand raised to the mouth are in front of everything,
  // hair falling over a shoulder and glasses included.
  push(eating && pose.spoon ? `held-spoon-${pose.spoon}` : '', 'armR')
  push(eating ? 'arm-R-eat-over' : '', 'armR')
  push(pose.effect && !behind ? `fx-${pose.effect}` : '', 'fx')
  return out
}
