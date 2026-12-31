import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'

import { spacing } from '@/theme/tokens'
import { useThemeColors } from '@/theme/useTheme'
import { cn, Icon, Text, usePaneWidth } from '@/ui'

import { CalendarPage } from './calendar/CalendarPage'
import { type CalendarPaper, PAGE_HEIGHT, useCalendarPaper } from './calendar/calendarPaper'
import { type MonthCounts, useMonthDays } from './calendar/days'
import { FlipCalendar, type FlipCalendarHandle } from './calendar/FlipCalendar'
import { DashedRing } from './calendar/Ink'
import type { PageLinks } from './calendar/PageControls'
import { MONTHS_BACK, monthAt, monthOffset, monthStart } from './month'

/** The key's columns, in the order the eye meets them on the grid. */
const LEGEND = ['under', 'over', 'missed', 'workout'] as const

/** The key's miniature of each sticker. */
const samples: Record<'under' | 'over', string> = {
  under: 'border-pandan bg-pandan-soft',
  over: 'border-kaya bg-kaya-soft',
}

/** On a wide pane it stays a calendar, not a poster. */
const MAX_WIDTH = 460
/** Room over the binding, which a turning page swings into. */
const HEADROOM = 120

export type MonthCalendarProps = {
  /** First day of the month on screen, `yyyy-MM-dd`. */
  month: string
  onMonthChange: (start: string) => void
  onSelect: (date: string) => void
  today: string
  /**
   * The day to mark as chosen. Only passed where the day's diary is on screen
   * beside the calendar (iPhone Duo open); alone, a tap leaves it instead.
   */
  selected?: string
  className?: string
}

/** One page of the pad, asking for its own month. */
function MonthPage({
  month,
  today,
  ...page
}: {
  month: string
  today: string
  width: number
  selected?: string
  paper: CalendarPaper
  links: PageLinks
  onSelect: (date: string) => void
}) {
  const { days } = useMonthDays(month, today)
  return <CalendarPage month={month} days={days} {...page} />
}

/**
 * A month of meals and training, at a glance: the second way of reading the
 * diary, answering "what have I been eating, and have I been training" rather
 * than "what did I eat". A month of totals is a chart, and Trends already draws
 * it. The one calendar in the app.
 *
 * It is a pad of paper: the biggest thing eaten each day is stuck on its date,
 * and the pages turn over what binds them, by the arrows or under a finger.
 * Money2Time's recurring calendar, with plates for its subscriptions.
 */
export function MonthCalendar({
  month,
  onMonthChange,
  onSelect,
  today,
  selected,
  className,
}: MonthCalendarProps) {
  const paper = useCalendarPaper()
  const width = Math.min(MAX_WIDTH, usePaneWidth() - spacing.gutter * 2)

  const pad = useRef<FlipCalendarHandle>(null)
  const offset = monthOffset(month, today)
  /** The page the pad last said it was on: only a month set from outside turns it. */
  const shown = useRef(offset)
  // As the month is drawn, not after: with reduced motion the next turn may have
  // moved `shown` on by then, and the pad would be sent back and forth for good.
  useLayoutEffect(() => {
    if (offset === shown.current) return
    shown.current = offset
    pad.current?.turnTo(offset)
  }, [offset])

  const onTurn = useCallback(
    (next: number) => {
      shown.current = next
      onMonthChange(monthAt(next, today))
    },
    [onMonthChange, today],
  )

  // The parent's callback is new on every render, and a page is redrawn when
  // what it is given changes.
  const select = useRef(onSelect)
  useEffect(() => {
    select.current = onSelect
  })
  const renderPage = useCallback(
    (page: number) => (
      <MonthPage
        month={monthAt(page, today)}
        today={today}
        width={width}
        selected={selected}
        paper={paper}
        links={{
          offset: page,
          canGoBack: page > -MONTHS_BACK,
          canGoOn: page < 0,
          onTurnTo: (to) => pad.current?.turnTo(to),
          onStep: (by) => pad.current?.step(by),
          onReachFor: (to) => pad.current?.reachFor(to),
        }}
        onSelect={(date) => select.current(date)}
      />
    ),
    [paper, selected, today, width],
  )

  return (
    <View className={cn('gap-3', className)}>
      {/* Room for the binding over the page, and under it for the pad's edges. */}
      <View className="items-center pb-[14px] pt-[18px]">
        <FlipCalendar
          // Pages are counted from today's month, so a new month is a new pad.
          key={monthStart(today)}
          ref={pad}
          paper={paper}
          width={width}
          pageHeight={PAGE_HEIGHT}
          bleed={spacing.gutter}
          headroom={HEADROOM}
          initialOffset={offset}
          minOffset={-MONTHS_BACK}
          maxOffset={0}
          renderPage={renderPage}
          onTurn={onTurn}
        />
      </View>

      <Legend month={month} today={today} />
    </View>
  )
}

/**
 * The month in counts, one for each thing a page draws: days under goal, over
 * it and not logged, and every workout. They are the key as well, each count
 * beside its mark in miniature, so the legend says something a reader wants
 * rather than only decoding the colours.
 *
 * Kept out of the add button's column (its 54pt and a gap): at rest the button
 * floats over the strip's last count, and that is the screen as first seen. A
 * flat strip in the track's grey rather than a white card, because it is a
 * caption to the calendar: a raised card beside the raised add button read as a
 * second control.
 */
function Legend({ month, today }: { month: string; today: string }) {
  const { t } = useTranslation('logging')
  const colors = useThemeColors()
  const counts: MonthCounts | null = useMonthDays(month, today).counts
  return (
    <View className="mr-[66px] min-h-[54px] flex-row items-center rounded-[20px] bg-track px-1 py-2">
      {LEGEND.map((kind) => {
        const count = counts?.[kind]
        const word = t(`calendar.legend.${kind}`, { count: count ?? 0 })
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
              ) : kind === 'missed' ? (
                <View className="h-4 w-4">
                  <DashedRing size={14} color={colors.muted} stroke={1.6} />
                </View>
              ) : (
                <View className={cn('h-4 w-4 rounded-[5px] border-[1.5px]', samples[kind])} />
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
  )
}
