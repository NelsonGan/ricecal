package expo.modules.ricecalwidgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.drawable.Icon
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews

/**
 * A widget as the launcher takes it: one picture, drawn by `WidgetArtist` at the
 * size the launcher gave it, under up to four invisible regions that can be tapped.
 */
object WidgetRenderer {
  private val ZONES = listOf(R.id.rc_zone_1, R.id.rc_zone_2, R.id.rc_zone_3, R.id.rc_zone_4)

  fun render(
    context: Context,
    kind: WidgetKind,
    snapshot: WidgetSnapshot?,
    options: Bundle?,
  ): RemoteViews {
    val (w, h) = size(context, kind, options)
    val views = RemoteViews(context.packageName, R.layout.rc_widget)
    fun picture(dark: Boolean) = Brush.bitmap(context, w, h) {
      WidgetArtist(it, kind, snapshot, dark, w, h).draw()
    }

    val night = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK ==
      Configuration.UI_MODE_NIGHT_YES
    val chosen = snapshot?.theme?.takeIf { it != "system" }
    if (chosen == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      // Both, and the launcher picks. A picture does not theme itself, and nothing
      // tells a widget that the phone has gone dark. Before Android 12 there is no
      // way to send two, and the card changes with the next redraw.
      views.setIcon(
        R.id.rc_picture,
        "setImageIcon",
        Icon.createWithBitmap(picture(false)),
        Icon.createWithBitmap(picture(true)),
      )
    } else {
      views.setImageViewBitmap(R.id.rc_picture, picture(if (chosen == null) night else chosen == "dark"))
    }
    views.setContentDescription(R.id.rc_picture, WidgetArtist.spoken(kind, snapshot))

    /*
     * The card is a target under the tiles. Android sends a tap to the deepest view
     * that takes one, so a tile still wins its own, and what this catches is
     * everything around them.
     *
     * Not on water: with two buttons on a small square, a tap that missed one is far
     * more likely to be a miss than a request to open the app, and opening the app is
     * the one outcome that widget exists to avoid.
     */
    if (kind != WidgetKind.WATER || snapshot == null) {
      views.setOnClickPendingIntent(
        R.id.rc_root, open(context, WidgetArtist.target(kind, snapshot), kind),
      )
    }

    val density = context.resources.displayMetrics.density
    val zones =
      WidgetArtist(Brush(context, Canvas(), density), kind, snapshot, night, w, h).zones()
    val count = zones?.let { maxOf(it.targets.size, it.add.size) } ?: 0
    views.setViewVisibility(R.id.rc_zones, if (count == 0) View.GONE else View.VISIBLE)
    ZONES.forEachIndexed { index, id ->
      views.setViewVisibility(id, if (index < count) View.VISIBLE else View.GONE)
    }
    if (zones == null) return views

    fun px(dp: Float) = (dp * density).toInt()
    views.setViewPadding(
      R.id.rc_zones, px(zones.left), px(zones.top), px(zones.right), px(zones.bottom),
    )
    zones.targets.take(ZONES.size).forEachIndexed { index, target ->
      views.setOnClickPendingIntent(ZONES[index], open(context, target, kind))
      views.setContentDescription(ZONES[index], label(snapshot, kind, index, target))
    }
    // A broadcast rather than a link: a drink is logged without the app opening.
    zones.add.forEachIndexed { index, ml ->
      views.setOnClickPendingIntent(ZONES[index], WaterActionReceiver.intent(context, ml))
      views.setContentDescription(ZONES[index], "+$ml ml")
    }
    return views
  }

  private fun label(snapshot: WidgetSnapshot?, kind: WidgetKind, index: Int, target: String) =
    when {
      kind == WidgetKind.QUICK_LOG -> snapshot?.actions?.getOrNull(index)?.label ?: target
      target == "camera" -> snapshot?.words?.snap ?: target
      else -> snapshot?.words?.search ?: target
    }

  /**
   * The frame the launcher gave this widget, in dp. It reports a range: upright, a
   * widget is as narrow and as tall as it gets. Nothing is reported for one that is
   * only now being placed, which is drawn at the size it asked for.
   */
  private fun size(context: Context, kind: WidgetKind, options: Bundle?): Pair<Float, Float> {
    val upright =
      context.resources.configuration.orientation != Configuration.ORIENTATION_LANDSCAPE
    val w = options?.getInt(
      if (upright) AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH
      else AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH,
    ) ?: 0
    val h = options?.getInt(
      if (upright) AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT
      else AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT,
    ) ?: 0
    return (if (w > 0) w.toFloat() else kind.width) to (if (h > 0) h.toFloat() else kind.height)
  }

  /**
   * A tap, as a `PendingIntent`.
   *
   * `FLAG_UPDATE_CURRENT` because the extras differ per widget and per tile:
   * without it the system hands back the first intent it ever made for this
   * request code, and every tile on the home screen would open the camera.
   * The request code is the target and the widget together, for the same
   * reason.
   */
  private fun open(context: Context, target: String, kind: WidgetKind): PendingIntent =
    PendingIntent.getActivity(
      context,
      "${kind.reported}:$target".hashCode(),
      WidgetStore.link(context, target, kind.reported),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
}
