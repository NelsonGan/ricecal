import {
  FREE_WIDGETS,
  WIDGET_KINDS,
  type WidgetColours,
  type WidgetKind,
  type WidgetStyle,
} from '@modules/ricecal-widgets'

import { type ColorSchemeName, semantic, type ThemeColors } from '@/theme/tokens'

/**
 * How each widget looks, and what somebody may change about it.
 *
 * A widget has no way to read the design tokens, so the colours are worked out
 * here and travel in the snapshot. Three finishes over five colours: `plain` is
 * the app's own card, `soft` the pale tint the app puts behind a tile, `bold` a
 * card filled with the colour itself.
 */
export type WidgetFinish = 'plain' | 'soft' | 'bold'
export type WidgetAccent = 'pandan' | 'hibiscus' | 'kaya' | 'water' | 'teh'

export type WidgetLook = {
  finish: WidgetFinish
  accent: WidgetAccent
  /** Every other choice, by the keys in `WIDGET_OPTIONS`. */
  options: Record<string, string>
}

export const WIDGET_FINISHES: readonly WidgetFinish[] = ['plain', 'soft', 'bold']
export const WIDGET_ACCENTS: readonly WidgetAccent[] = [
  'pandan',
  'hibiscus',
  'kaya',
  'water',
  'teh',
]

export type WidgetSize = 'small' | 'medium' | 'large' | 'lock'

export const WIDGET_SIZE: Record<WidgetKind, WidgetSize> = {
  kcal: 'small',
  water: 'small',
  bowl: 'small',
  macros: 'small',
  streak: 'small',
  weight: 'small',
  day: 'medium',
  quick_log: 'medium',
  rhythm: 'medium',
  plate: 'medium',
  today: 'large',
  calendar: 'large',
  lock: 'lock',
}

/** The choices beside finish and colour. The first value of each is the default. */
export const WIDGET_OPTIONS = {
  kcal: { show: ['left', 'eaten'], gauge: ['bar', 'ticks'] },
  water: { small: ['250', '150', '200', '350'], large: ['500', '600', '750', '1000'] },
  bowl: { show: ['left', 'eaten'], face: ['on', 'off'] },
  macros: { centre: ['protein', 'carbs', 'fat'] },
  streak: { mark: ['flame', 'chilli', 'bowl', 'durian'] },
  weight: { chart: ['bars', 'line'] },
  day: { show: ['left', 'eaten'] },
  quick_log: {},
  rhythm: { shape: ['square', 'dot'] },
  plate: { which: ['latest', 'biggest'] },
  today: { show: ['left', 'eaten'] },
  calendar: { cells: ['dish', 'dot'] },
  lock: { show: ['kcal', 'water', 'protein'] },
} as const satisfies Record<WidgetKind, Record<string, readonly string[]>>

/**
 * What the quick log widget can open. The four chosen are one option,
 * `doors`, in the order they are drawn.
 */
export const WIDGET_DOORS = ['camera', 'barcode', 'search', 'recipes', 'water', 'weight'] as const
export type WidgetDoorId = (typeof WIDGET_DOORS)[number]
export const DOORS_SHOWN = 4

const DEFAULT_FINISH: Partial<Record<WidgetKind, [WidgetFinish, WidgetAccent]>> = {
  water: ['soft', 'water'],
  bowl: ['soft', 'pandan'],
  streak: ['bold', 'hibiscus'],
}

export function defaultLook(kind: WidgetKind): WidgetLook {
  const [finish, accent] = DEFAULT_FINISH[kind] ?? ['plain', 'pandan']
  const options: Record<string, string> = {}
  for (const [key, values] of Object.entries(WIDGET_OPTIONS[kind])) options[key] = values[0]
  if (kind === 'quick_log') options.doors = WIDGET_DOORS.slice(0, DOORS_SHOWN).join(',')
  return { finish, accent, options }
}

/** A stored look, with anything this version does not know put back to its default. */
export function parseLook(kind: WidgetKind, stored: unknown): WidgetLook {
  const look = defaultLook(kind)
  if (typeof stored !== 'object' || stored === null) return look
  const value = stored as Partial<WidgetLook>
  if (WIDGET_FINISHES.includes(value.finish as WidgetFinish))
    look.finish = value.finish as WidgetFinish
  if (WIDGET_ACCENTS.includes(value.accent as WidgetAccent))
    look.accent = value.accent as WidgetAccent
  for (const [key, values] of Object.entries(WIDGET_OPTIONS[kind])) {
    const chosen = value.options?.[key]
    if (chosen !== undefined && (values as readonly string[]).includes(chosen))
      look.options[key] = chosen
  }
  if (kind === 'quick_log') look.options.doors = parseDoors(value.options?.doors).join(',')
  return look
}

export function parseDoors(stored: string | undefined): WidgetDoorId[] {
  const doors = (stored ?? '')
    .split(',')
    .filter((door): door is WidgetDoorId => (WIDGET_DOORS as readonly string[]).includes(door))
  const unique = [...new Set(doors)]
  return unique.length === DOORS_SHOWN ? unique : [...WIDGET_DOORS.slice(0, DOORS_SHOWN)]
}

/** `door` put in place of the one chosen longest ago. Four are always shown. */
export function withDoor(doors: readonly WidgetDoorId[], door: WidgetDoorId): WidgetDoorId[] {
  if (doors.includes(door)) return [...doors]
  return [...doors.slice(1), door]
}

export const isFreeWidget = (kind: WidgetKind): boolean => FREE_WIDGETS.includes(kind)

/** `#1B8A4E` at an opacity, as the `#RRGGBBAA` the native side reads. */
const at = (hex: string, opacity: number) =>
  `${hex}${Math.round(opacity * 255)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase()}`

/**
 * What a filled card is painted with, and what is legible on it. The deeper
 * shade of each accent rather than the accent: white 10pt type on pandan itself
 * is 2.4 to 1. Kaya keeps its own yellow, under dark type.
 */
function filled(accent: WidgetAccent): { card: string; on: string; bowl: string } {
  const c = semantic.light
  switch (accent) {
    case 'pandan':
      return { card: c.pandanSlab, on: '#FFFFFF', bowl: c.pandan }
    case 'hibiscus':
      return { card: c.hibiscusSlab, on: '#FFFFFF', bowl: '#FF8CA0' }
    case 'kaya':
      return { card: c.kaya, on: c.onKaya, bowl: c.hibiscus }
    case 'water':
      return { card: c.waterInk, on: '#FFFFFF', bowl: c.water }
    case 'teh':
      return { card: c.tehInk, on: '#FFFFFF', bowl: c.kaya }
  }
}

function accentRoles(c: ThemeColors, accent: WidgetAccent) {
  switch (accent) {
    case 'pandan':
      return [c.pandan, c.onPandan, c.pandanSoft, c.pandanSoftLine] as const
    case 'hibiscus':
      return [c.hibiscus, c.onHibiscus, c.hibiscusSoft, c.hibiscusSoftLine] as const
    case 'kaya':
      return [c.kaya, c.onKaya, c.kayaSoft, c.kayaSoftLine] as const
    case 'water':
      return [c.water, c.onWater, c.waterSoft, c.waterSoftLine] as const
    case 'teh':
      return [c.teh, c.onTeh, c.tehSoft, c.tehSoftLine] as const
  }
}

export function widgetColours(
  scheme: ColorSchemeName,
  finish: WidgetFinish,
  accent: WidgetAccent,
): WidgetColours {
  const c = semantic[scheme] as ThemeColors

  if (finish === 'bold') {
    const { card, on, bowl } = filled(accent)
    const tile: [string, string] = [at(on, 0.16), at(on, 0)]
    return {
      surface: card,
      track: at(on, 0.24),
      ink: on,
      heading: on,
      muted: at(on, 0.86),
      accent: on,
      onAccent: card,
      soft: at(on, 0.16),
      softLine: at(on, 0),
      // On a filled card the bar is already as loud as it gets, so past the
      // budget is said in words and by the bar being full.
      over: on,
      carbs: on,
      protein: on,
      fat: on,
      bowl,
      overDay: accent === 'kaya' ? semantic.light.hibiscusSlab : semantic.light.kaya,
      onOverDay: accent === 'kaya' ? '#FFFFFF' : semantic.light.onKaya,
      tiles: [tile, tile, tile, tile],
    }
  }

  const [main, onAccent, soft, softLine] = accentRoles(c, accent)
  const plain = finish === 'plain'
  return {
    surface: plain ? c.surface : soft,
    track: plain ? c.track : softLine,
    ink: c.ink,
    heading: c.heading,
    muted: c.muted,
    accent: main,
    onAccent,
    // On a card already the soft tint, a tile in it has to be the plain surface.
    soft: plain ? soft : c.surface,
    softLine,
    over: c.hibiscus,
    carbs: c.kaya,
    protein: c.hibiscus,
    fat: c.teh,
    bowl: main,
    // Kaya, as over budget is on every chart, but not where the days inside it are kaya.
    overDay: accent === 'kaya' ? c.hibiscus : c.kaya,
    onOverDay: accent === 'kaya' ? c.onHibiscus : c.onKaya,
    tiles: plain
      ? [
          [c.pandanSoft, c.pandanSoftLine],
          [c.kayaSoft, c.kayaSoftLine],
          [c.hibiscusSoft, c.hibiscusSoftLine],
          [c.waterSoft, c.waterSoftLine],
        ]
      : [
          [c.surface, softLine],
          [c.surface, softLine],
          [c.surface, softLine],
          [c.surface, softLine],
        ],
  }
}

export function widgetStyles(
  looks: Partial<Record<WidgetKind, WidgetLook>>,
): Record<WidgetKind, WidgetStyle> {
  return Object.fromEntries(
    WIDGET_KINDS.map((kind) => {
      const { finish, accent, options } = looks[kind] ?? defaultLook(kind)
      return [
        kind,
        {
          light: widgetColours('light', finish, accent),
          dark: widgetColours('dark', finish, accent),
          options,
        },
      ]
    }),
  ) as Record<WidgetKind, WidgetStyle>
}
