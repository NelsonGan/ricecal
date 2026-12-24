import { PaintStyle, Skia, StrokeCap, StrokeJoin } from '@shopify/react-native-skia'
import { View } from 'react-native'

import { Still } from './Still'

type InkProps = {
  /** An SVG path, in the units of `box`. */
  path: string
  box: { width: number; height: number }
  width: number
  height: number
  color: string
  stroke: number
  left?: number
  top?: number
  fills?: boolean
}

/** Lines printed on a page. */
function Ink({ path, box, width, height, color, stroke, ...place }: InkProps) {
  return (
    <Still
      name={['ink', path, color, stroke].join('|')}
      width={width}
      height={height}
      draw={(canvas) => {
        const line = Skia.Path.MakeFromSVGString(path)
        if (!line) return
        const paint = Skia.Paint()
        paint.setAntiAlias(true)
        paint.setStyle(PaintStyle.Stroke)
        paint.setStrokeCap(StrokeCap.Round)
        paint.setStrokeJoin(StrokeJoin.Round)
        paint.setStrokeWidth(stroke)
        paint.setColor(Skia.Color(color))
        canvas.scale(width / box.width, height / box.height)
        canvas.drawPath(line, paint)
      }}
      {...place}
    />
  )
}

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
export function DashedRing({
  size,
  color,
  stroke = 1.5,
}: {
  size: number
  color: string
  stroke?: number
}) {
  return (
    <Ink
      path={DASHES}
      box={{ width: 32, height: 32 }}
      width={size}
      height={size}
      color={color}
      stroke={(stroke * 32) / size}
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
        path={to === 'back' ? 'M14.5 5L7.5 12L14.5 19' : 'M9.5 5L16.5 12L9.5 19'}
        box={{ width: 24, height: 24 }}
        width={size}
        height={size}
        color={color}
        stroke={2.8}
      />
    </View>
  )
}

/** A highlighter pulled under the month's name, as wide as the name is. */
export function Highlighter({ color }: { color: string }) {
  return (
    <Ink
      path="M6 8C24 4 44 9 64 6S90 5 94 7"
      box={{ width: 100, height: 14 }}
      width={100}
      height={14}
      color={color}
      stroke={9}
      left={-6}
      top={16}
      fills
    />
  )
}

/** Pencilled in the corner a month leaves empty, in a box of 112 by 56. */
const DOODLES = [
  // Kopi in its cup and saucer.
  'M36 20H72V32C72 41 65 46 54 46C43 46 36 41 36 32Z M72 24C82 22 84 36 71 37 M26 48C34 54 74 54 82 48Z M46 14C43 11 49 8 46 4 M55 13C52 9 58 7 55 2 M64 14C61 11 67 8 64 4 M42 27V32C42 35 43 37 45 39',
  // A dim sum basket.
  'M26 30V46C26 53 86 53 86 46V30 M26 30C26 37 86 37 86 30C86 26 78 24 74 24 M26 30C26 26 34 24 38 24 M26 38C26 45 86 45 86 38 M35 29C35 20 51 20 51 29 M48 31C48 19 66 19 66 31 M62 29C62 20 77 20 77 29 M54 23L57 20L60 23 M48 13C45 10 51 8 48 4 M64 13C61 10 67 8 64 4',
  // An iced drink with its straw.
  'M38 14H74L69 48C68 52 44 52 43 48Z M40 24C46 21 50 27 56 24C62 21 66 27 72.5 24 M60 14L66 2L76 5 M48 31L55 29L57 36L50 38Z M58 40L64 38L66 44L60 45Z M84 20C81 24 80 26 80 28C80 33 88 33 88 28C88 26 87 24 84 20Z M29 34C26 38 25 40 25 42C25 47 33 47 33 42C33 40 32 38 29 34Z',
  // Rice and chopsticks.
  'M28 28H84C84 41 74 50 56 50C38 50 28 41 28 28Z M46 50V53H66V50 M33 28C35 20 42 17 47 19C51 13 61 13 65 19C71 17 78 21 79 28 M46 11C43 8 49 6 46 2 M56 9C53 6 59 4 56 1 M66 11C63 8 69 6 66 2 M72 20L98 6 M76 23L101 12 M37 36C40 41 44 44 49 45',
]

export function Doodle({ month, width, color }: { month: number; width: number; color: string }) {
  return (
    <Ink
      path={DOODLES[month % DOODLES.length] as string}
      box={{ width: 112, height: 56 }}
      width={width}
      height={width / 2}
      color={color}
      stroke={1.7}
    />
  )
}
