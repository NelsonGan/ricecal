import { StyleSheet, View, type ViewStyle } from 'react-native'

import { type CalendarPaper, shade } from './calendarPaper'

/** The edges of the sheets left on the pad, showing below the page. */
const EDGES = [
  { inset: 9, drop: 9, dark: 0.09 },
  { inset: 5, drop: 5, dark: 0.045 },
]

/** The sheet a page is printed on. */
export function pageStyleOf(paper: CalendarPaper): ViewStyle {
  return {
    backgroundColor: paper.page,
    borderColor: paper.edge,
    borderRadius: paper.corner,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  }
}

export function PadEdges({ paper, height }: { paper: CalendarPaper; height: number }) {
  return EDGES.map(({ inset, drop, dark }, index) => (
    <View
      key={drop}
      style={[
        styles.edge,
        {
          left: inset,
          right: inset,
          top: drop,
          height,
          borderRadius: paper.corner,
          backgroundColor: shade(paper.page, paper.isDark ? dark * 3 : dark),
        },
        index === 0 && styles.shadow,
      ]}
    />
  ))
}

const styles = StyleSheet.create({
  edge: { position: 'absolute' },
  shadow: { boxShadow: '0 10px 26px rgba(40, 34, 24, 0.13)' },
})
