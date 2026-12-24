import {
  Circle,
  Group,
  LinearGradient,
  Oval,
  Path,
  RadialGradient,
  Rect,
  RoundedRect,
  vec,
} from '@shopify/react-native-skia'

import type { CalendarBinding } from './calendarPaper'

const SHINE = [0, 0.35, 0.7, 1]
/** Between the two wires of a twin ring. */
const TWIN_GAP = 3.4
/** The strip reaches this far past the page at each side. */
const STRIP_OVERHANG = 1
const STRIP_TOP = -8
const STRIP_BOTTOM = 3
const STRIP_CORNER = 3.2
/** The tab it hangs by, risen from the middle of the strip. */
const TAB_HEIGHT = 9
const TAB_FOOT = 24
const TAB_HEAD = 6
const EYELET_RADIUS = 3.4
const EYELET_Y = STRIP_TOP - 2.6
/** Where the strip was pressed onto the pad. */
const CRIMP_COUNT = 15
const CRIMP_INSET = 14
const CRIMP_LENGTH = 6.4
const CRIMP_Y = -1.8
const STRIP_SHADE = ['rgba(40, 34, 24, 0.16)', 'rgba(40, 34, 24, 0)']
const STRIP_SHADE_HEIGHT = 7
const CLIP_WIDTH = 46
/** The night market's string of lights: where its swags hang from, and how low. */
const LIGHTS_SWAGS = 3
const LIGHTS_TOP = -15
const LIGHTS_SAG = 15
const LIGHTS_OVERHANG = 6
const LIGHTS_PLACES = [0.2, 0.4, 0.6, 0.8]
/** Where the two clips sit, as shares of the page's width. */
const CLIP_PLACES = [0.24, 0.76]

function Rings({
  binding,
  width,
}: {
  binding: Extract<CalendarBinding, { kind: 'rings' }>
  width: number
}) {
  const { count, inset, hole, metal, isTwin } = binding
  const step = (width - inset * 2) / (count - 1)
  const wires = isTwin ? [-TWIN_GAP / 2, TWIN_GAP / 2] : [0]
  return Array.from({ length: count }, (_, index) => {
    const x = inset + index * step
    return (
      <Group key={x}>
        <Oval
          x={x - hole.size / 2}
          y={hole.top}
          width={hole.size}
          height={isTwin ? hole.size * 0.72 : hole.size}
          color={hole.color}
        />
        {wires.map((shift) => {
          const left = x + shift - binding.width / 2
          return (
            <RoundedRect
              key={shift}
              x={left}
              y={binding.top}
              width={binding.width}
              height={binding.height}
              r={binding.width / 2}
            >
              <LinearGradient
                start={vec(left, 0)}
                end={vec(left + binding.width, 0)}
                colors={[...metal]}
                positions={SHINE}
              />
            </RoundedRect>
          )
        })}
      </Group>
    )
  })
}

/** A bulldog clip: the wire handles standing over a black jaw. */
function Clip({ binding, x }: { binding: Extract<CalendarBinding, { kind: 'clips' }>; x: number }) {
  const half = CLIP_WIDTH / 2
  return (
    <Group transform={[{ translateX: x }]}>
      <Path
        path="M -9 -6 C -12 -22 -7 -23 0 -23 C 7 -23 12 -22 9 -6"
        style="stroke"
        strokeWidth={2.2}
        strokeCap="round"
        color={binding.wire}
      />
      <Path
        path={`M ${-half + 5} -7 L ${half - 5} -7 L ${half} 11 Q ${half} 14 ${half - 3} 14 L ${
          -half + 3
        } 14 Q ${-half} 14 ${-half} 11 Z`}
      >
        <LinearGradient start={vec(0, -7)} end={vec(0, 14)} colors={[...binding.body]} />
      </Path>
      <RoundedRect
        x={-half + 7}
        y={-4.5}
        width={CLIP_WIDTH - 14}
        height={1.6}
        r={0.8}
        color="rgba(255,255,255,0.24)"
      />
    </Group>
  )
}

/** The strip's upper edge from left to right, over the tab, `inset` within it. */
function stripEdge(width: number, inset: number): string {
  const middle = width / 2
  const top = STRIP_TOP + inset
  const tabTop = top - TAB_HEIGHT
  const bend = (TAB_FOOT + TAB_HEAD) / 2
  return [
    `L ${middle - TAB_FOOT} ${top}`,
    `C ${middle - bend} ${top} ${middle - bend} ${tabTop} ${middle - TAB_HEAD} ${tabTop}`,
    `L ${middle + TAB_HEAD} ${tabTop}`,
    `C ${middle + bend} ${tabTop} ${middle + bend} ${top} ${middle + TAB_FOOT} ${top}`,
  ].join(' ')
}

/** The whole strip, with the eyelet punched through its tab. */
function stripPath(width: number): string {
  const left = -STRIP_OVERHANG
  const right = width + STRIP_OVERHANG
  const eyelet = width / 2 - EYELET_RADIUS
  const across = EYELET_RADIUS * 2
  const arc = `a ${EYELET_RADIUS} ${EYELET_RADIUS} 0 1 0`
  return [
    `M ${left + STRIP_CORNER} ${STRIP_TOP}`,
    stripEdge(width, 0),
    `L ${right - STRIP_CORNER} ${STRIP_TOP} Q ${right} ${STRIP_TOP} ${right} ${STRIP_TOP + STRIP_CORNER}`,
    `L ${right} ${STRIP_BOTTOM - 1.5} Q ${right} ${STRIP_BOTTOM} ${right - 1.5} ${STRIP_BOTTOM}`,
    `L ${left + 1.5} ${STRIP_BOTTOM} Q ${left} ${STRIP_BOTTOM} ${left} ${STRIP_BOTTOM - 1.5}`,
    `L ${left} ${STRIP_TOP + STRIP_CORNER} Q ${left} ${STRIP_TOP} ${left + STRIP_CORNER} ${STRIP_TOP} Z`,
    `M ${eyelet} ${EYELET_Y} ${arc} ${across} 0 ${arc} ${-across} 0 Z`,
  ].join(' ')
}

function crimpsPath(width: number): string {
  const step = (width - CRIMP_INSET * 2) / (CRIMP_COUNT - 1)
  return Array.from({ length: CRIMP_COUNT }, (_, index) => {
    const x = CRIMP_INSET + index * step - CRIMP_LENGTH / 2
    return `M ${x} ${CRIMP_Y} h ${CRIMP_LENGTH}`
  }).join(' ')
}

/** The enamelled strip pressed over the top of a printed pad, hung by its eyelet. */
function Strip({
  binding,
  width,
}: {
  binding: Extract<CalendarBinding, { kind: 'strip' }>
  width: number
}) {
  return (
    <>
      <Rect x={0} y={STRIP_BOTTOM - 1} width={width} height={STRIP_SHADE_HEIGHT}>
        <LinearGradient
          start={vec(0, STRIP_BOTTOM)}
          end={vec(0, STRIP_BOTTOM - 1 + STRIP_SHADE_HEIGHT)}
          colors={STRIP_SHADE}
        />
      </Rect>
      <Path path={stripPath(width)} fillType="evenOdd">
        <LinearGradient
          start={vec(0, STRIP_TOP - TAB_HEIGHT)}
          end={vec(0, STRIP_BOTTOM)}
          colors={[...binding.enamel]}
        />
      </Path>
      <Path
        path={`M 2.5 ${STRIP_TOP + 0.9} ${stripEdge(width, 0.9)} L ${width - 2.5} ${STRIP_TOP + 0.9}`}
        style="stroke"
        strokeWidth={0.9}
        strokeCap="round"
        color={binding.shine}
      />
      <Path
        path={crimpsPath(width)}
        style="stroke"
        strokeWidth={1.5}
        strokeCap="round"
        color={binding.crimp}
      />
      <Path
        path={`M 0.5 ${STRIP_BOTTOM - 0.5} H ${width - 0.5}`}
        style="stroke"
        strokeWidth={0.9}
        color={binding.lip}
      />
      <Circle
        cx={width / 2}
        cy={EYELET_Y}
        r={EYELET_RADIUS}
        style="stroke"
        strokeWidth={0.9}
        color={binding.lip}
      />
    </>
  )
}

/** Where a string of lights hangs `share` of the way along a swag. */
function sagAt(share: number): number {
  const rest = 1 - share
  return LIGHTS_TOP * (rest * rest + share * share) + 2 * share * rest * LIGHTS_SAG
}

/** The bulbs strung over a night market's stalls, in three swags. */
function Lights({
  binding,
  width,
}: {
  binding: Extract<CalendarBinding, { kind: 'lights' }>
  width: number
}) {
  const span = (width + LIGHTS_OVERHANG * 2) / LIGHTS_SWAGS
  const swags = Array.from({ length: LIGHTS_SWAGS }, (_, swag) => swag * span - LIGHTS_OVERHANG)
  const wire = swags
    .map((x) => `M ${x} ${LIGHTS_TOP} Q ${x + span / 2} ${LIGHTS_SAG} ${x + span} ${LIGHTS_TOP}`)
    .join(' ')
  return (
    <>
      <Path path={wire} style="stroke" strokeWidth={1.5} strokeCap="round" color={binding.wire} />
      {swags.flatMap((from, swag) =>
        LIGHTS_PLACES.map((share, place) => {
          const x = from + span * share
          const y = sagAt(share)
          const color = binding.bulbs[(swag * LIGHTS_PLACES.length + place) % binding.bulbs.length]
          return (
            <Group key={`${from}-${share}`}>
              <Circle cx={x} cy={y + 7.5} r={12}>
                <RadialGradient c={vec(x, y + 7.5)} r={12} colors={[`${color}80`, `${color}00`]} />
              </Circle>
              <Rect x={x - 1.8} y={y} width={3.6} height={3.6} color={binding.socket} />
              <Oval x={x - 3.8} y={y + 2.8} width={7.6} height={9.6} color={color} />
              <Oval x={x - 1.9} y={y + 4.6} width={2} height={3.4} color="rgba(255,255,255,0.7)" />
            </Group>
          )
        }),
      )}
    </>
  )
}

/** What holds the pages, drawn from the page's top left corner. */
export function Binding({ binding, width }: { binding: CalendarBinding; width: number }) {
  switch (binding.kind) {
    case 'rings':
      return <Rings binding={binding} width={width} />
    case 'clips':
      return CLIP_PLACES.map((place) => <Clip key={place} binding={binding} x={width * place} />)
    case 'lights':
      return <Lights binding={binding} width={width} />
    case 'strip':
      return <Strip binding={binding} width={width} />
  }
}
