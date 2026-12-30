import { requireNativeView } from 'expo'
import type { ComponentType } from 'react'
import { StyleSheet, View, type ViewProps } from 'react-native'

import type { WidgetKind, WidgetSnapshot } from './types'

type NativeProps = ViewProps & { kind: string; snapshot: string; dark: boolean }

/** Asked for on the first preview: a test renders without the native side. */
let cached: ComponentType<NativeProps> | null = null
function nativeView(): ComponentType<NativeProps> {
  cached ??= requireNativeView<NativeProps>('RiceCalWidgets')
  return cached
}

/**
 * A widget as the home screen draws it, by the code that draws it there: the
 * same SwiftUI view on iOS and the same canvas on Android. Drawn again in React
 * it would be a third version of every widget, wrong wherever it had drifted.
 *
 * Nothing in it can be pressed. The caller sizes the box; see `widgetFrame`.
 */
export function WidgetPreview({
  kind,
  snapshot,
  dark,
}: {
  kind: WidgetKind
  snapshot: WidgetSnapshot
  dark: boolean
}) {
  const Native = nativeView()
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Native
        style={StyleSheet.absoluteFill}
        kind={kind}
        snapshot={JSON.stringify(snapshot)}
        dark={dark}
      />
    </View>
  )
}
