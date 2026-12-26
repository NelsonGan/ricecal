import { useTranslation } from 'react-i18next'

import { forgetRefusedPhoto, type LogInput, useLogFood, useUserId } from '@/data'
import { uuid } from '@/features/workouts/model'
import { storedSession } from '@/lib/supabase'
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
  const userId = useUserId()
  const { mutateAsync } = useLogFood()

  /** `onSaved` only once the meal is in the diary, whichever try got it there. */
  return (input: Omit<LogInput, 'id'>, onSaved?: () => void): void => {
    const id = uuid()
    let { photoPath } = input
    let abandoned: ReturnType<typeof setTimeout> | undefined
    // An answer can outlast the account that asked. Its meal is nobody else's
    // business, and sent again it would be refused.
    const signedIn = () => storedSession()?.user.id === userId

    const send = () => {
      clearTimeout(abandoned)
      if (!signedIn()) return
      mutateAsync({ ...input, id, photoPath }).then(
        () => onSaved?.(),
        () => {
          if (!signedIn()) return
          toast.show({
            title: t('logging:added.failed', { food: input.snapshot.name }),
            tone: 'error',
            duration: FAILED_MS,
            action: { label: t('common:action.retry'), onPress: send },
          })
          const photo = photoPath
          if (!photo) return
          // A moment after the offer has gone, the photo goes too.
          abandoned = setTimeout(() => {
            if (!signedIn()) return
            photoPath = undefined
            void forgetRefusedPhoto(id, photo).catch(() => {})
          }, FAILED_MS + 1_000)
        },
      )
    }
    send()
  }
}
