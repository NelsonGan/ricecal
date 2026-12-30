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
import kotlin.math.sqrt

/**
 * A widget as the launcher takes it: one picture, drawn by `WidgetArtist` at the
 * size the launcher gave it, under up to four invisible regions that can be tapped.
 */
object WidgetRenderer {
  private val ZONES = listOf(R.id.rc_zone_1, R.id.rc_zone_2, R.id.rc_zone_3, R.id.rc_zone_4)
  private val FOOT = listOf(R.id.rc_foot_1, R.id.rc_foot_2)

  fun render(
    context: Context,
    kind: WidgetKind,
    snapshot: WidgetSnapshot?,
    options: Bundle?,
  ): RemoteViews {
    val (actualW, actualH) = size(context, kind, options)
    // A launcher with short cells: laid out at the least a card can be, drawn smaller.
    val (leastW, leastH) = WidgetArtist.least(kind)
    val fit = minOf(1f, actualW / leastW, actualH / leastH)
    val w = actualW / fit
    val h = actualH / fit
    val density = density(context, w, h) * fit

    val views = RemoteViews(context.packageName, R.layout.rc_widget)
    fun picture(dark: Boolean) = Brush.bitmap(context, w, h, density) {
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

    val zones =
      WidgetArtist(Brush(context, Canvas(), density), kind, snapshot, night, w, h).zones()
    val count = zones?.let { maxOf(it.targets.size, it.add.size) } ?: 0
    // Two places for them, and at most one is used. The row along the foot hangs from the
    // bottom edge, so it is under the drawn buttons whatever height the launcher settles on.
    val foot = zones != null && zones.top == null
    views.setViewVisibility(R.id.rc_zones, if (count > 0 && !foot) View.VISIBLE else View.GONE)
    views.setViewVisibility(R.id.rc_foot, if (foot) View.VISIBLE else View.GONE)
    if (zones == null) return views

    val ids = if (foot) FOOT else ZONES
    ids.forEachIndexed { index, id ->
      views.setViewVisibility(id, if (index < count) View.VISIBLE else View.GONE)
    }
    val real = context.resources.displayMetrics.density
    fun px(dp: Float) = (dp * fit * real).toInt()
    views.setViewPadding(
      if (foot) R.id.rc_foot else R.id.rc_zones,
      px(zones.left), px(zones.top ?: 0f), px(zones.right), px(zones.bottom),
    )
    zones.targets.take(ids.size).forEachIndexed { index, target ->
      views.setOnClickPendingIntent(ids[index], open(context, target, kind))
      views.setContentDescription(ids[index], label(snapshot, kind, index, target))
    }
    // A broadcast rather than a link: a drink is logged without the app opening.
    zones.add.take(ids.size).forEachIndexed { index, ml ->
      views.setOnClickPendingIntent(ids[index], WaterActionReceiver.intent(context, ml))
      views.setContentDescription(ids[index], "+$ml ml")
    }
    return views
  }

  /**
   * The phone's own, unless two pictures at that would be too much. The system refuses a
   * widget whose pictures come to more than one and a half screens, by throwing: a card
   * most of a small screen's size, sent light and dark, is over it. Drawn coarser it is
   * stretched back by the view.
   */
  private fun density(context: Context, w: Float, h: Float): Float {
    val metrics = context.resources.displayMetrics
    val most = metrics.widthPixels.toFloat() * metrics.heightPixels * 1.5f * 0.8f / 2
    return minOf(metrics.density, sqrt(most / (w * h)))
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
