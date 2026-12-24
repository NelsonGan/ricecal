import { format } from 'date-fns/format'
import { getDay } from 'date-fns/getDay'
import { parseISO } from 'date-fns/parseISO'
import { memo } from 'react'
import { StyleSheet, View } from 'react-native'

import { datePattern } from '@/lib/dates'
import { Text } from '@/ui'

import { monthWeeks, weekdayColumns } from '../month'
import { type CalendarPaper, faded, PAGE_HEIGHT } from './calendarPaper'
import { DayButton } from './DayButton'
import { DaySticker, isStuck, WorkoutBadge } from './DaySticker'
import type { CalendarDay } from './days'
import { DashedRing, PaperPattern } from './Ink'
import { KudaPage } from './KudaPage'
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
const BAND_HEIGHT = TOP + TITLE_HEIGHT + 2
const MAX_STICKER = 48
const DATE_SIZE = 30

export type CalendarPageProps = {
  /** First day of the month, `yyyy-MM-dd`. */
  month: string
  days: Record<string, CalendarDay>
  width: number
  selected?: string
  paper: CalendarPaper
  links: PageLinks
  /** Null on a preview, whose days are only looked at. */
  onSelect: ((date: string) => void) | null
}

/** "December" and " 2026" apart, in the order the language writes them. */
export function titleParts(title: string): { text: string; isYear: boolean }[] {
  return title
    .split(/(\d{4}[年년]?)/)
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
  const ink = day.isToday ? paper.onAccent : getDay(at) === 0 ? paper.sunday : paper.ink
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
            size={Math.min(MAX_STICKER, height - 14, width - 8)}
            centerY={top + height / 2}
            order={order}
            paper={paper}
          />
          <View style={[styles.tag, { backgroundColor: day.isToday ? paper.accent : paper.page }]}>
            <Text
              className="font-body-black text-[10px] leading-[13px]"
              maxFontSizeMultiplier={1.2}
              style={{ color: ink }}
            >
              {at.getDate()}
            </Text>
          </View>
          {day.trained ? <WorkoutBadge place="left" /> : null}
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
            style={[{ color: missed ? paper.soft : ink }, printed(paper)]}
          >
            {at.getDate()}
          </Text>
          {day.trained ? <WorkoutBadge place="left" /> : null}
        </View>
      )}
    </DayButton>
  )
})

/** The design's own typeface, bold: a system face has no weight in its name on Android. */
function printed(paper: CalendarPaper) {
  return paper.font ? ({ fontFamily: paper.font, fontWeight: '700' } as const) : null
}

function GridPage({ month, days, width, selected, paper, links, onSelect }: CalendarPageProps) {
  const weeks = monthWeeks(month)
  const cellWidth = (width - SIDE * 2) / 7
  const weekHeight = GRID_HEIGHT / weeks.length
  const title = titleParts(format(parseISO(month), datePattern('monthYear')))
  const titleInk = paper.band?.ink ?? paper.ink
  const titleSoft = paper.band?.soft ?? paper.soft

  return (
    <View style={styles.page}>
      {paper.band ? <View style={[styles.band, { backgroundColor: paper.band.color }]} /> : null}
      {paper.pattern ? (
        <PaperPattern
          pattern={paper.pattern}
          width={width}
          height={paper.pattern.kind === 'tiles' ? BAND_HEIGHT : PAGE_HEIGHT}
        />
      ) : null}
      {paper.rule ? <View style={[styles.rule, { backgroundColor: paper.rule }]} /> : null}

      <View style={styles.titleRow}>
        <Text
          variant="subtitle"
          className="flex-1"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          maxFontSizeMultiplier={1.2}
          accessibilityRole="header"
        >
          {title.map(({ text, isYear }) => (
            <Text
              key={text}
              variant="subtitle"
              maxFontSizeMultiplier={1.2}
              style={[{ color: isYear ? titleSoft : titleInk }, printed(paper)]}
            >
              {text}
            </Text>
          ))}
        </Text>
        <PageControls
          links={links}
          color={titleSoft}
          today={
            paper.band
              ? { ink: paper.band.color, background: paper.band.ink }
              : { ink: paper.accent, background: faded(paper.accent, 0.14) }
          }
        />
      </View>

      <View style={styles.weekdays}>
        {weekdayColumns((date) => format(date, 'EEEEE')).map((column) => (
          <Text
            key={column.key}
            variant="micro"
            className="text-center"
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            style={{ width: cellWidth, color: paper.soft }}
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
}

/** One month of the calendar: the biggest thing eaten each day, stuck on its date. */
export const CalendarPage = memo(function CalendarPage(props: CalendarPageProps) {
  const Page = props.paper.design === 'kuda' ? KudaPage : GridPage
  return <Page {...props} />
})

const styles = StyleSheet.create({
  page: { height: PAGE_HEIGHT, paddingTop: TOP, paddingHorizontal: SIDE },
  band: { position: 'absolute', top: 0, left: 0, right: 0, height: BAND_HEIGHT },
  rule: { position: 'absolute', top: HEADER_HEIGHT - 1, left: 0, right: 0, height: 1.4 },
  titleRow: {
    height: TITLE_HEIGHT,
    paddingLeft: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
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
    minWidth: 16,
    paddingHorizontal: 2.5,
    borderRadius: 7,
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
