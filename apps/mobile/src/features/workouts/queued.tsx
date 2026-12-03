import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  discardQueuedWorkout,
  retryQueuedWorkout,
  summaryFromDocument,
  useCurrentWeight,
  useOutbox,
  type WorkoutSummary,
} from '@/data'
import { ActionSheet } from './ActionSheet'
import { DiscardDialog } from './StaleWorkoutDialog'

type Queued = { id: string; name: string }

/**
 * One day's workouts with the ones still on this phone, waiting to be sent, as
 * the month calendar badges them: a day that shows a dumbbell lists what it
 * stands for. By id, and the queued copy wins, because a queued document can be
 * one that is already saved (an edit, or a save whose answer was lost). An
 * edit that moved a workout to another day lists it there and not also on the
 * day the server still has it on.
 */
export function useDayWorkouts(
  userId: string | null | undefined,
  saved: readonly WorkoutSummary[] | undefined,
  date: string,
): WorkoutSummary[] {
  const outbox = useOutbox(userId)
  const bodyKg = useCurrentWeight()
  return useMemo(() => {
    const queuedIds = new Set(outbox.map((document) => document.id))
    return [
      ...outbox
        .filter((document) => document.log_date === date)
        .map((document) => summaryFromDocument(document, bodyKg)),
      ...(saved ?? []).filter((workout) => !queuedIds.has(workout.id)),
    ]
  }, [outbox, saved, date, bodyKg])
}

/**
 * What a tap on a workout still on the phone opens: it has no page yet, so a
 * sheet offers to send it again or to drop it, and dropping asks first. Shared
 * by every list that shows queued workouts, so the Workouts history and Today's
 * day list offer the same two choices in the same words.
 */
export function useQueuedWorkoutSheet(userId: string | null | undefined) {
  const { t } = useTranslation(['workouts', 'common'])
  const [queued, setQueued] = useState<Queued | null>(null)
  const [discarding, setDiscarding] = useState<Queued | null>(null)

  const sheet = (
    <>
      <ActionSheet
        visible={queued !== null}
        onClose={() => setQueued(null)}
        title={queued?.name}
        description={t('workouts:history.pending')}
        actions={
          queued
            ? [
                {
                  key: 'retry',
                  label: t('common:action.retry'),
                  icon: { set: 'ui', name: 'refresh' },
                  onPress: () => retryQueuedWorkout(queued.id),
                },
                {
                  key: 'discard',
                  label: t('workouts:logger.discard'),
                  icon: { set: 'ui', name: 'delete' },
                  tone: 'danger',
                  onPress: () => setDiscarding(queued),
                },
              ]
            : []
        }
      />
      <DiscardDialog
        visible={discarding !== null}
        onClose={() => setDiscarding(null)}
        onDiscard={() => {
          if (userId && discarding) void discardQueuedWorkout(userId, discarding.id)
        }}
      />
    </>
  )

  return { open: setQueued, discard: setDiscarding, sheet }
}
