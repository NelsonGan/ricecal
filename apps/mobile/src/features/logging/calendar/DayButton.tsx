import type { ReactNode } from 'react'
import { StyleSheet, type ViewStyle } from 'react-native'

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
  onSelect: (date: string) => void
  children: ReactNode
}) {
  return (
    <Tappable
      onPress={day.ahead ? undefined : () => onSelect(day.date)}
      disabled={day.ahead}
      accessibilityRole="button"
      accessibilityState={{ disabled: day.ahead, selected }}
      accessibilityLabel={day.label}
      className="active:scale-90"
      style={[styles.cell, style]}
    >
      {children}
    </Tappable>
  )
}

const styles = StyleSheet.create({
  cell: { alignItems: 'center', justifyContent: 'center' },
})
