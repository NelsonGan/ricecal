import { PaintStyle, Skia, StrokeCap } from '@shopify/react-native-skia'
import { memo, useMemo } from 'react'
import { Image, PixelRatio, StyleSheet, View } from 'react-native'

type InkProps = {
  /** An SVG path, in the units of `box`. */
  path: string
  box: { width: number; height: number }
  width: number
  height: number
  color: string
  stroke: number
}

/** Drawn once each: every page prints the same marks. */
const pictures = new Map<string, string | null>()

function draw({ path, box, width, height, color, stroke }: InkProps): string | null {
  try {
    const scale = PixelRatio.get()
    const line = Skia.Path.MakeFromSVGString(path)
    const surface = Skia.Surface.Make(Math.ceil(width * scale), Math.ceil(height * scale))
    if (!line || !surface) return null
    const paint = Skia.Paint()
    paint.setAntiAlias(true)
    paint.setStyle(PaintStyle.Stroke)
    paint.setStrokeCap(StrokeCap.Round)
    paint.setStrokeWidth(stroke)
    paint.setColor(Skia.Color(color))
    const canvas = surface.getCanvas()
    canvas.scale((width * scale) / box.width, (height * scale) / box.height)
    canvas.drawPath(line, paint)
    return `data:image/png;base64,${surface.makeImageSnapshot().encodeToBase64()}`
  } catch {
    return null
  }
}

/**
 * Lines printed on a page. A still picture rather than a Skia canvas: a page is
 * photographed for its turn, and thirty live canvases are thirty more surfaces
 * for the GPU.
 */
const Ink = memo(function Ink(props: InkProps) {
  const { path, box, width, height, color, stroke } = props
  const uri = useMemo(() => {
    const key = [path, box.width, box.height, width, height, color, stroke].join('|')
    const known = pictures.get(key)
    if (known !== undefined) return known
    const drawn = draw({ path, box, width, height, color, stroke })
    pictures.set(key, drawn)
    return drawn
  }, [path, box, width, height, color, stroke])
  if (!uri) return null
  return <Image source={{ uri }} fadeDuration={0} style={[styles.ink, { width, height }]} />
})

/** Twelve dashes round a circle, in a box of 32. */
const DASHES = Array.from({ length: 12 }, (_, index) => {
  const at = (turn: number) => {
    const angle = ((index + turn) / 12) * Math.PI * 2
    return `${(16 + 14.5 * Math.cos(angle)).toFixed(2)} ${(16 + 14.5 * Math.sin(angle)).toFixed(2)}`
  }
  return `M${at(0)}A14.5 14.5 0 0 1 ${at(0.5)}`
}).join('')

/**
 * The ring round a past day with nothing on it. Drawn rather than a dashed
 * border, which Android draws as a solid square.
 */
export function DashedRing({ size, color }: { size: number; color: string }) {
  return (
    <Ink
      path={DASHES}
      box={{ width: 32, height: 32 }}
      width={size}
      height={size}
      color={color}
      stroke={1.5}
    />
  )
}

/**
 * A page's arrows, as thin as its type: the app's chevrons are illustrations,
 * and flattened to one colour at this size they read as blobs.
 */
export function Chevron({ to, size, color }: { to: 'back' | 'on'; size: number; color: string }) {
  return (
    <View style={{ width: size, height: size }}>
      <Ink
        path={to === 'back' ? 'M15 5L8 12L15 19' : 'M9 5L16 12L9 19'}
        box={{ width: 24, height: 24 }}
        width={size}
        height={size}
        color={color}
        stroke={2.6}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  ink: { position: 'absolute', top: 0, left: 0, pointerEvents: 'none' },
})
