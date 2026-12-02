import type { ReactNode } from 'react'
import { View } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'

import { motion } from '@/theme/tokens'
import { cn } from './cn'
import { Tappable } from './Tappable'

/**
 * The lift of a flat floating button: a soft, blurred shadow rather than a
 * slab. Tinted green-black rather than black, so it reads as the button's own
 * shade on the canvas rather than a grey smudge.
 */
export const SOFT_SHADOW = {
  shadowColor: '#0B2A1A',
  shadowOpacity: 0.2,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 5 },
  elevation: 6,
} as const

export type RoundButtonProps = {
  /** Edge length in points. */
  size: number
  onPress: () => void
  accessibilityLabel: string
  /** The fill, and a border where one is wanted (`bg-pandan`, `bg-surface`). */
  className?: string
  children?: ReactNode
}

/**
 * A flat circle that floats on a soft shadow and shrinks a little under the
 * finger: the add button and the choices it opens.
 *
 * Not `Squish`. A slab under a floating circle drew it as a thick 3D puck, and
 * beside the round choices fanned out around it the set looked heavy; the
 * floating controls are the one place the app's raised look gives way to a
 * flat one, because they sit over the page rather than on it.
 */
export function RoundButton({
  size,
  onPress,
  accessibilityLabel,
  className,
  children,
}: RoundButtonProps) {
  const scale = useSharedValue(1)
  const pressed = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))

  return (
    <Animated.View
      // The fill on the shadowed view itself: iOS draws a shadow from what the
      // view paints, and a transparent wrapper round a filled child made it
      // compute one per frame from the child's pixels.
      className={cn('rounded-full', className)}
      style={[SOFT_SHADOW, { width: size, height: size }, pressed]}
    >
      <Tappable
        onPress={onPress}
        onPressIn={() => {
          scale.value = withTiming(0.92, { duration: motion.pressIn })
        }}
        onPressOut={() => {
          scale.value = withSpring(1, { damping: 12, stiffness: 260 })
        }}
        className="flex-1 items-center justify-center rounded-full"
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
      >
        {children}
      </Tappable>
    </Animated.View>
  )
}

/**
 * A plus, or a cross, in thin rounded strokes: the floating button's mark.
 *
 * Drawn rather than the icon set's plus, which is a chunky illustrated cross
 * made for the raised buttons and looked blunt on a flat circle. The cross is
 * the plus turned a quarter, so the open and closed buttons are one shape.
 */
export function LineMark({
  kind,
  color,
  size = 22,
}: {
  kind: 'plus' | 'close'
  color: string
  size?: number
}) {
  const stroke = { position: 'absolute', width: size, height: 2.5, borderRadius: 2 } as const
  return (
    <View
      style={{
        width: size,
        height: size,
        transform: [{ rotate: kind === 'close' ? '45deg' : '0deg' }],
      }}
      className="items-center justify-center"
    >
      <View style={[stroke, { backgroundColor: color }]} />
      <View style={[stroke, { backgroundColor: color, transform: [{ rotate: '90deg' }] }]} />
    </View>
  )
}
