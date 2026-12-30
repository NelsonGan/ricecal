import type { DayPlate } from '@/data'
import type { WidgetDoorId } from './look'

/**
 * What a picture is called in the widgets' art store. A key names the picture
 * itself, so one already on the phone is never copied twice.
 */
export const iconKey = (icon: NonNullable<DayPlate['icon']>): string => `${icon.set}__${icon.name}`

/** A meal photo's object key, made safe for a file name. It never holds the account's id. */
export const photoKey = (path: string): string =>
  `photo__${path.slice(path.lastIndexOf('/') + 1).replace(/[^\w-]/g, '_')}`

/** A meal nobody has a drawing of. */
export const FALLBACK_ART = 'food__rice-bowl'

/** The quick log widget's shortcuts, as the app draws them and as the store files them. */
export const DOOR_ICON = {
  camera: { set: 'system', name: 'camera' },
  barcode: { set: 'system', name: 'barcode' },
  search: { set: 'ui', name: 'search' },
  recipes: { set: 'food', name: 'cooking-pot' },
  water: { set: 'body', name: 'water-drop' },
  weight: { set: 'body', name: 'weighing-scale' },
} as const satisfies Record<WidgetDoorId, NonNullable<DayPlate['icon']>>

export const doorArt = (door: WidgetDoorId): string => iconKey(DOOR_ICON[door])

/** The picture on the streak widget, by its `mark` option. */
export const MARK_ART = {
  flame: 'body__flame-burn',
  chilli: 'food__chilli',
  bowl: 'food__rice-bowl',
  durian: 'dishes__durian',
} as const

/** On the lock over a Pro widget. */
export const LOCK_ART = 'system__crown'
