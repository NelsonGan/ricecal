import { Image, type SkCanvas, type SkImage, Skia, TileMode, vec } from '@shopify/react-native-skia'
import { useMemo } from 'react'
import { PixelRatio } from 'react-native'

import type { CalendarPaper } from './calendarPaper'

const RINGS = 11
/** From the page's side to the middle of the first ring. */
const INSET = 30
/** Two loops of wire to each hole. */
const LOOPS = [-2.7, 2.7]
const WIRE = { width: 2.8, top: -10, foot: 12 }
const HOLE = { width: 12.5, height: 8, top: 6 }
/** What a loop throws on the page, down and away from the light at the top left. */
const CAST = { right: 1.8, foot: 14 }
const SHINE = [0, 0.35, 0.7, 1]
/** What the picture of it covers, over the page's top edge and under it. */
const HEAD = 12
const FOOT = 16

function drawBinding(canvas: SkCanvas, paper: CalendarPaper, width: number) {
  const bar = (
    x: number,
    top: number,
    w: number,
    foot: number,
    fill: string | readonly string[],
    across = false,
  ) => {
    const paint = Skia.Paint()
    paint.setAntiAlias(true)
    if (typeof fill === 'string') paint.setColor(Skia.Color(fill))
    else
      paint.setShader(
        Skia.Shader.MakeLinearGradient(
          vec(x, top),
          across ? vec(x + w, top) : vec(x, foot),
          fill.map((color) => Skia.Color(color)),
          across ? SHINE : null,
          TileMode.Clamp,
        ),
      )
    const round = Math.min(w, foot - top) / 2
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x, top, w, foot - top), round, round), paint)
  }
  const step = (width - INSET * 2) / (RINGS - 1)
  for (let ring = 0; ring < RINGS; ring += 1) {
    const x = INSET + ring * step
    bar(x - HOLE.width / 2, HOLE.top, HOLE.width, HOLE.top + HOLE.height, paper.hole)
    for (const shift of LOOPS) {
      const left = x + shift - WIRE.width / 2
      bar(left + CAST.right, 0.5, WIRE.width, CAST.foot, paper.cast)
      bar(left, WIRE.top, WIRE.width, WIRE.foot, paper.metal, true)
    }
  }
}

function pictureOf(paper: CalendarPaper, width: number): SkImage | null {
  const scale = PixelRatio.get()
  const surface = Skia.Surface.Make(Math.ceil(width * scale), (HEAD + FOOT) * scale)
  if (!surface) return null
  const canvas = surface.getCanvas()
  canvas.scale(scale, scale)
  canvas.translate(0, HEAD)
  drawBinding(canvas, paper, width)
  return surface.makeImageSnapshot()
}

/**
 * The wire rings that hold the pages, from the page's top left corner. One
 * picture, drawn once: ring by ring they were redrawn on every frame of a turn.
 */
export function Binding({ paper, width }: { paper: CalendarPaper; width: number }) {
  const image = useMemo(() => pictureOf(paper, width), [paper, width])
  return <Image image={image} x={0} y={-HEAD} width={width} height={HEAD + FOOT} fit="fill" />
}
