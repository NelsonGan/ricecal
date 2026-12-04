import { type ReactNode, useEffect, useState } from 'react'
import Reanimated, {
  Easing as ReanimatedEasing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'

/**
 * The status line and bar of a model call the client cannot watch: a scan on
 * Today, a pot being read into a recipe.
 *
 * The progress is honest theatre. The bar eases toward full without reaching it,
 * which says "working, not stuck" more strongly than a spinner, and the line
 * under it cycles through the stages every `phraseMs`. Whatever shows it is
 * replaced wholesale when the answer lands, so the bar never has to finish.
 *
 * `barStyle` animates the bar's width on the UI thread. It was an `Animated`
 * interpolation without the native driver, which cannot animate a layout
 * property, so every frame of a 45 second scan was a JS-thread tick and a
 * layout commit: work on the thread a user scrolling Today is waiting on.
 */
export function useWorkingStatus(
  phrases: readonly string[],
  { phraseMs, fillMs, from }: { phraseMs: number; fillMs: number; from: `${number}%` },
) {
  const [phrase, setPhrase] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setPhrase((current) => current + 1), phraseMs)
    return () => clearInterval(id)
  }, [phraseMs])

  const progress = useSharedValue(0)
  useEffect(() => {
    progress.value = withTiming(1, {
      duration: fillMs,
      // Quadratic out, the shape every real download bar has. Cubic spent its
      // first second covering a third of the bar and then crawled, which reads
      // as a stall.
      easing: ReanimatedEasing.out(ReanimatedEasing.quad),
    })
  }, [progress, fillMs])
  const start = Number.parseFloat(from)
  const barStyle = useAnimatedStyle(() => ({
    width: `${start + (92 - start) * progress.value}%`,
  }))

  return { label: phrases[phrase % phrases.length], barStyle }
}

/**
 * A slow pulse over a status line. A hard cut between two sentences every few
 * seconds reads as a glitch, and a slow breath through the change says "still
 * working" in the one place the eye already is. Reanimated rather than
 * `Animated`, because it repeats forever and belongs on the UI thread.
 */
export function Shimmer({ children }: { children: ReactNode }) {
  const pulse = useSharedValue(1)
  useEffect(() => {
    pulse.value = withRepeat(
      withTiming(0.45, { duration: 1100, easing: ReanimatedEasing.inOut(ReanimatedEasing.quad) }),
      -1,
      true,
    )
  }, [pulse])
  const style = useAnimatedStyle(() => ({ opacity: pulse.value }))
  return <Reanimated.View style={style}>{children}</Reanimated.View>
}
