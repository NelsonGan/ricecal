import type { WidgetSnapshot } from '@modules/ricecal-widgets'
import { addDays } from 'date-fns/addDays'
import { parseISO } from 'date-fns/parseISO'
import { startOfWeek } from 'date-fns/startOfWeek'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  burnedKcal,
  useActivityDay,
  useCachedHistory,
  useDay,
  useDayLog,
  useDayMarks,
  useDayPlates,
  useEntitlement,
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
  /** Never read here, offline, so an empty day says nothing about what was eaten. */
  const dayUnread = dayQuery.data === undefined
  const targets = useTargets()
  const activity = useActivityDay(todayKey)
  const settings = useSettings()
  const weighIns = useWeighIns()

  // Offline with nobody to ask, the widgets are not locked, so what is cached is drawn.
  const enabled = entitled || entitlement.unknown
  const streak = useStreak()
  const marks = useDayMarks(...marksRange(todayKey), { onScreen: marksOnScreen, enabled })
  const plates = useDayPlates(...platesRange(todayKey), { onScreen: platesOnScreen, enabled })

  // Until today's answer comes, and offline it does not, yesterday's stands in. Without
  // it the first open of a day blanked four widgets that had been right until then.
  const yesterday = dateKey(addDays(parseISO(todayKey), -1))
  const cached = useCachedHistory({
    marks: marksRange(yesterday),
    plates: platesRange(yesterday),
  })
  const pastMarks = marks.data ?? cached.marks
  const pastPlates = plates.data ?? cached.plates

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
    // Failed with nothing cached is no answer either, and would say nobody ate today.
    !(dayQuery.isError && dayUnread) &&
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

    const eaten = day.entries.filter((entry) => !entry.status)
    const logged = eaten.length > 0
    // The server keeps a run alive all day for whoever has not logged yet, so an answer
    // from an earlier day still counts one that yesterday ended, and not today's meal.
    const answered = dateKey(new Date(streak.answeredAt)) === todayKey
    const run = pastMarks?.[yesterday]?.entryCount ? streak.current : 0
    const current = answered ? streak.current : run + (logged ? 1 : 0)
    const total = sumMacros(eaten)
    // The dish `day_plates` would draw for today.
    const biggest = eaten.reduce<(typeof eaten)[number] | undefined>(
      (best, entry) => (best && best.macros.kcal > entry.macros.kcal ? best : entry),
      undefined,
    )

    // Today comes from the day itself. Yesterday's answers cannot have its meals in them,
    // and nor can this morning's: with no history widget placed they are not asked for
    // again, and one placed after lunch drew today as a day with nothing logged.
    const { [todayKey]: readPlate, ...platesBefore } = pastPlates ?? {}
    const readMark = pastMarks?.[todayKey]
    const todayPlate = biggest
      ? {
          date: todayKey,
          name: biggest.foodName,
          icon: biggest.icon,
          photoPath: biggest.photoPath,
        }
      : dayUnread
        ? readPlate
        : undefined

    return buildWidgetSnapshot({
      date: todayKey,
      theme: preference,
      targets: targets.data ?? null,
      eaten: total,
      burned,
      waterMl: day.waterMl,
      waterGoalMl: targets.data?.waterMl ?? DEFAULT_WATER_ML,
      // A snap still being recognised has no calories yet, so it is left off
      // rather than drawn as a meal worth nothing. It arrives as itself the
      // moment the cascade answers, and the widget redraws then.
      entries: eaten.map((entry) => ({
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
        enabled && pastPlates && !streak.isPending && !streak.isError
          ? {
              streak: { current, best: Math.max(current, streak.best) },
              marks:
                pastMarks && !dayUnread
                  ? {
                      ...pastMarks,
                      [todayKey]: {
                        date: todayKey,
                        entryCount: eaten.length,
                        kcal: total.kcal,
                        // The history's own, where the read behind either has not come.
                        goalKcal:
                          (targets.data === undefined ? readMark?.goalKcal : targets.data?.kcal) ??
                          null,
                        activeKcal:
                          activity.data === undefined ? (readMark?.activeKcal ?? 0) : burned,
                      },
                    }
                  : pastMarks,
              plates: todayPlate ? { ...platesBefore, [todayKey]: todayPlate } : platesBefore,
              extendsBudget,
            }
          : undefined,
    })
  }, [
    ready,
    todayKey,
    preference,
    targets.data,
    activity.data,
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
    dayUnread,
    yesterday,
    streak.answeredAt,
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

/** What the widgets ask of the marks, on a day. From a Monday, as Rhythm is drawn. */
const marksRange = (day: string) =>
  [
    dateKey(
      addDays(
        startOfWeek(parseISO(day), { weekStartsOn: WEEK_STARTS_ON }),
        -7 * (RHYTHM_WEEKS - 1),
      ),
    ),
    day,
  ] as const

/** And of the plates. Six weeks reach the first of any month and the last plate before a quiet week. */
const platesRange = (day: string) => [dateKey(addDays(parseISO(day), -42)), day] as const
