package expo.modules.ricecalwidgets

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.text.TextPaint
import android.text.TextUtils

/**
 * A canvas measured in dp, with the few shapes the widgets are made of. The Kotlin
 * half of `WidgetPieces.swift`: it takes a fraction and draws it, and decides
 * nothing.
 */
class Brush(val context: Context, private val canvas: Canvas, private val density: Float) {
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val type = TextPaint(Paint.ANTI_ALIAS_FLAG)
  private val display get() = font(context, R.font.rc_baloo2_extrabold)
  private val label get() = font(context, R.font.rc_nunito_extrabold)

  enum class Face { DISPLAY, LABEL }
  enum class Align { START, CENTRE, END }

  private fun px(dp: Float) = dp * density

  fun rect(x: Float, y: Float, w: Float, h: Float) = RectF(px(x), px(y), px(x + w), px(y + h))

  fun box(x: Float, y: Float, w: Float, h: Float, radius: Float, colour: Int, line: Int = 0) {
    paint.style = Paint.Style.FILL
    paint.color = colour
    canvas.drawRoundRect(rect(x, y, w, h), px(radius), px(radius), paint)
    if (line != 0) {
      paint.style = Paint.Style.STROKE
      paint.strokeWidth = px(2f)
      paint.color = line
      canvas.drawRoundRect(
        rect(x + 1, y + 1, w - 2, h - 2), px(radius - 1), px(radius - 1), paint,
      )
    }
  }

  fun circle(cx: Float, cy: Float, radius: Float, colour: Int, stroke: Float = 0f) {
    paint.style = if (stroke > 0) Paint.Style.STROKE else Paint.Style.FILL
    paint.strokeWidth = px(stroke)
    paint.color = colour
    canvas.drawCircle(px(cx), px(cy), px(radius - stroke / 2), paint)
  }

  fun oval(x: Float, y: Float, w: Float, h: Float, colour: Int) {
    paint.style = Paint.Style.FILL
    paint.color = colour
    canvas.drawOval(rect(x, y, w, h), paint)
  }

  /** A ring, filled from the top and clockwise. */
  fun arc(cx: Float, cy: Float, radius: Float, thick: Float, fraction: Double, track: Int, fill: Int) {
    circle(cx, cy, radius, track, thick)
    val sweep = (fraction.coerceIn(0.0, 1.0) * 360).toFloat()
    if (sweep <= 0f) return
    paint.style = Paint.Style.STROKE
    paint.strokeWidth = px(thick)
    paint.strokeCap = Paint.Cap.ROUND
    paint.color = fill
    val r = radius - thick / 2
    canvas.drawArc(rect(cx - r, cy - r, r * 2, r * 2), -90f, sweep, false, paint)
    paint.strokeCap = Paint.Cap.BUTT
  }

  fun bar(x: Float, y: Float, w: Float, h: Float, fraction: Double, track: Int, fill: Int) {
    box(x, y, w, h, h / 2, track)
    val filled = w * fraction.coerceIn(0.0, 1.0).toFloat()
    // Never narrower than its own round ends, or a sliver draws as a lozenge.
    if (filled > 0) box(x, y, filled.coerceAtLeast(h), h, h / 2, fill)
  }

  /** The same bar as a row of ticks, the way a kitchen scale's dial is marked. */
  fun ticks(x: Float, y: Float, w: Float, h: Float, fraction: Double, track: Int, fill: Int) {
    val count = 24
    val filled = Math.round(fraction.coerceIn(0.0, 1.0) * count).toInt()
    for (index in 0 until count) {
      val tall = if (index == filled - 1) h else h * 0.7f
      box(
        x + (w - 3) * index / (count - 1), y + (h - tall) / 2, 3f, tall, 1.5f,
        if (index < filled) fill else track,
      )
    }
  }

  /** `build` works in dp; the path is scaled on the way to the canvas. */
  fun shape(colour: Int, stroke: Float = 0f, build: Path.() -> Unit) {
    val path = Path().apply(build)
    path.transform(android.graphics.Matrix().apply { setScale(density, density) })
    paint.style = if (stroke > 0) Paint.Style.STROKE else Paint.Style.FILL
    paint.strokeWidth = px(stroke)
    paint.strokeCap = Paint.Cap.ROUND
    paint.strokeJoin = Paint.Join.ROUND
    paint.color = colour
    canvas.drawPath(path, paint)
    paint.strokeCap = Paint.Cap.BUTT
  }

  /**
   * One line of type with its baseline at `y`. Too long for `max`, it shrinks to
   * seven tenths and then loses its end. Answers how wide it came out.
   */
  fun text(
    value: String,
    x: Float,
    y: Float,
    size: Float,
    colour: Int,
    face: Face = Face.LABEL,
    align: Align = Align.START,
    max: Float = Float.MAX_VALUE,
    spacing: Float = 0f,
  ): Float {
    if (value.isEmpty()) return 0f
    style(face, size, spacing)
    val room = if (max == Float.MAX_VALUE) max else px(max)
    var width = type.measureText(value)
    if (width > room) {
      // A shade under what fits: type does not scale evenly, and a line shrunk to the
      // very width measured a hair over it, and lost its end after all.
      type.textSize *= (room / width * 0.97f).coerceAtLeast(0.7f)
      width = type.measureText(value)
    }
    val shown =
      if (width > room) TextUtils.ellipsize(value, type, room, TextUtils.TruncateAt.END).toString()
      else value
    width = type.measureText(shown)
    type.color = colour
    val left = when (align) {
      Align.START -> px(x)
      Align.CENTRE -> px(x) - width / 2
      Align.END -> px(x) - width
    }
    canvas.drawText(shown, left, px(y), type)
    return width / density
  }

  fun measure(value: String, size: Float, face: Face = Face.LABEL): Float {
    style(face, size, 0f)
    return type.measureText(value) / density
  }

  private fun style(face: Face, size: Float, spacing: Float) {
    type.typeface = if (face == Face.DISPLAY) display else label
    type.textSize = px(size)
    type.letterSpacing = spacing
  }

  /** A sentence over as many as `lines` lines. Answers the baseline under the last. */
  fun paragraph(value: String, x: Float, y: Float, w: Float, size: Float, lines: Int, colour: Int): Float {
    style(Face.LABEL, size, 0f)
    type.color = colour
    val layout = android.text.StaticLayout.Builder
      .obtain(value, 0, value.length, type, px(w).toInt().coerceAtLeast(1))
      .setMaxLines(lines)
      .setEllipsize(TextUtils.TruncateAt.END)
      .setIncludePad(false)
      .build()
    canvas.save()
    canvas.translate(px(x), px(y))
    layout.draw(canvas)
    canvas.restore()
    return y + layout.height / density
  }

  /** A picture out of the store. A missing one draws nothing, and answers false. */
  fun art(
    key: String, x: Float, y: Float, w: Float, h: Float, fill: Boolean = false,
  ): Boolean {
    val picture = ArtStore.read(context, key) ?: return false
    val target = rect(x, y, w, h)
    val byWidth = target.width() / picture.width
    val byHeight = target.height() / picture.height
    val scale = if (fill) maxOf(byWidth, byHeight) else minOf(byWidth, byHeight)
    val halfW = picture.width * scale / 2
    val halfH = picture.height * scale / 2
    paint.isFilterBitmap = true
    paint.color = android.graphics.Color.BLACK
    canvas.save()
    canvas.clipRect(target)
    canvas.drawBitmap(
      picture, null,
      RectF(
        target.centerX() - halfW, target.centerY() - halfH,
        target.centerX() + halfW, target.centerY() + halfH,
      ),
      paint,
    )
    canvas.restore()
    return true
  }

  /** Everything `draw` paints is kept inside a rounded card. */
  fun card(w: Float, h: Float, radius: Float, colour: Int, draw: () -> Unit) {
    val clip = Path().apply { addRoundRect(rect(0f, 0f, w, h), px(radius), px(radius), Path.Direction.CW) }
    box(0f, 0f, w, h, radius, colour)
    canvas.save()
    canvas.clipPath(clip)
    draw()
    canvas.restore()
  }

  companion object {
    /**
     * A bundled font, or the platform's own. The fallback is for a build where the
     * Gradle copy task did not run: a widget in the wrong typeface is a bug worth
     * seeing, and a crash on a home screen is not.
     */
    private fun font(context: Context, id: Int): Typeface = fonts.getOrPut(id) {
      runCatching { context.resources.getFont(id) }.getOrDefault(Typeface.DEFAULT_BOLD)
    }

    private val fonts = java.util.concurrent.ConcurrentHashMap<Int, Typeface>()

    /** A card laid out at `w` by `h` dp, `density` pixels to each. */
    fun bitmap(context: Context, w: Float, h: Float, density: Float, draw: (Brush) -> Unit): Bitmap {
      val bitmap = Bitmap.createBitmap(
        (w * density).toInt().coerceAtLeast(1),
        (h * density).toInt().coerceAtLeast(1),
        Bitmap.Config.ARGB_8888,
      )
      draw(Brush(context, Canvas(bitmap), density))
      return bitmap
    }
  }
}
