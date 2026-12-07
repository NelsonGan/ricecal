import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Dimensions,
  Modal,
  Platform,
  Pressable,
  useWindowDimensions,
  View,
  type ViewInstance,
} from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'

import { radius, slab, spacing } from '@/theme/tokens'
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

/** Where the button stood, and the size of the window it was measured in. */
type Anchor = { x: number; y: number; w: number; h: number; width: number; height: number }

/**
 * The floating add button, opening a short menu of what can be added.
 *
 * A speed dial rather than a sheet: the choices rise out of the button, right
 * aligned above it, so the thumb that pressed it is already beside the one it
 * wants and the screen it is adding to stays in view under a light scrim. The
 * button turns into a close at the same spot, so the same tap undoes the open.
 * One column of equal rows, however many there are: a dial fanned round the
 * button had room for two, and Today offers four.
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
  const window = useWindowDimensions()
  const { isDark, colors } = useTheme()
  // The rows are placed from where the button stood in the window it was
  // measured in. Folding an iPhone Duo or turning an iPad resizes that window
  // under them, and they were drawn off the new screen over a scrim only a
  // blind tap dismissed. So the menu is shut from the first render at another
  // size, rather than drawn there for a frame, and then closed for good.
  const open = at !== null && at.width === window.width && at.height === window.height

  // Reads only the ref, so one function serves every render.
  const run = useCallback(() => {
    const action = pending.current
    pending.current = null
    action?.()
  }, [])

  useEffect(() => {
    if (at && !open) setAt(null)
  }, [at, open])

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
          onPress={() => {
            // The size at the tap and again at the answer. The measure answers
            // later and may have been taken in either layout, so one that
            // straddles a fold is dropped rather than drawn at the old spot
            // in the new window, and the menu waits for the next tap.
            const asked = Dimensions.get('window')
            anchor.current?.measureInWindow((x, y, w, h) => {
              const { width, height } = Dimensions.get('window')
              if (width !== asked.width || height !== asked.height) return
              setAt({ x, y, w, h, width, height })
            })
          }}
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
          {open && at ? (
            <>
              <Animated.View
                entering={FadeInDown.duration(180)}
                className="absolute items-stretch gap-2.5"
                style={{
                  right: window.width - (at.x + at.w),
                  bottom: window.height - at.y + spacing.stack,
                  maxWidth: window.width - spacing.gutter * 2,
                }}
              >
                {/* Nearest the button first: the list is drawn bottom up. */}
                {[...actions].reverse().map((action) => (
                  <Squish
                    key={action.key}
                    depth={slab.sm}
                    radius={radius.full}
                    slabClassName="bg-line"
                    className={cn(
                      'flex-row items-center gap-3 py-2.5 pr-5 pl-3',
                      isDark ? 'border border-line-strong bg-surface-alt' : 'bg-surface',
                    )}
                    containerClassName="max-w-full"
                    onPress={() => {
                      pending.current = action.onPress
                      setAt(null)
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={action.label}
                  >
                    <Icon {...action.icon} size={30} />
                    <Text variant="label" className="shrink text-heading" numberOfLines={1}>
                      {action.label}
                    </Text>
                  </Squish>
                ))}
              </Animated.View>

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
