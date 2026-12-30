package expo.modules.ricecalwidgets

import android.content.Context
import android.graphics.Canvas
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/**
 * A widget inside the app, drawn by the code that draws it on the home screen. See
 * `WidgetPreview` in the module's JS.
 */
class WidgetPreviewView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  var kind: WidgetKind? = null
  var dark = false
  var json = ""
    set(value) {
      if (field == value) return
      field = value
      snapshot = WidgetSnapshot.parse(value)
    }
  private var snapshot: WidgetSnapshot? = null

  init {
    setWillNotDraw(false)
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val kind = kind ?: return
    val density = resources.displayMetrics.density
    WidgetArtist(
      Brush(context, canvas, density), kind, snapshot, dark, width / density, height / density,
      preview = true,
    ).draw()
  }
}
