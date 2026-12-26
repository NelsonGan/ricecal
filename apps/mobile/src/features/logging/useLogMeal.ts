import { useTranslation } from 'react-i18next'

import { type LogInput, useLogFood } from '@/data'
import { uuid } from '@/features/workouts/model'
import { useToast } from '@/ui'

/** Long enough to read, reach for the phone's other edge and tap Try again. */
const FAILED_MS = 10_000

/**
 * Writes a meal from a screen that closes in the same tap, and says so when the
 * server refuses it. The page is gone by then, so a refused meal used to vanish
 * without a word: this keeps what was picked and offers to send it again.
 *
 * `mutateAsync`, because the callbacks given to `mutate` are dropped with the
 * screen, and a promise is not. Offline it waits for a connection and settles
 * then, as it always has.
 */
export function useLogMeal() {
  const { t } = useTranslation(['logging', 'common'])
  const toast = useToast()
  const { mutateAsync } = useLogFood()

  /** `onSaved` only once the meal is in the diary, whichever try got it there. */
  return (input: Omit<LogInput, 'id'>, onSaved?: () => void): void => {
    const meal = { ...input, id: uuid() }
    const send = () => {
      mutateAsync(meal).then(
        () => onSaved?.(),
        () =>
          toast.show({
            title: t('logging:added.failed', { food: input.snapshot.name }),
            tone: 'error',
            duration: FAILED_MS,
            action: { label: t('common:action.retry'), onPress: send },
          }),
      )
    }
    send()
  }
}
