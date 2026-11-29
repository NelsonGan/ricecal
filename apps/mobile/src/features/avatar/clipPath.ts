import { Skia, type SkPath } from '@shopify/react-native-skia'

import { EDGE_STEP, EDGES, SPAN_STEP, SPANS } from './clips.generated'
import { CANVAS } from './rig'
import type { LayerClip } from './stack'

/** Well past anything drawn, including what rises above the canvas or leans out of it. */
const FAR = 400

/**
 * The region a clip hides, in canvas units, as SVG path data. Every shape runs
 * clockwise, so where two overlap they stay hidden under the default fill.
 */
export function hiddenRegion(clip: LayerClip): string {
  const shapes: string[] = []
  const left = -FAR
  const right = CANVAS.width + FAR
  if (clip.top !== undefined) shapes.push(`M${left} ${-FAR}H${right}V${clip.top}H${left}Z`)
  const edge = clip.edge ? EDGES[clip.edge] : undefined
  if (edge && clip.crown) {
    // A hat: over the crown everything above its foot. Beside the crown the hat
    // is drawn over what it covers, so nothing more is hidden there and hair
    // wider than it stands beside it whole.
    const [from, to] = clip.crown
    for (let i = from; i <= to; i++) {
      const x = edge.x + i * EDGE_STEP
      shapes.push(`M${x} ${-FAR}H${x + EDGE_STEP}V${edge.bottoms[i]}H${x}Z`)
    }
  } else if (edge) {
    // Above the edge, stepped as it was measured, and carried on out to either
    // side at the height of its ends, so a boot is hidden beside a hem too.
    const end = edge.x + edge.bottoms.length * EDGE_STEP
    const last = edge.bottoms[edge.bottoms.length - 1]
    let d = `M${left} ${-FAR}H${right}V${last}H${end}`
    for (let i = edge.bottoms.length - 1; i >= 0; i--) {
      const x = edge.x + i * EDGE_STEP
      d += `V${edge.bottoms[i]}H${x}`
    }
    shapes.push(`${d}H${left}Z`)
  }
  const span = clip.span ? SPANS[clip.span] : undefined
  if (span) {
    // Either side of the bottom, down its outline and back out to the far edge.
    const rows = span.left.map((_, i) => span.y + i * SPAN_STEP)
    const bottom = rows[rows.length - 1] + SPAN_STEP
    let d = `M${left} ${span.y}`
    rows.forEach((y, i) => {
      d += `L${span.left[i]} ${y}`
    })
    shapes.push(`${d}L${span.left[span.left.length - 1]} ${bottom}L${left} ${bottom}Z`)
    d = `M${right} ${span.y}L${right} ${bottom}L${span.right[span.right.length - 1]} ${bottom}`
    for (let i = rows.length - 1; i >= 0; i--) d += `L${span.right[i]} ${rows[i]}`
    shapes.push(`${d}Z`)
  }
  for (const [x, y, w, h] of clip.scraps ?? []) shapes.push(`M${x} ${y}h${w}v${h}h${-w}Z`)
  return shapes.join('')
}

const paths = new Map<string, SkPath>()

/** The hidden region as a Skia path, made once per clip and shared by every figure. */
export function hiddenPath(clip: LayerClip): SkPath {
  const d = hiddenRegion(clip)
  let path = paths.get(d)
  if (!path) {
    path = Skia.Path.MakeFromSVGString(d) ?? Skia.Path.Make()
    paths.set(d, path)
  }
  return path
}
