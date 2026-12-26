import { Image } from 'expo-image'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import { workoutIcon, workoutKindKey } from '@/features/activity/workoutKind'
import { AvatarSummary, useAvatar } from '@/features/avatar'
import { ONBOARDING_ART } from '@/features/onboarding/art'
import { durationText } from '@/features/workouts/format'
import { energyText } from '@/lib/energy'
import { useThemeColors } from '@/theme/useTheme'
import { Avatar, Icon, Text } from '@/ui'

/**
 * The 1.4.0 card's pictures, each drawn from the app's own pieces so it
 * follows the theme and the language. Every one is a single image to a screen
 * reader, with nothing to press.
 */

/** The figure's height in the card, caption included. */
const AVATAR_HEIGHT = 196

/**
 * The reader's own avatar, in what they have chosen to dress it in, standing
 * in Today's summary card with the day's figure under it. Satisfied, the happy
 * face with sparkles: the card is good news, and the meal it eats is theirs to
 * log.
 */
export function AvatarPreview() {
  const { t } = useTranslation(['news', 'avatar'])
  const { outfit } = useAvatar()
  return (
    <View
      className="items-center"
      pointerEvents="none"
      accessible
      accessibilityRole="image"
      accessibilityLabel={t('news:avatar.previewLabel')}
    >
      <View className="w-[168px] items-center rounded-[22px] bg-surface px-3 pb-2 pt-3">
        <AvatarSummary
          outfit={outfit}
          state={{ mood: 'satisfied' }}
          height={AVATAR_HEIGHT}
          figure={energyText(1027)}
          caption={t('avatar:kcalLeft')}
          // Still: the pager keeps every page mounted, and an idle loop on a
          // page swiped past would redraw off screen until the card closed.
          animated={false}
        />
        {/* The switch in the summary card's corner, as Today draws it. */}
        <View className="absolute right-2 top-2 h-8 w-8 items-center justify-center rounded-full border-2 border-line bg-surface">
          <Icon set="ui" name="progress-ring" size={18} />
        </View>
      </View>
    </View>
  )
}

/** A photo in a bubble, at the chat's landscape crop. */
function Photo({ source, width }: { source: number; width: number }) {
  return (
    <Image
      source={source}
      contentFit="cover"
      style={{ width, height: Math.round((width * 3) / 4), borderRadius: 14 }}
    />
  )
}

/**
 * Two photos in a group chat: a friend's plate with reactions tucked under it,
 * and the reader's bowl back. No words in the bubbles, so the picture reads
 * the same in every language.
 */
export function ChatPhotosPreview() {
  const { t } = useTranslation('news')
  return (
    <View
      className="items-center"
      accessible
      accessibilityRole="image"
      accessibilityLabel={t('chatPhotos.previewLabel')}
    >
      <View className="w-[220px] gap-4 rounded-[22px] bg-canvas p-3">
        <View className="flex-row items-end gap-2">
          <Avatar name="Aisha" fallback="initial" size="xs" tone="hibiscus" />
          <View>
            <View className="rounded-[18px] bg-surface p-1">
              <Photo source={ONBOARDING_ART.nasiLemak} width={136} />
            </View>
            {/* Tucked over the bubble's corner, as the chat tucks them. */}
            <View className="absolute -bottom-3 right-2 flex-row items-center gap-0.5 rounded-full border-2 border-canvas bg-surface px-1.5 py-0.5">
              {/* Two the chat's reaction picker really offers. */}
              <Text className="text-[14px] leading-[21px]">❤️</Text>
              <Text className="text-[14px] leading-[21px]">🔥</Text>
              <Text variant="micro" className="ml-0.5 font-body-bold text-muted">
                2
              </Text>
            </View>
          </View>
        </View>
        <View className="self-end rounded-[18px] bg-pandan p-1">
          <Photo source={ONBOARDING_ART.laksa} width={120} />
        </View>
      </View>
    </View>
  )
}

/**
 * The add-activity page in miniature: a game of badminton yesterday, its
 * length, and the calories it burned in hibiscus, as the page's own field
 * draws them.
 */
export function PastActivityPreview() {
  const { t } = useTranslation(['news', 'activity', 'common'])
  const { t: words } = useTranslation(['workouts', 'common'])
  const colors = useThemeColors()
  return (
    <View
      className="items-center"
      accessible
      accessibilityRole="image"
      accessibilityLabel={t('news:pastActivity.previewLabel')}
    >
      <View className="w-[224px] gap-2 rounded-[22px] bg-surface p-3">
        <Text variant="label" numberOfLines={1} className="text-center">
          {t('activity:manual.add')}
        </Text>
        <View className="flex-row items-center gap-2 rounded-[14px] bg-surface-alt px-2.5 py-1.5">
          <Icon {...workoutIcon('badminton')} size={30} />
          <Text variant="label" numberOfLines={1} className="min-w-0 flex-1">
            {t(workoutKindKey('badminton'))}
          </Text>
          <Icon set="ui" name="chevron-right" size={16} tintColor={colors.faint} />
        </View>
        <View className="flex-row items-center justify-between gap-2 rounded-[14px] bg-surface-alt px-3 py-2">
          <Text variant="caption" numberOfLines={1} className="shrink">
            {t('common:date.yesterday')}
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {/* The workouts' own translated length, so it reads "1 h 30 min"
                or "1시간 30분" rather than "1h 30m" in every language. */}
            {durationText(words, 90 * 60)}
          </Text>
        </View>
        <View className="flex-row items-center justify-center gap-1.5 rounded-[14px] bg-hibiscus-soft py-2">
          <Icon set="body" name="flame-burn" size={22} />
          <Text variant="numeric" className="text-[22px] leading-[28px] text-hibiscus-ink">
            {energyText(420)}
          </Text>
          <Text variant="label" className="text-hibiscus-ink">
            {t('common:unit.kcal')}
          </Text>
        </View>
      </View>
    </View>
  )
}
