import { Canvas, Path, Skia } from '@shopify/react-native-skia'
import { useEffect } from 'react'
import { View } from 'react-native'
import { Easing, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated'
import { energyText, energyUnit, toEnergy } from '@/lib/energy'

import { motion } from '@/theme/tokens'
import { useThemeColors } from '@/theme/useTheme'
import { cn } from './cn'
import { Text } from './Text'

export type CalorieRingProps = {
  /** Calories consumed so far. */
  value: number
  /** The day's target. */
  goal: number
  /** Big number in the middle. Defaults to calories remaining. */
  centerLabel?: string
  /** Small caps line under it. */
  /** The word under the figure. Always drawn, so always the caller's. */
  centerCaption: string
  size?: number
  thickness?: number
  /**
   * Pins the fill colour. Without it the ring picks pandan, kaya or hibiscus
   * from how full it is, which is right for calories and wrong for a ring
   * measuring anything else.
   */
  tone?: 'pandan' | 'kaya' | 'hibiscus' | 'water'
  /** What a screen reader says. Defaults to calories; a ring in grams says grams. */
  accessibilityLabel?: string
  className?: string
}

/**
 * The calorie ring.
 *
 * Fills clockwise from twelve o'clock, turns kaya at 90% and hibiscus past
 * 100%. Deliberately never alarm styling — going over is information, not a
 * failure, and the copy elsewhere says so.
 *
 * Drawn with Skia rather than three nested views because the arc has to sweep
 * a partial angle. The sweep is a Reanimated derived value, so the fill
 * animation runs on the UI thread without a re-render per frame.
 */
export function CalorieRing({
  value,
  goal,
  centerLabel,
  centerCaption,
  size = 196,
  thickness = 21,
  tone,
  accessibilityLabel,
  className,
}: CalorieRingProps) {
  const colors = useThemeColors()
  const fraction = goal > 0 ? value / goal : 0
  const swept = Math.min(1, Math.max(0, fraction))

  const progress = useSharedValue(0)
  useEffect(() => {
    progress.value = withTiming(swept, {
      duration: motion.fill,
      easing: Easing.bezier(0.2, 0.8, 0.2, 1),
    })
  }, [swept, progress])

  // A point clear of the canvas on every side. A canvas laid out on a fraction
  // of a pixel loses its last row, which cut the bottom of the ring flat.
  const inset = thickness / 2 + 1
  const box = { x: inset, y: inset, width: size - inset * 2, height: size - inset * 2 }

  // `PathBuilder` rather than `Path.Make()`: the mutable-path API is deprecated
  // in Skia 2.x and warns on every call. `detach()` over `build()` because the
  // builder is thrown away immediately either way.
  const track = Skia.PathBuilder.Make().addArc(box, 0, 360).detach()

  // Rebuilt per frame on the UI thread, which is what keeps the fill animation
  // off the JS thread entirely.
  const arc = useDerivedValue(() =>
    Skia.PathBuilder.Make()
      .addArc(box, -90, progress.value * 360)
      .detach(),
  )

  const fill = tone
    ? colors[tone]
    : fraction > 1
      ? colors.hibiscus
      : fraction >= 0.9
        ? colors.kaya
        : colors.pandan
  const remaining = Math.max(0, Math.round(goal - value))

  // The centre number is sized from the ring rather than fixed, so a 110pt ring
  // in a stat card and a 186pt one on the target screen both read as designed.
  const labelSize = Math.round(size * 0.22)

  return (
    <View
      className={cn('items-center justify-center', className)}
      style={{ width: size, height: size }}
    >
      <Canvas style={{ width: size, height: size }}>
        <Path path={track} style="stroke" strokeWidth={thickness} color={colors.track} />
        <Path
          path={arc}
          style="stroke"
          strokeWidth={thickness}
          // Butt at nothing, or an empty day starts with a dot of progress.
          strokeCap={swept > 0 ? 'round' : 'butt'}
          color={fill}
        />
      </Canvas>

      <View
        className="absolute items-center justify-center"
        style={{ width: size - thickness * 2 - 12 }}
        accessibilityRole="progressbar"
        accessibilityLabel={
          accessibilityLabel ??
          `${toEnergy(value)} of ${toEnergy(goal)} ${energyUnit() === 'kj' ? 'kJ' : 'kcal'}`
        }
        accessibilityValue={{ min: 0, max: Math.round(goal), now: Math.round(value) }}
      >
        <Text
          className="font-display text-heading"
          style={{ fontSize: labelSize, lineHeight: Math.round(labelSize * 1.2) }}
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.3}
          minimumFontScale={0.7}
        >
          {centerLabel ?? energyText(remaining)}
        </Text>
        {/* Held inside the ring's hole and allowed to shrink. "/2,292 KCAL" with
            the overline's tracking is wider than the hole of a 112pt ring, and
            ran out over the arc on either side. */}
        <Text
          variant="overline"
          className="text-muted"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          maxFontSizeMultiplier={1.3}
          style={{
            fontSize: Math.max(10, Math.round(size * 0.065)),
            maxWidth: size - thickness * 2 - 22,
          }}
        >
          {centerCaption}
        </Text>
      </View>
    </View>
  )
}
