import { memo, type ReactNode, useContext } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useDerivedValue } from 'react-native-reanimated'

import { storedImageSource, useMealPhotoUrl } from '@/data'
import { useThemeColors } from '@/theme/useTheme'
import { Icon, Skeleton } from '@/ui'

import { MealPhoto } from '../../shared/MealPhoto'
import type { CalendarPaper } from './calendarPaper'
import type { CalendarDay } from './days'
import { type PageMotion, PageMotionContext } from './pageTurn'

/**
 * What a sticker shows when its day was logged but nothing knows what the meal
 * looked like: a quick-add, a barcode with no drawing, a swept photograph. The
 * diary rows' own stand-in: a plate says "this day had food on it and we have
 * no picture of it", where a grey square says something is missing.
 */
const PLACEHOLDER_ICON = { set: 'food', name: 'empty-plate' } as const

const RING = 2.5
const ART_SCALE = 0.84
const CORNER = 0.3
const MAX_TILT_DEG = 6
/** A sticker pops up while the sheet travels this far past it. */
const POP_TRAVEL = 74
const POP_FROM = 0.3
/** The share of the arrival one sticker's pop takes; the rest staggers them. */
const ARRIVAL_POP = 0.42

/** A lean of its own for each day, the same every time its page is opened. */
export function stickerTilt(date: string): number {
  let hash = 7
  for (let i = 0; i < date.length; i += 1) hash = (hash * 31 + date.charCodeAt(i)) % 9973
  const lean = (hash % (MAX_TILT_DEG * 2 + 1)) - MAX_TILT_DEG
  return lean === 0 ? 2 : lean
}

/** Whether a day has a sticker: its plate and its verdict are two reads, and either will do. */
export function isStuck({ plate, mark }: CalendarDay): boolean {
  return Boolean(plate) || mark === 'under' || mark === 'over'
}

function popped(amount: number): number {
  'worklet'
  const t = Math.min(1, Math.max(0, amount)) - 1
  // Ease out past full size and back.
  return POP_FROM + (1 - POP_FROM) * (1 + 2.6 * t * t * t + 1.6 * t * t)
}

function Popping({
  motion,
  centerY,
  order,
  tilt,
  children,
}: {
  motion: PageMotion
  centerY: number
  order: number
  tilt: string
  children: ReactNode
}) {
  const { arrival, uncovered } = motion
  // Kept apart from the style: a number that stays the same stops here, while
  // a style is written to the view every time it is worked out.
  const pop = useDerivedValue(() =>
    popped(
      arrival.value < 1
        ? (arrival.value - order * (1 - ARRIVAL_POP)) / ARRIVAL_POP
        : (centerY - uncovered.value) / POP_TRAVEL,
    ),
  )
  const style = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }, { rotate: tilt }] }))
  return <Animated.View style={style}>{children}</Animated.View>
}

/**
 * The biggest thing eaten on a day, stuck on it. THE VERDICT IS THE STICKER'S
 * RIM: pandan under goal, kaya over, and plain while there is none.
 *
 * It pops up as a turning page uncovers it, and once when the calendar opens.
 * On a calendar that does not turn (a preview) it just sits there.
 */
export const DaySticker = memo(function DaySticker({
  day,
  size,
  centerY,
  order,
  paper,
}: {
  day: CalendarDay
  size: number
  /** Its middle, from the top of the page. */
  centerY: number
  /** Its place among the month's days, 0 to 1. */
  order: number
  paper: CalendarPaper
}) {
  const colors = useThemeColors()
  const motion = useContext(PageMotionContext)
  const { plate, mark } = day
  const { data: photoUrl, isLoading } = useMealPhotoUrl(plate?.photoPath)
  const photo = storedImageSource(plate?.photoPath, photoUrl)

  const rim = mark === 'under' ? colors.pandan : mark === 'over' ? colors.kaya : paper.edge
  const inside = size - RING * 2
  const tilt = `${stickerTilt(day.date)}deg`
  const sticker = (
    <View
      style={[
        styles.sticker,
        paper.isDark ? styles.shadowDark : styles.shadow,
        {
          width: size,
          height: size,
          borderRadius: size * CORNER,
          borderColor: rim,
          backgroundColor: paper.tile,
        },
      ]}
    >
      {photo ? (
        <View style={[styles.photo, { borderRadius: size * CORNER - RING }]}>
          <MealPhoto source={photo} />
        </View>
      ) : isLoading && plate?.photoPath ? (
        <Skeleton width={inside} height={inside} rounded={false} className="rounded-[9px]" />
      ) : plate ? (
        <Icon {...(plate.icon ?? PLACEHOLDER_ICON)} size={Math.round(inside * ART_SCALE)} />
      ) : null}
    </View>
  )

  if (!motion) return <View style={{ transform: [{ rotate: tilt }] }}>{sticker}</View>
  return (
    <Popping motion={motion} centerY={centerY} order={order} tilt={tilt}>
      {sticker}
    </Popping>
  )
})

/**
 * A day with a workout: the app's dumbbell on a disc ringed in pandan, the same
 * drawing as the workout streak over the calendar and the key's last column.
 */
export function WorkoutBadge({ place }: { place: 'left' | 'right' | 'alone' }) {
  const colors = useThemeColors()
  return (
    <View
      pointerEvents="none"
      style={[
        styles.badge,
        styles[place],
        { borderColor: colors.pandan, backgroundColor: colors.surface },
      ]}
    >
      <Icon set="body" name="dumbbell" size={12} />
    </View>
  )
}

const styles = StyleSheet.create({
  sticker: { alignItems: 'center', justifyContent: 'center', borderWidth: RING },
  photo: { width: '100%', height: '100%', overflow: 'hidden' },
  shadow: { boxShadow: '0 1px 4px rgba(50, 40, 28, 0.22)' },
  shadowDark: { boxShadow: '0 1px 4px rgba(0, 0, 0, 0.45)' },
  badge: {
    position: 'absolute',
    width: 17,
    height: 17,
    borderRadius: 8.5,
    borderWidth: 1.3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  left: { left: -5, bottom: -5 },
  right: { right: -2, top: -4 },
  alone: { right: 2, bottom: 2 },
})
