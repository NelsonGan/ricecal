import type { WidgetSnapshot } from '@modules/ricecal-widgets'
import { addDays } from 'date-fns/addDays'
import { parseISO } from 'date-fns/parseISO'
import { startOfWeek } from 'date-fns/startOfWeek'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  burnedKcal,
  useActivityDay,
  useDay,
  useDayLog,
  useDayMarks,
  useDayPlates,
  useEntitlement,
  useLastHistory,
  useSelectedDate,
  useSettings,
  useStreak,
  useTargets,
  useUserId,
  useWeighIns,
} from '@/data'
import { dateKey } from '@/data/client'
import { WEEK_STARTS_ON } from '@/features/logging/week'
import { sumMacros } from '@/lib/nutrition'
import { unitFor } from '@/lib/units'
import { DEFAULT_WATER_ML } from '@/lib/water'
import { useTheme } from '@/theme/useTheme'
import { photoKey } from './artKeys'
import { useWidgetLooks } from './preference'
import { buildWidgetSnapshot, RHYTHM_WEEKS } from './snapshot'

/**
 * Today as the widgets show it, or null until every part of it has an answer.
 *
 * One hook for the home screen and for the Widgets pages, so a preview is the
 * document the widget will be given and not a second reading of the diary.
 *
 * `marksOnScreen` and `platesOnScreen` are whether something is drawing the days
 * behind today, or what was eaten on them: a widget on the home screen, or a page.
 * Without one they are asked for once a day and left to go stale, since they are the
 * heaviest thing here and every meal would otherwise ask again.
 */
export function useWidgetSnapshot({
  marksOnScreen,
  platesOnScreen,
}: {
  marksOnScreen: boolean
  platesOnScreen: boolean
}): {
  snapshot: WidgetSnapshot | null
  /** The object key behind the plate on show, for the art store. */
  photoPath: string | undefined
} {
  // Redrawn with the language and with the energy unit, which i18next announces
  // as one (`setEnergyUnit`).
  const { t, i18n } = useTranslation(['widgets', 'common'])
  const { todayKey } = useSelectedDate()
  const { preference } = useTheme()
  const looks = useWidgetLooks(useUserId())
  const entitlement = useEntitlement()
  const { entitled } = entitlement

  /**
   * Today, not the selected day. Reading `selectedDate` would mean paging back
   * through the diary quietly rewrote the home screen, which the user would find
   * an hour later with no idea what changed it.
   */
  const day = useDayLog(todayKey)
  /**
   * Readiness comes from the query rather than the view above it. `useDayLog`
   * reports a day carrying an unresolved snap as settled, which is right for a
   * screen and wrong here: everything around the snap is still the empty-day
   * fallback, so publishing writes "nothing eaten today" onto a home screen.
   *
   * Not a second request: `useDayLog` reads this very query underneath, and
   * react-query keys on the query key.
   */
  const dayQuery = useDay(todayKey)
  const targets = useTargets()
  const activity = useActivityDay(todayKey)
  const settings = useSettings()
  const weighIns = useWeighIns()

  // From a Monday, so the range is one cache entry a day rather than one per caller.
  const from = dateKey(
    addDays(
      startOfWeek(parseISO(todayKey), { weekStartsOn: WEEK_STARTS_ON }),
      -7 * (RHYTHM_WEEKS - 1),
    ),
  )
  // Offline with nobody to ask, the widgets are not locked, so what is cached is drawn.
  const enabled = entitled || entitlement.unknown
  const streak = useStreak()
  const marks = useDayMarks(from, todayKey, { onScreen: marksOnScreen, enabled })
  // Six weeks back reaches the first of any month and the last plate before a quiet week.
  const platesFrom = dateKey(addDays(parseISO(todayKey), -42))
  const plates = useDayPlates(platesFrom, todayKey, { onScreen: platesOnScreen, enabled })

  // Until today's answer comes, and offline it does not, the last one stands in. Without
  // it the first open of a day blanked four widgets that had been right until then.
  const last = useLastHistory({ marksFrom: from, platesFrom, today: todayKey })
  const pastMarks = marks.data ?? last.marks
  const pastPlates = plates.data ?? last.plates
  // The server keeps a run alive all day for whoever has not logged yet, so an answer
  // from an earlier day still counts one that yesterday ended.
  const yesterday = dateKey(addDays(parseISO(todayKey), -1))
  const runOver = last.streakOn !== todayKey && !pastMarks?.[yesterday]?.entryCount

  /**
   * The same rule Today draws by, so the two cannot disagree: movement extends
   * the budget unless the account turned that off, and it is active calories
   * rather than the whole burn, because the goal already contains basal
   * metabolism.
   */
  const extendsBudget = settings.data?.activity_extends_budget !== false
  const burned = extendsBudget ? burnedKcal(activity.data) : 0

  /**
   * Whether there is an answer worth publishing yet. A pending query has no data,
   * and every value below falls back to a confident statement, which published is
   * a home screen announcing that somebody has eaten nothing today.
   *
   * `isPaused` is the other half: offline with nothing cached, `isPending` stays
   * true indefinitely, and the widget keeps what it had. Paired per query rather
   * than or-ed, for the reason written out on Today.
   *
   * The history is not waited for: a card without it says so, and the day's
   * figures should not be held up by six months of dots.
   */
  const ready =
    settled(dayQuery.isPending, dayQuery.isPaused) &&
    settled(targets.isPending, targets.isPaused) &&
    settled(settings.isPending, settings.isPaused) &&
    settled(activity.isPending, activity.isPaused) &&
    settled(weighIns.isPending, weighIns.isPaused) &&
    !entitlement.loading

  // Absent while nobody can say, which draws the widgets rather than locking them.
  const pro = entitled ? true : entitlement.unknown ? undefined : false

  // biome-ignore lint/correctness/useExhaustiveDependencies: `i18n.language` is what `t` reads.
  const snapshot = useMemo(() => {
    if (!ready) return null

    const eatenToday = day.entries.some((entry) => !entry.status)
    const current = runOver ? (eatenToday ? 1 : 0) : streak.current

    return buildWidgetSnapshot({
      date: todayKey,
      theme: preference,
      targets: targets.data ?? null,
      eaten: sumMacros(day.entries.filter((entry) => !entry.status)),
      burned,
      waterMl: day.waterMl,
      waterGoalMl: targets.data?.waterMl ?? DEFAULT_WATER_ML,
      // A snap still being recognised has no calories yet, so it is left off
      // rather than drawn as a meal worth nothing. It arrives as itself the
      // moment the cascade answers, and the widget redraws then.
      entries: day.entries
        .filter((entry) => !entry.status)
        .map((entry) => ({
          name: entry.foodName,
          kcal: entry.macros.kcal,
          at: entry.loggedAt,
          photoPath: entry.photoPath,
          icon: entry.icon,
        })),
      weighIns: weighIns.data ?? [],
      unit: unitFor(settings.data?.units),
      now: Date.now(),
      t,
      pro,
      looks,
      history:
        enabled && pastMarks && pastPlates && !streak.isPending && !streak.isError
          ? {
              streak: { current, best: streak.best },
              marks: pastMarks,
              plates: pastPlates,
              extendsBudget,
            }
          : undefined,
    })
  }, [
    ready,
    todayKey,
    preference,
    targets.data,
    day,
    burned,
    extendsBudget,
    weighIns.data,
    settings.data,
    t,
    i18n.language,
    pro,
    enabled,
    looks,
    pastMarks,
    pastPlates,
    runOver,
    streak.current,
    streak.best,
    streak.isPending,
    streak.isError,
  ])

  const photo = snapshot?.plate?.photo
  const photoPath = photo
    ? [...day.entries, ...Object.values(pastPlates ?? {})].find(
        (meal) => meal.photoPath && photoKey(meal.photoPath) === photo,
      )?.photoPath
    : undefined

  return { snapshot, photoPath }
}

/** A query with an answer, or one that will not get one until the phone is back. */
const settled = (isPending: boolean, isPaused: boolean) => !isPending || isPaused
