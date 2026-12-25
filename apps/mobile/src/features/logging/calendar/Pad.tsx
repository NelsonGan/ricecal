import { Skia, StrokeCap } from '@shopify/react-native-skia'
import { StyleSheet, View, type ViewStyle } from 'react-native'

import { type CalendarPaper, shade } from './calendarPaper'
import { Still } from './Still'

/** What is under the page, showing below it: the board first, then the sheets left on it. */
const SHEETS = [
  { inset: 6, drop: 8, dark: 0.1 },
  { inset: 4, drop: 5.5, dark: 0.05 },
  { inset: 2, drop: 3, dark: 0.02 },
]
const BOARD = { inset: 3, drop: 12.5 }

const DOTS = 12
const DOT = 1.5

/** The sheet a page is printed on. */
export function pageStyleOf(paper: CalendarPaper): ViewStyle {
  return {
    backgroundColor: paper.page,
    // In the shade of the binding at the top, and lifting off the pad at the foot.
    experimental_backgroundImage: `linear-gradient(to bottom, ${paper.shade} 0%, ${paper.clear} 9%, ${paper.clear} 78%, ${paper.foot} 100%)`,
    borderColor: paper.edge,
    borderRadius: paper.corner,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  }
}

/** The dots a page is ruled with. */
export function DotGrid({
  paper,
  width,
  height,
}: {
  paper: CalendarPaper
  width: number
  height: number
}) {
  return (
    <Still
      name={`dots|${paper.dot}`}
      width={width}
      height={height}
      draw={(canvas) => {
        const dot = Skia.Paint()
        dot.setAntiAlias(true)
        dot.setColor(Skia.Color(paper.dot))
        dot.setStrokeCap(StrokeCap.Round)
        const side = (width % DOTS) / 2
        for (let y = DOTS; y < height; y += DOTS) {
          for (let x = side || DOTS; x < width; x += DOTS) canvas.drawCircle(x, y, DOT / 2, dot)
        }
      }}
    />
  )
}

/** The pad a page lies on: the sheets under it, on their board. */
export function PadEdges({ paper, height }: { paper: CalendarPaper; height: number }) {
  return (
    <>
      <View
        style={[
          styles.under,
          styles.board,
          {
            left: BOARD.inset,
            right: BOARD.inset,
            top: BOARD.drop,
            height,
            borderRadius: paper.corner,
            backgroundColor: paper.board,
          },
        ]}
      />
      {SHEETS.map(({ inset, drop, dark }) => (
        <View
          key={drop}
          style={[
            styles.under,
            {
              left: inset,
              right: inset,
              top: drop,
              height,
              borderRadius: paper.corner,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: paper.edge,
              backgroundColor: shade(paper.page, paper.isDark ? dark * 3 : dark),
            },
          ]}
        />
      ))}
    </>
  )
}

const styles = StyleSheet.create({
  under: { position: 'absolute' },
  board: { boxShadow: '0 2px 4px rgba(40, 34, 24, 0.12), 0 12px 26px rgba(40, 34, 24, 0.15)' },
})
