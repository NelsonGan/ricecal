import { useMemo } from 'react'

import type { ThemeColors } from '@/theme/tokens'
import { useTheme } from '@/theme/useTheme'

/**
 * Every page of the pad is one size, whatever its month: a turning sheet has to
 * cover the next one.
 */
export const PAGE_HEIGHT = 392

/** What the pages are printed on, for the views and for the shader that turns them. */
export type CalendarPaper = {
  /** Dark paper: the turning sheet gets a lit rim, the pad's edges a deeper shade. */
  isDark: boolean
  /** The sticker under a dish's drawing. */
  tile: string
  corner: number
  page: string
  edge: string
  /** The back of a page, as 0 to 1 channels for the shader. */
  back: readonly [number, number, number]
  ink: string
  soft: string
  /** Today's mark and the Today button. */
  accent: string
  onAccent: string
  /** The rings' wire, side to side, and the holes it goes through. */
  metal: readonly string[]
  hole: string
}

const STEEL = ['#7F8086', '#F7F7FA', '#A3A4AA', '#66676D']
const STEEL_DARK = ['#6F737C', '#D9DCE3', '#8B8F99', '#4D515A']

function calendarPaper(colors: ThemeColors, isDark: boolean): CalendarPaper {
  return {
    isDark,
    tile: isDark ? colors.track : colors.surface,
    corner: 22,
    page: colors.surface,
    edge: colors.line,
    back: isDark ? [0.145, 0.19, 0.176] : [1, 1, 0.995],
    ink: colors.heading,
    soft: colors.muted,
    accent: colors.pandan,
    onAccent: colors.onPandan,
    metal: isDark ? STEEL_DARK : STEEL,
    hole: isDark ? 'rgba(0,0,0,0.6)' : 'rgba(60,58,54,0.42)',
  }
}

export function useCalendarPaper(): CalendarPaper {
  const { colors, isDark } = useTheme()
  return useMemo(() => calendarPaper(colors, isDark), [colors, isDark])
}

/** A `#RRGGBB` colour, `amount` of the way to black. */
export function shade(hex: string, amount: number): string {
  const value = Number.parseInt(hex.slice(1), 16)
  const parts = [(value >> 16) & 255, (value >> 8) & 255, value & 255]
  return `#${parts
    .map((part) =>
      Math.round(part * (1 - amount))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
}

/** A `#RRGGBB` colour, seen through. */
export function faded(hex: string, alpha: number): string {
  return `${hex}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`
}
