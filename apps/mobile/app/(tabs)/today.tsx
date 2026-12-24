import { onlineManager } from '@tanstack/react-query'
import { format } from 'date-fns/format'
import { parseISO } from 'date-fns/parseISO'
import { subDays } from 'date-fns/subDays'
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router'
import {
  type ComponentProps,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import {
  type ActivitySession,
  burnedKcal,
  dateKey,
  ENTRY_FOOD_ID,
  type Entry,
  focusOf,
  useActivityDay,
  useActivitySessions,
  useDayLog,
  useDeleteActivitySession,
  useDeleteWorkout,
  useHasLocatedEntries,
  useIdentity,
  usePendingSnaps,
  useRemoveEntry,
  useSelectedDate,
  useSettings,
  useStreak,
  useTargets,
  useUserId,
  useWorkoutsOn,
  type WorkoutSummary,
} from '@/data'
import { socialEntryPost } from '@/data/social'
import { SessionItem, useSessionLabel } from '@/features/activity'
import { calorieMood, SummarySwitcher, useMealLanded } from '@/features/avatar'
// From their own files, not the barrels: `@/features/logging` reaches the
// camera, the photo picker and the search panel, `@/features/places` the food
// map and its clustering, and `@/features/news` every announcement's preview,
// all evaluated before Today could draw although it shows none of them.
import { CalendarStreaks } from '@/features/logging/CalendarStreaks'
import { createDeleteGate } from '@/features/logging/deleteGate'
import { MonthCalendar } from '@/features/logging/MonthCalendar'
import { monthStart } from '@/features/logging/month'
import { WaterCard } from '@/features/logging/WaterCard'
import { WeekPicker } from '@/features/logging/WeekPicker'
import { AnnouncementCard } from '@/features/news/AnnouncementCard'
import { useAnnouncementOffer } from '@/features/news/useAnnouncementOffer'
import { useProNudge } from '@/features/paywall'
import { TrialReminderOffer } from '@/features/paywall/TrialReminderOffer'
import { usePhotoRemovalNotice } from '@/features/photoRemovals/usePhotoRemovalNotice'
import { LocationsOffer } from '@/features/places/components/LocationsOffer'
import { EntryList, MacroBars, ScreenTitle } from '@/features/shared'
import { useTutorialOffer } from '@/features/tutorial'
import {
  ActivityCard,
  openLogger,
  removeWorkoutFromHealth,
  useAskedDelete,
  useDayWorkouts,
  useHasActiveWorkout,
  useQueuedWorkoutSheet,
  useStartWorkoutSheet,
  WorkoutItem,
} from '@/features/workouts'
import { datePattern } from '@/lib/dates'
import { sumMacros } from '@/lib/nutrition'
import { useOnline } from '@/lib/online'
import { useLocationsPreference } from '@/lib/places'
import { DEFAULT_WATER_ML } from '@/lib/water'
import { spacing } from '@/theme/tokens'
import {
  Aside,
  Badge,
  Button,
  CalorieRing,
  Card,
  ConfirmSheet,
  EmptyState,
  FabMenu,
  Icon,
  IconButton,
  Screen,
  Skeleton,
  SkeletonRow,
  Tappable,
  Text,
  useFontScale,
  usePaneWidth,
  useToast,
  useWindowLayout,
} from '@/ui'

/**
 * How recent an entry has to be for the undo toast to be about it. The row
 * itself is no longer marked: "Just added, tap to edit" took the portion off the
 * one row worth reading, to say something true of every row on the screen.
 */
const ANNOUNCE_MS = 8000

/**
 * The day before a given one, as `yyyy-MM-dd`. Off `todayKey` rather than the
 * clock: that key is fixed at mount so a session crossing midnight keeps its
 * footing, where `isYesterday()` would disagree with it at 00:00.
 */
const yesterday = (key: string) => dateKey(subDays(parseISO(key), 1))

/**
 * Today, with its launch offers beside it. Beside rather than inside, because
 * the screen has several early returns, and because both offers read the
 * profile: inside, every profile save anywhere re-rendered the whole day.
 */
export default function TodayScreen() {
  return (
    <>
      <TodayContent />
      <LaunchOffers />
      <ResumeWorkout />
    </>
  )
}

/** Whether this launch's Live Activity resume has been answered. */
let resumedThisLaunch = false

/**
 * `?resume=1` is a cold launch from the Live Activity (see
 * `app/+native-intent.tsx`): the logger is pushed from here, once the tabs have
 * mounted, so they are under it. Once per launch, because the param stays on
 * the route and coming back to Today must not push it again.
 */
function ResumeWorkout() {
  const router = useRouter()
  const { userId } = useIdentity()
  const running = useHasActiveWorkout(userId)
  const { resume } = useLocalSearchParams<{ resume?: string }>()
  useEffect(() => {
    if (!resume || resumedThisLaunch) return
    resumedThisLaunch = true
    if (running) openLogger(router)
  }, [resume, running, router])
  return null
}

/**
 * The Pro nudge and the newest news, each at most once a launch. Here rather
 * than in the tabs layout because both appear over this screen, a beat after
 * it. See `features/paywall/nudge.ts` and `useAnnouncementOffer`.
 */
function LaunchOffers() {
  useProNudge()
  usePhotoRemovalNotice()
  const { announcement, close } = useAnnouncementOffer()
  return (
    <>
      <AnnouncementCard announcement={announcement} source="launch" onClose={close} />
      {/* Not a launch offer like the others: it waits for a meal logged on this
          phone. Here because it appears over this screen, and it stands aside
          for whatever the two above put up. */}
      <LocationsOffer />
      {/* Somebody on a trial with notifications off is asked, once per trial,
          to turn them on for the reminder the paywall promised. */}
      <TrialReminderOffer />
    </>
  )
}

/**
 * Today.
 *
 * Three states: no budget yet, loading, and a day. The first is not an error;
 * `daily_goals` is empty until onboarding runs, because a ring drawn against a
 * placeholder is worse than no ring.
 */
function TodayContent() {
  const { t } = useTranslation([
    'logging',
    'common',
    'social',
    'workouts',
    'activity',
    'places',
    'avatar',
  ])
  const router = useRouter()
  const userId = useUserId()
  const toast = useToast()
  const fontScale = useFontScale()
  // The pane's width, which is the window's on every iPhone but iPhone Duo.
  const width = usePaneWidth()
  const { split } = useWindowLayout()
  // Two columns under the week strip, ring on the left and water over activity
  // on the right. The cards stack when a half-width column cannot hold the
  // ring at its least size: with very large text, or on a pane narrower than
  // about 330pt (an Android phone at its largest display size), where the
  // card would otherwise clip the ring.
  const half = (width - 2 * spacing.gutter - 12) / 2
  const columns = fontScale <= 1.3 && half - 24 - 8 >= 104
  // The ring takes the left column's width less the card's padding and a
  // little air, so it is as large as the column allows on every phone and
  // never wider than it was designed at on a tablet. Capped at 120 rather than
  // the column's width on a big phone: a larger ring only made the summary
  // taller and pushed the meal list off the first screen.
  const column = columns ? half : width - 2 * spacing.gutter
  const ringSize = Math.round(Math.min(120, Math.max(104, column - 24 - 8)))

  /**
   * The tour, offered once and never again.
   */
  useTutorialOffer()

  const { selectedDate, setSelectedDate, todayKey } = useSelectedDate()
  const day = useDayLog(selectedDate)
  const {
    data: targets,
    isPending: targetsPending,
    isPaused: targetsPaused,
    isError: targetsError,
    refetch: refetchTargets,
  } = useTargets()
  const streak = useStreak()
  const removeEntry = useRemoveEntry()
  const [sharedDelete, setSharedDelete] = useState<Entry | null>(null)
  const queueRemove = removeEntry.mutate
  const removeAsync = removeEntry.mutateAsync
  const deleteEntry = useCallback(
    async (entry: Entry) => {
      const variables = {
        id: entry.id,
        logDate: entry.logDate,
        photoPath: entry.photoPath,
        source: entry.source,
      }
      // Diary deletes have always queued offline. A social warning must not
      // turn that private diary action into an online-only operation.
      if (onlineManager.isOnline()) await removeAsync(variables)
      else queueRemove(variables)
      toast.show({ title: t('logging:added.removedToast') })
    },
    [queueRemove, removeAsync, t, toast],
  )
  // Asked when the meal is deleted, since a post can be made or removed on
  // another device. A meal with no post goes at once, as a swipe always did.
  // One with a post, or one that cannot be checked, asks first, because its
  // comments are other people's words. Resolves with whether the meal went, so
  // a swiped row the user keeps slides back.
  const deleteGate = useRef(createDeleteGate()).current
  const decided = useRef<((deleted: boolean) => void) | undefined>(undefined)
  const settleDelete = (deleted: boolean) => {
    decided.current?.(deleted)
    decided.current = undefined
  }
  const requestDelete = useCallback(
    async (entry: Entry): Promise<boolean> =>
      await deleteGate(async () => {
        if ((await socialEntryPost(entry.id)) !== null) {
          return await new Promise<boolean>((resolve) => {
            decided.current = resolve
            setSharedDelete(entry)
          })
        }
        queueRemove({
          id: entry.id,
          logDate: entry.logDate,
          photoPath: entry.photoPath,
          source: entry.source,
          shared: false,
        })
        toast.show({ title: t('logging:added.removedToast') })
        return true
      }),
    [deleteGate, queueRemove, t, toast],
  )
  const pending = usePendingSnaps()
  // The day's movement, if a health store is connected. Null on every account
  // that has not connected one, which is what keeps `burned` at zero below.
  const {
    data: activity,
    isPending: activityPending,
    isPaused: activityPaused,
    isError: activityError,
    refetch: refetchActivity,
  } = useActivityDay(selectedDate)
  const {
    data: settings,
    isPending: settingsPending,
    isPaused: settingsPaused,
    isError: settingsError,
    refetch: refetchSettings,
  } = useSettings()
  // The day's workouts, drawn among its meals. Not part of the wait below: a day
  // whose meals are ready should not hold for the list of sessions, which on
  // most accounts is empty.
  //
  // The ones logged in the app are not read back from Health as sessions (see
  // `isOwnWorkout` in `lib/health/apple.ts`), but a build from before workouts,
  // on a second iPhone or an iPad, does read them back. Each would show twice.
  //
  // With the ones still on this phone, waiting to be sent: the month badges
  // them, so the day a badge opens has to list them too. A tap on one offers to
  // send it again or drop it, since it has no page yet.
  const workouts = useDayWorkouts(userId, useWorkoutsOn(selectedDate).data, selectedDate)
  const queuedSheet = useQueuedWorkoutSheet(userId)
  const savedToHealth = new Set(workouts.map((workout) => workout.healthWorkoutId))
  const sessions = (useActivitySessions(selectedDate).data ?? []).filter(
    (session) => !savedToHealth.has(session.externalId),
  )
  // A workout swipes to its delete as a meal does, but asks first with the
  // same words its own page uses: a logged one takes its sets and its Apple
  // Health copy with it, and neither comes back from a swipe.
  const removeWorkout = useDeleteWorkout()
  const askWorkout = useAskedDelete<WorkoutSummary>({
    title: t('workouts:detail.deleteTitle'),
    description: (workout) =>
      workout.healthWorkoutId
        ? `${t('workouts:detail.deleteBody')} ${t('workouts:detail.deleteHealth')}`
        : t('workouts:detail.deleteBody'),
    remove: (workout) => removeWorkout.mutateAsync(workout.id),
    failed: t('common:offline.unreachableTitle'),
    done: async (workout) => {
      toast.show({ title: t('logging:added.removedToast') })
      await removeWorkoutFromHealth(workout.healthWorkoutId, workout.id)
    },
  })
  const removeSession = useDeleteActivitySession()
  const sessionLabel = useSessionLabel()
  const askSession = useAskedDelete<ActivitySession>({
    title: t('activity:workout.deleteTitle'),
    description: (session) =>
      t('activity:workout.deleteBody', { provider: t(`activity:provider.${session.provider}`) }),
    remove: (session) => removeSession.mutateAsync(session.id),
    failed: t('common:offline.unreachableTitle'),
    done: () => toast.show({ title: t('logging:added.removedToast') }),
  })
  // One typed in by hand has no store keeping a copy, and its calories leave
  // the day's budget with it.
  const askManual = useAskedDelete<ActivitySession>({
    title: t('activity:manual.deleteTitle'),
    description: () => t('activity:manual.deleteBody'),
    remove: (session) => removeSession.mutateAsync(session.id),
    failed: t('common:offline.unreachableTitle'),
    done: () => toast.show({ title: t('logging:added.removedToast') }),
  })

  /**
   * Everything under the strip waits together.
   *
   * Two of these queries are keyed by the selected date, so picking a day puts
   * them back to "no data" and every value below falls back to a confident
   * statement about it: the ring drew the full budget as remaining and the list
   * drew "Nothing logged yet", so a day somebody ate three meals on announced
   * itself as a day they had skipped.
   *
   * The gate covers the whole region rather than a flag per card, because these
   * are one sentence about one day. Cached days are never pending, so this costs
   * a placeholder only on a first fetch.
   *
   * `settings` is here because it holds `activity_extends_budget`: missing, it
   * defaults to counting, so an account that turned it off saw the larger budget
   * first and watched the ring tighten.
   */
  const waiting = day.isPending || targetsPending || activityPending || settingsPending

  /**
   * A wait that cannot end is not a wait.
   *
   * A query with nothing cached is paused rather than sent, so every flag above
   * stays true for as long as the phone is offline. The strip stays above this,
   * so the way out is to pick a day the phone already has.
   *
   * The two flags are paired per query rather than or-ed across the four:
   * `isPaused` is about a request and `isPending` about data, and they come apart
   * for a query answered from disk that cannot refetch. Compared loosely, one of
   * those plus one genuinely in flight reads as stalled.
   */
  const blocked = (isPending: boolean, isPaused: boolean) => isPending && isPaused

  /**
   * The other way a wait ends with nothing to draw: the request went and did not
   * come back. `isPending` is false by then, so this day drew as one with nothing
   * logged on it, a blank Today for somebody whose requests could not reach us.
   */
  const failed = (isError: boolean, data: unknown) => isError && data === undefined
  const failedAny =
    day.failed ||
    failed(targetsError, targets) ||
    failed(activityError, activity) ||
    failed(settingsError, settings)
  const online = useOnline()
  const [retrying, setRetrying] = useState(false)
  const retry = async () => {
    setRetrying(true)
    await Promise.allSettled([
      day.refetch(),
      refetchTargets(),
      refetchActivity(),
      refetchSettings(),
    ])
    setRetrying(false)
  }

  // A request that failed and then lost its connection is offline like any
  // other: the wait resumes on its own and the offline card says so.
  const stalled =
    blocked(day.isPending, day.isPaused) ||
    blocked(targetsPending, targetsPaused) ||
    blocked(activityPending, activityPaused) ||
    blocked(settingsPending, settingsPaused) ||
    (failedAny && !online)
  const unreachable = failedAny && !stalled
  const loading = waiting && !stalled
  /**
   * Whether the summary is showing the allowance rather than what is left. Not
   * persisted: it is a glance rather than a preference, and one that survived a
   * relaunch would need somewhere to be changed other than the thing it changes.
   */
  const [showGoals, setShowGoals] = useState(false)

  /**
   * Which of the two ways of reading the diary is on screen: the day, or the
   * month. They answer "what did I eat" and "what have I been eating", and the
   * month can only answer its one by being mostly pictures, so it replaces the
   * ring, the water and the list rather than sitting above them.
   *
   * Not persisted, for the reason `showGoals` is not: a launch landing on a month
   * grid because of a tap three days ago would be the app changing its mind about
   * what it is.
   */
  const [calendar, setCalendar] = useState(false)
  // The food map's way in (README: Meal locations): while Locations is on, or
  // once any meal has a place, so turning Locations off never hides a map of
  // places already saved. One row's id, asked only when off.
  const { enabled: locationsOn } = useLocationsPreference(userId)
  const anyLocated = useHasLocatedEntries({ enabled: !locationsOn })
  const showMap = locationsOn || anyLocated.data === true
  /**
   * The month the calendar is showing. Seeded from the strip's day and re-seeded
   * each time the calendar opens, or coming back a week later would land on
   * last month.
   */
  const [month, setMonth] = useState(() => monthStart(selectedDate))

  const showCalendar = (on: boolean) => {
    if (on) setMonth(monthStart(selectedDate))
    setCalendar(on)
  }

  const eaten = sumMacros(day.entries)

  /**
   * Whether the screen is showing the day it is named after. The strip can put
   * any earlier day here, and three pieces of copy are in the present tense: a
   * heading saying "Today" over last Tuesday's meals is the one way this can
   * actively mislead.
   */
  const isToday = selectedDate === todayKey
  const title = isToday
    ? t('logging:today.title')
    : selectedDate === yesterday(todayKey)
      ? t('common:date.yesterday')
      : format(parseISO(selectedDate), datePattern('weekdayDayMonth'))

  /**
   * Movement extends the budget and never shrinks what was eaten. `activeKcal`
   * rather than the day's total burn: the goal is already a Mifflin-St Jeor
   * figure containing basal metabolism, so resting energy would credit a user for
   * being alive twice.
   *
   * Zero on an account with no health connection.
   */
  const burned = settings?.activity_extends_budget === false ? 0 : burnedKcal(activity)
  const budget = (targets?.kcal ?? 0) + burned
  const left = budget - eaten.kcal
  const over = left < 0

  /**
   * How the avatar wears the day, from the same two numbers as the ring. A
   * drink of water with no calories still counts as having started the day.
   */
  const avatarMood = calorieMood({
    eatenKcal: eaten.kcal,
    budgetKcal: budget,
    logged: day.entries.some((entry) => !entry.status),
  })
  /**
   * A meal that has just landed, which the avatar then eats. Ready once the
   * day's own rows are here, not merely once the screen stops waiting: an
   * offline day stops waiting with no rows at all.
   */
  const meal = useMealLanded(day.entries, selectedDate, day.loaded, day.fresh)

  /**
   * Somebody tracking protein rather than the budget sees grams on the ring:
   * eaten against the day's protein target, never extended by movement, and
   * always hibiscus, protein's colour in the macro line beside it. It does not
   * change colour past the target: going past it is the point, not a warning. The macro lines beside it still carry calories.
   */
  const protein = focusOf(settings) === 'protein'
  const proteinGoal = targets?.protein ?? 0
  const proteinLeft = Math.round(proteinGoal - eaten.protein)

  /**
   * Two litres until told otherwise. Unlike the calorie budget this does not wait
   * for onboarding: it is the same figure for every body, and `daily_goals`
   * defaults the column to it.
   */
  const waterGoal = targets?.waterMl ?? DEFAULT_WATER_ML

  // The row that was just added, if it landed in the last few seconds. Derived
  // rather than stored: with a server there is no "last added" flag to keep,
  // and the newest entry's timestamp says the same thing.
  const newest = day.entries.filter((entry) => !entry.status).at(-1)
  const justAdded =
    newest && Date.now() - new Date(newest.loggedAt).getTime() < ANNOUNCE_MS ? newest : undefined

  // Which entry has already been announced. A ref rather than a narrower
  // dependency list: the toast fires once per entry, and the other values the
  // effect reads are new identities on most renders.
  const announced = useRef<string | undefined>(undefined)

  useEffect(() => {
    if (!justAdded || announced.current === justAdded.id) return
    announced.current = justAdded.id

    toast.show({
      title: t('logging:added.toast', { kcal: justAdded.macros.kcal.toLocaleString() }),
      tone: 'success',
      icon: { set: 'ui', name: 'check' },
      action: {
        label: t('common:action.undo'),
        // A meal added seconds ago has no feed post to warn about.
        onPress: () =>
          queueRemove({
            id: justAdded.id,
            logDate: justAdded.logDate,
            photoPath: justAdded.photoPath,
            source: justAdded.source,
          }),
      },
    })
  }, [justAdded, toast, t, queueRemove])

  /**
   * The way back to today, and only when there is one. The strip can put any day
   * of the last year on this screen.
   *
   * Absent on today rather than disabled: a control whose only job is to get
   * somewhere you already are has nothing to say. Bottom left, opposite the log
   * button, because those are the two corners a thumb reaches.
   *
   * Declared here because the offline screen below wants it most: a day this
   * phone has never seen is where the answer is "go back to one it has".
   */
  // Stood aside while a row is swiped open. Counted outside the screen's
  // state, because a swipe re-rendered the whole day, every row and every
  // row's gestures, to hide one button.
  const [openRows] = useState(openRowCount)
  const addButton = <AddButton openRows={openRows} />

  // Not over the open month, where a page has a Today of its own and this one
  // would cover the button under the pad. With two panes the day beside the
  // month is still the one it leads back from.
  const backToToday =
    isToday || (calendar && !split) ? null : (
      <Button
        size="sm"
        variant="neutral"
        onPress={() => {
          // The month comes too, or a jump from July selects today and leaves July
          // open beside it.
          setMonth(monthStart(todayKey))
          setSelectedDate(todayKey)
        }}
        leftIcon={<Icon set="ui" name="arrow-right" size={16} />}
        accessibilityLabel={t('logging:today.backToTodayA11y')}
      >
        {t('logging:today.title')}
      </Button>
    )
  // The same corners on every version of the day below.
  const floating = {
    floatingLeading: backToToday,
    floatingTrailing: addButton,
    // Read by the screen, so a page pushed over Today does not re-render it.
    toastsAboveFloating: 'whileFocused' as const,
  }

  /**
   * A day this phone has never seen, with no way to ask for it. The strip comes
   * too, so the days already saved here are one tap away. No retry and no
   * spinner, because react-query resumes a paused query by itself.
   *
   * No streak badge either: `logging_streak()` is a request like any other, and a
   * confident "0 day streak" is the wrong sentence about somebody out of signal.
   */
  if (stalled) {
    return (
      // Plain `Screen`: nothing here swipes, so this one does not need
      // gesture-handler's scroll view the way the day below does.
      <Screen {...floating}>
        <ScreenTitle title={title} />
        <WeekPicker />
        <Card>
          <EmptyState
            title={t('common:offline.dayTitle')}
            description={t('common:offline.dayBody')}
            icon={{ set: 'ui', name: 'offline' }}
          />
        </Card>
      </Screen>
    )
  }

  /**
   * Online, and the day still did not load. Unlike the offline card above,
   * nothing will retry this by itself while the app stays open, so it offers to.
   */
  if (unreachable) {
    return (
      <Screen {...floating}>
        <ScreenTitle title={title} />
        <WeekPicker />
        <Card>
          <EmptyState
            title={t('common:offline.dayFailedTitle')}
            description={t('common:offline.unreachableBody')}
            icon={{ set: 'ui', name: 'offline' }}
            action={
              <Button loading={retrying} onPress={() => void retry()}>
                {t('common:action.retry')}
              </Button>
            }
          />
        </Card>
      </Screen>
    )
  }

  return (
    // The one screen with swipeable rows on it, and the one that needs
    // gesture-handler's scroll view for them to work. Nothing here takes
    // typing, which is what makes that trade free — see `gestureScroll`.
    <Screen gestureScroll {...floating}>
      <ScreenTitle
        title={title}
        leading={
          <View className="flex-row items-center gap-2">
            {/* The view toggle goes BEFORE the date, because it is a control
                about what the date is showing rather than a report on it: the
                whole screen under the heading changes when it is pressed. The
                streak, on the other side, only ever reports. */}
            <IconButton
              /* Smaller than the 44pt floor so it stands the same height as the
               streak badge opposite it: a 44pt square beside a 38pt pill reads
               as two controls that were placed separately. The touch target is
               taken back to 44 with `hitSlop`, so the floor is moved rather than
               waived. */
              size="xs"
              hitSlop={3}
              onPress={() => showCalendar(!calendar)}
              accessibilityLabel={t(
                calendar ? 'logging:calendar.showDay' : 'logging:calendar.showMonth',
              )}
            >
              {/* The icon is the view being OFFERED, not the one on screen. A
                toggle that shows its own state has to be read twice. */}
              <Icon set="ui" name={calendar ? 'list-view' : 'calendar-view'} size={19} />
            </IconButton>
            {/* The food map, beside the view toggle and the same size: another
                way of looking at what was eaten. Only once there is something
                to put on it, or Locations is on and there soon will be. */}
            {showMap ? (
              <IconButton
                size="xs"
                hitSlop={3}
                onPress={() => router.push('/food-map')}
                accessibilityLabel={t('places:mapTitle')}
              >
                <Icon set="ui" name="map" size={21} />
              </IconButton>
            ) : null}
          </View>
        }
        trailing={
          // With the month open, both streaks, the days under them being the
          // evidence for each. Otherwise the food streak alone, and nothing at
          // all until its count is known: "0 day streak" is a sentence about
          // the user, and it is the wrong one on every account that has a
          // streak.
          calendar ? (
            <CalendarStreaks />
          ) : streak.isPending ? undefined : (
            // Badge lays a non-text child out as a row and centres it, so the
            // flame sits against the middle of the label rather than its
            // baseline.
            <Badge tone="kaya">
              <Icon set="body" name="flame-burn" size={18} />
              <Text variant="caption" className="text-kaya-ink">
                {t('common:count.dayStreak', { count: streak.current })}
              </Text>
            </Badge>
          )
        }
      />

      {calendar ? (
        /* The month on its own, with no day selected and nothing under it. A
           tap is a way to get to a day: it leaves the calendar and opens that
           day here, exactly as picking it on the week strip would. It used to
           select the day in place and list its meals and water under the month,
           a second, smaller copy of the diary on the same screen. */
        <MonthCalendar
          month={month}
          onMonthChange={setMonth}
          // With two panes the day's list stays beside it, so a tap shows
          // that day there and the month stays open: list and detail.
          onSelect={(date) => {
            setSelectedDate(date)
            if (!split) setCalendar(false)
          }}
          selected={split ? selectedDate : undefined}
          today={todayKey}
        />
      ) : (
        <>
          {/* The week, above everything it explains. A day is picked here and the
          whole screen below follows it — the ring, the water, the entries and
          anything logged while it is selected. */}
          <WeekPicker />

          {/* The day at a glance, in two columns. The ring and its macros are
              one tall card on the left; water and activity stack on the right
              and stretch to its height. It was three full-width bands, the
              ring with its bars beside it, a water band and a small Workouts
              square, and the steps sat over the meal list as a caption.

              Water is up here rather than at the foot of the screen because it
              is logged all day, a drink at a time, and it is the one thing here
              somebody reaches for without having eaten anything. Workouts left
              the tab bar for Groups and comes back as the activity card's
              button, on the screen opened every day.

              With very large text the columns are too narrow for their
              figures, so they stack instead. */}
          {loading || targets ? (
            <View className={columns ? 'flex-row items-stretch gap-3' : 'gap-3'}>
              {/* Less padding than a standard card, so the ring can take the
                  column's width. `grow`, not `flex-1`: the surface's basis has
                  to be what it holds, or the row sizes this card from the
                  water and activity column and clips the ring and the fat bar
                  whenever that column is the shorter one. */}
              <Card
                className={columns ? 'flex-1' : undefined}
                contentClassName="grow justify-center px-3 py-3.5"
              >
                {loading || !targets ? (
                  <Skeleton className="w-full" height={ringSize + 132} />
                ) : (
                  /* The stats, or the avatar wearing the day (README: The avatar
                     on Today). The stats are exactly as they were; the avatar
                     is drawn over them at their height. */
                  <FocusedSummarySwitcher
                    userId={userId}
                    mood={avatarMood}
                    figure={Math.abs(left).toLocaleString()}
                    caption={over ? t('avatar:kcalOver') : t('avatar:kcalLeft')}
                    mealLanded={meal.landed}
                    onMealPlayed={meal.played}
                    stats={
                      /* Tapping the summary swaps the ring from "what is left" to
                     "what of the allowance is used". Both readings answer a real
                     question and neither fits beside the other, so they share
                     the space. The macros carry both halves already, so they
                     do not change. */
                      <Tappable
                        className="items-center gap-3"
                        onPress={() => setShowGoals((open) => !open)}
                        accessibilityRole="button"
                        accessibilityLabel={
                          showGoals ? t('logging:today.showLeft') : t('logging:today.showGoals')
                        }
                      >
                        {protein ? (
                          <CalorieRing
                            value={eaten.protein}
                            goal={proteinGoal}
                            tone="hibiscus"
                            accessibilityLabel={t('logging:today.proteinA11y', {
                              value: Math.round(eaten.protein),
                              goal: Math.round(proteinGoal),
                            })}
                            size={ringSize}
                            thickness={11}
                            centerLabel={t('logging:today.grams', {
                              value: Math.round(
                                showGoals ? eaten.protein : Math.abs(proteinLeft),
                              ).toLocaleString(),
                            })}
                            centerCaption={
                              showGoals
                                ? t('logging:today.proteinOfGoal', {
                                    goal: Math.round(proteinGoal).toLocaleString(),
                                  })
                                : proteinLeft < 0
                                  ? t('logging:today.proteinOver')
                                  : t('logging:today.proteinLeft')
                            }
                          />
                        ) : (
                          <CalorieRing
                            value={eaten.kcal}
                            goal={budget}
                            size={ringSize}
                            thickness={11}
                            centerLabel={(showGoals ? eaten.kcal : Math.abs(left)).toLocaleString()}
                            centerCaption={
                              showGoals
                                ? t('logging:today.kcalOfGoal', { goal: budget.toLocaleString() })
                                : over
                                  ? t('logging:today.kcalOver')
                                  : t('logging:today.kcalLeft')
                            }
                          />
                        )}
                        {/* Stacked under the ring: label and figure on one line, the
                        bar under them, so each bar has the column's full width. */}
                        <MacroBars
                          className="w-full"
                          eaten={eaten}
                          targets={targets}
                          showGoal
                          compact
                        />
                      </Tappable>
                    }
                  />
                )}
              </Card>

              <View className={columns ? 'flex-1 gap-3' : 'gap-3'}>
                {/* The GOAL is known before the day is (it falls back to two
                    litres, which is not a guess about this user), so the tank
                    keeps its size throughout and only the level waits. */}
                <FocusedWaterCard
                  className="grow"
                  date={selectedDate}
                  ml={day.waterMl}
                  goalMl={waterGoal}
                  loading={loading}
                />
                <ActivityCard date={selectedDate} steps={activity?.steps} loading={loading} />
              </View>
            </View>
          ) : (
            <>
              <Card>
                <EmptyState
                  title={t('logging:today.noBudgetTitle')}
                  description={t('logging:today.noBudgetBody')}
                  icon={{ set: 'body', name: 'target' }}
                  action={
                    <Button onPress={() => router.push('/settings/goals')}>
                      {t('logging:today.noBudgetAction')}
                    </Button>
                  }
                />
              </Card>
              <View className={columns ? 'flex-row items-start gap-3' : 'gap-3'}>
                <FocusedWaterCard
                  className={columns ? 'flex-1' : undefined}
                  date={selectedDate}
                  ml={day.waterMl}
                  goalMl={waterGoal}
                />
                <ActivityCard
                  className={columns ? 'flex-1' : undefined}
                  date={selectedDate}
                  steps={activity?.steps}
                />
              </View>
            </>
          )}
        </>
      )}

      {/* Two rows of placeholder rather than one, because one reads as a card
          with a single meal in it and the point of the block is that nobody yet
          knows how many there are. */}
      {/* The day's list is the second pane when there are two, beside the
          ring and the water: one pane says how the day is going, the other
          what it was. The add button floats in its corner. See `Aside`. */}
      {calendar && !split ? null : (
        <Aside>
          {loading ? (
            <Card>
              <SkeletonRow />
              <SkeletonRow />
            </Card>
          ) : day.entries.length === 0 &&
            sessions.length === 0 &&
            workouts.length === 0 &&
            !activity ? /* No "Nothing logged yet" block. A day
          before its first meal is the state this screen is in every morning,
          and a card announcing it pushed the water tracker and the ring apart
          to say something the empty list already said. The FAB is the answer to
          "what now", and it is on screen either way. */
          null : (
            /* One list, in the order the day happened. It was a card per meal, and
           three of the four were usually empty — each still taking a heading and
           an add button, so two entries filled a screen with furniture. */
            <EntryList
              day={day}
              onRowOpenChange={openRows.change}
              title={t('logging:today.dayHeading')}
              extras={[
                ...workouts.map((workout) => ({
                  key: `workout-${workout.id}`,
                  at: workout.startedAt,
                  node: <WorkoutItem workout={workout} />,
                  onPress: () =>
                    workout.pending
                      ? queuedSheet.open(workout)
                      : router.push({ pathname: '/workout/[id]', params: { id: workout.id } }),
                  // A queued one is dropped rather than deleted: it was never
                  // saved. The row closes, and goes once the drop is confirmed.
                  onDelete: () => {
                    if (!workout.pending) return askWorkout.ask(workout)
                    queuedSheet.discard(workout)
                    return Promise.resolve(false)
                  },
                })),
                ...sessions.map((session) => ({
                  key: session.id,
                  at: session.startedAt,
                  node: <SessionItem session={session} />,
                  label: sessionLabel(session),
                  // A typed-in one opens where it can be changed: it has
                  // nothing a workout page could add.
                  onPress: () =>
                    session.provider === 'manual'
                      ? router.push({ pathname: '/activity/add', params: { id: session.id } })
                      : router.push({
                          pathname: '/activity/workout/[id]',
                          params: { id: session.id },
                        }),
                  onDelete: () =>
                    session.provider === 'manual'
                      ? askManual.ask(session)
                      : askSession.ask(session),
                })),
              ]}
              onPressEntry={(entry) =>
                router.push({
                  pathname: '/log/food/[id]',
                  // A `[id]` segment cannot be filled with `undefined`, and an
                  // entry's `food_id` is null whenever the scan did not land on a
                  // catalogue row, so every estimate and typed meal went to
                  // `+not-found`. The placeholder says "read it off the entry".
                  params: { id: entry.foodId ?? ENTRY_FOOD_ID, entryId: entry.id },
                })
              }
              // A snap that could not be read is dropped as it is handed over:
              // leaving it behind would double the meal once search adds the real
              // dish, and the row has nothing in it worth keeping.
              onFixEntry={(entry) => {
                pending.remove(entry.id)
                router.push({ pathname: '/log/search' })
              }}
              // Nothing was logged for a photo with no food in it, so there is no
              // entry to delete — dismissing drops the row the shutter put there.
              onDismissEntry={(entry) => pending.remove(entry.id)}
              // Swipe left, tap the bin. A wrong scan is the common case and it took
              // two screens to undo; this is the shortcut, and the detail screen's
              // delete is still there for anyone who wants to look first.
              onDeleteEntry={requestDelete}
            />
          )}
        </Aside>
      )}

      {askWorkout.dialog}
      {queuedSheet.sheet}
      {askSession.dialog}
      {askManual.dialog}
      <ConfirmSheet
        visible={Boolean(sharedDelete)}
        onClose={() => {
          setSharedDelete(null)
          // After a confirmed delete this has already been answered.
          settleDelete(false)
        }}
        title={t('logging:detail.deleteTitle')}
        description={t('social:sourceDelete')}
        confirmLabel={t('common:action.delete')}
        cancelLabel={t('common:action.keep')}
        onConfirm={async () => {
          if (!sharedDelete) return
          try {
            await deleteEntry(sharedDelete)
            settleDelete(true)
          } catch (error) {
            toast.show({ title: t('social:saveFailed'), tone: 'error' })
            throw error
          }
        }}
      />
    </Screen>
  )
}

type OpenRows = ReturnType<typeof openRowCount>

/**
 * How many rows are swiped open. SwipeRow reports each row's open and shut
 * exactly once, so a count is enough to know whether any is.
 */
/**
 * Today's two animated cards, each asking for itself whether Today is in front.
 * Asked once for the whole screen, every page pushed over Today and every
 * return from one re-rendered the entire diary, while the new page was trying
 * to mount.
 */
function FocusedWaterCard(props: Omit<ComponentProps<typeof WaterCard>, 'paused'>) {
  return <WaterCard {...props} paused={!useIsFocused()} />
}

function FocusedSummarySwitcher(props: Omit<ComponentProps<typeof SummarySwitcher>, 'active'>) {
  return <SummarySwitcher {...props} active={useIsFocused()} />
}

function openRowCount() {
  let count = 0
  const listeners = new Set<() => void>()
  return {
    change: (open: boolean) => {
      count = Math.max(0, count + (open ? 1 : -1))
      for (const listener of listeners) listener()
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    read: () => count,
  }
}

/**
 * The add button, and what it adds: food first, because that is what this
 * screen is for and what it is pressed for nearly every time, then a workout,
 * which used to be three taps away behind the activity card and the Workouts
 * page. It asks which one first, the user's routines above an empty workout,
 * since a blank logger meant adding every exercise again. A running workout is
 * resumed rather than replaced. Above those, the dish search for a meal with no
 * photo, and an activity done away from the phone, each otherwise one card or
 * one screen further in. An activity lands on the day being looked at, as one
 * from the activity card does.
 */
function AddButton({ openRows }: { openRows: OpenRows }) {
  const { t } = useTranslation(['activity', 'common', 'logging', 'workouts'])
  const router = useRouter()
  const starter = useStartWorkoutSheet()
  const { selectedDate } = useSelectedDate()
  const open = useSyncExternalStore(openRows.subscribe, openRows.read) > 0
  if (open) return null
  return (
    <>
      <FabMenu
        label={t('logging:today.add')}
        closeLabel={t('common:action.close')}
        actions={[
          {
            key: 'food',
            label: t('common:nav.log'),
            icon: { set: 'system', name: 'camera' },
            onPress: () => router.push('/log'),
          },
          starter.running
            ? {
                key: 'workout',
                label: t('workouts:start.resume'),
                icon: { set: 'body', name: 'dumbbell' },
                onPress: () => openLogger(router),
              }
            : {
                key: 'workout',
                label: t('logging:today.startWorkout'),
                icon: { set: 'body', name: 'dumbbell' },
                onPress: starter.open,
              },
          {
            key: 'search',
            label: t('logging:today.searchFood'),
            icon: { set: 'ui', name: 'search' },
            onPress: () => router.push('/log/search'),
          },
          {
            key: 'activity',
            label: t('activity:manual.add'),
            icon: { set: 'body', name: 'running-shoe' },
            onPress: () =>
              router.push({ pathname: '/activity/add', params: { date: selectedDate } }),
          },
        ]}
      />
      {starter.sheet}
    </>
  )
}
