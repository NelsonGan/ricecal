import { format } from 'date-fns/format'
import { parseISO } from 'date-fns/parseISO'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import type { ReviewBucket, ReviewKind, ReviewSummary } from '@/data'
import { TrendChip, TrendLine } from '@/features/progress'
import { energyText } from '@/lib/energy'
import { ReplayMask } from '@/lib/replay-mask'
import { fromKg, showChange, showWeight, type WeightUnit } from '@/lib/units'
import { volume } from '@/lib/water'
import { Card, Divider, Text } from '@/ui'
import { Shareable } from './ShareableCards'

export type BodyStepProps = {
  kind: ReviewKind
  summary: ReviewSummary
  buckets: readonly ReviewBucket[]
  unit: WeightUnit
}

/**
 * The scale, the steps, and everything else that got recorded.
 *
 * EVERY CARD HERE IS CONDITIONAL, which is the whole reason this step exists
 * separately from the calorie one. A review of a month before the watch arrived
 * has a weight line and nothing under it; a user who never stands on a scale has
 * steps and nothing above them; somebody with neither never reaches this step at
 * all, because `reviewSteps` drops it and the progress bar counts three.
 *
 * The alternative — drawing all three and letting two of them say "no data" —
 * turns a look back at a good month into a list of things the user did not do.
 */
export function BodyStep({ kind, summary, buckets, unit }: BodyStepProps) {
  const { t } = useTranslation(['reviews', 'common', 'progress'])

  const hasWeight = summary.weighIns > 0 && summary.weightLast !== null
  const hasSteps = summary.activeDays > 0
  // Activities typed in by hand burn without a watch, so the burn can show
  // where the steps and exercise minutes, which only a store measures, cannot.
  const hasBurn = hasSteps || summary.sessions > 0

  const distanceKm = summary.distanceM / 1000

  /** A volume as its figure and unit, the same way Today and Trends print one. */
  const waterAmount = (ml: number) => {
    const { value, unit: volumeUnit } = volume(ml)
    return t(`common:volume.${volumeUnit}`, { value })
  }

  return (
    <>
      {hasWeight ? (
        // Kept out of replays, like every weight.
        <ReplayMask>
          <Shareable title={t('reviews:body.weight')} masked>
            <Card contentClassName="gap-2 p-card">
              {/* See `CaloriesStep`: sixteen points under every heading. */}
              <Text variant="overline" className="mb-2">
                {t('reviews:body.weight')}
              </Text>

              <View className="flex-row items-end justify-between gap-md">
                <View className="flex-row items-baseline gap-2">
                  <Text className="font-display text-[34px] leading-[42px] text-ink">
                    {showWeight(summary.weightLast ?? 0, unit)}
                  </Text>
                  <Text variant="label" className="text-muted">
                    {t(`common:unit.${unit}`)}
                  </Text>
                </View>

                {summary.weightChange === null ? null : (
                  <TrendChip
                    tone={summary.weightChange <= 0 ? 'pandan' : 'kaya'}
                    direction={summary.weightChange <= 0 ? 'down' : 'up'}
                    label={`${showChange(summary.weightChange, unit)} ${t(`common:unit.${unit}`)}`}
                  />
                )}
              </View>

              <TrendLine
                height={104}
                // The same scale the other lines in a review carry, in the
                // reader's unit; a tap still shares the card.
                formatValue={(value) => `${showWeight(value, unit)} ${t(`common:unit.${unit}`)}`}
                unitFactor={fromKg(1, unit)}
                interactive={false}
                points={buckets.map((bucket) => ({
                  key: bucket.start,
                  label: '',
                  value: bucket.weight,
                }))}
                // What the period opened at, so a line whose first weigh-in is on
                // Wednesday still starts at the left edge rather than partway
                // across. Recovered rather than fetched: the change is measured
                // from exactly that reading, so the last weight less the change IS
                // it — and where there was no earlier reading the change was
                // measured from the first one inside the period, which puts the
                // line's start on its own first point and draws the same shape.
                //
                // Null when the change is, which is now the single-weigh-in case:
                // there is nothing to carry from, and one point drawn from itself
                // and one point drawn from nothing are the same point.
                carryFrom={
                  summary.weightLast !== null && summary.weightChange !== null
                    ? summary.weightLast - summary.weightChange
                    : null
                }
                accessibilityLabel={t('reviews:body.weightChart')}
              />

              <Text variant="meta">{t('reviews:body.weighIns', { count: summary.weighIns })}</Text>
            </Card>
          </Shareable>
        </ReplayMask>
      ) : null}

      {hasSteps ? (
        // Steps come from Apple Health or Health Connect: kept out of replays.
        <ReplayMask>
          <Shareable title={t('reviews:body.steps')} masked>
            <Card contentClassName="gap-2 p-card">
              <Text variant="overline" className="mb-2">
                {t('reviews:body.steps')}
              </Text>

              <View className="flex-row items-baseline justify-between gap-md">
                <Text className="font-display text-[30px] leading-[38px] text-ink">
                  {Math.round(summary.steps ?? 0).toLocaleString()}
                </Text>
                {summary.stepGoal ? (
                  <Text variant="meta" numberOfLines={1} className="min-w-0 shrink">
                    {/* Out of the days that were MEASURED, matching the average
                      beside it — `review_summary` filters that on `has_activity`
                      and this card is only drawn when `activeDays > 0` at all.
                      Against `days` a month whose health store was connected
                      halfway through claimed the goal was missed on every day
                      before the connection existed. */}
                    {t('reviews:body.stepGoal', {
                      done: summary.stepGoalDays,
                      total: summary.activeDays,
                      goal: summary.stepGoal.toLocaleString(),
                    })}
                  </Text>
                ) : null}
              </View>

              {/* A line from zero with the step goal dashed: a day on or over
                it is pandan, one short of it kaya, as on Trends. */}
              <TrendLine
                height={104}
                fromZero
                goal={summary.stepGoal || null}
                minPad={500}
                interactive={false}
                dotTone={(value) => (value >= (summary.stepGoal ?? 0) ? 'pandan' : 'kaya')}
                points={buckets.map((bucket, position) => ({
                  key: bucket.start,
                  label:
                    kind === 'week'
                      ? format(parseISO(bucket.start), 'EEEEE')
                      : t('progress:range.week', { index: position + 1 }),
                  value: bucket.steps === null ? null : Math.round(bucket.steps),
                }))}
                gaps="join"
                formatValue={(value) => Math.round(value).toLocaleString()}
                accessibilityLabel={t('reviews:body.stepsChart')}
              />
            </Card>
          </Shareable>
        </ReplayMask>
      ) : null}

      <Shareable title={t('reviews:body.others')} masked={hasBurn}>
        {/* See `FoodStep`: a `gap-0` card owes its header the space back. */}
        <Card title={t('reviews:body.others')} contentClassName="gap-0 p-card">
          <View className="mt-4" />
          <OtherRow
            label={t('reviews:body.water')}
            note={t('reviews:body.waterNote', { count: summary.waterGoalDays })}
            value={t('reviews:body.waterValue', { amount: waterAmount(summary.water) })}
          />
          {hasBurn ? (
            // Exercise minutes, sessions, active energy and distance are health
            // readings: kept out of replays. Water above stays visible.
            <ReplayMask>
              {hasSteps ? (
                <>
                  <Divider className="my-3" />
                  <OtherRow
                    label={t('reviews:body.move')}
                    note={
                      summary.sessions > 0
                        ? t('reviews:body.moveNote', { count: summary.sessions })
                        : t('reviews:body.moveNoteNone')
                    }
                    value={summary.exerciseMinutes.toLocaleString()}
                  />
                </>
              ) : null}
              <Divider className="my-3" />
              <OtherRow
                label={t('reviews:body.burn')}
                note={
                  hasSteps
                    ? t('reviews:body.distanceValue', { value: distanceKm.toFixed(1) })
                    : t('reviews:body.moveNote', { count: summary.sessions })
                }
                value={t('reviews:body.burnValue', {
                  value: energyText(Math.round(summary.activeKcal ?? 0)),
                })}
              />
            </ReplayMask>
          ) : null}
        </Card>
      </Shareable>
    </>
  )
}

function OtherRow({ label, note, value }: { label: string; note?: string; value: string }) {
  return (
    <View className="flex-row items-center gap-md">
      <View className="min-w-0 flex-1 gap-0.5">
        <Text variant="label" className="text-ink">
          {label}
        </Text>
        {note ? (
          <Text variant="meta" numberOfLines={1}>
            {note}
          </Text>
        ) : null}
      </View>
      <Text variant="label" className="text-ink">
        {value}
      </Text>
    </View>
  )
}
