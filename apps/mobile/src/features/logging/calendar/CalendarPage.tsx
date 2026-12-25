import { format } from 'date-fns/format'
import { parseISO } from 'date-fns/parseISO'
import { memo } from 'react'
import { Platform, StyleSheet, View } from 'react-native'

import { datePattern } from '@/lib/dates'
import { Text } from '@/ui'

import { monthWeeks, weekdayColumns } from '../month'
import { type CalendarPaper, faded, PAGE_HEIGHT } from './calendarPaper'
import { DayButton } from './DayButton'
import { DaySticker, isStuck, WorkoutBadge } from './DaySticker'
import type { CalendarDay } from './days'
import { DashedRing, Doodle, Highlighter } from './Ink'
import { DotGrid } from './Pad'
import { PageControls, type PageLinks } from './PageControls'

const SIDE = 12
/** Clears the holes the rings go through. */
const TOP = 22
const TITLE_HEIGHT = 34
const WEEKDAY_HEIGHT = 24
const FOOT = 12
const HEADER_HEIGHT = TOP + TITLE_HEIGHT + WEEKDAY_HEIGHT
/** Shared out among the weeks: about 60 each for five, 50 for six. */
const GRID_HEIGHT = PAGE_HEIGHT - HEADER_HEIGHT - FOOT
const MAX_STICKER = 46
/** Blank days in a row it takes to leave room for a doodle. */
const DOODLE_DAYS = 2
const DOODLE_WIDTH = 96
const DATE_SIZE = 30

export type CalendarPageProps = {
  /** First day of the month, `yyyy-MM-dd`. */
  month: string
  days: Record<string, CalendarDay>
  width: number
  selected?: string
  paper: CalendarPaper
  links: PageLinks
  onSelect: (date: string) => void
}

/** "December" and " 2026" apart, in the order the language writes them. */
export function titleParts(title: string): { text: string; isYear: boolean }[] {
  return title
    .split(/(\d{4}[年년]?)/)
    .map((text) => text.trim())
    .filter(Boolean)
    .map((text) => ({ text, isYear: /^\d{4}/.test(text) }))
}

/** Drawn again only when something about its own day changes. */
const DayCell = memo(function DayCell({
  day,
  width,
  height,
  top,
  order,
  selected,
  paper,
  onSelect,
}: {
  day: CalendarDay
  width: number
  height: number
  top: number
  order: number
  selected: boolean
  paper: CalendarPaper
  onSelect: CalendarPageProps['onSelect']
}) {
  const at = parseISO(day.date)
  const ink = day.isToday ? paper.onAccent : paper.ink
  const missed = day.mark === 'missed'

  return (
    <DayButton day={day} selected={selected} style={{ width, height }} onSelect={onSelect}>
      {selected ? (
        <View
          style={[
            styles.selection,
            {
              backgroundColor: faded(paper.accent, 0.15),
              borderColor: faded(paper.accent, 0.6),
            },
          ]}
        />
      ) : null}
      {isStuck(day) ? (
        <View>
          <DaySticker
            day={day}
            size={Math.min(MAX_STICKER, height - 12, width - 4)}
            centerY={top + height / 2}
            order={order}
            paper={paper}
          />
          <View
            style={[
              styles.tag,
              day.isToday
                ? { backgroundColor: paper.accent, borderColor: paper.accent }
                : { backgroundColor: paper.tag, borderColor: paper.edge },
            ]}
          >
            <Text
              className="font-body-black text-[10px] leading-[13px]"
              maxFontSizeMultiplier={1.2}
              style={{ color: ink }}
            >
              {at.getDate()}
            </Text>
          </View>
          {day.trained ? <WorkoutBadge /> : null}
        </View>
      ) : (
        <View
          style={[
            styles.date,
            day.isToday && { backgroundColor: paper.accent },
            day.ahead && styles.ahead,
          ]}
        >
          {missed ? <DashedRing size={DATE_SIZE} color={faded(paper.soft, 0.6)} /> : null}
          <Text
            className="font-display text-[14px] leading-[20px]"
            maxFontSizeMultiplier={1.2}
            style={{ color: missed ? paper.soft : ink }}
          >
            {at.getDate()}
          </Text>
          {day.trained ? <WorkoutBadge /> : null}
        </View>
      )}
    </DayButton>
  )
})

/** One month of the calendar: the biggest thing eaten each day, stuck on its date. */
export const CalendarPage = memo(function CalendarPage({
  month,
  days,
  width,
  selected,
  paper,
  links,
  onSelect,
}: CalendarPageProps) {
  const weeks = monthWeeks(month)
  const cellWidth = (width - SIDE * 2) / 7
  const weekHeight = GRID_HEIGHT / weeks.length
  const title = format(parseISO(month), datePattern('monthYear'))
  const todayColumn = weeks
    .map((week) => week.findIndex((date) => date !== null && days[date]?.isToday))
    .find((column) => column >= 0)
  // Where the month ends short of its last week, or failing that starts late.
  const after = (weeks.at(-1) ?? []).filter((date) => !date).length
  const before = (weeks[0] ?? []).filter((date) => !date).length
  const blanks = after >= DOODLE_DAYS ? after : before
  const doodleWidth = Math.min(DOODLE_WIDTH, blanks * cellWidth - 8, weekHeight * 2 - 8)

  return (
    <View style={styles.page}>
      <DotGrid paper={paper} width={width} height={PAGE_HEIGHT} />
      {blanks >= DOODLE_DAYS ? (
        <View
          style={[
            styles.doodle,
            { width: doodleWidth, height: doodleWidth / 2 },
            after >= DOODLE_DAYS
              ? {
                  right: SIDE + (Math.min(after, 3) * cellWidth - doodleWidth) / 2,
                  bottom: FOOT + (weekHeight - doodleWidth / 2) / 2,
                }
              : {
                  left: SIDE + (Math.min(before, 3) * cellWidth - doodleWidth) / 2,
                  top: HEADER_HEIGHT + (weekHeight - doodleWidth / 2) / 2,
                },
          ]}
        >
          <Doodle month={parseISO(month).getMonth()} width={doodleWidth} color={paper.soft} />
        </View>
      ) : null}
      <View style={styles.titleRow}>
        <View style={styles.title} accessible accessibilityRole="header" accessibilityLabel={title}>
          {titleParts(title).map(({ text, isYear }) =>
            isYear ? (
              <Text
                key={text}
                className="font-display text-[15px] leading-[34px]"
                maxFontSizeMultiplier={1.2}
                style={[styles.year, { color: paper.soft }]}
              >
                {text}
              </Text>
            ) : (
              <View key={text} style={styles.month}>
                <Highlighter color={paper.marker} />
                <Text
                  className="font-display text-[25px] leading-[34px]"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.6}
                  maxFontSizeMultiplier={1.1}
                  style={{ color: paper.ink }}
                >
                  {text}
                </Text>
              </View>
            ),
          )}
        </View>
        <PageControls
          links={links}
          arrow={{ ink: paper.ink, background: paper.button }}
          today={{ ink: paper.accent, background: faded(paper.accent, 0.14) }}
        />
      </View>

      <View style={styles.weekdays}>
        {weekdayColumns((date) => format(date, 'EEEEE')).map((column, index) => (
          <Text
            key={column.key}
            variant="micro"
            className="text-center"
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            style={{
              width: cellWidth,
              color: index === todayColumn ? paper.accentInk : paper.soft,
            }}
          >
            {column.label}
          </Text>
        ))}
      </View>

      {weeks.map((week, row) => (
        <View key={week.find(Boolean)} style={styles.week}>
          {week.map((date, column) => {
            const day = date ? days[date] : undefined
            return day ? (
              <DayCell
                key={day.date}
                day={day}
                width={cellWidth}
                height={weekHeight}
                top={HEADER_HEIGHT + row * weekHeight}
                order={(row * 7 + column) / (weeks.length * 7)}
                selected={day.date === selected}
                paper={paper}
                onSelect={onSelect}
              />
            ) : (
              // biome-ignore lint/suspicious/noArrayIndexKey: a blank is only its place in the week
              <View key={`blank-${column}`} style={{ width: cellWidth, height: weekHeight }} />
            )
          })}
        </View>
      ))}
    </View>
  )
})

const styles = StyleSheet.create({
  page: { height: PAGE_HEIGHT, paddingTop: TOP, paddingHorizontal: SIDE },
  titleRow: {
    height: TITLE_HEIGHT,
    paddingLeft: 9,
    paddingRight: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  title: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7 },
  // On the month's baseline. Not `alignItems: 'baseline'`, which Android reads as
  // the top of a view holding text; and iOS sets type lower in a tall line.
  year: { top: Platform.OS === 'ios' ? -1 : 3 },
  month: { flexShrink: 1 },
  doodle: { position: 'absolute', opacity: 0.45 },
  weekdays: { height: WEEKDAY_HEIGHT, flexDirection: 'row', alignItems: 'center' },
  week: { flexDirection: 'row' },
  selection: {
    ...StyleSheet.absoluteFill,
    margin: 1,
    borderRadius: 14,
    borderWidth: 1,
  },
  tag: {
    position: 'absolute',
    right: -5,
    bottom: -5,
    minWidth: 17,
    paddingHorizontal: 2.5,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  date: {
    width: DATE_SIZE,
    height: DATE_SIZE,
    borderRadius: DATE_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ahead: { opacity: 0.45 },
})
