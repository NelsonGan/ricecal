import { useTranslation } from 'react-i18next'
import { View } from 'react-native'

import { useStreak, useWorkoutOverview } from '@/data'
import { radius } from '@/theme/tokens'
import { Icon, type IconProps, Skeleton, Squish, Text } from '@/ui'

/**
 * The two streaks over the month: days in a row with food logged, and weeks in
 * a row with a workout. They ride in Today's title row while the month is
 * open, where the day view has its food streak pill alone, and the calendar
 * under them is the evidence for both.
 *
 * One white pill, the height of the view buttons opposite it, so the
 * row reads as two matching ends. It replaced two coloured pills with their
 * units written out, which crowded the title; the flame and the dumbbell carry
 * the unit on sight, and the screen reader, which has neither, is told "Food
 * streak: 15 days, Workout streak: 14 weeks".
 *
 * A day for food and a week for training, because those are the rhythms each
 * is kept on: nobody trains every day, and a daily training streak would break
 * on every rest day.
 */
export function CalendarStreaks({ className }: { className?: string }) {
  const { t } = useTranslation(['logging'])
  const food = useStreak()
  const overview = useWorkoutOverview()

  // Nothing until a count is known, and a symbol when it cannot be: "0" is a
  // sentence about the user, and the wrong one on every account that has a
  // streak.
  const days =
    food.isError || (food.isPending && food.isPaused) ? '—' : food.isPending ? null : food.current
  const weeks = overview.data
    ? overview.data.weekStreak
    : overview.isPending && !overview.isPaused
      ? null
      : '—'

  // The name alone while a figure loads: a dash read out there would say
  // "unavailable" about a count that is on its way.
  const said = (label: string, value: number | string | null, unit: 'days' | 'weeks') =>
    value === null
      ? label
      : `${label}: ${typeof value === 'number' ? t(`logging:calendar.${unit}`, { count: value }) : value}`

  return (
    <Squish
      radius={radius.full}
      containerClassName={className}
      className="h-[38px] flex-row items-center gap-2.5 border border-line bg-surface px-3"
      accessible
      accessibilityLabel={`${said(t('logging:calendar.foodStreak'), days, 'days')}, ${said(
        t('logging:calendar.workoutStreak'),
        weeks,
        'weeks',
      )}`}
    >
      <Streak icon={{ set: 'body', name: 'flame-burn' }} value={days} />
      <View className="h-4 w-px bg-line-strong" />
      <Streak icon={{ set: 'body', name: 'dumbbell' }} value={weeks} />
    </Squish>
  )
}

/** One icon by set and name, the pair kept together as `IconProps` keeps it. */
type IconChoice = IconProps extends infer T
  ? T extends { set: infer S; name: infer N }
    ? { set: S; name: N }
    : never
  : never

/** One streak: its drawing and its figure. Null while it loads. */
function Streak({ icon, value }: { icon: IconChoice; value: number | string | null }) {
  return (
    <View className="flex-row items-center gap-1">
      <Icon {...icon} size={18} />
      {value === null ? (
        // The figure's own size, so the pill does not change width when it lands.
        <Skeleton width={16} height={16} className="rounded-[4px]" />
      ) : (
        <Text variant="button" className="text-[17px] text-heading" maxFontSizeMultiplier={1.3}>
          {value}
        </Text>
      )}
    </View>
  )
}
