import { createJsonStore } from '@/lib/jsonStore'

/**
 * What the month calendar can look like, in the order the picker shows them.
 * `spiral`, `kuda` and `journal` are Money2Time's; the other three are this
 * app's own.
 */
export const CALENDAR_DESIGNS = [
  'spiral',
  'kuda',
  'kopitiam',
  'journal',
  'recipe',
  'night',
] as const

export type CalendarDesign = (typeof CALENDAR_DESIGNS)[number]

const DEFAULT_DESIGN: CalendarDesign = 'spiral'

/** A stored value as a design; one this version does not know is the default. */
export function asCalendarDesign(value: unknown): CalendarDesign {
  return CALENDAR_DESIGNS.find((design) => design === value) ?? DEFAULT_DESIGN
}

/**
 * On the phone, per account, like the Locations switches: it is how one screen
 * looks, and a column for it would be one every released app has to agree on.
 */
const store = createJsonStore<CalendarDesign>('ricecal-calendar', asCalendarDesign, {
  bestEffort: true,
})

export function useCalendarDesign(userId: string): CalendarDesign {
  return store.useValue(userId, (design) => design)
}

export function setCalendarDesign(userId: string, design: CalendarDesign): void {
  store.set(userId, design)
}
