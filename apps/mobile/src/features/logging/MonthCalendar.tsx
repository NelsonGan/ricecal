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
import { Card, cn, Icon, IconButton, Skeleton, Tappable, Text } from '@/ui'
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

/**
 * THE VERDICT IS THE CELL'S FILL: soft pandan under goal, soft kaya over, and a
 * dashed outline with nothing inside for a day with nothing on it, because
 * absence is not a result.
 *
 * A fill rather than the outline it used to be. A 2pt line in green or yellow
 * round a picture was the thing a reader had to look for, and the key had to
 * be read before the month could be; a whole tinted square is read from arm's
 * length, and leaves the outline free to mark the chosen day on the iPhone Duo.
 */
const fills: Record<DateStripMark, string> = {
  under: 'bg-pandan-soft',
  over: 'bg-kaya-soft',
  missed: 'border-line-strong border-dashed',
}

/**
 * Every cell reserves the border's width, drawn or not.
 *
 * React Native lays a border out INSIDE the box, so a cell that has one is
 * smaller inside than a cell that does not — and a month where only some days
 * are outlined would have two picture sizes and two number positions. A
 * transparent border on the rest keeps every cell the same box.
 */
const BORDER = 'border-[1.5px] border-transparent'

/** The picture's own box, under the date and over the workout bar. */
const PLATE = 36

/** A cell's height: the date, the plate, and the workout bar's row. */
const CELL = 'h-[74px]'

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
 * A tap opens that day in the diary, so nothing on the grid is marked chosen:
 * it would be marking a choice the grid is about to stop showing. The one
 * exception is the iPhone Duo open, where the day stays beside the grid.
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
  if (!date) return <View className={cn(CELL, 'flex-1', BORDER)} />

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
        CELL,
        'flex-1 items-center rounded-[12px] px-[3px] pt-1 pb-[3px]',
        BORDER,
        // A plain fill for a day that was logged with no verdict to give (no
        // budget yet, or the verdict still on its way), under the verdict's own.
        logged && 'bg-track',
        mark && fills[mark],
        selected && 'border-pandan',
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
      {/* Top left, as a wall calendar has it, so the number is a label on the
          day rather than a line of text competing with the plate under it. */}
      <Text
        className={cn(
          'self-start pl-0.5 font-display text-[11px] leading-[13px]',
          selected ? 'text-pandan-ink' : logged ? 'text-body' : 'text-faint',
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

      {/* The bar's row is kept on every day, for the same reason as the plate's
          box. */}
      <View className="mt-auto h-3.5 self-stretch">{trained ? <WorkoutBar /> : null}</View>
    </Tappable>
  )
}

/**
 * A day with a workout: a pandan bar across the foot of the cell with the
 * dumbbell in it, the same in the cell and in the key.
 *
 * A bar rather than the badge it replaced. A 22pt disc over the plate's corner
 * covered the food and was the smallest thing in the cell; a bar the cell's
 * width is a second row of signal under the first, and a week of training
 * reads as a green line across the month.
 */
function WorkoutBar({ className }: { className?: string }) {
  return (
    <View
      className={cn('h-3.5 items-center justify-center rounded-full bg-pandan', className)}
      pointerEvents="none"
    >
      <DumbbellGlyph />
    </View>
  )
}

/**
 * A dumbbell in the bar's ink, drawn as plates on a bar.
 *
 * Built rather than the app's drawing tinted: that one flattened to one colour
 * at 12pt read as two blobs, and a bar this small wants a glyph, not a picture.
 */
function DumbbellGlyph() {
  const ink = 'rounded-[1px] bg-on-pandan'
  return (
    <View className="flex-row items-center">
      <View className={cn(ink, 'h-1 w-[2px]')} />
      <View className={cn(ink, 'h-2 w-[3px]')} />
      <View className={cn(ink, 'h-[2px] w-1.5')} />
      <View className={cn(ink, 'h-2 w-[3px]')} />
      <View className={cn(ink, 'h-1 w-[2px]')} />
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
 * green bar across its foot.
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
   */
  const workouts = useMemo(() => {
    const out: Record<string, Set<string>> = {}
    for (const [date, ids] of Object.entries(saved.data ?? {})) out[date] = new Set(ids)
    for (const document of outbox) {
      if (document.log_date < month || document.log_date > to) continue
      const ids = out[document.log_date] ?? new Set<string>()
      ids.add(document.id)
      out[document.log_date] = ids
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
   * The month in one line: the days with something logged, and the workouts.
   * Only once both halves have answered, for the reason `ready` exists: a count
   * that ticks up a beat after it is drawn reads as the month changing.
   */
  // Days with anything on them, verdict or not: a day logged before the
  // account had a budget draws no outline and still counts toward the streak.
  const logged = Object.values(marks ?? {}).filter((day) => day.entryCount > 0).length
  // Every workout rather than every trained day: two on one day are two.
  const trainedCount = Object.values(workouts).reduce((sum, ids) => sum + ids.size, 0)
  const summary =
    ready && saved.isSuccess
      ? `${t('logging:calendar.logged', { count: logged })} · ${t('logging:calendar.workouts', { count: trainedCount })}`
      : null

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
                  // Said, not only drawn: the bar is a picture, and the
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

      {/* The month in a line, then the key, together on one card: the card is
          the grid's caption. The line holds its height while the counts load,
          so the key under it does not jump. */}
      <Card flush contentClassName="gap-2.5 px-4 py-3.5">
        <Text variant="label" numberOfLines={2} accessibilityLiveRegion="polite">
          {summary ?? ' '}
        </Text>

        {/* Each swatch IS a cell in miniature: a square filled as the grid
            fills it, and the workout bar exactly as the foot of a cell draws
            it. A legend that speaks a different language from the thing it
            explains has to be translated before it can be read. */}
        <View className="flex-row flex-wrap items-center gap-x-4 gap-y-2">
          {(['under', 'over', 'missed'] as const).map((kind) => (
            <View key={kind} className="max-w-full flex-row items-center gap-1.5">
              {/* The missed one dotted rather than dashed: a dash the length of
                  a cell's drew a small square as a broken ring. */}
              <View
                className={cn(
                  'h-4 w-4 rounded-[5px] border-[1.5px]',
                  kind === 'under' && 'border-pandan-soft-line bg-pandan-soft',
                  kind === 'over' && 'border-kaya-soft-line bg-kaya-soft',
                  kind === 'missed' && 'border-line-strong border-dotted',
                )}
              />
              <Text variant="micro" className="shrink">
                {t(`logging:calendar.legend.${kind}`)}
              </Text>
            </View>
          ))}
          <View className="max-w-full flex-row items-center gap-1.5">
            <WorkoutBar className="w-7" />
            <Text variant="micro" className="shrink">
              {t('logging:calendar.legend.workout')}
            </Text>
          </View>
        </View>
      </Card>
    </View>
  )
}
