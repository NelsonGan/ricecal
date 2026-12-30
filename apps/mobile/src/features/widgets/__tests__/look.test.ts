import { WIDGET_KINDS } from '@modules/ricecal-widgets/src/types'

import {
  defaultLook,
  parseDoors,
  parseLook,
  WIDGET_ACCENTS,
  WIDGET_FINISHES,
  widgetColours,
  widgetStyles,
  withDoor,
} from '../look'

/** WCAG contrast of two opaque colours; a see-through one is laid over `under` first. */
function contrast(over: string, under: string): number {
  const channels = (hex: string) =>
    [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16))
  const opacity = over.length === 9 ? Number.parseInt(over.slice(7), 16) / 255 : 1
  const below = channels(under)
  const mixed = channels(over).map((c, i) => c * opacity + (below[i] as number) * (1 - opacity))
  const light = (rgb: number[]) => {
    const [r, g, b] = rgb.map((c) => {
      const s = c / 255
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    }) as [number, number, number]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const [a, b] = [light(mixed), light(below)].sort((x, y) => y - x) as [number, number]
  return (a + 0.05) / (b + 0.05)
}

it('reads a look written by another version, and puts back what it does not know', () => {
  expect(parseLook('kcal', undefined)).toEqual(defaultLook('kcal'))
  expect(
    parseLook('kcal', {
      finish: 'bold',
      accent: 'ultraviolet',
      options: { show: 'eaten', gauge: 'spiral', extra: 'x' },
    }),
  ).toEqual({ finish: 'bold', accent: 'pandan', options: { show: 'eaten', gauge: 'bar' } })
})

it('always has four different doors on the quick log widget', () => {
  expect(parseDoors(undefined)).toHaveLength(4)
  expect(parseDoors('camera,camera,search,water')).toEqual(parseDoors(undefined))
  expect(parseDoors('water,weight,search,camera')).toEqual(['water', 'weight', 'search', 'camera'])
  // A new one takes the place of the one chosen longest ago; one already on stays.
  expect(withDoor(['camera', 'barcode', 'search', 'recipes'], 'water')).toEqual([
    'barcode',
    'search',
    'recipes',
    'water',
  ])
  expect(withDoor(['camera', 'barcode', 'search', 'recipes'], 'search')).toHaveLength(4)
})

it('gives every widget colours the native side can parse', () => {
  const styles = widgetStyles({})
  for (const kind of WIDGET_KINDS) {
    for (const scheme of ['light', 'dark'] as const) {
      const { tiles, ...colours } = styles[kind][scheme]
      expect(tiles).toHaveLength(4)
      for (const colour of [...Object.values(colours), ...tiles.flat()]) {
        expect(colour).toMatch(/^#[0-9A-F]{6}([0-9A-F]{2})?$/)
      }
    }
  }
})

it('keeps the figure legible on every card', () => {
  for (const scheme of ['light', 'dark'] as const) {
    for (const finish of WIDGET_FINISHES) {
      for (const accent of WIDGET_ACCENTS) {
        const { heading, muted, surface } = widgetColours(scheme, finish, accent)
        const card = `${scheme} ${finish} ${accent}`
        expect([card, contrast(heading, surface) >= 4]).toEqual([card, true])
        expect([card, contrast(muted, surface) >= 3]).toEqual([card, true])
      }
    }
  }
})

it('never paints a day over budget like the days inside it, or like the card', () => {
  for (const scheme of ['light', 'dark'] as const) {
    for (const finish of WIDGET_FINISHES) {
      for (const accent of WIDGET_ACCENTS) {
        const c = widgetColours(scheme, finish, accent)
        const card = `${scheme} ${finish} ${accent}`
        expect([card, [c.surface, c.accent].includes(c.overDay)]).toEqual([card, false])
        expect([card, contrast(c.onOverDay, c.overDay) >= 3]).toEqual([card, true])
      }
    }
  }
})
