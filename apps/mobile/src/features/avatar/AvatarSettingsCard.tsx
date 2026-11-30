import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'

import { useUserId } from '@/data'
import { ToggleRow } from '@/features/shared'
import { useThemeColors } from '@/theme/useTheme'
import { Card, Icon, Tappable, Text } from '@/ui'
import { setAvatarEnabled, useAvatarEnabled } from './preference'

/**
 * Settings > Personalisation > Avatar (README: The avatar on Today). The switch
 * is on by default; off, Today's summary card is the stats alone. It is about
 * Today only: the avatar on a profile and in group chat stays, so Customise
 * avatar is offered either way.
 *
 * The customise row is drawn at the switch row's size rather than as a
 * `ListRow`, whose bolder, taller title made the second row of one card look
 * like a heading.
 */
export function AvatarSettingsCard() {
  const { t } = useTranslation('avatar')
  const router = useRouter()
  const colors = useThemeColors()
  const userId = useUserId()
  const enabled = useAvatarEnabled(userId)

  return (
    <Card title={t('settings.title')} contentClassName="gap-0">
      <ToggleRow
        title={t('settings.show')}
        value={enabled}
        onValueChange={(next) => setAvatarEnabled(userId, next)}
      />
      <Tappable
        className="min-h-[52px] flex-row items-center gap-3 py-2.5"
        onPress={() => router.push('/avatar')}
        accessibilityRole="button"
        accessibilityLabel={t('settings.customise')}
      >
        <Text variant="label" className="min-w-0 flex-1">
          {t('settings.customise')}
        </Text>
        <View>
          <Icon set="ui" name="chevron-right" size={18} tintColor={colors.faint} />
        </View>
      </Tappable>
    </Card>
  )
}
