/**
 * The RiceCal design system. Import from `@/ui` rather than a file inside it, so
 * a component can be split or renamed without touching every screen.
 *
 * Layers, bottom up:
 *   tokens (src/theme)  colour, spacing, radius, motion
 *   cn()                class composition where later utilities win
 *   Squish              the press mechanic every raised control shares
 *   components          everything below
 *
 * Two conventions hold throughout. `className` targets the outer box, which is
 * what the parent measures, and `contentClassName` the inner surface, rarely
 * needed because appearance belongs to `variant` / `tone`.
 *
 * And anything selectable, toggleable or typed into is controlled: no component
 * holds the value it displays, so a rejected optimistic update can be rolled back
 * by the caller.
 */

// Feedback and overlay
export { Alert, type AlertProps, type AlertTone } from './Alert'
// Navigation chrome
export { AppBar, type AppBarProps } from './AppBar'
export { Aside } from './Aside'
// Data display
export {
  Avatar,
  AvatarGroup,
  type AvatarGroupProps,
  type AvatarProps,
  type AvatarSize,
} from './Avatar'
// Layout for the window the app has: iPhone Duo's side column, the iPad's rail, two panes
export {
  gridColumns,
  NavColumnProvider,
  useOverlayInsets,
  usePaneWidth,
  useWindowLayout,
} from './adaptive'
// Primitives
export { Badge, type BadgeProps, type BadgeTone, CountBadge, type CountBadgeProps } from './Badge'
export {
  BottomNav,
  type BottomNavProps,
  FLOAT_SHADOW,
  NAV_BAR_HEIGHT,
  NavAction,
  type NavActionProps,
  NavBar,
  NavInsetProvider,
  NavItem,
  type NavItemProps,
  type NavTab,
  useNavBarFootprint,
  useNavBarHeight,
  useNavInset,
} from './BottomNav'
export { BrandMark, type BrandMarkProps } from './BrandMark'
export { Button, type ButtonProps, type ButtonSize, type ButtonVariant } from './Button'
export { CalorieRing, type CalorieRingProps } from './CalorieRing'
export { Card, type CardProps, type CardTone } from './Card'
export { Chip, type ChipProps, type ChipTone } from './Chip'
// Controls
export {
  Checkbox,
  type CheckboxProps,
  Radio,
  RadioGroup,
  type RadioGroupProps,
  type RadioProps,
} from './Choice'
export { CollapsingAppBar, type CollapsingAppBarProps } from './CollapsingAppBar'
export { ConfirmSheet, type ConfirmSheetProps } from './ConfirmSheet'
export { cn } from './cn'
export {
  DateStrip,
  type DateStripDay,
  type DateStripMark,
  type DateStripProps,
} from './DateStrip'
export { Dialog, type DialogAction, type DialogProps } from './Dialog'
export { Divided, Divider, type DividerProps } from './Divider'
export { EmptyState, type EmptyStateProps } from './EmptyState'
export { FabMenu, type FabMenuAction, type FabMenuProps } from './FabMenu'
export { FormCard, FormRow } from './Form'
export { Icon, type IconProps, type IconSet, icons } from './Icon'
export {
  IconButton,
  type IconButtonProps,
  type IconButtonSize,
  type IconButtonVariant,
} from './IconButton'
export { InfoTip } from './InfoTip'
export { ListRow, type ListRowProps } from './ListRow'
export {
  NUMPAD_BODY_HEIGHT,
  type NumpadFieldOptions,
  NumpadHost,
  type NumpadLabels,
  NumpadProvider,
  type NumpadProviderProps,
  type NumpadTools,
  useNumpadField,
  useNumpadOpen,
  useNumpadZone,
} from './Numpad'
export {
  MacroBar,
  type MacroBarProps,
  ProgressBar,
  type ProgressBarProps,
  type ProgressTone,
} from './ProgressBar'
export { ProRing, type ProRingSize } from './ProRing'
export { LineMark, RoundButton, type RoundButtonProps, SOFT_SHADOW } from './RoundButton'
// Layout
export { footerKeyboardOffset, Screen, type ScreenProps } from './Screen'
export { SearchField, type SearchFieldProps } from './SearchField'
export {
  SegmentedControl,
  type SegmentedControlProps,
  type SegmentedOption,
} from './SegmentedControl'
export { Select, type SelectOption, type SelectProps } from './Select'
export {
  Sheet,
  type SheetProps,
  SheetSurface,
  type SheetSurfaceProps,
  sheetBottomPadding,
} from './Sheet'
export { Skeleton, type SkeletonProps, SkeletonRow, Spinner, type SpinnerProps } from './Skeleton'
export { Slider, type SliderProps } from './Slider'
export { Squish, type SquishProps } from './Squish'
export { StatTile, type StatTileProps, type StatTileTone } from './StatTile'
export { StepProgress, type StepProgressProps, type StepProgressTone } from './StepProgress'
export { Stepper, type StepperProps } from './Stepper'
export { Switch, type SwitchProps } from './Switch'
export { type TabOption, Tabs, type TabsProps } from './Tabs'
export { Tappable, type TappableProps } from './Tappable'
export { Text, type TextProps, type TextVariant } from './Text'
export { TextField, type TextFieldProps } from './TextField'
export {
  type TextScript,
  TextScriptProvider,
  type TextScriptProviderProps,
  useTextScript,
} from './TextScript'
export {
  type ToastApi,
  ToastHost,
  type ToastOptions,
  type ToastPlacement,
  ToastProvider,
  type ToastTone,
  useToast,
} from './Toast'
export { TEXT_SCALES, useFontScale } from './textScale'
export { useHeld } from './useHeld'
export { WaterTank, type WaterTankProps } from './WaterTank'
export { type DayStatus, type WeekDay, WeekStrip, type WeekStripProps } from './WeekStrip'
export { WHEEL_BAND, Wheel, type WheelOption, type WheelProps } from './Wheel'
