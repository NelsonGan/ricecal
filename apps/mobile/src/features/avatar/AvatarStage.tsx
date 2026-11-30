import { View } from 'react-native'

import { cn, Tappable } from '@/ui'
import { AvatarFigure } from './AvatarFigure'
import type { AvatarMood } from './mood'
import { CANVAS } from './rig'
import { headroom } from './stack'
import type { Outfit } from './wardrobe'

/** Room above the figure and below its soles, so a tall hat stays inside the stage. */
const PAD_TOP = 18
const PAD_BOTTOM = 16

/**
 * The whole avatar standing on a soft floor in a pale pandan stage: a social
 * profile's header, and the chat's Avatar share. The figure is sized to the
 * stage's height, and a tall hat makes it a little smaller rather than poke
 * out of the top.
 */
export function AvatarStage({
  outfit,
  height,
  mood = 'onTrack',
  animated = true,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  className,
}: {
  outfit: Outfit
  height: number
  mood?: AvatarMood
  /** Off while the screen is out of sight, so the idle loop stops redrawing. */
  animated?: boolean
  onPress?: () => void
  accessibilityLabel: string
  accessibilityHint?: string
  className?: string
}) {
  const figureHeight = height - PAD_TOP - PAD_BOTTOM
  const width = (figureHeight * CANVAS.width) / (CANVAS.height + headroom(outfit))
  const box = cn(
    'items-center justify-end overflow-hidden rounded-[28px] bg-pandan-soft',
    className,
  )
  const style = { height, paddingBottom: PAD_BOTTOM }
  const stage = (
    <>
      {/* The floor the figure stands on. */}
      <View
        className="absolute rounded-full bg-pandan-soft-line"
        style={{ width: width * 0.8, height: figureHeight * 0.07, bottom: PAD_BOTTOM - 4 }}
      />
      <AvatarFigure outfit={outfit} state={{ mood }} width={width} animated={animated} />
    </>
  )
  // A picture when it does nothing: a disabled button is read out as dimmed.
  if (!onPress) {
    return (
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel}
        className={box}
        style={style}
      >
        {stage}
      </View>
    )
  }
  return (
    <Tappable
      onPress={onPress}
      haptics={false}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      className={box}
      style={style}
    >
      {stage}
    </Tappable>
  )
}
