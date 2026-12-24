import { useMemo } from 'react'
import { Platform } from 'react-native'

import type { ThemeColors } from '@/theme/tokens'
import { useTheme } from '@/theme/useTheme'

import type { CalendarDesign } from './designs'

/**
 * Every page of the pad is one size, whatever its month: a turning sheet has to
 * cover the next one.
 */
export const PAGE_HEIGHT = 392

/** What holds the pages at the top. All of it is drawn, so it is only numbers. */
export type CalendarBinding =
  | {
      kind: 'rings'
      count: number
      /** From the page's side to the first ring. */
      inset: number
      width: number
      top: number
      height: number
      /** Two wires side by side at each hole. */
      isTwin?: boolean
      hole: { size: number; top: number; color: string }
      metal: readonly string[]
    }
  | { kind: 'clips'; body: readonly string[]; wire: string }
  | { kind: 'lights'; wire: string; socket: string; bulbs: readonly string[] }
  | {
      kind: 'strip'
      /** Top to bottom. */
      enamel: readonly string[]
      shine: string
      /** The dents that hold it on, and its folded lower edge. */
      crimp: string
      lip: string
    }

/** Everything a design decides about its pages; the page turn is the same for all. */
export type CalendarPaper = {
  design: CalendarDesign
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
  sunday: string
  /** Today's mark and the Today button. */
  accent: string
  onAccent: string
  /** A coloured band behind the month's name. */
  band: { color: string; ink: string; soft: string } | null
  /** `tiles` are laid on the band, the others on the whole page. */
  pattern: { kind: 'dots' | 'ruled' | 'stars' | 'tiles'; color: string } | null
  /** The red line a recipe card has under its heading. */
  rule: string | null
  /** The typeface of the month and the dates; the app's own when undefined. */
  font: string | undefined
  binding: CalendarBinding
}

const FONTS = {
  book: Platform.select({ ios: 'Georgia-Bold', default: 'serif' }),
  typewriter: Platform.select({ ios: 'Menlo-Bold', default: 'monospace' }),
  /** The fat numerals of a printed Malaysian calendar. */
  poster: Platform.select({ ios: 'BodoniSvtyTwoITCTT-Bold', default: 'serif' }),
  /** A shop sign, painted by hand. */
  sign: Platform.select({ ios: 'Didot-Bold', default: 'serif' }),
}

const STEEL = ['#7F8086', '#F7F7FA', '#A3A4AA', '#66676D']
const STEEL_DARK = ['#6F737C', '#D9DCE3', '#8B8F99', '#4D515A']
const BRASS = ['#8A6A2B', '#F6E3A6', '#C69B45', '#7A5A20']
const RED_WIRE = ['#8E2A1E', '#F0836F', '#C4432F', '#7A2015']

const WHITE_TILE = '#FFFFFF'
const RINGS = { kind: 'rings', count: 12, inset: 26, width: 4.4, top: -8, height: 17 } as const

export function calendarPaper(
  design: CalendarDesign,
  colors: ThemeColors,
  isDark: boolean,
): CalendarPaper {
  const plain: CalendarPaper = {
    design,
    isDark,
    tile: isDark ? colors.track : WHITE_TILE,
    corner: 22,
    page: colors.surface,
    edge: colors.line,
    back: isDark ? [0.145, 0.19, 0.176] : [1, 1, 0.995],
    ink: colors.heading,
    soft: colors.muted,
    sunday: colors.heading,
    accent: colors.pandan,
    onAccent: colors.onPandan,
    band: null,
    pattern: null,
    rule: null,
    font: undefined,
    binding: {
      ...RINGS,
      hole: { size: 7, top: 5, color: isDark ? 'rgba(0,0,0,0.6)' : 'rgba(60,58,54,0.42)' },
      metal: isDark ? STEEL_DARK : STEEL,
    },
  }

  switch (design) {
    case 'spiral':
      return plain
    case 'kuda':
      // Printed on white paper whatever the theme; dimmed so it does not glare.
      return {
        ...plain,
        isDark: false,
        tile: WHITE_TILE,
        corner: 5,
        page: isDark ? '#E7E4DB' : '#FFFEFA',
        edge: isDark ? '#B9B5A8' : '#D8D4C8',
        back: isDark ? [0.86, 0.845, 0.8] : [0.985, 0.98, 0.96],
        ink: '#28348C',
        soft: '#5A63A6',
        sunday: '#D81F3F',
        accent: '#D81F3F',
        onAccent: '#FFFFFF',
        font: FONTS.poster,
        binding: {
          kind: 'strip',
          enamel: ['#E2495A', '#CF2F42', '#B72236'],
          shine: 'rgba(255,255,255,0.38)',
          crimp: '#A91D30',
          lip: '#8F1526',
        },
      }
    case 'kopitiam':
      // A coffee shop's glazed floor tiles over cream, on red wire.
      return {
        ...plain,
        tile: isDark ? '#413828' : WHITE_TILE,
        corner: 12,
        page: isDark ? '#29241B' : '#FBF4E4',
        edge: isDark ? '#443B2C' : '#E2D5B8',
        back: isDark ? [0.13, 0.33, 0.27] : [0.77, 0.87, 0.81],
        ink: isDark ? '#F0E4CD' : '#3E3123',
        soft: isDark ? '#AB9B7F' : '#7F6E54',
        sunday: isDark ? '#EF8A74' : '#B3402E',
        accent: isDark ? '#EF8A74' : '#B3402E',
        onAccent: isDark ? '#2B1512' : '#FFF8EC',
        band: {
          color: isDark ? '#184F41' : '#1F6B57',
          ink: '#FFFFFF',
          soft: 'rgba(255,255,255,0.78)',
        },
        pattern: { kind: 'tiles', color: '#FFFFFF' },
        font: FONTS.sign,
        binding: {
          ...RINGS,
          count: 9,
          inset: 32,
          width: 2.6,
          top: -9,
          height: 20,
          isTwin: true,
          hole: { size: 9, top: 5, color: 'rgba(0,0,0,0.4)' },
          metal: RED_WIRE,
        },
      }
    case 'journal':
      return {
        ...plain,
        tile: isDark ? '#40372B' : WHITE_TILE,
        corner: 14,
        page: isDark ? '#2B261F' : '#F8F0DF',
        edge: isDark ? '#463D31' : '#E4D6BA',
        // Kraft card on the other side.
        back: isDark ? [0.4, 0.32, 0.24] : [0.83, 0.71, 0.55],
        ink: isDark ? '#EDE2CE' : '#4A3B2C',
        soft: isDark ? '#A89880' : '#857154',
        sunday: isDark ? '#E08A6E' : '#B5533C',
        accent: isDark ? '#E08A6E' : '#B5533C',
        onAccent: isDark ? '#2B1B14' : '#FFF8EC',
        pattern: { kind: 'dots', color: isDark ? '#4A4135' : '#DCCBA8' },
        font: FONTS.book,
        binding: {
          kind: 'rings',
          count: 4,
          inset: 58,
          width: 7.5,
          top: -13,
          height: 26,
          hole: { size: 11, top: 5, color: isDark ? 'rgba(0,0,0,0.55)' : 'rgba(74,59,44,0.45)' },
          metal: BRASS,
        },
      }
    case 'recipe':
      return {
        ...plain,
        tile: isDark ? '#2A3646' : WHITE_TILE,
        corner: 8,
        page: isDark ? '#1A222D' : '#FFFEFB',
        edge: isDark ? '#324152' : '#D9DEE6',
        back: isDark ? [0.15, 0.195, 0.25] : [0.975, 0.97, 0.955],
        ink: isDark ? '#DCE6F3' : '#2B3A55',
        soft: isDark ? '#8C9FB6' : '#64738D',
        sunday: isDark ? '#F08A7E' : '#C93D32',
        accent: isDark ? '#F08A7E' : '#C93D32',
        onAccent: isDark ? '#2A1210' : '#FFFFFF',
        pattern: { kind: 'ruled', color: isDark ? '#263343' : '#DCE6F2' },
        rule: isDark ? '#8E4A47' : '#E58A82',
        font: FONTS.typewriter,
        binding: {
          kind: 'clips',
          body: isDark ? ['#59616C', '#2B3038'] : ['#4A4F57', '#1E2126'],
          wire: isDark ? '#A6ADB8' : '#8B9099',
        },
      }
    case 'night':
      // A pasar malam: dark in either theme, under a string of lights.
      return {
        ...plain,
        isDark: true,
        tile: '#2B2F58',
        page: '#171A36',
        edge: '#343861',
        back: [0.215, 0.205, 0.39],
        ink: '#F2E9D3',
        soft: '#A39CC0',
        sunday: '#FF9F6B',
        accent: '#FFC145',
        onAccent: '#1B1A2E',
        pattern: { kind: 'stars', color: '#FFFFFF' },
        font: FONTS.sign,
        binding: {
          kind: 'lights',
          wire: '#6B6E94',
          socket: '#4A4D70',
          bulbs: ['#FFD76B', '#FF7A59', '#7BE3AC', '#FFB347', '#FF9FC0'],
        },
      }
  }
}

export function useCalendarPaper(design: CalendarDesign): CalendarPaper {
  const { colors, isDark } = useTheme()
  return useMemo(() => calendarPaper(design, colors, isDark), [colors, design, isDark])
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
