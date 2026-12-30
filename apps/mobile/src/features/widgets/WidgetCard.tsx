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
import { useWidgetLooks } from './preference'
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
  const { snapshot: own, photoPath } = useWidgetSnapshot({ historyOnScreen: true })

  const days = own?.calendar?.cells.filter((cell) => cell.art).length ?? 0
  const lived = own?.pro === true && own.hasBudget && own.entries.length > 0 && days >= ENOUGH_DAYS
  const sample = useMemo(
    () => sampleSnapshot({ date: todayKey, theme: preference, now: Date.now(), t, looks }),
    [todayKey, preference, t, looks],
  )
  const chosen = lived && own ? own : sample

  // The pictures may land after the first drawing, and nothing in the document
  // changes when they do. A new `updatedAt` is what redraws the preview.
  const [landed, setLanded] = useState(0)
  useEffect(() => {
    let cancelled = false
    void publishArt([chosen], { photoPath: lived ? photoPath : undefined, prune: false }).then(
      () => {
        if (!cancelled) setLanded((count) => count + 1)
      },
    )
    return () => {
      cancelled = true
    }
  }, [chosen, lived, photoPath])

  return useMemo(() => ({ ...chosen, pro: true, updatedAt: landed }), [chosen, landed])
}

/** One widget at its own shape, no wider than `width`. */
export function WidgetCard({
  kind,
  snapshot,
  width,
}: {
  kind: WidgetKind
  snapshot: WidgetSnapshot
  width: number
}) {
  const { isDark } = useTheme()
  const { t } = useTranslation('widgets')
  return (
    <View
      style={widgetFrame(kind, width)}
      className="overflow-hidden rounded-[24px]"
      accessible
      accessibilityRole="image"
      accessibilityLabel={t(`names.${kind}`)}
    >
      <WidgetPreview kind={kind} snapshot={snapshot} dark={isDark} />
    </View>
  )
}
