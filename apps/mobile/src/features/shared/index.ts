/**
 * Pieces shared by more than one screen.
 *
 * The rule for what lives here rather than in `@/ui`: a design-system component
 * knows nothing about RiceCal, while everything here knows about meals, foods
 * or targets. A `FoodRow` could not go in the design system without dragging
 * the domain in with it.
 */
export {
  type Budget,
  BudgetEditor,
  type BudgetEditorProps,
  type BudgetFields,
  budgetFields,
  isRecommended,
  readBudget,
  sameBudget,
} from './BudgetEditor'
export { CheckList, type CheckListProps } from './CheckList'
export { EntryList, type EntryListProps, formatTime } from './EntryList'
export {
  ItemRow,
  type ItemRowProps,
  ROW_TILE,
  ROW_TILE_COMPACT,
} from './ItemRow'
export { LanguageAiNote, LanguageHelpButton } from './LanguageHelp'
export { MacroBars, type MacroBarsProps } from './MacroBars'
export { MacroFigures } from './MacroFigures'
export { MealPhoto, type MealPhotoProps } from './MealPhoto'
export { type MeasureChoice, MeasureList, offeredChoices, UnitPill } from './MeasurePicker'
export { PartRow, type PartRowProps } from './PartRow'
export { PhotoViewer, type PhotoViewerProps } from './PhotoViewer'
export { PlanPicker, type PlanPickerProps } from './PlanPicker'
export { ScreenTitle, type ScreenTitleProps } from './ScreenTitle'
export { SettingRow, type SettingRowProps, ToggleRow, type ToggleRowProps } from './SettingRow'
export { SplitFigure, type SplitFigureProps } from './SplitFigure'
export { type Stat, StatRow, type StatRowProps } from './StatRow'
export { type SwipeAction, SwipeRow, type SwipeRowProps } from './SwipeRow'
export { measureFigure, useMeasureText, usePortionWords } from './useMeasureText'
export { type Outgoing, useOutbox } from './useOutbox'
export { Shimmer, useWorkingStatus } from './Working'
