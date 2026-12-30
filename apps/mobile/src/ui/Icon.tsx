import { Image, type ImageProps } from 'expo-image'
import { createContext, useContext } from 'react'

import type { ColorRole } from '@/theme/tokens'
import { useThemeColors } from '@/theme/useTheme'
import { cn } from './cn'
import { type IconSet, icons } from './icons.generated'
import { lineIcons } from './line-icons.generated'

export type { IconSet }
export { icons }

/**
 * `{ set: 'ui', name: … }` narrows `name` to that set's icons, so a typo is a
 * type error rather than a blank square at runtime. Written as a mapped union
 * because a plain `set: IconSet; name: string` would accept any combination.
 */
export type IconProps = {
  [S in IconSet]: { set: S; name: keyof (typeof icons)[S] }
}[IconSet] & {
  /** Rendered edge length in points. Design usages run 26–56, art up to 96. */
  size?: number
  /** One colour, for chrome: draws the line glyph where there is one. */
  tintColor?: string
  /** Keeps the illustration at control size, for a shape that must not change with it. */
  illustrated?: boolean
  className?: string
  style?: ImageProps['style']
  accessibilityLabel?: string
}

/** The largest a line glyph is drawn. Past this an icon is a picture, not a control. */
const LINE_MAX = 32

/**
 * The colour of a line glyph nobody tinted. An illustration carries its own
 * palette and a glyph has none, so the few whose meaning is a colour keep it and
 * the rest are quiet.
 */
const LINE_TINT: Record<string, ColorRole> = {
  check: 'pandanInk',
  'checkbox-checked': 'pandanInk',
  delete: 'hibiscusInk',
  plus: 'pandanInk',
  warning: 'kayaInk',
}

/**
 * The colour of the glyphs inside a control, which sets it to its own label's: a
 * red bin on a red button is a button with no icon. `off` is a disabled control,
 * whose fill has changed under whatever tint the caller chose, so it wins.
 */
const IconInkContext = createContext<{ role: ColorRole; off?: boolean } | undefined>(undefined)
export const IconInkProvider = IconInkContext.Provider

/**
 * A design-system icon, drawn one of two ways.
 *
 * What the app is about (food, bodies, scenes) is a full-colour illustration,
 * untinted. What the interface is made of (chevrons, plus, close, the tabs) is
 * a monoline glyph: every `ui` icon at control size, and any other that is
 * tinted and has one. Those used to be the same illustrations flattened to one
 * colour, which turned a chevron into a blob.
 *
 * Decorative by default: without an `accessibilityLabel` the icon is hidden
 * from screen readers, which is right almost always — the icon sits beside a
 * label that already says the same thing.
 */
export function Icon({
  set,
  name,
  size = 24,
  tintColor,
  illustrated = false,
  className,
  style,
  accessibilityLabel,
}: IconProps) {
  const colors = useThemeColors()
  const ink = useContext(IconInkContext)
  const line =
    !illustrated && size <= LINE_MAX && (set === 'ui' || tintColor)
      ? lineIcons[`${set}/${name}`]
      : undefined
  const source = line ?? (icons[set] as Record<string, number>)[name as string]
  const own = tintColor ?? colors[ink?.role ?? LINE_TINT[name as string] ?? 'muted']
  const tint = line ? (ink?.off ? colors[ink.role] : own) : tintColor

  return (
    <Image
      source={source}
      contentFit="contain"
      tintColor={tint}
      className={cn('shrink-0', className)}
      style={[{ width: size, height: size }, style]}
      accessible={Boolean(accessibilityLabel)}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
      // These ship in the bundle; there is nothing to fade in from.
      transition={0}
    />
  )
}
