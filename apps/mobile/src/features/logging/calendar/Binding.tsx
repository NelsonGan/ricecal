import { Group, LinearGradient, Oval, RoundedRect, vec } from '@shopify/react-native-skia'

import type { CalendarPaper } from './calendarPaper'

const RINGS = 12
/** From the page's side to the first ring. */
const INSET = 26
const WIRE = { width: 4.4, height: 17, top: -8 }
const HOLE = { size: 7, top: 5 }
const SHINE = [0, 0.35, 0.7, 1]

/** The wire rings that hold the pages, drawn from the page's top left corner. */
export function Binding({ paper, width }: { paper: CalendarPaper; width: number }) {
  const step = (width - INSET * 2) / (RINGS - 1)
  return Array.from({ length: RINGS }, (_, index) => {
    const x = INSET + index * step
    const left = x - WIRE.width / 2
    return (
      <Group key={x}>
        <Oval
          x={x - HOLE.size / 2}
          y={HOLE.top}
          width={HOLE.size}
          height={HOLE.size}
          color={paper.hole}
        />
        <RoundedRect
          x={left}
          y={WIRE.top}
          width={WIRE.width}
          height={WIRE.height}
          r={WIRE.width / 2}
        >
          <LinearGradient
            start={vec(left, 0)}
            end={vec(left + WIRE.width, 0)}
            colors={[...paper.metal]}
            positions={SHINE}
          />
        </RoundedRect>
      </Group>
    )
  })
}
