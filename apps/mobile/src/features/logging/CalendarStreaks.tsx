import { useTranslation } from 'react-i18next'
import { View } from 'react-native'

import { useStreak, useWorkoutOverview } from '@/data'
import { Badge, cn, Icon, type IconProps, Skeleton, Text } from '@/ui'

/**
 * The two streaks over the month: days in a row with food logged, and weeks in
 * a row with a workout. They ride in Today's title row while the month is
 * open, where the day view has its food streak pill alone, and the calendar
 * under them is the evidence for both.
 *
 * Two pills rather than the pair of tiles they were, which were the largest
 * thing above the grid. Tighter than a `Badge` (less padding, a smaller
 * drawing) so both fit beside the view buttons and the title with their units:
 * a bare "14" by a dumbbell read as a count of workouts.
 *
 * A day for food and a week for training, because those are the rhythms each
 * is kept on: nobody trains every day, and a daily training streak would break
 * on every rest day.
 */
export function CalendarStreaks({ className }: { className?: string }) {
  const { t } = useTranslation(['logging'])
  const food = useStreak()
  const overview = useWorkoutOverview()

  return (
    <View className={cn('flex-row gap-1.5', className)}>
      <StreakPill
        tone="kaya"
        icon={{ set: 'body', name: 'flame-burn' }}
        label={t('logging:calendar.foodStreak')}
        // Nothing until the count is known, and a symbol when it cannot be:
        // "0 days" is a sentence about the user, and the wrong one on every
        // account that has a streak.
        value={
          food.isError || (food.isPending && food.isPaused)
            ? '—'
            : food.isPending
              ? null
              : t('logging:calendar.days', { count: food.current })
        }
      />
      <StreakPill
        tone="pandan"
        icon={{ set: 'body', name: 'dumbbell' }}
        label={t('logging:calendar.workoutStreak')}
        value={
          overview.data
            ? t('logging:calendar.weeks', { count: overview.data.weekStreak })
            : overview.isPending && !overview.isPaused
              ? null
              : '—'
        }
      />
    </View>
  )
}

/** One icon by set and name, the pair kept together as `IconProps` keeps it. */
type IconChoice = IconProps extends infer T
  ? T extends { set: infer S; name: infer N }
    ? { set: S; name: N }
    : never
  : never

const inks = { kaya: 'text-kaya-ink', pandan: 'text-pandan-ink' } as const

/**
 * One streak: its drawing and its figure, the name said rather than drawn. The
 * icon and the tone tell the two apart on sight, and the screen reader, which
 * has neither, gets "Food streak: 15 days".
 */
function StreakPill({
  tone,
  icon,
  label,
  value,
}: {
  tone: keyof typeof inks
  icon: IconChoice
  label: string
  /** Null while it loads. */
  value: string | null
}) {
  // A pill-sized placeholder, so the row does not grow a line when it lands.
  if (value === null) return <Skeleton width={84} height={38} className="rounded-full" />
  return (
    <Badge
      tone={tone}
      className="gap-1 px-2.5"
      accessible
      accessibilityLabel={`${label}: ${value}`}
    >
      <Icon {...icon} size={16} />
      <Text variant="caption" className={inks[tone]} numberOfLines={1}>
        {value}
      </Text>
    </Badge>
  )
}
