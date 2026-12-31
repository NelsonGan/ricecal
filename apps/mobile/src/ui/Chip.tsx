import type { ReactNode } from 'react'

import { radius } from '@/theme/tokens'
import { cn } from './cn'
import { IconInkProvider } from './Icon'
import { Squish, type SquishProps } from './Squish'
import { Text } from './Text'

const tones = {
  pandan: {
    filled: 'bg-pandan',
    filledLabel: 'text-on-pandan',
    filledInk: 'onPandan',
    soft: 'bg-pandan-soft',
    softLabel: 'text-pandan-ink',
    softInk: 'pandanInk',
  },
  kaya: {
    filled: 'bg-kaya',
    filledLabel: 'text-on-kaya',
    filledInk: 'onKaya',
    soft: 'bg-kaya-soft',
    softLabel: 'text-kaya-ink',
    softInk: 'kayaInk',
  },
  hibiscus: {
    filled: 'bg-hibiscus',
    filledLabel: 'text-on-hibiscus',
    filledInk: 'onHibiscus',
    soft: 'bg-hibiscus-soft',
    softLabel: 'text-hibiscus-ink',
    softInk: 'hibiscusInk',
  },
  water: {
    filled: 'bg-water',
    filledLabel: 'text-on-water',
    filledInk: 'onWater',
    soft: 'bg-water-soft',
    softLabel: 'text-water-ink',
    softInk: 'waterInk',
  },
} as const

export type ChipTone = keyof typeof tones

export type ChipProps = Omit<SquishProps, 'className' | 'radius' | 'pressedScale'> & {
  children: ReactNode
  /** Filled with the accent. */
  selected?: boolean
  tone?: ChipTone
  /** Flat tinted, no outline. Read-only tags and unit hints. */
  soft?: boolean
  leftIcon?: ReactNode
  className?: string
}

/**
 * A pill: dietary filters, serving units, status tags.
 *
 * Every state reserves the outline, and a filled chip leaves it transparent.
 * Sizing the box the same in all states is what stops a wrapped filter row
 * from reflowing each time one is tapped.
 */
export function Chip({
  children,
  selected = false,
  tone = 'pandan',
  soft = false,
  leftIcon,
  disabled,
  className,
  onPress,
  ...rest
}: ChipProps) {
  const palette = tones[tone]

  const fill = soft
    ? cn('border-transparent', palette.soft)
    : selected
      ? cn('border-transparent', palette.filled)
      : 'bg-surface border-line'
  const ink = soft ? palette.softInk : selected ? palette.filledInk : 'muted'
  const label = soft ? palette.softLabel : selected ? palette.filledLabel : 'text-muted'

  return (
    <Squish
      radius={radius.full}
      containerClassName={cn('self-start', className)}
      className={cn(
        'flex-row items-center gap-1.5 border px-3.5 py-2',
        fill,
        disabled && 'opacity-50',
      )}
      disabled={disabled}
      onPress={onPress}
      // 37pt of pill, 45 of target.
      hitSlop={onPress ? { top: 4, bottom: 4 } : undefined}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={onPress ? { selected, disabled: Boolean(disabled) } : undefined}
      {...rest}
    >
      <IconInkProvider value={{ role: ink }}>{leftIcon}</IconInkProvider>
      <Text className={cn('font-body-bold text-[14px] leading-[19px]', label)}>{children}</Text>
    </Squish>
  )
}
