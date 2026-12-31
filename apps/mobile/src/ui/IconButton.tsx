import type { ReactNode } from 'react'
import { ActivityIndicator, View } from 'react-native'

import { radius } from '@/theme/tokens'
import { useThemeColors } from '@/theme/useTheme'
import { cn } from './cn'
import { IconInkProvider } from './Icon'
import { Squish, type SquishProps } from './Squish'

const tones = {
  primary: { surface: 'bg-pandan' },
  neutral: { surface: 'bg-surface border border-line' },
  subtle: { surface: 'bg-track' },
  ghost: { surface: 'bg-transparent' },
} as const

const sizes = {
  /**
   * As tall as a line of `subtitle` text, for a control that shares a heading's
   * line — the suggestion glyph beside "Log a dish". Anything larger makes the
   * heading's row taller than the heading.
   *
   * The 44pt floor is MOVED rather than waived here too, and further: a caller
   * owes this one a `hitSlop` of 8.
   */
  xxs: { box: 'w-[28px] h-[28px]', radius: radius.sm - 4 },
  /**
   * Smaller than the 44pt floor, and only where the button has to LINE UP with
   * something that is not a button — the view toggle beside the streak badge on
   * Today, which reads as a mismatched pair at any other height.
   *
   * The floor is not waived, it is moved: a caller using this owes the control a
   * `hitSlop` that takes the touch target back to 44. `IconButton` cannot supply
   * one itself, because the slop it needs depends on what is next to it.
   */
  xs: { box: 'w-[38px] h-[38px]', radius: radius.sm - 2 },
  /** The floor for anything tappable. */
  sm: { box: 'w-[44px] h-[44px]', radius: radius.sm },
  md: { box: 'w-[50px] h-[50px]', radius: radius.md },
  lg: { box: 'w-[54px] h-[54px]', radius: radius.tile },
} as const

export type IconButtonVariant = keyof typeof tones
export type IconButtonSize = keyof typeof sizes

export type IconButtonProps = Omit<
  SquishProps,
  'children' | 'className' | 'radius' | 'pressedScale'
> & {
  children: ReactNode
  variant?: IconButtonVariant
  size?: IconButtonSize
  /** Layout. Lands on the box the parent measures. */
  className?: string
  /** Appearance of the pressable surface. Rarely needed — use `variant`. */
  contentClassName?: string
  /** Required: an icon-only control has no visible label to read out. */
  accessibilityLabel: string
  /** Keeps the square stable while replacing its icon with progress. */
  loading?: boolean
}

/**
 * A square squishy button — back chevrons, stepper plus and minus, the header
 * overflow control.
 *
 * `accessibilityLabel` is mandatory rather than optional. There is no text to
 * fall back on, so an unlabelled icon button is silent to a screen reader, and
 * that is not something to leave to a reviewer to notice.
 */
export function IconButton({
  children,
  variant = 'neutral',
  size = 'md',
  disabled,
  loading = false,
  onPress,
  accessibilityState,
  className,
  contentClassName,
  ...rest
}: IconButtonProps) {
  const tone = tones[variant]
  const metrics = sizes[size]
  const colors = useThemeColors()
  const inert = Boolean(disabled || loading)
  const ink = disabled
    ? ({ role: 'onDisabled', off: true } as const)
    : variant === 'primary'
      ? ({ role: 'onPandan' } as const)
      : undefined

  return (
    <Squish
      radius={metrics.radius}
      containerClassName={cn('self-start', className)}
      className={cn(
        'items-center justify-center',
        metrics.box,
        disabled ? 'bg-disabled' : tone.surface,
        contentClassName,
      )}
      disabled={inert}
      onPress={loading ? undefined : onPress}
      accessibilityRole="button"
      accessibilityState={{ ...accessibilityState, disabled: inert, busy: loading }}
      {...rest}
    >
      <View className={loading ? 'opacity-0' : undefined}>
        <IconInkProvider value={ink}>{children}</IconInkProvider>
      </View>
      {loading ? (
        <View className="absolute inset-0 items-center justify-center">
          <ActivityIndicator size="small" color={colors.pandanInk} />
        </View>
      ) : null}
    </Squish>
  )
}
