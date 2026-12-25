import { useMemo } from 'react'

import type { ThemeColors } from '@/theme/tokens'
import { useTheme } from '@/theme/useTheme'

import type { StickerColors } from './StickerArt'

/**
 * Every page of the pad is one size, whatever its month: a turning sheet has to
 * cover the next one.
 */
export const PAGE_HEIGHT = 392

/** What the pages are printed on, for the views and for the shader that turns them. */
export type CalendarPaper = {
  /** Dark paper: the turning sheet gets a lit rim, the pad's edges a deeper shade. */
  isDark: boolean
  corner: number
  page: string
  edge: string
  /** The dots it is ruled with. */
  dot: string
  /** The binding's shade at the top of a page, its foot, and neither. */
  shade: string
  foot: string
  clear: string
  /** The card at the back of the pad. */
  board: string
  /** The back of a page, as 0 to 1 channels for the shader. */
  back: readonly [number, number, number]
  ink: string
  soft: string
  /** Today's mark and the Today button. */
  accent: string
  /** The same, dark enough to be small type. */
  accentInk: string
  onAccent: string
  /** The highlighter under the month's name. */
  marker: string
  /** The arrows' buttons, and a sticker's date. */
  button: string
  tag: string
  /** A day's sticker, by how the day went. */
  stickers: Record<'under' | 'over' | 'plain', StickerColors>
  /** The rings' wire, side to side, and the holes it goes through, top to bottom. */
  metal: readonly string[]
  hole: readonly string[]
  /** The rings' shadow on the page. */
  cast: string
}

const STEEL = ['#7F8086', '#F7F7FA', '#A3A4AA', '#66676D']
const STEEL_DARK = ['#6F737C', '#D9DCE3', '#8B8F99', '#4D515A']

function calendarPaper(colors: ThemeColors, isDark: boolean): CalendarPaper {
  // White vinyl either way; in the dark it is dimmed so thirty do not glare.
  const cut = isDark ? '#DCE4E0' : '#FFFFFF'
  const shadow = isDark ? 'rgba(0,0,0,0.5)' : 'rgba(50,40,28,0.2)'
  return {
    isDark,
    corner: 22,
    page: colors.surface,
    edge: colors.line,
    dot: isDark ? colors.track : colors.line,
    shade: isDark ? 'rgba(0,0,0,0.3)' : 'rgba(40,52,44,0.07)',
    foot: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(40,52,44,0.03)',
    clear: isDark ? 'rgba(0,0,0,0)' : 'rgba(40,52,44,0)',
    board: isDark ? colors.pandanSlab : colors.pandan,
    back: isDark ? [0.145, 0.19, 0.176] : [1, 1, 0.995],
    ink: colors.heading,
    soft: colors.muted,
    accent: colors.pandan,
    accentInk: colors.pandanInk,
    onAccent: colors.onPandan,
    marker: colors.pandanSoftLine,
    button: isDark ? colors.track : colors.surfaceAlt,
    tag: isDark ? colors.track : colors.surface,
    stickers: {
      under: { cut, shadow, rim: colors.pandan, tint: [colors.pandanSoft, colors.pandanSoftLine] },
      over: { cut, shadow, rim: colors.kaya, tint: [colors.kayaSoft, colors.kayaSoftLine] },
      plain: { cut, shadow, rim: colors.lineStrong, tint: [colors.surfaceAlt, colors.track] },
    },
    metal: isDark ? STEEL_DARK : STEEL,
    hole: isDark ? ['#050807', '#0E1412'] : ['#7F8A84', '#B9C2BD'],
    cast: isDark ? 'rgba(0,0,0,0.35)' : 'rgba(40,52,44,0.16)',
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
