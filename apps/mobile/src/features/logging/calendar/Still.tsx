import { type SkCanvas, Skia } from '@shopify/react-native-skia'
import { Image } from 'expo-image'
import { memo, useMemo } from 'react'
import { PixelRatio, StyleSheet } from 'react-native'

type StillProps = {
  /** Names the drawing: two with one name are one picture. */
  name: string
  width: number
  height: number
  /** Drawn in points. */
  draw: (canvas: SkCanvas) => void
  /** Where it goes, from the top left of what holds it. */
  left?: number
  top?: number
  /** Stretched to what holds it, less `left` at both sides. */
  fills?: boolean
}

/** Drawn once each: every page prints the same marks. */
const pictures = new Map<string, string | null>()

function pictureOf({ name, width, height, draw }: StillProps): string | null {
  const scale = PixelRatio.get()
  const key = [name, width, height, scale].join('|')
  const known = pictures.get(key)
  if (known !== undefined) return known
  let drawn: string | null = null
  try {
    const surface = Skia.Surface.Make(Math.ceil(width * scale), Math.ceil(height * scale))
    if (surface) {
      const canvas = surface.getCanvas()
      canvas.scale(scale, scale)
      draw(canvas)
      drawn = `data:image/png;base64,${surface.makeImageSnapshot().encodeToBase64()}`
    }
  } catch {
    // Decoration: a page without it still says everything it has to.
  }
  pictures.set(key, drawn)
  return drawn
}

/**
 * Something drawn on a page that a view cannot draw, or draws badly: iOS leaves
 * the edges of a tilted view in steps, and a picture's own are smooth. A still
 * rather than a Skia canvas: a page is photographed for its turn, and thirty
 * live canvases are thirty more surfaces for the GPU.
 */
export const Still = memo(
  function Still(props: StillProps) {
    const { name, width, height, left = 0, top = 0, fills } = props
    // biome-ignore lint/correctness/useExhaustiveDependencies: `name` stands for `draw`
    const uri = useMemo(() => pictureOf(props), [name, width, height])
    if (!uri) return null
    return (
      <Image
        source={uri}
        contentFit="fill"
        cachePolicy="memory"
        transition={0}
        style={[styles.still, { left, top, height }, fills ? { right: left } : { width }]}
      />
    )
  },
  (a, b) =>
    a.name === b.name &&
    a.width === b.width &&
    a.height === b.height &&
    a.left === b.left &&
    a.top === b.top &&
    a.fills === b.fills,
)

const styles = StyleSheet.create({
  still: { position: 'absolute', pointerEvents: 'none' },
})
