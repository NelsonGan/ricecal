import { View } from 'react-native'

import { cn, Tappable } from '@/ui'
import { AvatarFigure } from './AvatarFigure'
import type { AvatarMood } from './mood'
import { CANVAS } from './rig'
import { headroom } from './stack'
import type { Outfit } from './wardrobe'

/**
 * The whole avatar standing on a soft floor: in a pale pandan stage for the
 * chat's Avatar share, or bare (`backdrop={false}`) beside a profile's name
 * and in a chat thread. The figure is sized to the height given, and a tall
 * hat makes it a little smaller rather than poke out of the top.
 */
export function AvatarStage({
  outfit,
  height,
  mood = 'onTrack',
  backdrop = true,
  eating = false,
  onEaten,
  phase,
  animated = true,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  className,
}: {
  outfit: Outfit
  height: number
  mood?: AvatarMood
  /** The pale pandan stage behind the figure. Without it, only the floor's shadow. */
  backdrop?: boolean
  /** Plays a spoonful of rice, as on Today when a meal lands. */
  eating?: boolean
  /** Given, the figure keeps eating ready to play, and this runs when a bite ends. */
  onEaten?: () => void
  /** 0 to 1: where its idle loop starts, so several in a thread do not breathe in step. */
  phase?: number
  /** Off while the screen is out of sight, so the idle loop stops redrawing. */
  animated?: boolean
  onPress?: () => void
  accessibilityLabel: string
  accessibilityHint?: string
  className?: string
}) {
  // Room above the figure and below its soles: a tall hat stays inside the
  // stage, and a bare figure needs less.
  const padTop = backdrop ? 18 : 4
  const padBottom = backdrop ? 16 : 6
  const figureHeight = height - padTop - padBottom
  const width = (figureHeight * CANVAS.width) / (CANVAS.height + headroom(outfit))
  const box = cn(
    'items-center justify-end',
    backdrop && 'overflow-hidden rounded-[28px] bg-pandan-soft',
    className,
  )
  const style = { height, paddingBottom: padBottom, minWidth: width }
  const stage = (
    <>
      {/* The floor the figure stands on. */}
      <View
        className="absolute rounded-full bg-pandan-soft-line"
        style={{
          width: width * 0.8,
          height: figureHeight * 0.07,
          bottom: padBottom - figureHeight * 0.025,
        }}
      />
      <AvatarFigure
        outfit={outfit}
        state={{ mood, action: eating ? 'eating' : undefined }}
        width={width}
        animated={animated}
        phase={phase}
        onActionEnd={onEaten}
      />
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
