import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'

import { useStreak, useWorkoutOverview } from '@/data'
import { radius, slab } from '@/theme/tokens'
import { cn, Icon, Skeleton, Squish, Text } from '@/ui'

/**
 * The two streaks over the month: days in a row with food logged, and weeks in
 * a row with a workout. The calendar under them is the evidence for both, so
 * they sit together here rather than one beside Today's title and the other
 * beside the Workouts page's.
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
    <View className={cn('flex-row gap-3', className)}>
      <StreakTile
        tone="kaya"
        icon={<Icon set="body" name="flame-burn" size={28} />}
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
      <StreakTile
        tone="pandan"
        icon={<Icon set="body" name="dumbbell-green" size={30} />}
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

const tones = {
  kaya: { fill: 'bg-kaya-soft', slab: 'bg-kaya-soft-line', label: 'text-kaya-ink' },
  pandan: { fill: 'bg-pandan-soft', slab: 'bg-pandan-soft-line', label: 'text-pandan-ink' },
} as const

/**
 * One streak: the drawing, then its name over the figure. A tile on a slab, as
 * `StatTile` is, but laid out across rather than down, so two fit a row with
 * the figure at a size that reads from arm's length.
 */
function StreakTile({
  tone,
  icon,
  label,
  value,
}: {
  tone: keyof typeof tones
  icon: ReactNode
  label: string
  /** Null while it loads. */
  value: string | null
}) {
  const palette = tones[tone]
  return (
    <Squish
      depth={slab.md}
      radius={radius.tile}
      containerClassName="min-w-0 flex-1"
      slabClassName={palette.slab}
      className={cn('grow flex-row items-center gap-2.5 px-3 py-2.5', palette.fill)}
      // No `onPress`, so this is a plain view on a slab: it reports, and the
      // calendar under it is where a day is opened.
      accessible
      accessibilityLabel={value ? `${label}: ${value}` : label}
    >
      {icon}
      <View className="min-w-0 flex-1">
        <Text variant="micro" className={palette.label} numberOfLines={1}>
          {label}
        </Text>
        {value === null ? (
          <Skeleton height={24} className="mt-1 w-3/4" />
        ) : (
          // One line, shrinking if it has to: "14 weeks" in a long translation
          // broken over two lines reads as two figures.
          <Text variant="numeric" numberOfLines={1} adjustsFontSizeToFit>
            {value}
          </Text>
        )}
      </View>
    </Squish>
  )
}
