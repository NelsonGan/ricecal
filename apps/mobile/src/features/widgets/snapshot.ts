import type {
  WidgetBowl,
  WidgetCalendar,
  WidgetDoor,
  WidgetPlate,
  WidgetRhythm,
  WidgetSnapshot,
  WidgetStreak,
  WidgetWords,
} from '@modules/ricecal-widgets'
import { addDays } from 'date-fns/addDays'
import { differenceInCalendarDays } from 'date-fns/differenceInCalendarDays'
import { format } from 'date-fns/format'
import { parseISO } from 'date-fns/parseISO'
import { startOfWeek } from 'date-fns/startOfWeek'
import type { TFunction } from 'i18next'
import type { DayMark, DayPlate, Macros, Targets, WeighIn } from '@/data'
import { dateKey } from '@/data/client'
// The module, not the barrel. `features/progress`'s index reaches the charts,
// which reach the whole data layer and expo-router with it — and this file is
// pure arithmetic that a test should be able to import on its own. Deep imports
// are otherwise avoided here; this is the exception and the reason for it.
import { monthStart, monthWeeks, weekdayColumns } from '@/features/logging/month'
import { WEEK_STARTS_ON } from '@/features/logging/week'
import { datePattern } from '@/lib/dates'
import { toEnergy } from '@/lib/energy'
import { showChange, showWeight, type WeightUnit } from '@/lib/units'
import { doorArt, FALLBACK_ART, iconKey, MARK_ART, photoKey } from './artKeys'
import { defaultLook, parseDoors, widgetStyles } from './look'
import type { WidgetLooks } from './preference'

/**
 * Today, flattened into the one document the home screen can read.
 *
 * Pure, so everything that decides what a widget says is where a test can reach
 * it rather than in Swift and Kotlin as two implementations to keep in step. The
 * native side draws what this produces and computes nothing.
 *
 * It also settles the questions the widgets may not answer for themselves,
 * because Today has already answered them:
 *
 * - Movement extends the budget, unless the account turned that off.
 * - Over budget is a full bar, never a longer one.
 * - Whether a day reads as on track or a bit over.
 *
 * And it writes tomorrow morning in advance (`fresh`): the same day with nothing
 * on it, which the native side swaps in at midnight.
 */

/** `t`, for the two namespaces a widget's words come out of. */
export type WidgetT = TFunction<['widgets', 'common']>

export type SnapshotInput = {
  /** The day being described, `yyyy-MM-dd`, in the phone's own zone. */
  date: string
  /** The app's appearance setting, which the widgets follow rather than the OS. */
  theme: 'light' | 'dark' | 'system'
  /** Null until onboarding computes one. Every calorie widget says so. */
  targets: Targets | null
  eaten: Macros
  /** Active calories credited to the day. Already zero when the setting is off. */
  burned: number
  waterMl: number
  waterGoalMl: number
  /** In the order the day happened, oldest first. */
  entries: WidgetMeal[]
  /** Oldest first, as `useWeighIns` returns them. */
  weighIns: readonly WeighIn[]
  unit: WeightUnit
  now: number
  t: WidgetT
  /** Undefined while nobody can say, which the widgets draw as Pro. */
  pro?: boolean
  /** Anything missing is at its default. */
  looks?: Partial<WidgetLooks>
  /** What came before today. Absent on a free account, which has no widget for it. */
  history?: WidgetHistory
}

export type WidgetMeal = {
  name: string
  kcal: number
  /** ISO instant. */
  at?: string
  photoPath?: string
  icon?: DayPlate['icon']
}

export type WidgetHistory = {
  streak: { current: number; best: number }
  /** Absent while nobody can say, which the last plate does not need. */
  marks?: Readonly<Record<string, DayMark>>
  plates: Readonly<Record<string, DayPlate>>
  /** Whether movement adds to a day's budget, as it does on Today. */
  extendsBudget: boolean
}

/** Tall enough to fill a medium card at any pitch; the native side takes the newest that fit. */
export const RHYTHM_WEEKS = 26

/**
 * How many meals the large widget shows.
 *
 * Four, which is what the frame holds with the names still readable. The design
 * system's rule when something does not fit is to remove a card rather than
 * shrink the type, and this is that rule applied to a list: the fifth row goes,
 * not the type size.
 */
const MAX_ENTRIES = 4

/** Eight bars, which is two months, which is long enough for a trend to be one. */
const WEEKS = 8

export function buildWidgetSnapshot(input: SnapshotInput): WidgetSnapshot {
  const doors = parseDoors((input.looks?.quick_log ?? defaultLook('quick_log')).options.doors)

  return {
    version: 1,
    updatedAt: input.now,
    date: input.date,
    theme: input.theme,
    hasBudget: input.targets !== null,
    pro: input.pro,
    styles: widgetStyles(input.looks ?? {}),
    weight: weight(input),
    actions: doors.map(
      (door): WidgetDoor => ({
        target: door,
        art: doorArt(door),
        label: input.t(`widgets:doors.${door}`),
      }),
    ),
    rhythm: rhythm(input),
    plate: plate(input),
    ...dayFields(input),
    fresh: dayFields({
      ...input,
      date: dateKey(addDays(parseISO(input.date), 1)),
      eaten: { kcal: 0, carbs: 0, protein: 0, fat: 0 },
      burned: 0,
      waterMl: 0,
      entries: [],
      // The server keeps a run alive all day for whoever has not logged yet. Tomorrow
      // it is over, unless today has a meal in it.
      history: input.history && {
        ...input.history,
        streak: {
          ...input.history.streak,
          current: input.entries.length > 0 ? input.history.streak.current : 0,
        },
      },
    }),
  }
}

/** Everything that is about one day, and so is written again for the next. */
function dayFields(input: SnapshotInput) {
  const budget = (input.targets?.kcal ?? 0) + input.burned
  const left = budget - input.eaten.kcal
  const over = left < 0
  const fraction = ratio(input.eaten.kcal, budget)
  const water = (input.looks?.water ?? defaultLook('water')).options

  const kcal = {
    // The absolute value, with `over` carrying the sign. A widget that
    // printed "−148" would need a minus sign at 36pt beside a caption that
    // already says "over", which is the same fact drawn twice.
    left: energy(Math.abs(left)),
    eaten: energy(input.eaten.kcal),
    budget: energy(budget),
    fraction,
    over,
  }

  return {
    kcal,
    words: words(input, kcal),
    macros: {
      carbs: bar(input.eaten.carbs, input.targets?.carbs),
      protein: bar(input.eaten.protein, input.targets?.protein),
      fat: bar(input.eaten.fat, input.targets?.fat),
    },
    water: {
      ml: input.waterMl,
      goalMl: input.waterGoalMl,
      label: count(input.waterMl),
      goalLabel: input.t('widgets:card.ofWater', { goal: count(input.waterGoalMl) }),
      fraction: ratio(input.waterMl, input.waterGoalMl),
      presets: [Number(water.small), Number(water.large)],
    },
    entries: input.entries.slice(-MAX_ENTRIES).map((entry) => ({
      name: entry.name,
      kcal: energy(entry.kcal),
    })),
    meals: input.entries.flatMap((entry) => (entry.at ? [timeOfDay(entry.at)] : [])),
    bowl: bowl(input.entries.length, fraction, over),
    streak: streak(input),
    calendar: calendar(input),
  }
}

function words(input: SnapshotInput, kcal: WidgetSnapshot['kcal']): WidgetWords {
  const { t } = input
  const weeks = weeklyAverages(input.weighIns, input.date).length
  return {
    left: t('widgets:card.left'),
    over: t('widgets:card.over'),
    eaten: t('widgets:card.eaten'),
    ofBudget: t('widgets:card.ofBudget', { budget: kcal.budget }),
    total: t('widgets:card.total', { eaten: kcal.eaten, budget: kcal.budget }),
    leftLine: t(kcal.over ? 'widgets:card.overLine' : 'widgets:card.leftLine', {
      amount: kcal.left,
    }),
    kcal: t('common:unit.kcal'),
    water: t('widgets:card.water'),
    ml: 'ml',
    weight: t('widgets:card.weight'),
    weightSpan: t('widgets:card.weightSpan', { count: weeks }),
    carbs: t('common:macro.carbs'),
    protein: t('common:macro.protein'),
    fat: t('common:macro.fat'),
    today: t('common:date.today'),
    verdict: t(kcal.over ? 'widgets:card.bitOver' : 'widgets:card.onTrack'),
    nothingYet: t('widgets:card.nothingYet'),
    snap: t('widgets:doors.camera'),
    search: t('widgets:doors.search'),
    logSomething: t('widgets:card.logSomething'),
    noBudgetTitle: t('widgets:card.noBudget'),
    noBudgetBody: t('widgets:card.noBudgetBody'),
    noWeightTitle: t('widgets:card.noWeight'),
    noWeightBody: t('widgets:card.noWeightBody'),
    noPlateTitle: t('widgets:card.noPlate'),
    noPlateBody: t('widgets:card.noPlateBody'),
    lockedTitle: 'RiceCal Pro',
    lockedBody: t('widgets:card.locked'),
    openTitle: 'RiceCal',
    openBody: t('widgets:card.open'),
  }
}

/** Where in the day an instant falls, 0 at midnight and 1 at the next. */
function timeOfDay(at: string): number {
  const time = parseISO(at)
  return (time.getHours() * 60 + time.getMinutes()) / 1440
}

/**
 * The bowl's face. Asleep until something is logged, content while there is
 * rice left, stuffed on the last tenth, and past the budget it says so.
 */
function bowl(meals: number, fraction: number, over: boolean): WidgetBowl {
  const fill = over ? 0 : 1 - fraction
  if (over) return { mood: 'over', fill }
  if (meals === 0) return { mood: 'sleepy', fill }
  return { mood: fraction >= 0.9 ? 'full' : 'happy', fill }
}

/** How a day went: nothing logged, one to three inside the budget, four over it. */
function dayState(mark: DayMark | undefined, extendsBudget: boolean): number {
  if (!mark || mark.entryCount === 0) return 0
  // A day from before the first budget was logged and cannot be judged.
  if (mark.goalKcal === null) return 1
  const eaten = ratioOf(mark.kcal, mark.goalKcal + (extendsBudget ? mark.activeKcal : 0))
  if (eaten > 1) return 4
  return eaten > 0.8 ? 3 : eaten > 0.5 ? 2 : 1
}

function streak(input: SnapshotInput): WidgetStreak | undefined {
  const { history, t } = input
  const marks = history?.marks
  if (!marks) return undefined
  const mark = (input.looks?.streak ?? defaultLook('streak')).options.mark as keyof typeof MARK_ART
  const monday = startOfWeek(parseISO(input.date), { weekStartsOn: WEEK_STARTS_ON })

  return {
    days: count(history.streak.current),
    caption: t('widgets:card.streak', { count: history.streak.current }),
    best: t('widgets:card.best', { days: count(history.streak.best) }),
    art: MARK_ART[mark],
    week: weekdayColumns((date) => format(date, 'EEEEE')).map(({ label }, index) => {
      const day = dateKey(addDays(monday, index))
      const logged = (marks[day]?.entryCount ?? 0) > 0
      const state = logged
        ? 'hit'
        : day === input.date
          ? 'today'
          : day > input.date
            ? 'ahead'
            : 'miss'
      return { label, state }
    }),
  }
}

function rhythm(input: SnapshotInput): WidgetRhythm | null {
  const { history, t } = input
  const marks = history?.marks
  if (!marks) return null
  const first = addDays(
    startOfWeek(parseISO(input.date), { weekStartsOn: WEEK_STARTS_ON }),
    -7 * (RHYTHM_WEEKS - 1),
  )
  let judged = 0
  let inside = 0
  const weeks = Array.from({ length: RHYTHM_WEEKS }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const day = dateKey(addDays(first, week * 7 + weekday))
      if (day > input.date) return -1
      const mark = marks[day]
      const state = dayState(mark, history.extendsBudget)
      // Only a day with a budget can have kept to one.
      if (state > 0 && mark?.goalKcal) {
        judged += 1
        if (state < 4) inside += 1
      }
      return state
    }),
  )
  return {
    title: t('widgets:names.rhythm'),
    caption:
      judged === 0
        ? t('widgets:card.nothingYet')
        : t('widgets:card.onTarget', { percent: Math.round((inside / judged) * 100) }),
    weeks,
  }
}

/**
 * The plate on show: today's newest, or its biggest. A morning keeps the last
 * day that had one, because an empty frame is the one thing this card cannot be.
 */
function plate(input: SnapshotInput): WidgetPlate | null {
  const which = (input.looks?.plate ?? defaultLook('plate')).options.which
  const meal =
    which === 'biggest'
      ? input.entries.reduce<WidgetMeal | undefined>(
          (best, entry) => (best && best.kcal >= entry.kcal ? best : entry),
          undefined,
        )
      : input.entries.at(-1)
  if (meal) {
    return {
      name: meal.name,
      detail: `${energy(meal.kcal)} ${input.t('common:unit.kcal')}`,
      ...pictureOf(meal),
    }
  }

  const days = Object.keys(input.history?.plates ?? {}).filter((day) => day < input.date)
  const last = days.sort().at(-1)
  const before = last ? input.history?.plates[last] : undefined
  if (!last || !before) return null
  return {
    name: before.name,
    detail: format(parseISO(last), datePattern('dayMonth')),
    ...pictureOf(before),
  }
}

function pictureOf(meal: Pick<WidgetMeal, 'photoPath' | 'icon'>) {
  return {
    art: meal.icon ? iconKey(meal.icon) : FALLBACK_ART,
    photo: meal.photoPath ? photoKey(meal.photoPath) : '',
  }
}

/** The month, a drawing on every day that had a meal. Drawings, not photographs: a cell is 30pt. */
function calendar(input: SnapshotInput): WidgetCalendar | undefined {
  const { history } = input
  const marks = history?.marks
  if (!marks) return undefined
  const start = monthStart(input.date)
  return {
    title: format(parseISO(start), 'LLLL'),
    weekdays: weekdayColumns((date) => format(date, 'EEEEE')).map(({ label }) => label),
    cells: monthWeeks(start)
      .flat()
      .map((day) => {
        if (!day) return { day: '', art: '', state: -1, today: false }
        const eaten = history.plates[day]
        return {
          day: String(parseISO(day).getDate()),
          art: eaten ? (eaten.icon ? iconKey(eaten.icon) : FALLBACK_ART) : '',
          state: day > input.date ? -1 : dayState(marks[day], history.extendsBudget),
          today: day === input.date,
        }
      }),
  }
}

/** A thousands separator, in the app's locale, on a rounded figure. */
const count = (value: number) => Math.round(value).toLocaleString()

/** The same, for a figure in kilocalories, in the unit the account reads energy in. */
const energy = (kcal: number) => count(toEnergy(kcal))

/**
 * A fraction of a goal, clamped and safe against a goal of zero.
 *
 * Zero rather than one when there is no goal. A full bar would read as a day
 * completed, which is the opposite of what an account with no budget is.
 */
function ratio(value: number, goal: number): number {
  return Math.min(1, Math.max(0, ratioOf(value, goal)))
}

const ratioOf = (value: number, goal: number) =>
  Number.isFinite(goal) && goal > 0 ? value / goal : 0

/** One macro bar: how full, and the grams to write beside it. */
function bar(eaten: number, goal: number | undefined) {
  return { fraction: ratio(eaten, goal ?? 0), label: `${Math.round(eaten)}g` }
}

/**
 * The weight widget's figure and its eight bars.
 *
 * WEEKLY AVERAGES, NOT READINGS, and that is the whole feature. A scale moves a
 * kilogram overnight on water alone, so a home screen tile reporting the newest
 * number would report noise — and it would do it in the one place the user
 * cannot avoid seeing it.
 *
 * A week with no reading carries the previous week's average forward rather
 * than dropping out. The alternative is a chart whose bars are not evenly
 * spaced in time, which is a chart that lies about the shape of a trend; and
 * the alternative to THAT is a gap, which a bar chart cannot draw.
 */
function weight(input: SnapshotInput): WidgetSnapshot['weight'] {
  const averages = weeklyAverages(input.weighIns, input.date)
  if (averages.length === 0) return null

  const current = averages[averages.length - 1] as number
  const first = averages[0] as number
  const delta = current - first
  const change = showChange(delta, input.unit)

  return {
    value: showWeight(current, input.unit),
    unit: input.unit,
    // Empty rather than "0.0" for a window that has not moved. A pill saying
    // nothing changed is a pill worth not drawing, and `showChange` returns
    // "0.0" without a sign for exactly that case.
    change: change === '0.0' ? '' : `${change} ${input.unit}`,
    // Decided here rather than in Swift and Kotlin, for the reason the pill's
    // own note in `types.ts` gives: Trends already colours a gain kaya and a
    // loss pandan, and the widget has only the formatted string to go on.
    up: delta > 0,
    weeks: normalise(averages),
  }
}

/**
 * The last eight weeks, oldest first, one average each.
 *
 * Weeks are counted back from the day being described rather than from a
 * calendar Monday: what this chart is about is "the last two months", and a
 * partial first week at the left would be an average of one morning.
 */
function weeklyAverages(weighIns: readonly WeighIn[], date: string): number[] {
  if (weighIns.length === 0) return []

  const end = parseISO(date)
  const buckets: number[][] = Array.from({ length: WEEKS }, () => [])

  for (const reading of weighIns) {
    const back = differenceInCalendarDays(end, parseISO(reading.date))
    // Ahead of the day being described (a weigh-in recorded for tomorrow) or
    // older than the window. Neither belongs in a bar.
    if (back < 0 || back >= WEEKS * 7) continue
    const index = WEEKS - 1 - Math.floor(back / 7)
    ;(buckets[index] as number[]).push(reading.kg)
  }

  const averages: number[] = []
  let carried: number | undefined
  for (const bucket of buckets) {
    if (bucket.length > 0) {
      carried = bucket.reduce((sum, kg) => sum + kg, 0) / bucket.length
    }
    // Nothing yet: the account had not been weighed this far back, so the chart
    // starts later rather than at a fabricated value.
    if (carried !== undefined) averages.push(carried)
  }

  return averages
}

/**
 * Bars scaled against each other, not against zero.
 *
 * A weight chart drawn from zero is eight bars of the same height: the range
 * that matters is two or three kilograms out of seventy. What the widget shows
 * is the shape of the window, which is what somebody glancing at it is reading.
 *
 * A window that has not moved at all is drawn at half height throughout, which
 * says "flat" rather than dividing by nothing.
 */
function normalise(values: number[]): number[] {
  const min = Math.min(...values)
  const max = Math.max(...values)
  if (max - min < 1e-6) return values.map(() => 0.5)
  return values.map((value) => (value - min) / (max - min))
}
