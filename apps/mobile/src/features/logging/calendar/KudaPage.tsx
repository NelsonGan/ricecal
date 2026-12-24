import { addDays } from 'date-fns/addDays'
import { format } from 'date-fns/format'
import { getISOWeek } from 'date-fns/getISOWeek'
import { parseISO } from 'date-fns/parseISO'
import { memo } from 'react'
import { StyleSheet, View } from 'react-native'

import { datePattern } from '@/lib/dates'
import { Text } from '@/ui'

import { monthWeeks } from '../month'
import type { CalendarPageProps } from './CalendarPage'
import { type CalendarPaper, PAGE_HEIGHT } from './calendarPaper'
import { DayButton } from './DayButton'
import { DaySticker, isStuck, WorkoutBadge } from './DaySticker'
import type { CalendarDay } from './days'
import { Ink } from './Ink'
import {
  type LunarDate,
  lunarDateOf,
  lunarDayName,
  lunarMonthName,
  lunarYearName,
} from './lunarDate'
import { PageControls } from './PageControls'

/**
 * The Kalendar Kuda (跑马日历), the wall calendar of Malaysian homes, coffee
 * shops and garages: weekdays down the side in four languages, a week to a
 * column, fat navy numbers, Sundays in red on pink and the lunar date beside
 * each day. The printed one puts a racehorse on a race day and moves the number
 * to the corner; here the day's plate takes the horse's place.
 *
 * Its words are part of the picture, the same whatever language the app is in,
 * and so is its Sunday start.
 */

const SIDE = 7
/** Clears the strip it hangs from. */
const TOP = 11
const HEAD_HEIGHT = 27
const HEAD_GAP = 4
const TAB_WIDTH = 55
const TAB_GAP = 3
const WEEK_BAR_HEIGHT = 11
const FOOT = 7
const STICKER_SIZE = 38
const NUMBER_SIZE = 25
/** A two digit number's width, as a share of its cell. */
const NUMBER_SHARE = 0.5
/** A narrow cell (six weeks across) still leaves the number its corner. */
const STICKER_SHARE = 0.68

const RAINBOW = 'linear-gradient(90deg, #D7263D, #8E2A8B, #2A3FA0, #1C8C6C, #E9A21B, #D7263D)'
const PLATE = 'linear-gradient(180deg, #FFF6A3, #FFE22E)'
const WEEK_BAR = 'linear-gradient(90deg, #F6EE6E, #A9D65B)'
const LINE = '#8E9DD6'
const PINK = '#FBD3E0'
const LUNAR = '#CE2F6E'
const LUNAR_MARK = '#FFE94A'
const EMPTY = 'rgba(142, 157, 214, 0.13)'

/** Sunday first, as every printed one is. */
const WEEKDAYS = [
  {
    chinese: '星期日',
    english: 'Sun.',
    tamil: 'ஞாயிறு',
    malay: 'AHAD',
    from: '#FDD9E5',
    to: '#F59DBB',
  },
  {
    chinese: '星期一',
    english: 'Mon.',
    tamil: 'திங்கள்',
    malay: 'ISNIN',
    from: '#FBF0B8',
    to: '#EFCB5C',
  },
  {
    chinese: '星期二',
    english: 'Tue.',
    tamil: 'செவ்வாய்',
    malay: 'SELASA',
    from: '#FFFDC9',
    to: '#F4EA62',
  },
  {
    chinese: '星期三',
    english: 'Wed.',
    tamil: 'புதன்',
    malay: 'RABU',
    from: '#CDD7F6',
    to: '#8FA3E2',
  },
  {
    chinese: '星期四',
    english: 'Thu.',
    tamil: 'வியாழன்',
    malay: 'KHAMIS',
    from: '#FCE0BB',
    to: '#F2B066',
  },
  {
    chinese: '星期五',
    english: 'Fri.',
    tamil: 'வெள்ளி',
    malay: 'JUMAAT',
    from: '#C4EAFB',
    to: '#69BFEA',
  },
  {
    chinese: '星期六',
    english: 'Sat.',
    tamil: 'சனி',
    malay: 'SABTU',
    from: '#C9EFDB',
    to: '#76CBA2',
  },
] as const

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

/** Print a screen reader skips: each day already says its own weekday and date. */
const DECORATION = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const

/** Set one character to a line, as the lunar date is printed. */
function LunarText({ lunar }: { lunar: LunarDate }) {
  // The new moon names its month, and both it and the full moon are marked.
  const text = lunar.day === 1 ? lunarMonthName(lunar) : lunarDayName(lunar.day)
  const isMarked = lunar.day === 1 || lunar.day === 15
  return (
    <View style={[styles.lunar, isMarked && styles.lunarMark]}>
      {[...text].map((char, index) => (
        <Text
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed text, never reordered
          key={index}
          allowFontScaling={false}
          style={[styles.lunarChar, text.length > 2 && styles.lunarCharSmall]}
        >
          {char}
        </Text>
      ))}
    </View>
  )
}

/** Today, ringed the way everyone does it: by hand, in red pen. */
function PenRing({ width, height, color }: { width: number; height: number; color: string }) {
  return (
    <Ink
      path="M9 27 C2 14 15 4 33 3.5 C51 3 58 12 55 22 C52 34 36 37.5 24 36 C12 34.5 6 27 9 17 C11 10 19 6 28 5"
      box={{ width: 60, height: 40 }}
      width={width}
      height={height}
      color={color}
      stroke={2}
    />
  )
}

/**
 * The ISO week printed under a column, from any day in it and its place there.
 * Its Monday's, because a column that starts on Sunday spans two ISO weeks.
 */
export function weekNumber(date: string, place: number): number {
  return getISOWeek(addDays(parseISO(date), 1 - place))
}

/** Drawn again only when something about its own day changes. */
const KudaDay = memo(function KudaDay({
  day,
  width,
  height,
  top,
  order,
  isSunday,
  selected,
  paper,
  onSelect,
}: {
  day: CalendarDay
  width: number
  height: number
  top: number
  order: number
  isSunday: boolean
  selected: boolean
  paper: CalendarPaper
  onSelect: CalendarPageProps['onSelect']
}) {
  const lunar = lunarDateOf(day.date)
  const ink = { color: isSunday ? paper.sunday : paper.ink, fontFamily: paper.font }
  const number = parseISO(day.date).getDate()
  return (
    <DayButton
      day={day}
      selected={selected}
      style={{
        width,
        height,
        backgroundColor: selected ? '#FFF3A8' : isSunday ? PINK : undefined,
      }}
      onSelect={onSelect}
    >
      {lunar ? <LunarText lunar={lunar} /> : null}
      {isStuck(day) ? (
        <>
          <View style={styles.stuck}>
            <DaySticker
              day={day}
              size={Math.min(STICKER_SIZE, height - 7, width * STICKER_SHARE)}
              centerY={top + height / 2}
              order={order}
              paper={paper}
            />
            {day.trained ? <WorkoutBadge place="right" /> : null}
          </View>
          <View style={[styles.corner, { backgroundColor: isSunday ? PINK : paper.page }]}>
            <Text style={[styles.cornerNumber, ink]} allowFontScaling={false}>
              {number}
            </Text>
          </View>
        </>
      ) : (
        <>
          <Text
            allowFontScaling={false}
            style={[
              styles.number,
              ink,
              { fontSize: Math.min(NUMBER_SIZE, width * NUMBER_SHARE) },
              // A day nothing was logged on is crossed off; one to come is just printed.
              day.mark === 'missed' && styles.missed,
            ]}
          >
            {number}
          </Text>
          {day.trained ? <WorkoutBadge place="alone" /> : null}
        </>
      )}
      {day.isToday ? <PenRing width={width} height={height} color={paper.accent} /> : null}
    </DayButton>
  )
})

export function KudaPage({
  month,
  days,
  width,
  selected,
  paper,
  links,
  onSelect,
}: CalendarPageProps) {
  const first = parseISO(month)
  const weeks = monthWeeks(month, 0)
  const lunar = lunarDateOf(month)
  const gridTop = TOP + HEAD_HEIGHT + HEAD_GAP
  const rowHeight = (PAGE_HEIGHT - gridTop - WEEK_BAR_HEIGHT - FOOT) / 7
  const cellWidth = (width - SIDE * 2 - TAB_WIDTH - TAB_GAP) / weeks.length

  return (
    <View style={styles.page}>
      <View style={[styles.head, { experimental_backgroundImage: RAINBOW }]}>
        <Text numberOfLines={1} allowFontScaling={false} style={styles.headLunar} {...DECORATION}>
          {lunar ? `${lunarYearName(lunar.year)}${lunarMonthName(lunar)}` : ''}
        </Text>
        <View style={[styles.plate, { experimental_backgroundImage: PLATE }]}>
          <Text
            numberOfLines={1}
            allowFontScaling={false}
            style={[styles.plateText, { fontFamily: paper.font }]}
            accessibilityRole="header"
            accessibilityLabel={format(first, datePattern('monthYear'))}
          >
            {`${first.getMonth() + 1}  ${MONTHS[first.getMonth()]}  ${first.getFullYear()}`}
          </Text>
        </View>
        <View style={styles.headControls}>
          <PageControls
            links={links}
            color="#FFFFFF"
            today={{ ink: paper.ink, background: '#FFF6A3' }}
            size={25}
          />
        </View>
      </View>

      <View style={styles.body}>
        <View style={styles.tabs} {...DECORATION}>
          {WEEKDAYS.map(({ chinese, english, tamil, malay, from, to }, weekday) => {
            const ink = { color: weekday === 0 ? paper.sunday : paper.ink }
            return (
              <View
                key={english}
                style={[
                  styles.tab,
                  {
                    height: rowHeight - 1.5,
                    experimental_backgroundImage: `linear-gradient(180deg, ${from}, ${to})`,
                  },
                ]}
              >
                <Text allowFontScaling={false} style={[styles.tabChinese, ink]}>
                  {chinese}
                </Text>
                <Text allowFontScaling={false} style={[styles.tabEnglish, ink]}>
                  {english}
                </Text>
                <View style={styles.tabFoot}>
                  <Text
                    allowFontScaling={false}
                    numberOfLines={1}
                    style={[styles.tabSmall, styles.tabTamil]}
                  >
                    {tamil}
                  </Text>
                  <Text allowFontScaling={false} numberOfLines={1} style={[styles.tabSmall, ink]}>
                    {malay}
                  </Text>
                </View>
              </View>
            )
          })}
        </View>
        <View style={styles.weeks}>
          {weeks.map((week, column) => {
            const any = week.find(Boolean) as string
            return (
              <View key={any}>
                {week.map((date, weekday) => {
                  const day = date ? days[date] : undefined
                  return day ? (
                    <KudaDay
                      key={day.date}
                      day={day}
                      width={cellWidth}
                      height={rowHeight}
                      top={gridTop + weekday * rowHeight}
                      order={(column * 7 + weekday) / (weeks.length * 7)}
                      isSunday={weekday === 0}
                      selected={day.date === selected}
                      paper={paper}
                      onSelect={onSelect}
                    />
                  ) : (
                    <View
                      // biome-ignore lint/suspicious/noArrayIndexKey: a blank is only its place in the week
                      key={`blank-${weekday}`}
                      style={[styles.empty, { width: cellWidth, height: rowHeight }]}
                    />
                  )
                })}
                <View
                  style={[
                    styles.weekBar,
                    { width: cellWidth, experimental_backgroundImage: WEEK_BAR },
                  ]}
                  {...DECORATION}
                >
                  <Text numberOfLines={1} allowFontScaling={false} style={styles.weekBarText}>
                    {`WEEK ${weekNumber(any, week.indexOf(any))}`}
                  </Text>
                </View>
              </View>
            )
          })}
          <RuledLines
            columns={weeks.length}
            width={cellWidth * weeks.length}
            height={rowHeight * 7}
          />
        </View>
      </View>
    </View>
  )
}

/** The blue rules of the grid, over the cells so neighbours share one line. */
function RuledLines({
  columns,
  width,
  height,
}: {
  columns: number
  width: number
  height: number
}) {
  const line = (key: string, style: object) => <View key={key} style={[styles.line, style]} />
  return (
    <View style={[styles.rules, { width, height }]} pointerEvents="none">
      {Array.from({ length: 8 }, (_, row) =>
        line(`row-${row}`, { top: (row * height) / 7 - 0.5, left: 0, width, height: 1 }),
      )}
      {Array.from({ length: columns + 1 }, (_, column) =>
        line(`column-${column}`, {
          left: (column * width) / columns - 0.5,
          top: 0,
          height,
          width: 1,
        }),
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  page: {
    height: PAGE_HEIGHT,
    paddingTop: TOP,
    paddingHorizontal: SIDE,
  },
  head: {
    height: HEAD_HEIGHT,
    marginBottom: HEAD_GAP,
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headLunar: {
    position: 'absolute',
    left: 9,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    color: '#FFE97A',
  },
  plate: {
    height: HEAD_HEIGHT - 3,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plateText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    color: '#1D256B',
  },
  headControls: {
    position: 'absolute',
    right: 3,
  },
  body: {
    flexDirection: 'row',
    gap: TAB_GAP,
  },
  tabs: {
    width: TAB_WIDTH,
    gap: 1.5,
  },
  tab: {
    borderRadius: 5,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabChinese: {
    fontSize: 8,
    lineHeight: 10,
    fontWeight: '700',
  },
  tabEnglish: {
    fontSize: 13,
    lineHeight: 14,
    fontWeight: '900',
    fontStyle: 'italic',
  },
  tabFoot: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  tabSmall: {
    fontSize: 5,
    lineHeight: 8,
    letterSpacing: -0.1,
    fontWeight: '700',
  },
  tabTamil: {
    color: LUNAR,
  },
  weeks: {
    flexDirection: 'row',
  },
  line: {
    position: 'absolute',
    backgroundColor: LINE,
  },
  rules: {
    position: 'absolute',
    top: 0,
    left: 0,
    overflow: 'visible',
  },
  empty: {
    backgroundColor: EMPTY,
  },
  number: {
    marginLeft: 8,
    lineHeight: 30,
    fontWeight: '900',
  },
  stuck: {
    marginLeft: 13,
    marginBottom: 2,
  },
  corner: {
    position: 'absolute',
    left: 1.5,
    bottom: 1.5,
    paddingRight: 2,
    borderTopRightRadius: 5,
    flexDirection: 'row',
    alignItems: 'center',
  },
  cornerNumber: {
    fontSize: 13,
    lineHeight: 15,
    fontWeight: '900',
  },
  lunar: {
    position: 'absolute',
    left: 1.5,
    top: 2,
    width: 9,
    borderRadius: 1.5,
    alignItems: 'center',
  },
  lunarMark: {
    backgroundColor: LUNAR_MARK,
  },
  lunarChar: {
    fontSize: 7.2,
    lineHeight: 8.6,
    fontWeight: '600',
    color: LUNAR,
  },
  lunarCharSmall: {
    fontSize: 6,
    lineHeight: 7,
  },
  weekBar: {
    height: WEEK_BAR_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekBarText: {
    fontSize: 6.5,
    lineHeight: 9,
    fontWeight: '800',
    color: '#2F5E1E',
  },
  missed: {
    opacity: 0.45,
    textDecorationLine: 'line-through',
  },
})
