import { View } from 'react-native'

import { radius } from '@/theme/tokens'
import { cn, Icon, type IconProps, Squish, Text } from '@/ui'

const tones = {
  pandan: { fill: 'bg-pandan-soft' },
  kaya: { fill: 'bg-kaya-soft' },
  hibiscus: { fill: 'bg-hibiscus-soft' },
  water: { fill: 'bg-water-soft' },
  neutral: { fill: 'bg-track' },
} as const

export type QuickActionProps = {
  label: string
  icon: IconProps
  tone?: keyof typeof tones
  /**
   * Marks the action whose panel is open below. Snap and scan now toggle a
   * viewfinder inside the sheet rather than pushing a screen, so the square has
   * an on state where before every tap navigated away.
   */
  selected?: boolean
  onPress: () => void
  /**
   * Icon beside the label in a short bar, rather than above it in a square.
   * Used once a panel is open, so the panel gets the height the squares were
   * holding: with the camera up, that is the difference between a viewfinder
   * and a letterbox.
   */
  compact?: boolean
  className?: string
}

/** One of the three squares in the log sheet: snap, describe, search. */
export function QuickAction({
  label,
  icon,
  tone = 'neutral',
  selected = false,
  onPress,
  compact = false,
  className,
}: QuickActionProps) {
  const colors = tones[tone]

  return (
    <Squish
      radius={radius.tile}
      containerClassName={cn('flex-1', className)}
      className={cn(
        'grow',
        compact
          ? 'flex-row items-center justify-center gap-1.5 px-1.5 py-2.5'
          : 'items-center justify-center gap-2 px-1.5 py-3.5',
        colors.fill,
        'border-[1.5px]',
        selected ? 'border-ink' : 'border-transparent',
      )}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
    >
      <Icon {...icon} size={compact ? 22 : 26} />
      {/* Shrinks beside the icon in a compact bar, so a long translation is cut
          short inside the tile rather than running out of it. */}
      <View className={compact ? 'shrink' : undefined}>
        <Text variant="micro" className="text-ink" numberOfLines={compact ? 1 : undefined}>
          {label}
        </Text>
      </View>
    </Squish>
  )
}
