import { memo, useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'

import type { DayPlate } from '@/data'

import { monthStart, monthWeeks } from '../month'
import { BindingPicture } from './BindingPicture'
import { CalendarPage } from './CalendarPage'
import { PAGE_HEIGHT, useCalendarPaper } from './calendarPaper'
import type { CalendarDay } from './days'
import type { CalendarDesign } from './designs'
import { PadEdges, pageStyleOf } from './Pad'
import type { PageLinks } from './PageControls'

/** A page is laid out at this width, then scaled down whole. */
const PAGE_WIDTH = 350
/** Over the page, for what binds it, and under it, for the pad's edges. */
const HEAD_ROOM = 26
const FOOT_ROOM = 12
const SIDE_ROOM = 8
const BINDING_FRAME = {
  pageWidth: PAGE_WIDTH,
  side: SIDE_ROOM,
  head: HEAD_ROOM,
  /** How far down the page any binding reaches. */
  foot: 20,
}
const PRINT_MS = 180

type Dish = NonNullable<DayPlate['icon']>
const dish = (name: string) => ({ set: 'dishes', name }) as Dish

/** What each design's preview has been eating: a menu that suits it. */
const MENUS: Record<CalendarDesign, readonly Dish[]> = {
  spiral: ['nasi-lemak', 'laksa', 'pad-thai', 'bibimbap', 'roti-canai', 'banh-mi'].map(dish),
  kuda: ['nasi-kandar', 'char-kuey-teow', 'bak-kut-teh', 'nasi-briyani', 'thosai', 'durian'].map(
    dish,
  ),
  kopitiam: ['kaya-toast', 'kopi-o', 'half-boiled-eggs', 'teh-tarik', 'wantan-mee', 'pau'].map(
    dish,
  ),
  journal: ['cendol', 'kuih-lapis', 'ondeh-ondeh', 'popiah', 'kerabu', 'bubur-cha-cha'].map(dish),
  recipe: ['rendang', 'curry-puff', 'lontong', 'gulai', 'ketupat', 'tomyam'].map(dish),
  night: ['satay-celup', 'ramly-burger', 'apam-balik', 'moo-ping', 'ais-kacang', 'murtabak'].map(
    dish,
  ),
}

const ignore = () => undefined
const LINKS: PageLinks = {
  offset: 0,
  canGoBack: true,
  canGoOn: false,
  onTurnTo: ignore,
  onReachFor: ignore,
}

/** This month as a good one: something every day but a few, most of it under goal. */
export function sampleDays(design: CalendarDesign, month: string): Record<string, CalendarDay> {
  const menu = MENUS[design]
  const out: Record<string, CalendarDay> = {}
  monthWeeks(month)
    .flat()
    .filter((date) => date !== null)
    .forEach((date, index) => {
      const ahead = index > 22
      const missed = index % 9 === 6
      out[date] = {
        date,
        plate: ahead || missed ? undefined : { date, name: '', icon: menu[index % menu.length] },
        mark: ahead ? undefined : missed ? 'missed' : index % 5 === 3 ? 'over' : 'under',
        ahead,
        isToday: index === 22,
        trained: !ahead && !missed && index % 4 === 0,
        label: '',
      }
    })
  return out
}

/** One calendar design, drawn by the real page at a glance's size. */
export const PagePreview = memo(function PagePreview({
  design,
  width,
  today,
  isPrinted,
}: {
  design: CalendarDesign
  width: number
  today: string
  /** False leaves its paper blank, which costs next to nothing to draw. */
  isPrinted: boolean
}) {
  const paper = useCalendarPaper(design)
  const month = monthStart(today)
  const days = useMemo(() => sampleDays(design, month), [design, month])
  const fullWidth = PAGE_WIDTH + SIDE_ROOM * 2
  const fullHeight = HEAD_ROOM + PAGE_HEIGHT + FOOT_ROOM
  const scale = width / fullWidth

  return (
    <View
      style={{ width, height: fullHeight * scale }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.full, { width: fullWidth, height: fullHeight, transform: [{ scale }] }]}>
        <View style={styles.pad}>
          <PadEdges paper={paper} height={PAGE_HEIGHT} />
          <View style={[pageStyleOf(paper), styles.page]}>
            {isPrinted ? (
              <Animated.View entering={FadeIn.duration(PRINT_MS)}>
                <CalendarPage
                  month={month}
                  days={days}
                  width={PAGE_WIDTH}
                  paper={paper}
                  links={LINKS}
                  onSelect={null}
                />
              </Animated.View>
            ) : null}
          </View>
        </View>
        {isPrinted ? (
          <BindingPicture
            binding={paper.binding}
            frame={BINDING_FRAME}
            shrink={scale}
            fadeMs={PRINT_MS}
          />
        ) : null}
      </View>
    </View>
  )
})

const styles = StyleSheet.create({
  full: { transformOrigin: 'top left' },
  pad: { position: 'absolute', top: HEAD_ROOM, left: SIDE_ROOM, width: PAGE_WIDTH },
  page: { width: PAGE_WIDTH, height: PAGE_HEIGHT },
})
