import { useCallback, useEffect, useRef, useState } from 'react'
import { Modal, Platform, Pressable, View, type ViewInstance } from 'react-native'
import Animated, { ZoomIn } from 'react-native-reanimated'

import { radius, slab } from '@/theme/tokens'
import { useTheme } from '@/theme/useTheme'
import { FLOAT_SHADOW, NavAction } from './BottomNav'
import { cn } from './cn'
import { Icon, type IconProps } from './Icon'
import { Squish } from './Squish'
import { Text } from './Text'

/** One icon by set and name, the pair kept together as `IconProps` keeps it. */
type IconChoice = IconProps extends infer T
  ? T extends { set: infer S; name: infer N }
    ? { set: S; name: N }
    : never
  : never

export type FabMenuAction = {
  key: string
  label: string
  icon: IconChoice
  onPress: () => void
}

export type FabMenuProps = {
  /** The first is the commonest, and sits nearest the button. */
  actions: readonly FabMenuAction[]
  /** What the closed button is called: the menu it opens. */
  label: string
  /** What the open button is called: it closes the menu. */
  closeLabel: string
  className?: string
}

type Anchor = { x: number; y: number; w: number; h: number }

/** A choice's circle. */
const CHOICE = 58
/** From the button's centre to each circle's. */
const REACH = 124
/** The box a label is centred in under its circle, and wraps inside. */
const LABEL_WIDTH = 128
/**
 * The arc the choices sit on, in degrees from pointing right, counter-clockwise:
 * from up and a little left to left and a little up. The button is in the
 * screen's bottom right corner, so this quarter is the only one with room.
 */
const ARC = { from: 168, to: 108 } as const

/** Where choice `index` of `count` sits, relative to the button's centre. */
function fanOffset(index: number, count: number): { dx: number; dy: number } {
  const degrees =
    count === 1 ? (ARC.from + ARC.to) / 2 : ARC.from + ((ARC.to - ARC.from) * index) / (count - 1)
  const radians = (degrees * Math.PI) / 180
  // Screen y grows downwards, so up is minus.
  return { dx: REACH * Math.cos(radians), dy: -REACH * Math.sin(radians) }
}

/**
 * The floating add button, opening a short menu of what can be added.
 *
 * A radial dial rather than a sheet or a list: the choices are round buttons
 * fanned out on an arc around the button, each with its name under it, so the
 * thumb that pressed it only has to swing to the one it wants, and the screen
 * it is adding to stays in view under a scrim. The button turns into a close at
 * the same spot, so the same tap undoes the open. Sized for two choices (a
 * third at this reach would touch its neighbours); the first sits lowest on
 * the arc, nearest the thumb.
 *
 * Drawn in a transparent modal, as `InfoTip`'s bubble is, so it sits over the
 * tab bar and every card without the screen making room for it. The button is
 * measured where it stands and the open one is drawn over it exactly.
 *
 * The chosen action runs once the modal is gone (`onDismiss` on iOS, a frame
 * after closing on Android). Most of them open another modal route, and
 * presenting one while this native window is still on its way out is how iOS
 * ends up presenting nothing.
 */
export function FabMenu({ actions, label, closeLabel, className }: FabMenuProps) {
  const anchor = useRef<ViewInstance>(null)
  const [at, setAt] = useState<Anchor | null>(null)
  const pending = useRef<(() => void) | null>(null)
  const { isDark, colors } = useTheme()
  const open = at !== null

  // Reads only the ref, so one function serves every render.
  const run = useCallback(() => {
    const action = pending.current
    pending.current = null
    action?.()
  }, [])

  // Android's modal has no `onDismiss`; the window is gone a frame after
  // `visible` goes false.
  useEffect(() => {
    if (open || Platform.OS === 'ios' || !pending.current) return
    const frame = requestAnimationFrame(run)
    return () => cancelAnimationFrame(frame)
  }, [open, run])

  return (
    <>
      {/* A plain view around the button, because `measureInWindow` needs a
          native node and `collapsable` keeps Android from flattening it. */}
      <View ref={anchor} collapsable={false} className={className}>
        <NavAction
          label={label}
          onPress={() => anchor.current?.measureInWindow((x, y, w, h) => setAt({ x, y, w, h }))}
        />
      </View>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        // Edge to edge, as `InfoTip` is: `measureInWindow` counts from the top
        // of the screen, and a modal starting under the status bar on Android
        // drew everything one bar's height too low.
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setAt(null)}
        onDismiss={run}
      >
        {/* One container holds the scrim, the rows and the close, and it is
            the modal view for VoiceOver. On the scrim alone the flag hid its
            siblings, and the rows could not be reached at all. */}
        <View className="flex-1" accessibilityViewIsModal>
          <Pressable
            // Darker in dark mode, where a light scrim over a dark page
            // changed nothing and the rows sat among the cards under them.
            className={cn('absolute inset-0', isDark ? 'bg-black/60' : 'bg-black/35')}
            onPress={() => setAt(null)}
            accessibilityLabel={closeLabel}
          />
          {at ? (
            <>
              {actions.map((action, index) => {
                const { dx, dy } = fanOffset(index, actions.length)
                const choose = () => {
                  pending.current = action.onPress
                  setAt(null)
                }
                return (
                  <Animated.View
                    key={action.key}
                    entering={ZoomIn.duration(200).delay(index * 40)}
                    className="absolute items-center gap-1.5"
                    style={{
                      width: LABEL_WIDTH,
                      left: at.x + at.w / 2 + dx - LABEL_WIDTH / 2,
                      top: at.y + at.h / 2 + dy - CHOICE / 2,
                    }}
                  >
                    <Squish
                      depth={slab.sm}
                      radius={radius.full}
                      slabClassName="bg-line"
                      className={cn(
                        'h-[58px] w-[58px] items-center justify-center',
                        isDark ? 'border border-line-strong bg-surface-alt' : 'bg-surface',
                      )}
                      onPress={choose}
                      accessibilityRole="button"
                      accessibilityLabel={action.label}
                    >
                      <Icon {...action.icon} size={34} />
                    </Squish>
                    {/* The name, on a pill of its own so it reads over whatever
                        the scrim is dimming. Pressable too, since it is what the
                        eye lands on; the circle is the button a screen reader
                        is given. */}
                    <Pressable
                      onPress={choose}
                      accessible={false}
                      className={cn(
                        'max-w-full rounded-full px-2.5 py-1',
                        isDark ? 'bg-surface-alt' : 'bg-surface',
                      )}
                    >
                      <Text
                        variant="caption"
                        className="text-center text-heading"
                        numberOfLines={2}
                      >
                        {action.label}
                      </Text>
                    </Pressable>
                  </Animated.View>
                )
              })}

              {/* The button again, as a close, exactly over the one that opened
                it. The shadow lifts it off the scrim as the bar's lifts it off
                the page. */}
              <View className="absolute" style={[{ left: at.x, top: at.y }, FLOAT_SHADOW]}>
                <CloseAction
                  label={closeLabel}
                  onPress={() => setAt(null)}
                  tint={colors.onPandan}
                />
              </View>
            </>
          ) : null}
        </View>
      </Modal>
    </>
  )
}

/** `NavAction`'s tile with a cross in it. */
function CloseAction({
  label,
  onPress,
  tint,
}: {
  label: string
  onPress: () => void
  tint: string
}) {
  return (
    <Squish
      depth={slab.lg}
      radius={radius.tile}
      slabClassName="bg-pandan-slab"
      // `NAV_ACTION_SIZE`, as a literal for NativeWind.
      className="h-[54px] w-[54px] items-center justify-center bg-pandan"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Icon set="ui" name="close" size={22} tintColor={tint} />
    </Squish>
  )
}
