import { format } from 'date-fns/format'
import { parseISO } from 'date-fns/parseISO'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import {
  type DayPlate,
  useDayMarks,
  useDayPlates,
  useOutbox,
  useSettings,
  useUserId,
  useWorkoutDates,
} from '@/data'
import { datePattern } from '@/lib/dates'
import type { DateStripMark } from '@/ui'

import { monthEnd, monthWeeks } from '../month'
import { markFor } from '../week'

/** What a page knows about one of its days. */
export type CalendarDay = {
  date: string
  plate?: DayPlate
  mark?: DateStripMark
  /** A day that has not happened: dimmed, and not selectable. */
  ahead: boolean
  isToday: boolean
  /** A workout was saved on this day, or is waiting on the phone to be. */
  trained: boolean
  /** The full translated date and verdict, for a screen reader. */
  label: string
}

/** Days by verdict, and every workout: two on one day are two. */
export type MonthCounts = Record<DateStripMark, number> & { workout: number | undefined }

/**
 * A month's days, for the page that draws them and the strip that counts them.
 *
 * Verdicts wait for the settings row as well as the marks, the rule the week
 * strip has: one drawn before it lands can change its mind afterwards, and a
 * grid of thirty-one stickers changing colour is the loudest version of that.
 */
export function useMonthDays(month: string, today: string) {
  const { t } = useTranslation(['logging', 'workouts'])
  const to = monthEnd(month)
  const { data: marks, isSuccess } = useDayMarks(month, to)
  const { data: plates } = useDayPlates(month, to)
  const { data: settings } = useSettings()
  const saved = useWorkoutDates(month, to)
  const outbox = useOutbox(useUserId())

  /**
   * Each day's workouts: the saved ones, and the ones still on the phone
   * waiting to be sent, so a workout finished offline is on its day straight
   * away rather than after the next sync. By id, because a queued document can
   * be one that is already saved (an edit, or a save whose answer was lost).
   * The queued copy wins: an edit that moved a workout to another day would
   * otherwise badge and count it on both.
   */
  const workouts = useMemo(() => {
    const dayOf = new Map<string, string>()
    for (const [date, ids] of Object.entries(saved.data ?? {})) {
      for (const id of ids) dayOf.set(id, date)
    }
    for (const document of outbox) dayOf.set(document.id, document.log_date)
    const out: Record<string, number> = {}
    for (const date of dayOf.values()) {
      if (date >= month && date <= to) out[date] = (out[date] ?? 0) + 1
    }
    return out
  }, [saved.data, outbox, month, to])

  const extendsBudget = settings?.activity_extends_budget !== false
  const ready = isSuccess && settings !== undefined

  const days = useMemo(() => {
    const out: Record<string, CalendarDay> = {}
    for (const date of monthWeeks(month).flat()) {
      if (!date) continue
      const ahead = date > today
      const mark = markFor(date, marks?.[date], today, ready, extendsBudget)
      const trained = Boolean(workouts[date])
      const verdict = t(`logging:week.a11y.${mark ?? (ahead ? 'ahead' : 'plain')}`, {
        day: format(parseISO(date), datePattern('weekdayDayMonthLong')),
      })
      out[date] = {
        date,
        plate: plates?.[date],
        mark,
        ahead,
        isToday: date === today,
        trained,
        // Said, not only drawn: the badge is a picture, and the button's label
        // is what a screen reader has of the cell.
        label: trained ? t('workouts:stats.dayTrained', { day: verdict }) : verdict,
      }
    }
    return out
  }, [month, today, marks, plates, ready, extendsBudget, workouts, t])

  /**
   * Only once both halves have answered, for the reason `ready` exists: a count
   * that ticks up a beat after it is drawn reads as the month changing.
   *
   * A workout read held offline or failed is not waited for: it would keep the
   * food counts blank too, for as long as it stays that way (the workout dates
   * are kept a day, the marks for good, so a phone offline overnight has one
   * and not the other). The workout column alone stays blank then.
   */
  const savedLoaded = saved.data !== undefined
  const settled = ready && (savedLoaded || saved.isPaused || saved.isError)
  const counts = useMemo((): MonthCounts | null => {
    if (!settled) return null
    const out: MonthCounts = {
      under: 0,
      over: 0,
      missed: 0,
      workout: savedLoaded
        ? Object.values(workouts).reduce((sum, count) => sum + count, 0)
        : undefined,
    }
    for (const { mark } of Object.values(days)) if (mark) out[mark] += 1
    return out
  }, [settled, savedLoaded, days, workouts])

  return { days, counts }
}
