/**
 * The home screen.
 *
 * `snapshot.ts` decides what the widgets say, `look.ts` how each is dressed,
 * `adoption.ts` works out which of them anybody actually keeps, and `WidgetSync`
 * is the one thing mounted in the app. The native halves are in `modules/ricecal-widgets` (the App Group and the
 * Android widgets) and `widgets/ios` (the WidgetKit extension).
 */
export { diffWidgets, forgetWidgetsForTest, reportWidgets, type WidgetDiff } from './adoption'
export { DOOR_ICON } from './artKeys'
export {
  defaultLook,
  isFreeWidget,
  parseDoors,
  WIDGET_ACCENTS,
  WIDGET_DOORS,
  WIDGET_FINISHES,
  WIDGET_OPTIONS,
  WIDGET_SIZE,
  type WidgetAccent,
  type WidgetLook,
  withDoor,
} from './look'
export { setWidgetLook, useWidgetLooks } from './preference'
export { buildWidgetSnapshot, type SnapshotInput } from './snapshot'
export {
  PLACEABLE_WIDGETS,
  usePreviewSnapshot,
  useSampleSnapshot,
  WidgetCard,
  widgetFrame,
} from './WidgetCard'
export { WidgetSync } from './WidgetSync'
