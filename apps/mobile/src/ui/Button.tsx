import type { ReactNode } from 'react'
import { ActivityIndicator, View } from 'react-native'
import type { ColorRole } from '@/theme/tokens'
import { radius } from '@/theme/tokens'
import { useThemeColors } from '@/theme/useTheme'
import { cn } from './cn'
import { IconInkProvider } from './Icon'
import { Squish, type SquishProps } from './Squish'
import { Text } from './Text'

/**
 * Seven tones, one rule: never two primaries on a screen. `secondary` is the
 * paired choice next to a primary, a tint of its colour; `neutral` is the
 * neutral one ("Keep", "Not now"), a hairline and nothing else.
 *
 * `kaya`, `danger` and `water` exist for onboarding, which rotates its accent
 * per step. Outside that flow the CTA is `primary`.
 */
const tones = {
  primary: {
    surface: 'bg-pandan',
    label: 'text-on-pandan',
    spinner: 'onPandan',
  },
  secondary: {
    surface: 'bg-pandan-soft',
    label: 'text-pandan-ink',
    spinner: 'pandanInk',
  },
  danger: {
    surface: 'bg-hibiscus',
    label: 'text-on-hibiscus',
    spinner: 'onHibiscus',
  },
  kaya: {
    surface: 'bg-kaya',
    label: 'text-on-kaya',
    spinner: 'onKaya',
  },
  water: {
    surface: 'bg-water',
    label: 'text-on-water',
    spinner: 'onWater',
  },
  neutral: {
    surface: 'bg-surface border border-line',
    label: 'text-body',
    spinner: 'body',
  },
  ghost: {
    surface: 'bg-transparent',
    label: 'text-muted',
    spinner: 'muted',
  },
} satisfies Record<string, { surface: string; label: string; spinner: ColorRole }>

const sizes = {
  sm: { box: 'min-h-sm px-4', radius: radius.sm, text: 'text-[15px]' },
  md: { box: 'min-h-md px-7', radius: radius.md, text: 'text-[17px]' },
  lg: { box: 'min-h-lg px-7', radius: radius.tile, text: 'text-[18px]' },
} as const

export type ButtonVariant = keyof typeof tones
export type ButtonSize = keyof typeof sizes

export type ButtonProps = Omit<
  SquishProps,
  'children' | 'className' | 'radius' | 'pressedScale'
> & {
  children: ReactNode
  variant?: ButtonVariant
  size?: ButtonSize
  /** Stretch to the container. The hero CTA at the bottom of a screen. */
  fullWidth?: boolean
  /** Shows a spinner and blocks presses. Wire this to a mutation's isPending. */
  loading?: boolean
  leftIcon?: ReactNode
  rightIcon?: ReactNode
  /** Layout: `flex-1`, `self-start`, margins. Lands on the box the parent measures. */
  className?: string
  /** Appearance of the pressable surface itself. Rarely needed — use `variant`. */
  contentClassName?: string
  labelClassName?: string
}

/**
 * The squishy button.
 *
 * `loading` is the prop that matters for data work: it blocks the press and
 * swaps the label for a spinner without changing the button's width, so a
 * Supabase mutation cannot be fired twice and the layout does not jump while
 * it runs.
 */
export function Button({
  children,
  variant = 'primary',
  size = 'md',
  fullWidth,
  loading = false,
  disabled,
  leftIcon,
  rightIcon,
  className,
  contentClassName,
  labelClassName,
  onPress,
  ...rest
}: ButtonProps) {
  const colors = useThemeColors()
  const tone = tones[variant]
  const metrics = sizes[size]
  const inert = Boolean(disabled) || loading

  /**
   * A disabled button is its own tone, not a faded copy of another one: the
   * design gives it a flat grey fill.
   *
   * EXCEPT A GHOST, which has no fill to grey out. A ghost is a line of text
   * with a tap target round it, and filling it made a quiet link turn into a
   * grey box the moment anything on the screen was in flight — three of them
   * on the password screen, all going solid together while one request ran. It
   * dims its label instead, which is what "not available" looks like for text.
   */
  const ghost = variant === 'ghost'
  const surface = inert && !ghost ? 'bg-disabled' : tone.surface
  const ink: { role: ColorRole; off?: boolean } = inert
    ? { role: ghost ? 'faint' : 'onDisabled', off: true }
    : { role: tone.spinner }
  const label = inert ? (ghost ? 'text-faint' : 'text-on-disabled') : tone.label

  return (
    <Squish
      radius={metrics.radius}
      // The ratio that suits a small button moves a full-width one too far.
      pressedScale={fullWidth ? 0.98 : undefined}
      containerClassName={cn('self-start', fullWidth && 'w-full self-stretch', className)}
      className={cn(
        'flex-row items-center justify-center gap-2',
        metrics.box,
        surface,
        contentClassName,
      )}
      disabled={inert}
      onPress={loading ? undefined : onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled: inert, busy: loading }}
      {...rest}
    >
      {/* Laid out but invisible while loading, so the spinner does not resize
          the button and shift everything beside it. */}
      <View className={cn('flex-row items-center gap-2', loading && 'opacity-0')}>
        <IconInkProvider value={ink}>{leftIcon}</IconInkProvider>
        <Text variant="button" className={cn(metrics.text, label, labelClassName)}>
          {children}
        </Text>
        <IconInkProvider value={ink}>{rightIcon}</IconInkProvider>
      </View>

      {loading ? (
        <View className="absolute inset-0 items-center justify-center">
          <ActivityIndicator color={colors[tone.spinner]} />
        </View>
      ) : null}
    </Squish>
  )
}
