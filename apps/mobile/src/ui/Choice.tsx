import type { ReactNode } from 'react'
import { View } from 'react-native'

import { useThemeColors } from '@/theme/useTheme'
import { cn } from './cn'
import { Icon } from './Icon'
import { Tappable } from './Tappable'
import { Text } from './Text'

type BaseProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  label?: string
  /** Second line under the label. */
  description?: string
  disabled?: boolean
  className?: string
  children?: ReactNode
}

/**
 * Shared row shell for Checkbox and Radio.
 *
 * The whole row is the target, not just the 24pt box — a 24pt hit area is below
 * the 44pt floor, and nobody aims for the box when there is a label next to it.
 */
function ChoiceRow({
  checked,
  onChange,
  label,
  description,
  disabled,
  className,
  role,
  children,
}: BaseProps & { role: 'checkbox' | 'radio' }) {
  return (
    <Tappable
      onPress={() => onChange(!checked)}
      disabled={disabled}
      className={cn(
        'min-h-sm flex-row items-center gap-3 py-1',
        disabled && 'opacity-50',
        className,
      )}
      accessibilityRole={role}
      accessibilityState={{ checked, disabled: Boolean(disabled) }}
      accessibilityLabel={label}
      accessibilityHint={description}
    >
      {children}
      {label || description ? (
        <View className="flex-1 gap-0.5">
          {label ? (
            <Text variant="bodyStrong" className={cn(!checked && 'font-body-semibold text-muted')}>
              {label}
            </Text>
          ) : null}
          {description ? <Text variant="meta">{description}</Text> : null}
        </View>
      ) : null}
    </Tappable>
  )
}

export type CheckboxProps = BaseProps

/** A squared checkbox, for multi-select lists. */
export function Checkbox({ checked, ...rest }: CheckboxProps) {
  const colors = useThemeColors()

  return (
    <ChoiceRow role="checkbox" checked={checked} {...rest}>
      <View
        className={cn(
          'h-[24px] w-[24px] items-center justify-center rounded-[8px]',
          checked ? 'bg-pandan' : 'border-[1.5px] border-line-strong',
        )}
      >
        {checked ? <Icon set="ui" name="check" size={16} tintColor={colors.onPandan} /> : null}
      </View>
    </ChoiceRow>
  )
}

export type RadioProps = BaseProps

/** A round radio, for one-of-many choices. */
export function Radio({ checked, ...rest }: RadioProps) {
  return (
    <ChoiceRow role="radio" checked={checked} {...rest}>
      <View
        className={cn(
          'h-[24px] w-[24px] items-center justify-center rounded-full border-[1.5px]',
          checked ? 'border-pandan' : 'border-line-strong',
        )}
      >
        {checked ? <View className="h-[12px] w-[12px] rounded-full bg-pandan" /> : null}
      </View>
    </ChoiceRow>
  )
}

export type RadioGroupProps<T extends string> = {
  options: readonly { value: T; label: string; description?: string }[]
  value: T | null
  onChange: (value: T) => void
  disabled?: boolean
  className?: string
}

/**
 * A set of radios where exactly one wins.
 *
 * Worth having as its own component rather than a map in each caller: a bare
 * list of `Radio`s can be put into a state where none or several are selected,
 * and this cannot.
 */
export function RadioGroup<T extends string>({
  options,
  value,
  onChange,
  disabled,
  className,
}: RadioGroupProps<T>) {
  return (
    <View className={cn('gap-1', className)} accessibilityRole="radiogroup">
      {options.map((option) => (
        <Radio
          key={option.value}
          checked={option.value === value}
          onChange={() => onChange(option.value)}
          label={option.label}
          description={option.description}
          disabled={disabled}
        />
      ))}
    </View>
  )
}
