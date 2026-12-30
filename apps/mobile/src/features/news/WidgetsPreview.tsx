import type { WidgetKind, WidgetSnapshot } from '@modules/ricecal-widgets'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'

import {
  defaultLook,
  useSampleSnapshot,
  WidgetCard,
  type WidgetLook,
  widgetFrame,
} from '@/features/widgets'

/**
 * The widgets card's pictures: the widgets themselves, drawn by the code that
 * draws them on the home screen, over the sample day. Each page is one image to a
 * screen reader.
 */

/** A widget laid out at its real size and then shrunk, or its type would not fit. */
function Mini({
  kind,
  snapshot,
  width,
}: {
  kind: WidgetKind
  snapshot: WidgetSnapshot
  width: number
}) {
  const frame = widgetFrame(kind, Number.POSITIVE_INFINITY)
  const scale = width / frame.width
  return (
    <View style={{ width, height: frame.height * scale }}>
      <View
        style={{
          width: frame.width,
          height: frame.height,
          transformOrigin: 'top left',
          transform: [{ scale }],
        }}
      >
        <WidgetCard kind={kind} snapshot={snapshot} width={frame.width} />
      </View>
    </View>
  )
}

const SMALL = 108
const GAP = 10

function Picture({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View
      className="items-center"
      pointerEvents="none"
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
    >
      {children}
    </View>
  )
}

export function WidgetsHomePreview() {
  const { t } = useTranslation('news')
  const snapshot = useSampleSnapshot()
  return (
    <Picture label={t('widgetsHome.previewLabel')}>
      <View style={{ gap: GAP }}>
        <View className="flex-row" style={{ gap: GAP }}>
          <Mini kind="bowl" snapshot={snapshot} width={SMALL} />
          <Mini kind="streak" snapshot={snapshot} width={SMALL} />
        </View>
        <Mini kind="rhythm" snapshot={snapshot} width={SMALL * 2 + GAP} />
      </View>
    </Picture>
  )
}

/** One widget four ways, which is the page's whole point. */
const LOOKS: Pick<WidgetLook, 'finish' | 'accent'>[] = [
  { finish: 'plain', accent: 'hibiscus' },
  { finish: 'bold', accent: 'water' },
  { finish: 'bold', accent: 'kaya' },
  { finish: 'soft', accent: 'teh' },
]

export function WidgetsLooksPreview() {
  const { t } = useTranslation('news')
  return (
    <Picture label={t('widgetsLooks.previewLabel')}>
      <View className="flex-row flex-wrap" style={{ gap: GAP, width: SMALL * 2 + GAP }}>
        {LOOKS.map((look) => (
          <Bowl key={`${look.finish}-${look.accent}`} look={look} />
        ))}
      </View>
    </Picture>
  )
}

function Bowl({ look }: { look: Pick<WidgetLook, 'finish' | 'accent'> }) {
  const looks = useMemo(() => ({ bowl: { ...defaultLook('bowl'), ...look } }), [look])
  return <Mini kind="bowl" snapshot={useSampleSnapshot(looks)} width={SMALL} />
}

export function WidgetsFreePreview() {
  const { t } = useTranslation('news')
  const snapshot = useSampleSnapshot()
  return (
    <Picture label={t('widgetsFree.previewLabel')}>
      <View className="flex-row" style={{ gap: GAP + 2 }}>
        <Mini kind="kcal" snapshot={snapshot} width={132} />
        <Mini kind="water" snapshot={snapshot} width={132} />
      </View>
    </Picture>
  )
}
