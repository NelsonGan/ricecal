import { Image } from 'expo-image'
import * as Linking from 'expo-linking'
import { useTranslation } from 'react-i18next'
import { Platform, View } from 'react-native'

import { track } from '@/lib/analytics'
import { useTheme } from '@/theme/useTheme'
import { Card, ListRow, Tappable, Text, useToast } from '@/ui'
import { MONEY2TIME_LOGO, money2TimeStoreUrl } from './money2time'

const STUDIO_URL = 'https://hellotinkers.com'
/** Kete is not in the stores yet; its site says when it is. */
const KETE_URL = 'https://kete.my'

/**
 * Who makes RiceCal, and their other apps, on the Version page. Money2Time and
 * Kete have the same card, each in its own look: here the studio's peeker is the
 * rice in the bowl. The name is a drawing (`assets/studio`) because the
 * two towers in it are not in any font.
 */
export function StudioCard() {
  const { t } = useTranslation('profile')
  const toast = useToast()
  const { colors } = useTheme()

  const open = (url: string, failed: string) =>
    Linking.openURL(url).catch(() => toast.show({ title: failed, tone: 'error' }))

  return (
    <Card flush contentClassName="gap-0 overflow-hidden">
      <Tappable
        onPress={() => void open(STUDIO_URL, t('studio.failed'))}
        accessibilityRole="link"
        accessibilityLabel={`${t('studio.madeBy')} Hello Tinkers. ${t('studio.about')}. hellotinkers.com`}
        className="active:opacity-90"
        style={{ backgroundColor: colors.pandanSoft, overflow: 'hidden' }}
      >
        <View className="gap-2 pt-5 pr-[152px] pb-5 pl-5">
          <Text variant="meta" style={{ color: colors.body }}>
            {t('studio.madeBy')}
          </Text>
          <Image
            source={require('../../../assets/studio/wordmark.png')}
            // Narrower on a narrow window, where the full size would run under the drawing.
            style={{ width: 172, maxWidth: '100%', height: 34 }}
            contentFit="contain"
            contentPosition="left"
            tintColor={colors.heading}
            transition={0}
          />
          <Text variant="meta" style={{ color: colors.body }}>
            {t('studio.about')}
          </Text>
          <Text variant="meta" className="underline" style={{ color: colors.heading }}>
            hellotinkers.com
          </Text>
        </View>
        <Image
          source={require('../../../assets/studio/bowl.png')}
          // A point below the edge, which clips it: rounding left a line under it.
          style={{ position: 'absolute', right: 8, bottom: -1, width: 140, height: 112 }}
          contentFit="contain"
          transition={0}
        />
      </Tappable>
      <View className="px-5 py-1">
        <ListRow
          title={t('money2time.name')}
          subtitle={t('money2time.card')}
          leading={
            <Image
              source={MONEY2TIME_LOGO}
              style={{ width: 44, height: 44, borderRadius: 11 }}
              contentFit="cover"
              transition={0}
              accessible={false}
            />
          }
          onPress={() => {
            track('Money2Time Store Opened', {})
            void open(money2TimeStoreUrl(Platform.OS), t('money2time.failed'))
          }}
        />
        <ListRow
          title="Kete"
          subtitle={t('studio.kete')}
          divider={false}
          leading={
            <Image
              source={require('../../../assets/studio/kete.png')}
              style={{ width: 44, height: 44, borderRadius: 11 }}
              contentFit="cover"
              transition={0}
              accessible={false}
            />
          }
          onPress={() => void open(KETE_URL, t('studio.failed'))}
        />
      </View>
    </Card>
  )
}
