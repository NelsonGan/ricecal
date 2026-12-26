import { format } from 'date-fns/format'
import { parseISO } from 'date-fns/parseISO'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import type { ReviewBucket, ReviewKind, ReviewSummary } from '@/data'
import { TrendChip } from '@/features/progress'
import { StatRow } from '@/features/shared'
import { energyText } from '@/lib/energy'
import { showChange, type WeightUnit } from '@/lib/units'
import { Card, cn, Text } from '@/ui'
import { Shareable } from './ShareableCards'

export type CardStepProps = {
  title: string
  summary: ReviewSummary
  buckets: readonly ReviewBucket[]
  unit: WeightUnit
  /** Workouts in the period. Above zero, they take the streak's place. */
  workouts?: number
}

/**
 * The whole period on one card, and the one most likely to leave the app.
 * Everything on it is a headline and nothing is a chart, which is what makes it
 * shareable: a screenshot has to be readable at the size a chat window shows it,
 * and a seven-column stacked bar is not.
 *
 * The marks are presence rather than amount: a filled block is a day with food
 * logged, which stays true whether the week averaged 1,400 or 2,600.
 *
 * No Share button and no wordmark of its own. Every card in a story is shareable
 * and `Shareable` puts the app's mark under each one.
 */
export function CardStep({ title, summary, buckets, unit, workouts = 0 }: CardStepProps) {
  const { t } = useTranslation(['reviews', 'common', 'progress'])

  const goal = summary.kcalGoal
  const average = summary.kcal
  /** Positive is under budget, which is the direction the arrow points. */
  const delta = goal !== null && average !== null ? Math.round(goal - average) : null

  return (
    <Shareable title={title}>
      {/* THREE GROUPS, not five rows, and the gaps between them are SET RATHER
          THAN EQUAL. The heading belongs to the figure under it and the labels
          belong to the marks above them, so each group closes up around what it
          is about — but a uniform gap between the groups does not look uniform,
          because a 42pt numeral carries a couple of DOZEN points of empty line
          box under its glyphs and an 11pt label carries three. So the marks take
          no margin at all — the numeral above them has already paid for it — and
          the stats take twenty. Measured in the captured picture the two gaps
          come out within two or three points of each other, which is the only
          measurement that counts here. The extra bottom padding is the same
          correction at the foot of the card: the stat figures leave slack under
          themselves that the top edge does not. */}
      <Card contentClassName="gap-0 p-card pb-6">
        {/* The heading is a HEADER ROW, not a label on the figure. It shares
            its line with the app's mark in the captured picture, and a header
            sitting on what it introduces reads as part of it — hence the space
            under it, which every card in a story now carries. The badge reads
            better beside the figure it qualifies anyway: "377 under" against
            "1,723" rather than against the name of the week. */}
        <View className="gap-4">
          <Text variant="overline" numberOfLines={1}>
            {title}
          </Text>

          <View className="flex-row items-end justify-between gap-md">
            <View className="flex-row items-baseline gap-2">
              {/* 50, not 46. The display face wants about 1.2× its size for a
                  line box, which every variant in `ui/Text` gives it; at 46 this
                  one was the exception, and a line box shorter than the glyphs
                  crops them — the flat-bottomed zero on a week nobody logged is
                  what it looked like. Four points more, which the group below
                  absorbs. */}
              <Text className="font-display text-[42px] leading-[50px] text-ink">
                {energyText(Math.round(average ?? 0))}
              </Text>
              <Text variant="label" className="text-muted">
                {t('reviews:card.kcalADay')}
              </Text>
            </View>

            {delta === null ? null : (
              <TrendChip
                tone={delta >= 0 ? 'pandan' : 'kaya'}
                direction={delta === 0 ? undefined : delta > 0 ? 'down' : 'up'}
                label={
                  delta === 0
                    ? t('reviews:card.onBudget')
                    : delta > 0
                      ? t('reviews:card.under', { value: energyText(delta) })
                      : t('reviews:card.over', { value: energyText(Math.abs(delta)) })
                }
              />
            )}
          </View>
        </View>

        <View className="flex-row items-stretch gap-1.5">
          {buckets.map((bucket, position) => (
            <View key={bucket.start} className="min-w-0 flex-1 items-center gap-1.5">
              <View
                className={cn(
                  'h-[46px] w-full rounded-lg',
                  bucket.daysLogged > 0 ? 'bg-pandan' : 'bg-track',
                )}
              />
              {/* The initial under each block, because a row of seven marks with
                  nothing under it has to be counted rather than read: which of
                  them is Saturday is the whole question somebody asks of a gap. */}
              <Text variant="micro" numberOfLines={1}>
                {markLabel(summary.kind, bucket.start, position, (index) =>
                  t('progress:range.week', { index }),
                )}
              </Text>
            </View>
          ))}
        </View>

        <StatRow
          className="mt-5"
          size="md"
          stats={[
            {
              key: 'logged',
              label: t('reviews:card.logged'),
              value: t('reviews:card.loggedValue', {
                done: summary.daysLogged,
                total: summary.days,
              }),
            },
            // Somebody who trained reads the week as eating AND training, and
            // the count says the second; for everybody else the streak stays.
            workouts > 0
              ? {
                  key: 'workouts',
                  label: t('reviews:card.workouts'),
                  value: workouts.toLocaleString(),
                }
              : {
                  key: 'streak',
                  label: t('reviews:card.streak'),
                  value: t('reviews:card.streakValue', { count: summary.streakDays }),
                },
            {
              // Short on purpose. "WEIGHT CHANGE" wraps to two lines on a 393pt
              // phone, and a two-line label under one of three stats pushes its
              // figure out of line with the other two.
              key: 'weight',
              label: t('reviews:card.weightChange'),
              value:
                summary.weightChange === null
                  ? t('reviews:card.noWeight')
                  : `${showChange(summary.weightChange, unit)} ${t(`common:unit.${unit}`)}`,
            },
          ]}
        />
      </Card>
    </Shareable>
  )
}

/**
 * What goes under one block: a weekday initial, or a week number.
 *
 * A month has four or five blocks rather than seven, and "Wk 1" is what each
 * is called, as on the charts under it; the ISO week's own number would be 32
 * for the first week of August, which is a fact about the year rather than
 * about the month being read.
 */
function markLabel(
  kind: ReviewKind,
  start: string,
  position: number,
  week: (index: number) => string,
): string {
  if (kind === 'week') return format(parseISO(start), 'EEEEE')
  return week(position + 1)
}
