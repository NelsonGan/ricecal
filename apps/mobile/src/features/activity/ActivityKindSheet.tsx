import { useTranslation } from 'react-i18next'
import { View } from 'react-native'

import { cn, Icon, Sheet, Tappable, Text } from '@/ui'
import { MANUAL_KINDS } from './manual'
import { type WorkoutKind, workoutIcon, workoutKindKey } from './workoutKind'

/**
 * Every kind of activity, as a list to scroll and tap, each with the drawing
 * its row on Today carries. `Select`'s rows with a picture in front: a list
 * reads at a glance where a grid of tiles made a puzzle of nineteen squares.
 * Picking one closes the sheet.
 */
export function ActivityKindSheet({
  visible,
  value,
  onClose,
  onPick,
}: {
  visible: boolean
  value: WorkoutKind | null
  onClose: () => void
  onPick: (kind: WorkoutKind) => void
}) {
  const { t } = useTranslation(['activity', 'common'])

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('activity:manual.kinds')}
      closeLabel={t('common:action.close')}
      scrollable
      fullHeight
    >
      <View>
        {MANUAL_KINDS.map((kind, index) => {
          const selected = kind === value
          return (
            <Tappable
              key={kind}
              onPress={() => {
                onPick(kind)
                onClose()
              }}
              className={cn(
                'min-h-sm flex-row items-center gap-3.5 py-2.5',
                index > 0 && 'border-t border-line',
              )}
              accessibilityRole="menuitem"
              accessibilityState={{ selected }}
            >
              <Icon {...workoutIcon(kind)} size={40} />
              <Text
                variant="bodyStrong"
                className={cn('flex-1', selected ? 'text-pandan-ink' : 'font-body-semibold')}
                numberOfLines={1}
              >
                {t(workoutKindKey(kind))}
              </Text>
              {selected ? <Icon set="ui" name="check" size={22} /> : null}
            </Tappable>
          )
        })}
      </View>
    </Sheet>
  )
}
