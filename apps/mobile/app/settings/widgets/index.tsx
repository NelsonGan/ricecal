import type { WidgetKind } from '@modules/ricecal-widgets'
import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'

import { useEntitlement } from '@/data'
import {
  isFreeWidget,
  PLACEABLE_WIDGETS,
  usePreviewSnapshot,
  WIDGET_SIZE,
  WidgetCard,
} from '@/features/widgets'
import { useBack } from '@/lib/navigation'
import { spacing } from '@/theme/tokens'
import { AppBar, Icon, Screen, Tappable, Text, usePaneWidth } from '@/ui'

const GAP = 14

/**
 * Settings / Widgets: every widget as the home screen draws it, the two free
 * ones first. Each opens its own page, which is where it is customised, and on a
 * free account where a Pro one can be tried on before it is paid for.
 */
export default function WidgetsScreen() {
  const { t } = useTranslation(['widgets', 'common'])
  const goBack = useBack('/(tabs)/me')
  const router = useRouter()
  const { entitled, loading, unknown } = useEntitlement()
  const snapshot = usePreviewSnapshot()
  const width = usePaneWidth() - spacing.gutter * 2

  const tile = (kind: WidgetKind) => (
    <Tappable
      key={kind}
      onPress={() => router.push(`/settings/widgets/${kind}`)}
      accessibilityRole="button"
      accessibilityLabel={t(`widgets:names.${kind}`)}
      className="items-center gap-2 active:opacity-80"
    >
      <WidgetCard
        kind={kind}
        snapshot={snapshot}
        silent
        width={WIDGET_SIZE[kind] === 'small' ? (width - GAP) / 2 : width}
      />
      <Text variant="label" numberOfLines={1}>
        {t(`widgets:names.${kind}`)}
      </Text>
    </Tappable>
  )

  return (
    <Screen
      header={
        <AppBar
          title={t('widgets:title')}
          onBack={() => goBack()}
          backLabel={t('common:a11y.back')}
        />
      }
    >
      {[true, false].map((free) => (
        <View key={String(free)} className="gap-3">
          <View className="flex-row items-center gap-1.5">
            {free ? null : <Icon set="system" name="crown" size={22} />}
            <Text variant="overline">{free ? t('widgets:free') : 'RICECAL PRO'}</Text>
            {!free && !entitled && !loading && !unknown ? (
              <Icon set="system" name="lock" size={16} />
            ) : null}
          </View>
          <View
            className="flex-row flex-wrap justify-center"
            style={{ columnGap: GAP, rowGap: GAP + 4 }}
          >
            {PLACEABLE_WIDGETS.filter((kind) => isFreeWidget(kind) === free).map(tile)}
          </View>
        </View>
      ))}
    </Screen>
  )
}
