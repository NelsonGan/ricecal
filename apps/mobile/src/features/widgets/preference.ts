import { WIDGET_KINDS, type WidgetKind } from '@modules/ricecal-widgets'

import { createJsonStore } from '@/lib/jsonStore'
import { parseLook, type WidgetLook } from './look'

/**
 * How this person's widgets look. Per phone and per account, like the other
 * glance preferences: a widget is a thing on one home screen, and a tablet's is
 * dressed for the tablet.
 */
export type WidgetLooks = Record<WidgetKind, WidgetLook>

const store = createJsonStore<WidgetLooks>(
  'ricecal-widget-looks',
  (stored) => {
    const value = (typeof stored === 'object' && stored !== null ? stored : {}) as Record<
      string,
      unknown
    >
    return Object.fromEntries(
      WIDGET_KINDS.map((kind) => [kind, parseLook(kind, value[kind])]),
    ) as WidgetLooks
  },
  { bestEffort: true },
)

export function setWidgetLook(userId: string, kind: WidgetKind, look: WidgetLook): void {
  store.set(userId, { ...store.get(userId), [kind]: look })
}

export function useWidgetLooks(userId: string): WidgetLooks {
  return store.useValue(userId, (value) => value)
}
