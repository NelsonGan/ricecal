import type { ReactNode } from 'react'
import { StyleSheet, View, type ViewStyle } from 'react-native'

import { Tappable } from '@/ui'

import type { CalendarDay } from './days'

/** A day of the month: a button, save one that has not happened. */
export function DayButton({
  day,
  selected,
  style,
  onSelect,
  children,
}: {
  day: CalendarDay
  selected: boolean
  style: ViewStyle
  /** Null on a preview, whose days are only looked at. */
  onSelect: ((date: string) => void) | null
  children: ReactNode
}) {
  if (!onSelect) return <View style={[styles.cell, style]}>{children}</View>
  return (
    <Tappable
      onPress={day.ahead ? undefined : () => onSelect(day.date)}
      disabled={day.ahead}
      accessibilityRole="button"
      accessibilityState={{ disabled: day.ahead, selected }}
      accessibilityLabel={day.label}
      style={[styles.cell, style]}
    >
      {children}
    </Tappable>
  )
}

const styles = StyleSheet.create({
  cell: { alignItems: 'center', justifyContent: 'center' },
})
