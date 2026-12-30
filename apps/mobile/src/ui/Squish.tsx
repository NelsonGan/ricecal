import { type ReactNode, useCallback } from 'react'
import { type PressableProps, View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'

import { motion, radius as radiusScale } from '@/theme/tokens'
import { cn } from './cn'
import { Tappable } from './Tappable'

export type SquishProps = Omit<PressableProps, 'children' | 'style'> & {
  /** The surface's corner. */
  radius?: number
  /**
   * How small the surface gets while held. Closer to 1 for something wide: the
   * same ratio moves a card's edge several times further than a button's.
   */
  pressedScale?: number
  /**
   * Layout for the whole control: `flex-1`, `w-full`, `self-start`, margins.
   * This is the box the parent measures, and it paints nothing.
   */
  containerClassName?: string
  /** The surface: background, border, padding, content layout. */
  className?: string
  /** Light impact on press-in. On by default: the whole point is squishiness. */
  haptics?: boolean
  children?: ReactNode
}

/**
 * The squishy press mechanic, factored out so every control behaves
 * identically: buttons, chips, steppers, the FAB, date cells, tiles.
 *
 * Flat at rest, and it gives a little while held. It used to stand on a solid
 * slab it sank into; under every card, button and tile at once, that edge was
 * most of what made the app look heavy.
 *
 * Two layers: the container is the box the parent measures and the one that
 * takes the touch, so the target does not shrink with the surface inside it.
 * The surface clips to its own corner, for content that bleeds to the edge.
 *
 * Both layers are always rendered, because a tree that restructures on a state
 * change loses its animation halfway through.
 */
export function Squish({
  radius = radiusScale.md,
  pressedScale = 0.96,
  containerClassName,
  className,
  haptics = true,
  disabled,
  children,
  onPress,
  onLongPress,
  onPressIn,
  onPressOut,
  ...rest
}: SquishProps) {
  const scale = useSharedValue(1)
  const squish = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))

  // A card with no handler should not swallow touches meant for the scroll view
  // behind it, so both the Pressable and the animation are opt-in.
  const interactive = !disabled && Boolean(onPress ?? onLongPress)

  // The haptic itself belongs to `Tappable`, which every pressable in the app
  // shares. What is left here is the half that is `Squish`'s own: the give.
  const handlePressIn = useCallback<NonNullable<PressableProps['onPressIn']>>(
    (event) => {
      scale.value = withTiming(pressedScale, { duration: motion.pressIn })
      onPressIn?.(event)
    },
    [pressedScale, scale, onPressIn],
  )

  const handlePressOut = useCallback<NonNullable<PressableProps['onPressOut']>>(
    (event) => {
      scale.value = withTiming(1, {
        duration: motion.pressOut,
        easing: Easing.bezier(0.2, 0.8, 0.2, 1),
      })
      onPressOut?.(event)
    },
    [scale, onPressOut],
  )

  const surface = (
    <Animated.View
      // Not `grow` for everyone: a back button in a flexible column became as
      // tall as the page. A tile stretched by its row asks for it itself.
      className={cn('overflow-hidden', className)}
      style={[{ borderRadius: radius }, interactive ? squish : null]}
    >
      {children}
    </Animated.View>
  )

  // `rest` carries accessibility props and testID but no handlers, so it is
  // forwarded in both branches. A disabled button that vanished from the
  // accessibility tree would be worse than one that is merely unresponsive:
  // VoiceOver would skip it silently instead of saying "dimmed".
  if (!interactive) {
    return (
      // Both computed props sit AFTER the spread: placed before it, `{...rest}`
      // would put the caller's un-merged accessibilityState back.
      <View
        className={containerClassName}
        {...rest}
        accessibilityState={{ disabled: Boolean(disabled), ...rest.accessibilityState }}
        // A Pressable is an accessibility element implicitly; a View is not.
        // Without this a disabled button announces as its inner Text, with no
        // role and no "dimmed". Gated on a role having been asked for —
        // otherwise it would collapse a Card's children into one unreadable node.
        accessible={rest.accessible ?? Boolean(rest.accessibilityRole)}
      >
        {surface}
      </View>
    )
  }

  return (
    <Tappable
      className={containerClassName}
      disabled={disabled}
      haptics={haptics}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      {...rest}
    >
      {surface}
    </Tappable>
  )
}
