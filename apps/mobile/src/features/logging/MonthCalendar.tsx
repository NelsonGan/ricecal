import { format } from 'date-fns/format'
import { parseISO } from 'date-fns/parseISO'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import type { DayPlate } from '@/data'
import {
  storedImageSource,
  useDayMarks,
  useDayPlates,
  useMealPhotoUrl,
  useOutbox,
  useSettings,
  useUserId,
  useWorkoutDates,
} from '@/data'
import { datePattern } from '@/lib/dates'
import { useThemeColors } from '@/theme/useTheme'
import type { DateStripMark } from '@/ui'
import { cn, Icon, IconButton, Skeleton, Tappable, Text } from '@/ui'
import { MealPhoto } from '../shared/MealPhoto'
import { monthEnd, monthWeeks, stepMonth, weekdayColumns } from './month'
import { markFor } from './week'

/**
 * What a cell draws when its day was logged but nothing knows what the meal
 * looked like — a quick-add, a barcode with no drawing, a swept photograph.
 *
 * The same stand-in the diary rows use, and for the same reason: a grey square
 * says "this day is missing something", where a plate says "this day had food
 * on it and we have no picture of it". The second is the true sentence.
 */
const PLACEHOLDER_ICON = { set: 'food', name: 'empty-plate' } as const

/** The key's columns, in the order the eye meets them on the grid. */
const LEGEND = ['under', 'over', 'missed', 'workout'] as const

/**
 * THE VERDICT IS THE CELL'S OUTLINE: pandan under goal, kaya over, and a dashed
 * line for a day with nothing on it, because absence is not a result.
 *
 * Nothing on the grid is selected. A tap leaves the calendar for that day, so a
 * filled cell would be marking a choice the grid is about to stop showing.
 */
const outlines: Record<DateStripMark, string> = {
  under: 'border-pandan',
  over: 'border-kaya',
  missed: 'border-line border-dashed',
}

/**
 * Every cell reserves the border's width, drawn or not.
 *
 * React Native lays a border out INSIDE the box, so a cell that has one is
 * smaller inside than a cell that does not — and a month where only some days
 * are outlined would have two picture sizes and two number positions. A
 * transparent border on the rest keeps every cell the same box.
 */
const BORDER = 'border-2 border-transparent'

/** The picture's own box. Nearly the full width of a cell on a 6.1in phone. */
const PLATE = 42

type CellProps = {
  date: string | null
  plate?: DayPlate
  mark?: DateStripMark
  /** A day that has not happened: dimmed, and not selectable. */
  ahead: boolean
  onSelect: (date: string) => void
  /** A workout was saved on this day, or is waiting on the phone to be. */
  trained?: boolean
  /** The day shown beside the grid, where there is room for both. */
  selected?: boolean
  label?: string
}

/**
 * One day of the month: its number, the biggest thing eaten on it, and how the
 * day went. The picture is why this view exists, since a month of dots is
 * `day_marks` in a different shape, so the cell is almost entirely picture.
 *
 * A tap opens that day in the diary. See `outlines` for why no cell is selected.
 *
 * A day that has been and gone with nothing on it gets the dashed outline. Today
 * before breakfast, a day still ahead and a day the account had no budget on get
 * none: a day nobody has had yet has not been missed.
 */
function Cell({
  date,
  plate,
  mark,
  ahead,
  onSelect,
  trained = false,
  selected = false,
  label,
}: CellProps) {
  // Called unconditionally, on `undefined` for a day with no photograph, which
  // is what the hook takes: a cell is a component so that the rule about hooks
  // holds for the empty ones as well as for the full ones.
  const { data: photoUrl, isLoading: resolving } = useMealPhotoUrl(plate?.photoPath)
  const photo = storedImageSource(plate?.photoPath, photoUrl)

  // The same border and padding as a day, or a part week shares its row out
  // differently from a full one and its days drift off their weekday columns.
  if (!date) return <View className={cn('h-[66px] flex-1 px-0.5', BORDER)} />

  /**
   * A day the diary has something to say about.
   *
   * The mark counts as well as the plate, because the two queries land
   * separately: a day whose verdict has arrived and whose picture has not would
   * otherwise flip from a bare cell to a filled tile a moment later, which is
   * the grid changing its mind about a day the reader has already read.
   */
  const logged = Boolean(plate) || mark === 'under' || mark === 'over'

  const picture = photo ? (
    <View className="h-full w-full overflow-hidden rounded-[11px]">
      <MealPhoto source={photo} />
    </View>
  ) : resolving && plate?.photoPath ? (
    <Skeleton width="100%" height={PLATE} rounded={false} className="rounded-[11px] bg-line" />
  ) : plate ? (
    <Icon {...(plate.icon ?? PLACEHOLDER_ICON)} size={PLATE} />
  ) : null

  return (
    <Tappable
      className={cn(
        'h-[66px] flex-1 items-center justify-center gap-0.5 rounded-[14px] px-0.5 py-1',
        BORDER,
        logged && 'bg-track',
        selected && 'bg-pandan-soft',
        mark && outlines[mark],
        ahead && 'opacity-40',
      )}
      onPress={ahead ? undefined : () => onSelect(date)}
      disabled={ahead}
      accessibilityRole="button"
      accessibilityState={{ disabled: ahead, selected }}
      accessibilityLabel={label}
    >
      {/* Fixed calendar cells keep dates on one line; the button announces
          the full translated date and verdict. */}
      <Text
        className={cn(
          'font-display text-[11px] leading-[13px]',
          selected ? 'text-pandan-ink' : 'text-faint',
        )}
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
      >
        {parseISO(date).getDate()}
      </Text>

      {/* The plate's own box, rendered whether or not there is a picture in it:
          a grid where only the logged days reserve the space is a grid of two
          heights, and the numbers stop lining up across a row. */}
      <View style={{ width: PLATE, height: PLATE }} className="items-center justify-center">
        {picture}
      </View>

      {/* Over the plate's lower corner rather than beside the date, where a
          two-digit day ran into it on a 50pt cell. The plate is the cell's
          answer to "what did I eat" and the badge sits on it as the second
          answer, "and I trained". */}
      {trained ? <WorkoutBadge className="absolute -right-0.5 bottom-0" /> : null}
    </Tappable>
  )
}

/**
 * A day with a workout: the app's dumbbell on a white disc ringed in pandan,
 * the same drawing as the workout streak tile over the grid and the key's
 * workout column.
 *
 * Drawn rather than tinted: a dumbbell flattened to one colour at this size
 * read as two blobs.
 */
function WorkoutBadge({ className }: { className?: string }) {
  return (
    <View
      className={cn(
        'h-[22px] w-[22px] items-center justify-center rounded-full border-[1.5px] border-pandan bg-surface',
        className,
      )}
      pointerEvents="none"
    >
      <Icon set="body" name="dumbbell" size={16} />
    </View>
  )
}

/**
 * A month's name between chevrons to the months either side, then its weekday
 * initials. A chevron with no handler is disabled.
 */
function MonthHeader({
  month,
  onPrevious,
  onNext,
  weekdaysClassName,
}: {
  month: string
  onPrevious?: () => void
  onNext?: () => void
  /** The weekday row's spacing, to match the grid under it. */
  weekdaysClassName?: string
}) {
  const { t } = useTranslation('logging')
  const colors = useThemeColors()
  // These seven labels follow the date locale when the language changes.
  const columns = weekdayColumns((date) => format(date, 'EEEEE'))

  return (
    <>
      <View className="flex-row items-center justify-between">
        <IconButton
          size="sm"
          onPress={onPrevious}
          disabled={!onPrevious}
          accessibilityLabel={t('calendar.previousMonth')}
        >
          {/* Tinted, like every other chevron in the app: chrome is
              monochrome, and the illustration's own palette reads as a stray
              accent beside a month name. */}
          <Icon set="ui" name="chevron-left" size={18} tintColor={colors.muted} />
        </IconButton>
        <Text variant="subtitle" className="min-w-0 flex-1 text-center">
          {format(parseISO(month), datePattern('monthYear'))}
        </Text>
        <IconButton
          size="sm"
          onPress={onNext}
          disabled={!onNext}
          accessibilityLabel={t('calendar.nextMonth')}
        >
          <Icon set="ui" name="chevron-right" size={18} tintColor={colors.muted} />
        </IconButton>
      </View>

      <View className={cn('flex-row', weekdaysClassName)}>
        {columns.map((column) => (
          <Text
            key={column.key}
            variant="micro"
            className="flex-1 text-center"
            numberOfLines={1}
            maxFontSizeMultiplier={1.3}
          >
            {column.label}
          </Text>
        ))}
      </View>
    </>
  )
}

export type MonthCalendarProps = {
  /** First day of the month on screen, `yyyy-MM-dd`. */
  month: string
  onMonthChange: (start: string) => void
  onSelect: (date: string) => void
  today: string
  /**
   * The day to mark as chosen. Only passed where the day's diary is on screen
   * beside the grid (iPhone Duo open); alone, a tap leaves the grid instead.
   */
  selected?: string
  className?: string
}

/**
 * A month of meals and training, at a glance: the second way of reading the
 * diary, answering "what have I been eating, and have I been training" rather
 * than "what did I eat". A month of totals is a chart, and Trends already draws
 * it.
 *
 * The one calendar in the app. Workouts had a month of their own on the
 * Workouts page and on Progress, a second grid of the same days that could only
 * say half of what this one does; a trained day here is the same cell with a
 * badge in its corner.
 *
 * Arrows rather than a pager, unlike the week strip: twelve taps reaches a year
 * where the strip would need fifty-two swipes, and a paging grid a screen tall
 * would fight the vertical scroll under it.
 *
 * The two queries are the month's rather than the year's, and react-query keeps
 * what paging fetches.
 */
export function MonthCalendar({
  month,
  onMonthChange,
  onSelect,
  today,
  selected,
  className,
}: MonthCalendarProps) {
  const { t } = useTranslation(['logging', 'workouts'])

  const to = monthEnd(month)
  const { data: marks, isSuccess } = useDayMarks(month, to)
  const { data: plates } = useDayPlates(month, to)
  const { data: settings } = useSettings()
  const userId = useUserId()
  const saved = useWorkoutDates(month, to)
  const outbox = useOutbox(userId)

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
    const out: Record<string, Set<string>> = {}
    for (const [id, date] of dayOf) {
      if (date < month || date > to) continue
      const ids = out[date] ?? new Set<string>()
      ids.add(id)
      out[date] = ids
    }
    return out
  }, [saved.data, outbox, month, to])

  const weeks = useMemo(() => monthWeeks(month), [month])

  const extendsBudget = settings?.activity_extends_budget !== false
  /**
   * The same readiness rule the week strip uses, and for the same reason: a
   * verdict drawn before the settings row lands can change its mind afterwards,
   * and a grid of thirty-one dots changing colour a beat after it appears is
   * the loudest version of that.
   */
  const ready = isSuccess && settings !== undefined

  const previous = stepMonth(month, -1, today)
  const next = stepMonth(month, 1, today)

  /**
   * The month in counts, one for each thing the grid draws: days under goal,
   * over it and not logged, as the cells are outlined, and every workout (two
   * on one day are two). They are the key as well, each count over a cell in
   * miniature, so the legend says something a reader wants rather than only
   * decoding the colours. Only once both halves have answered, for the reason
   * `ready` exists: a count that ticks up a beat after it is drawn reads as the
   * month changing.
   *
   * A workout read held offline or failed is not waited for: it would keep the
   * food counts blank too, for as long as it stays that way (the workout dates
   * are kept a day, the marks for good, so a phone offline overnight has one
   * and not the other). The workout column alone stays blank then.
   */
  const savedLoaded = saved.data !== undefined
  const workoutsSettled = savedLoaded || saved.isPaused || saved.isError
  const counts = useMemo(() => {
    if (!ready || !workoutsSettled) return null
    const out = { under: 0, over: 0, missed: 0 }
    for (const date of weeks.flat()) {
      const mark = date ? markFor(date, marks?.[date], today, ready, extendsBudget) : undefined
      if (mark) out[mark] += 1
    }
    const workout = savedLoaded
      ? Object.values(workouts).reduce((sum, ids) => sum + ids.size, 0)
      : undefined
    return { ...out, workout }
  }, [ready, workoutsSettled, savedLoaded, weeks, marks, today, extendsBudget, workouts])

  return (
    <View className={cn('gap-3', className)}>
      <MonthHeader
        month={month}
        onPrevious={previous ? () => onMonthChange(previous) : undefined}
        onNext={next ? () => onMonthChange(next) : undefined}
        weekdaysClassName="gap-[5px]"
      />

      {/* The weeks in a box of their own, so the rows sit at the grid's own
          spacing rather than at the gap between the calendar's SECTIONS — the
          header, the weekday row, the grid and the key are further apart than
          two rows of days should ever be.

          A row per week rather than one wrapping grid: a wrapped row of
          `flex-1` cells is one cell per line in React Native, and a row that is
          only partly full would share the width among whatever is in it — which
          is what the trailing nulls from `monthWeeks` are for. */}
      <View className="gap-[5px]">
        {weeks.map((week) => (
          <View key={week.find(Boolean) ?? 'empty'} className="flex-row gap-[5px]">
            {week.map((date, index) => {
              const at = date ? parseISO(date) : null
              const ahead = Boolean(date && date > today)
              const mark = date
                ? markFor(date, marks?.[date], today, ready, extendsBudget)
                : undefined

              const trained = Boolean(date && workouts[date]?.size)
              const verdict = at
                ? t(`logging:week.a11y.${mark ?? (ahead ? 'ahead' : 'plain')}`, {
                    day: format(at, datePattern('weekdayDayMonthLong')),
                  })
                : undefined

              return (
                <Cell
                  key={date ?? `blank-${index}`}
                  date={date}
                  plate={date ? plates?.[date] : undefined}
                  mark={mark}
                  ahead={ahead}
                  onSelect={onSelect}
                  trained={trained}
                  selected={date !== null && date === selected}
                  // Said, not only drawn: the badge is a picture, and the
                  // button's label is what a screen reader has of the cell.
                  label={
                    verdict && trained ? t('workouts:stats.dayTrained', { day: verdict }) : verdict
                  }
                />
              )
            })}
          </View>
        ))}
      </View>

      {/* Kept out of the add button's column (its 54pt and a gap). A month
          short enough not to scroll leaves the page at rest with the button
          floating over the card's last column, and that is the screen as
          first seen.

          A flat strip in the track's grey rather than a white card: it is a
          caption to the grid, and a raised card beside the raised add button
          read as a second control. */}
      <View className="mr-[66px] min-h-[54px] flex-row items-center rounded-[20px] bg-track px-1 py-2">
        {LEGEND.map((kind) => {
          const count = counts?.[kind]
          const word = t(`logging:calendar.legend.${kind}`, { count: count ?? 0 })
          return (
            <View
              key={kind}
              className="min-w-0 flex-1 items-center gap-0.5 px-0.5"
              accessible
              accessibilityLabel={count === undefined ? word : `${count} ${word}`}
            >
              <View className="flex-row items-center gap-1.5">
                {kind === 'workout' ? (
                  <Icon set="body" name="dumbbell" size={18} />
                ) : (
                  <View
                    className={cn(
                      'h-4 w-4 rounded-[5px] border-2',
                      // Dotted in a stronger line: a cell's dash, shrunk to
                      // 16pt, drew a broken ring rather than a dashed square.
                      kind === 'missed'
                        ? 'border-line-strong border-dotted'
                        : cn('bg-surface', outlines[kind]),
                    )}
                  />
                )}
                <Text
                  variant="button"
                  className="text-[17px] text-heading"
                  maxFontSizeMultiplier={1.3}
                >
                  {count ?? ' '}
                </Text>
              </View>
              <Text variant="micro" className="text-center text-muted" numberOfLines={2}>
                {word}
              </Text>
            </View>
          )
        })}
      </View>
    </View>
  )
}
