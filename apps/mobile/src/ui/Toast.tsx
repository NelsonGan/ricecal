import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useWindowDimensions, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  runOnJS,
  SlideInDown,
  SlideInUp,
  SlideOutDown,
  SlideOutUp,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { spacing } from '@/theme/tokens'
import { useThemeColors } from '@/theme/useTheme'
import { useOverlayInsets } from './adaptive'
import { cn } from './cn'
import { Icon, type IconProps } from './Icon'
import { useNumpadOpen } from './Numpad'
import { Tappable } from './Tappable'
import { Text } from './Text'

export type ToastTone = 'neutral' | 'success' | 'warning' | 'error'

/**
 * Which edge a toast comes from.
 *
 * Errors default to the top, everything else to the bottom, and the reason is
 * the keyboard. An error is nearly always the answer to a form submission, so it
 * arrives with the keyboard up — and the bottom of the screen is precisely where
 * the keyboard is. A confirmation or an undo comes from tapping a row, where the
 * bottom is both free and closer to the thumb.
 */
export type ToastPlacement = 'top' | 'bottom'

export type ToastOptions = {
  title: string
  description?: string
  tone?: ToastTone
  /** An inline action, e.g. { label: 'Undo', onPress }. */
  action?: { label: string; onPress: () => void }
  icon?: IconProps
  /** Milliseconds on screen. Defaults to 4s, or 3.5s when there is an action. */
  duration?: number
  /** Overrides the tone's default edge. Rarely needed. */
  placement?: ToastPlacement
}

type Toast = ToastOptions & { id: number }

/**
 * What `useToast` hands back.
 *
 * Exported because a couple of things that are not components need to show a
 * toast — a refusal read off the wire, for one — and taking the api as an
 * argument is how they do it without reaching for the context themselves.
 */
export type ToastApi = {
  show: (options: ToastOptions) => void
  dismiss: () => void
}

const ToastContext = createContext<ToastApi | null>(null)

/**
 * Fire a toast from anywhere under the provider.
 *
 * Throws rather than no-ops when the provider is missing. A toast that silently
 * never appears is the kind of bug that survives to production, because the
 * happy path looks identical.
 */
export function useToast() {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast must be used inside <ToastProvider>')
  return context
}

const tones = {
  neutral: {
    fill: 'bg-inverse',
    title: 'text-on-inverse',
    icon: 'inverseAccent',
    body: 'text-on-inverse opacity-70',
    action: 'text-inverse-accent',
  },
  success: {
    fill: 'bg-inverse',
    title: 'text-on-inverse',
    icon: 'inverseAccent',
    body: 'text-on-inverse opacity-70',
    action: 'text-inverse-accent',
  },
  // The mint that reads on the dark snackbar vanishes on amber and red, so a
  // coloured toast's action is its own text colour, underlined to say "tap".
  warning: {
    fill: 'bg-kaya',
    title: 'text-on-kaya',
    icon: 'onKaya',
    body: 'text-on-kaya opacity-70',
    action: 'text-on-kaya underline',
  },
  error: {
    fill: 'bg-hibiscus',
    title: 'text-on-hibiscus',
    icon: 'onHibiscus',
    body: 'text-on-hibiscus opacity-80',
    action: 'text-on-hibiscus underline',
  },
} as const

/** A clear drag, or a quick flick, dismisses without making a button hard to tap. */
const SWIPE_DISTANCE = 72
const SWIPE_VELOCITY = 700
const SWIPE_SETTLE_MS = 180

/**
 * What an outlet needs to draw, and the register of who is drawing.
 *
 * Separate from `ToastApi` on purpose: `useToast` is the app-facing half and has
 * exactly two methods on it, while this is plumbing that only `ToastHost` and
 * the provider's own outlet read.
 */
type ToastStage = {
  toast: Toast | null
  dismiss: () => void
  claim: (id: string) => () => void
  /** The outlet drawing right now, or null for the provider's own. */
  drawing: string | null
  offset: number
}

const ToastStage = createContext<ToastStage | null>(null)

export type ToastProviderProps = {
  children: ReactNode
  /**
   * Extra bottom offset in points. Set this to the height of a tab bar or a
   * footer CTA — the design rule is that a toast never covers the log button.
   */
  offset?: number
}

/**
 * Renders at most one toast at a time, above everything else in the tree.
 *
 * One at a time on purpose: a stack of toasts covers the screen it is reporting
 * on, and the newest message is nearly always the one that matters. Showing a
 * second replaces the first and restarts the timer.
 */
export function ToastProvider({ children, offset = 0 }: ToastProviderProps) {
  const [toast, setToast] = useState<Toast | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const nextId = useRef(0)

  /**
   * The outlets that have offered to draw, oldest first. Only the last one does.
   *
   * State rather than a ref, because whether this provider draws its own outlet
   * has to be decided in a render — and the answer changes when a sheet opens.
   */
  const [hosts, setHosts] = useState<string[]>([])
  const claim = useCallback((id: string) => {
    setHosts((current) => [...current, id])
    return () => setHosts((current) => current.filter((host) => host !== id))
  }, [])

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }, [])

  const dismiss = useCallback(() => {
    clear()
    setToast(null)
  }, [clear])

  const show = useCallback(
    (options: ToastOptions) => {
      clear()
      nextId.current += 1
      setToast({ ...options, id: nextId.current })
      /**
       * SHORTER WITH AN ACTION THAN WITHOUT, which is the opposite of what it
       * was and of what it looks like it should be.
       *
       * The reasoning for eight seconds was that an offer needs longer than a
       * statement, because it has to be read AND acted on. What that missed is
       * where the offer sits: an undo is a bar across the bottom of the screen,
       * over the diary and the tab bar, and every second of it is a second the
       * app is partly covered. And the decision behind it is not a slow one —
       * somebody who has just logged a meal or a drink knows immediately
       * whether they meant to. Eight seconds stopped reading as a chance to
       * take it back and started reading as something in the way.
       */
      timer.current = setTimeout(dismiss, options.duration ?? (options.action ? 3500 : 4000))
    },
    [clear, dismiss],
  )

  // A pending timer holding a setState after unmount is a warning at best and a
  // leak at worst.
  useEffect(() => clear, [clear])

  const value = useMemo(() => ({ show, dismiss }), [show, dismiss])
  const stage = useMemo(
    () => ({ toast, dismiss, claim, drawing: hosts[hosts.length - 1] ?? null, offset }),
    [toast, dismiss, claim, hosts, offset],
  )

  return (
    <ToastContext.Provider value={value}>
      <ToastStage.Provider value={stage}>
        {children}
        {/* The provider draws it only when nothing above it has claimed the
            job. See `ToastHost`. */}
        {stage.drawing === null ? <ToastSurface stage={stage} offset={offset} /> : null}
      </ToastStage.Provider>
    </ToastContext.Provider>
  )
}

/**
 * Why a toast needs a host when it is already at the top of the tree: the top of
 * the React tree is not the top of the screen. A sheet is a native modal and so
 * its own window above the app's root view, and nothing in the app tree can draw
 * over it. Same rule as `NumpadHost`, and the same fix.
 *
 * The symptom was invisible rather than broken: the toast mounted, ran its timer
 * and dismissed itself underneath the panel, so every message the log sheet gives
 * without navigating away read as a button that did nothing.
 *
 * The topmost host wins and the provider's own outlet is the bottom of that
 * stack. Registration is by mount order, so the last sheet to open draws.
 */
export type ToastHostProps = {
  /** Extra bottom room, for an outlet that has a tab bar or a CTA under it. */
  offset?: number
  /**
   * Overrides the edge every toast in this outlet comes from.
   *
   * `Sheet` pins it to `top`, and that is the whole reason this exists. A toast
   * defaults to the bottom, and the bottom of the screen is exactly where a
   * sheet's panel and its buttons are — so the first message that arrived over
   * a sheet landed across the two controls it was asking about. The top of a
   * sheet is scrim, which is the one part of that screen nothing is using.
   */
  placement?: ToastPlacement
}

export function ToastHost({ offset = 0, placement }: ToastHostProps) {
  const id = useId()
  const stage = useContext(ToastStage)
  const claim = stage?.claim

  useEffect(() => claim?.(id), [claim, id])

  if (!stage || stage.drawing !== id) return null
  return <ToastSurface stage={stage} offset={offset} placement={placement} />
}

function ToastSurface({
  stage,
  offset,
  placement: forced,
}: {
  stage: ToastStage
  offset: number
  placement?: ToastPlacement
}) {
  const { t } = useTranslation('common')
  const insets = useSafeAreaInsets()
  const overlay = useOverlayInsets()
  const { toast, dismiss } = stage
  const palette = tones[toast?.tone ?? 'neutral']
  // With the number pad up the bottom is its keys, and a toast there takes the
  // next tap, so it comes from the top instead. Decided once per toast, as it
  // appears: re-read on every render, "Workout saved" jumped to the bottom
  // when leaving the logger closed the pad under it.
  const padOpen = useNumpadOpen()
  const placed = useRef<{ id: number; top: boolean } | null>(null)
  if (toast && placed.current?.id !== toast.id) {
    const wanted = toast.placement ?? (toast.tone === 'error' ? 'top' : 'bottom')
    placed.current = { id: toast.id, top: padOpen || wanted === 'top' }
  }
  const fromTop = forced ? forced === 'top' : placed.current?.top === true

  if (!toast) return null

  return (
    <View
      className={cn('absolute px-gutter', fromTop ? 'top-0' : 'bottom-0')}
      style={[
        // Clear of iOS's side column, and in one pane when there are two.
        // Both zero on a phone.
        { left: overlay.left, right: overlay.right },
        fromTop
          ? // No `offset` at the top. It exists to clear a tab bar or a footer
            // CTA, both of which are at the bottom by definition.
            { paddingTop: insets.top + spacing.md }
          : { paddingBottom: insets.bottom + spacing.md + offset },
      ]}
      pointerEvents="box-none"
    >
      <ToastCard
        // Keyed by id so replacing a toast resets its swipe as well as replaying
        // the entrance, rather than carrying an interrupted drag into new copy.
        key={toast.id}
        toast={toast}
        dismiss={dismiss}
        dismissLabel={t('action.close')}
        palette={palette}
        fromTop={fromTop}
      />
    </View>
  )
}

/**
 * The toast card and its way out in any direction.
 *
 * Kept inside the positioned surface so the safe-area and tab-bar clearance do
 * not move with the finger. The entrance lives on the outer animated view and
 * the drag on the inner one; two animations writing the same transform would
 * otherwise replace one another.
 */
function ToastCard({
  toast,
  dismiss,
  dismissLabel,
  palette,
  fromTop,
}: {
  toast: Toast
  dismiss: () => void
  dismissLabel: string
  palette: (typeof tones)[ToastTone]
  fromTop: boolean
}) {
  const colors = useThemeColors()
  const { width, height } = useWindowDimensions()
  const offsetX = useSharedValue(0)
  const offsetY = useSharedValue(0)
  const leaving = useSharedValue(false)

  const swipe = Gesture.Pan()
    // A short movement still belongs to the action button. Once the finger has
    // clearly moved, every direction is a way to get a temporary message out
    // of the way.
    .minDistance(14)
    .onUpdate((event) => {
      if (!leaving.value) {
        offsetX.value = event.translationX
        offsetY.value = event.translationY
      }
    })
    .onEnd((event) => {
      if (leaving.value) return

      const farEnough =
        Math.max(Math.abs(event.translationX), Math.abs(event.translationY)) >= SWIPE_DISTANCE
      const fastEnough =
        Math.max(Math.abs(event.velocityX), Math.abs(event.velocityY)) >= SWIPE_VELOCITY
      if (!farEnough && !fastEnough) {
        offsetX.value = withTiming(0, {
          duration: SWIPE_SETTLE_MS,
          easing: Easing.out(Easing.cubic),
        })
        offsetY.value = withTiming(0, {
          duration: SWIPE_SETTLE_MS,
          easing: Easing.out(Easing.cubic),
        })
        return
      }

      leaving.value = true
      // A flick can reverse just before release. Follow the velocity when the
      // velocity is what qualified it, otherwise follow the travelled distance.
      // The dominant axis wins so a diagonal drag leaves by the nearest edge.
      const exitX = fastEnough ? event.velocityX : event.translationX
      const exitY = fastEnough ? event.velocityY : event.translationY
      const horizontal = Math.abs(exitX) >= Math.abs(exitY)
      const destination = (horizontal ? exitX : exitY) < 0 ? -1 : 1

      if (horizontal) {
        offsetY.value = withTiming(0, {
          duration: SWIPE_SETTLE_MS,
          easing: Easing.in(Easing.cubic),
        })
        offsetX.value = withTiming(
          destination * width,
          { duration: SWIPE_SETTLE_MS, easing: Easing.in(Easing.cubic) },
          (finished) => {
            // Dismissing unmounts this card. Only do it once the chosen exit has
            // landed, or the usual entrance-edge exit replaces the finger's motion.
            if (finished) runOnJS(dismiss)()
          },
        )
      } else {
        offsetX.value = withTiming(0, {
          duration: SWIPE_SETTLE_MS,
          easing: Easing.in(Easing.cubic),
        })
        offsetY.value = withTiming(
          destination * height,
          { duration: SWIPE_SETTLE_MS, easing: Easing.in(Easing.cubic) },
          (finished) => {
            if (finished) runOnJS(dismiss)()
          },
        )
      }
    })
    .onFinalize(() => {
      // The OS can cancel an active gesture, for example when another window
      // takes over the touch. Without a reset, the notice stays half offscreen.
      if (!leaving.value) {
        offsetX.value = withTiming(0, {
          duration: SWIPE_SETTLE_MS,
          easing: Easing.out(Easing.cubic),
        })
        offsetY.value = withTiming(0, {
          duration: SWIPE_SETTLE_MS,
          easing: Easing.out(Easing.cubic),
        })
      }
    })
    .withTestId('toast-swipe')

  const swipeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offsetX.value }, { translateY: offsetY.value }],
    opacity: Math.max(
      0,
      1 -
        Math.max(
          Math.abs(offsetX.value) / Math.max(1, width * 0.8),
          Math.abs(offsetY.value) / Math.max(1, height * 0.8),
        ),
    ),
  }))

  return (
    <Animated.View
      entering={fromTop ? SlideInUp.duration(280) : SlideInDown.duration(280)}
      exiting={fromTop ? SlideOutUp.duration(200) : SlideOutDown.duration(200)}
    >
      <GestureDetector gesture={swipe}>
        <Animated.View
          style={swipeStyle}
          className={cn('flex-row items-center gap-md rounded-tile px-4 py-3.5', palette.fill)}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          {toast.icon ? (
            <Icon
              {...toast.icon}
              size={22}
              tintColor={toast.icon.set === 'ui' ? colors[palette.icon] : undefined}
            />
          ) : null}

          <View className="flex-1 gap-0.5">
            <Text className={cn('font-body-bold text-[16px] leading-[20px]', palette.title)}>
              {toast.title}
            </Text>
            {toast.description ? (
              <Text className={cn('font-body-semibold text-[14px] leading-[18px]', palette.body)}>
                {toast.description}
              </Text>
            ) : null}
          </View>

          {toast.action ? (
            <Tappable
              onPress={() => {
                toast.action?.onPress()
                dismiss()
              }}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityActions={[{ name: 'dismiss', label: dismissLabel }]}
              onAccessibilityAction={(event) => {
                if (event.nativeEvent.actionName === 'dismiss') dismiss()
              }}
              onAccessibilityEscape={dismiss}
            >
              <Text className={cn('font-display text-[16px] leading-[20px]', palette.action)}>
                {toast.action.label}
              </Text>
            </Tappable>
          ) : null}
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  )
}
