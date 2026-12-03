import { useRouter } from 'expo-router'
import { type ReactNode, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'

import { type IconRef, type Routine, useRoutines } from '@/data'
import { useThemeColors } from '@/theme/useTheme'
import { cn, Icon, Sheet, Skeleton, Tappable, Text } from '@/ui'
import { RoutinePickCard } from './cards'
import { routinePlans } from './routines'
import { defaultWorkoutName, useWorkoutStarter } from './start'
import { NOT_LOADED } from './WorkoutForm'

/**
 * Today's "Start workout": which workout, rather than a blank one. The user's
 * own routines come first, since "start my push day" is how most sessions
 * begin, then an empty workout and the templates for anyone with no routine
 * yet. Render `sheet` wherever the hook is used; it carries the starter's
 * "one is already running" dialog too.
 */
export function useStartWorkoutSheet() {
  const { t } = useTranslation(['workouts', 'logging', 'common'])
  const router = useRouter()
  const starter = useWorkoutStarter()
  const [visible, setVisible] = useState(false)
  // Fetched once the sheet is first asked for, not with Today: most people
  // opening Today are there to log a meal. Kept on afterwards so a second open
  // draws the cached list at once.
  const [asked, setAsked] = useState(false)
  const routines = useRoutines({ enabled: asked })
  // The choice runs once the sheet is gone (`onDismiss`): starting opens the
  // logger, and pushing a screen while this native modal is still leaving is
  // how iOS ends up presenting nothing at all. See `ActionSheet`.
  const pending = useRef<(() => void) | null>(null)

  const choose = (run: () => void) => {
    pending.current = run
    setVisible(false)
  }

  const startRoutine = (routine: Routine) =>
    choose(() =>
      starter.start({
        name: routine.name,
        source: 'routine',
        routineId: routine.id,
        plans: routinePlans(routine),
      }),
    )

  const sheet = (
    <>
      <Sheet
        visible={visible}
        onClose={() => setVisible(false)}
        onDismiss={() => {
          const run = pending.current
          pending.current = null
          run?.()
        }}
        title={t('logging:today.startWorkout')}
        closeLabel={t('common:action.close')}
        scrollable
      >
        <View className="gap-2">
          <Text variant="overline">{t('workouts:routines.title')}</Text>
          {routines.isPending && !routines.isPaused ? (
            <View className="gap-2">
              <Skeleton className="h-[84px] w-full rounded-card" />
              <Skeleton className="h-[84px] w-full rounded-card" />
            </View>
          ) : routines.data?.length ? (
            <View className="gap-2">
              {routines.data.map((routine) => (
                <RoutinePickCard
                  key={routine.id}
                  routine={routine}
                  onPress={() => startRoutine(routine)}
                />
              ))}
            </View>
          ) : (
            <Note
              icon={
                !routines.data && (routines.isPaused || routines.isError)
                  ? NOT_LOADED[routines.isPaused ? 'offline' : 'unreachable'].icon
                  : { set: 'system', name: 'guide-book' }
              }
              text={
                !routines.data && (routines.isPaused || routines.isError)
                  ? t(NOT_LOADED[routines.isPaused ? 'offline' : 'unreachable'].title)
                  : t('workouts:routines.emptyTitle')
              }
            />
          )}
        </View>

        <View className="mt-4 border-t-2 border-track">
          <Row
            icon={{ set: 'body', name: 'dumbbell' }}
            title={t('workouts:start.empty')}
            onPress={() =>
              choose(() => starter.start({ name: defaultWorkoutName(t), source: 'today' }))
            }
          />
          <Row
            icon={{ set: 'system', name: 'rocket' }}
            title={t('workouts:explore.title')}
            chevron
            first={false}
            onPress={() => choose(() => router.push('/workout/templates'))}
          />
        </View>
      </Sheet>
      {starter.dialog}
    </>
  )

  const open = () => {
    setAsked(true)
    setVisible(true)
  }

  return { open, sheet, running: starter.running }
}

/** The other ways to begin, quieter than the routines above them. */
function Row({
  icon,
  title,
  chevron = false,
  first = true,
  onPress,
}: {
  icon: IconRef
  title: string
  chevron?: boolean
  first?: boolean
  onPress: () => void
}) {
  const colors = useThemeColors()
  return (
    <Tappable
      onPress={onPress}
      className={cn(
        'min-h-sm flex-row items-center gap-3 py-2.5',
        !first && 'border-t-2 border-track',
      )}
      accessibilityRole="button"
      accessibilityLabel={title}
    >
      <View className="w-11 items-center">
        <Icon {...icon} size={32} />
      </View>
      <Text variant="bodyStrong" className="flex-1" numberOfLines={1}>
        {title}
      </Text>
      {chevron ? <Icon set="ui" name="chevron-right" size={20} tintColor={colors.faint} /> : null}
    </Tappable>
  )
}

/** No routines to list, or none that could be fetched: one quiet line. */
function Note({ icon, text }: { icon: IconRef; text: string }): ReactNode {
  return (
    <View className="flex-row items-center gap-3 py-2">
      <View className="w-11 items-center">
        <Icon {...icon} size={32} />
      </View>
      <Text variant="meta" className="flex-1">
        {text}
      </Text>
    </View>
  )
}
