import { PaintStyle, Skia, StrokeCap } from '@shopify/react-native-skia'
import { memo, useMemo } from 'react'
import { Image, PixelRatio, StyleSheet, View } from 'react-native'

import type { CalendarPaper } from './calendarPaper'

/** Whole pages print at 2x, which has under half the pixels of 3x to encode. */
const PAGE_SCALE = 2
const SMALL = 64

type InkProps = {
  /** An SVG path, in the units of `box`, stretched to `width` by `height`. */
  path: string
  box?: { width: number; height: number }
  width: number
  height: number
  color: string
  stroke: number
  opacity?: number
}

/** Drawn once each: every page of a design prints the same thing. */
const pictures = new Map<string, string | null>()

function draw({ path, box, width, height, color, stroke }: InkProps): string | null {
  try {
    const scale = width > SMALL ? Math.min(PAGE_SCALE, PixelRatio.get()) : PixelRatio.get()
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
    canvas.scale(
      (width * scale) / (box?.width ?? width),
      (height * scale) / (box?.height ?? height),
    )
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
export const Ink = memo(function Ink(props: InkProps) {
  const { path, box, width, height, color, stroke, opacity = 1 } = props
  const uri = useMemo(() => {
    const key = [path, box?.width, box?.height, width, height, color, stroke].join('|')
    const known = pictures.get(key)
    if (known !== undefined) return known
    const drawn = draw({ path, box, width, height, color, stroke })
    pictures.set(key, drawn)
    return drawn
  }, [path, box, width, height, color, stroke])
  if (!uri) return null
  return (
    <Image source={{ uri }} fadeDuration={0} style={[styles.ink, { width, height, opacity }]} />
  )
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
 * and flattened to a paper's own colour at this size they read as blobs.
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

const SPACING = 15
const TILE = 29
const RULE = 20
const STAR_COUNT = 46

function dotsPath(width: number, height: number): string {
  let path = ''
  for (let y = SPACING; y < height; y += SPACING) {
    for (let x = SPACING; x < width; x += SPACING) path += `M${x} ${y}h0.01`
  }
  return path
}

function ruledPath(width: number, height: number): string {
  let path = ''
  for (let y = RULE; y < height; y += RULE) path += `M0 ${y}H${width}`
  return path
}

/** Four petals to a tile and a ring where two tiles meet: a shophouse floor. */
function tilesPath(width: number, height: number): string {
  const half = TILE / 2
  const lean = TILE / 6
  let path = ''
  for (let y = 0; y < height; y += TILE) {
    for (let x = 0; x < width; x += TILE) {
      const cx = x + half
      const cy = y + half
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        const ox = cx + sx * half
        const oy = cy + sy * half
        path += `M${ox} ${oy}Q${cx} ${oy - sy * lean} ${cx} ${cy}Q${ox - sx * lean} ${cy} ${ox} ${oy}`
      }
      path += `M${cx - 3} ${y}a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M${x - 3} ${cy}a3 3 0 1 0 6 0a3 3 0 1 0 -6 0`
    }
  }
  return path
}

/** Scattered, but the same sky on every page and every visit. */
function starsPath(width: number, height: number): string {
  let path = ''
  let seed = 41
  const next = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let i = 0; i < STAR_COUNT; i += 1) {
    path += `M${(next() * width).toFixed(1)} ${(next() * height).toFixed(1)}h0.01`
  }
  return path
}

const PATHS = { dots: dotsPath, ruled: ruledPath, stars: starsPath, tiles: tilesPath }
const STROKES = { dots: 1.7, ruled: 1, stars: 1.6, tiles: 1 }
const OPACITIES = { dots: 1, ruled: 1, stars: 0.36, tiles: 0.26 }

/** What a design prints on its paper, under everything else. */
export function PaperPattern({
  pattern,
  width,
  height,
}: {
  pattern: NonNullable<CalendarPaper['pattern']>
  width: number
  height: number
}) {
  const { kind, color } = pattern
  const path = useMemo(() => PATHS[kind](width, height), [height, kind, width])
  return (
    <Ink
      path={path}
      width={width}
      height={height}
      color={color}
      stroke={STROKES[kind]}
      opacity={OPACITIES[kind]}
    />
  )
}

const styles = StyleSheet.create({
  ink: { position: 'absolute', top: 0, left: 0, pointerEvents: 'none' },
})
