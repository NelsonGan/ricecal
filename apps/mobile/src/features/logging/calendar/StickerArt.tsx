import {
  BlurStyle,
  ClipOp,
  PaintStyle,
  type SkCanvas,
  Skia,
  type SkPaint,
  TileMode,
  vec,
} from '@shopify/react-native-skia'

import { Still } from './Still'

/** The white a sticker is cut out with, round its rim. */
export const CUT = 2
export const RIM = 2.5
const CORNER = 0.31
/** Room round a sticker for its shadow. */
const ROOM = 9

/** A sticker's colours: the rim is the day's verdict, the tint the same colour, paler. */
export type StickerColors = {
  cut: string
  rim: string
  tint: readonly [string, string]
  shadow: string
}

/** The corner of a square `inset` within a sticker. */
export function stickerCorner(size: number, inset: number): number {
  return size * CORNER - inset
}

function square(size: number, inset: number) {
  const corner = stickerCorner(size, inset)
  return Skia.RRectXY(
    Skia.XYWHRect(inset, inset, size - inset * 2, size - inset * 2),
    corner,
    corner,
  )
}

function painted(color?: string): SkPaint {
  const paint = Skia.Paint()
  paint.setAntiAlias(true)
  if (color) paint.setColor(Skia.Color(color))
  return paint
}

function slanted(colors: readonly string[], from: number, to: number, at?: number[]): SkPaint {
  const paint = painted()
  paint.setShader(
    Skia.Shader.MakeLinearGradient(
      vec(from, from),
      vec(to, to),
      colors.map((color) => Skia.Color(color)),
      at ?? null,
      TileMode.Clamp,
    ),
  )
  return paint
}

function drawBack(canvas: SkCanvas, size: number, { cut, tint, shadow }: StickerColors) {
  const whole = square(size, 0)
  // Two shadows: the edge that touches the paper, and the lift off it.
  for (const { blur, drop } of [
    { blur: 0.8, drop: 0.8 },
    { blur: 3, drop: 3 },
  ]) {
    const paint = painted(shadow)
    paint.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, blur, true))
    canvas.save()
    canvas.translate(0, drop)
    canvas.drawRRect(whole, paint)
    canvas.restore()
  }
  canvas.drawRRect(whole, painted(cut))
  canvas.drawRRect(square(size, CUT + 0.5), slanted(tint, 0, size))
}

function drawFront(canvas: SkCanvas, size: number, { rim }: StickerColors) {
  // Light across the vinyl, ending in a hard edge as it does on something glossy.
  canvas.save()
  canvas.clipRRect(square(size, CUT + 0.5), ClipOp.Intersect, true)
  canvas.drawRect(
    Skia.XYWHRect(0, 0, size, size),
    slanted(
      ['rgba(255,255,255,0.42)', 'rgba(255,255,255,0.1)', 'rgba(255,255,255,0)'],
      0,
      size,
      [0, 0.33, 0.345],
    ),
  )
  canvas.restore()
  const line = painted(rim)
  line.setStyle(PaintStyle.Stroke)
  line.setStrokeWidth(RIM)
  canvas.drawRRect(square(size, CUT + RIM / 2), line)
}

/**
 * The two halves of a sticker, under its picture and over it. The upper one
 * covers the picture's own edge, so a photograph cut by a view looks as smooth
 * as the rim.
 */
export function StickerArt({
  half,
  size,
  colors,
}: {
  half: 'back' | 'front'
  size: number
  colors: StickerColors
}) {
  return (
    <Still
      name={[half, colors.cut, colors.rim, ...colors.tint].join('|')}
      width={size + ROOM * 2}
      height={size + ROOM * 2}
      left={-ROOM}
      top={-ROOM}
      draw={(canvas) => {
        canvas.translate(ROOM, ROOM)
        if (half === 'back') drawBack(canvas, size, colors)
        else drawFront(canvas, size, colors)
      }}
    />
  )
}

const TAPE = { width: 26, height: 11 }
/** Torn, not cut, at both ends. */
const TORN =
  'M1.5 0H25L26 2L24.6 3.8L26 5.6L24.6 7.4L26 9.2L25 11H1L0 9.2L1.4 7.4L0 5.6L1.4 3.8L0 2Z'

/** The strip of washi tape that holds today's sticker down. */
export function Tape({ size, color }: { size: number; color: string }) {
  return (
    <Still
      name={`tape|${color}`}
      width={TAPE.width + 4}
      height={TAPE.height + 6}
      left={(size - TAPE.width) / 2 - 2}
      top={-8}
      draw={(canvas) => {
        const strip = Skia.Path.MakeFromSVGString(TORN)
        if (!strip) return
        canvas.translate(2, 3)
        canvas.rotate(-4, TAPE.width / 2, TAPE.height / 2)
        const fill = painted(color)
        fill.setAlphaf(0.72)
        canvas.drawPath(strip, fill)
        canvas.clipPath(strip, ClipOp.Intersect, true)
        const stripe = painted('rgba(255,255,255,0.3)')
        stripe.setStrokeWidth(2)
        for (let x = -6; x < TAPE.width; x += 5.5) {
          canvas.drawLine(x, TAPE.height + 1, x + 8, -1, stripe)
        }
      }}
    />
  )
}
