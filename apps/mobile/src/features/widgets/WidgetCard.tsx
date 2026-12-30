import {
  WIDGET_KINDS,
  type WidgetKind,
  WidgetPreview,
  type WidgetSnapshot,
} from '@modules/ricecal-widgets'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Platform, View } from 'react-native'

import { useSelectedDate, useUserId } from '@/data'
import { useTheme } from '@/theme/useTheme'
import { publishArt } from './art'
import { WIDGET_SIZE, type WidgetSize } from './look'
import { useWidgetLooks, type WidgetLooks } from './preference'
import { sampleSnapshot } from './sample'
import { useWidgetSnapshot } from './useWidgetSnapshot'

/** What this phone can place. A lock screen widget is an iPhone's alone. */
export const PLACEABLE_WIDGETS: readonly WidgetKind[] = WIDGET_KINDS.filter(
  (kind) => kind !== 'lock' || Platform.OS === 'ios',
)

/** Each family's frame on a 393pt iPhone, which a preview keeps the shape of. */
const FRAME: Record<WidgetSize, { width: number; height: number }> = {
  small: { width: 170, height: 170 },
  medium: { width: 364, height: 170 },
  large: { width: 364, height: 382 },
  lock: { width: 364, height: 132 },
}

export function widgetFrame(kind: WidgetKind, available: number) {
  const frame = FRAME[WIDGET_SIZE[kind]]
  const width = Math.min(frame.width, available)
  return { width, height: Math.round((width * frame.height) / frame.width) }
}

/** How many days of plates make somebody's own calendar worth showing them. */
const ENOUGH_DAYS = 4

/**
 * What the previews draw: this person's own day, or the sample until they have
 * one. A free account gets the sample, since it has none of the history the Pro
 * widgets are about.
 */
export function usePreviewSnapshot(): WidgetSnapshot {
  const { t } = useTranslation(['widgets', 'common'])
  const { todayKey } = useSelectedDate()
  const { preference } = useTheme()
  const looks = useWidgetLooks(useUserId())
  const { snapshot: own, photoPath } = useWidgetSnapshot({
    marksOnScreen: true,
    platesOnScreen: true,
  })

  const days = own?.calendar?.cells.filter((cell) => cell.art).length ?? 0
  const lived = own?.pro === true && own.hasBudget && own.entries.length > 0 && days >= ENOUGH_DAYS
  const sample = useMemo(
    () => sampleSnapshot({ date: todayKey, theme: preference, now: Date.now(), t, looks }),
    [todayKey, preference, t, looks],
  )
  // Locked, a preview is the same picture with the badge on it.
  const locked = own?.pro === false
  const drawn = useDrawn(lived && own ? own : sample, lived ? photoPath : undefined)
  return useMemo(() => (locked ? { ...drawn, pro: false } : drawn), [drawn, locked])
}

/** The sample day in given looks, wherever a widget is shown as an example of itself. */
export function useSampleSnapshot(looks?: Partial<WidgetLooks>): WidgetSnapshot {
  const { t } = useTranslation(['widgets', 'common'])
  const { todayKey } = useSelectedDate()
  const { preference } = useTheme()
  const sample = useMemo(
    () => sampleSnapshot({ date: todayKey, theme: preference, now: Date.now(), t, looks }),
    [todayKey, preference, t, looks],
  )
  return useDrawn(sample)
}

/** `chosen` with its pictures in the store, and nothing locked. */
function useDrawn(chosen: WidgetSnapshot, photoPath?: string): WidgetSnapshot {
  // The pictures may land after the first drawing, and nothing in the document
  // changes when they do. A new `updatedAt` is what redraws the preview.
  const [landed, setLanded] = useState(0)
  useEffect(() => {
    let cancelled = false
    void publishArt([chosen], { photoPath, prune: false }).then(() => {
      if (!cancelled) setLanded((count) => count + 1)
    })
    return () => {
      cancelled = true
    }
  }, [chosen, photoPath])

  return useMemo(() => ({ ...chosen, pro: true, updatedAt: landed }), [chosen, landed])
}

/** One widget at its own shape, no wider than `width`. */
export function WidgetCard({
  kind,
  snapshot,
  width,
  silent = false,
}: {
  kind: WidgetKind
  snapshot: WidgetSnapshot
  width: number
  /** Inside a button that already says its name. */
  silent?: boolean
}) {
  const { isDark } = useTheme()
  const { t } = useTranslation('widgets')
  return (
    <View
      style={widgetFrame(kind, width)}
      className="overflow-hidden rounded-[24px]"
      accessible={!silent}
      importantForAccessibility={silent ? 'no-hide-descendants' : 'auto'}
      accessibilityRole="image"
      accessibilityLabel={t(`names.${kind}`)}
    >
      <WidgetPreview kind={kind} snapshot={snapshot} dark={isDark} />
    </View>
  )
}
