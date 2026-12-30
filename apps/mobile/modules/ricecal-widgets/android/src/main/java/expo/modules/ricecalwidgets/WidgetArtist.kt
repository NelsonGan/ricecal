package expo.modules.ricecalwidgets

import android.graphics.Color
import expo.modules.ricecalwidgets.Brush.Align
import expo.modules.ricecalwidgets.Brush.Face
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/**
 * Where on a card a tap goes, as distances from its edges in dp. A row along the foot
 * has no `top`: it is held to the bottom of the widget, however tall the launcher
 * really made it. `add` is a drink to log; otherwise a link's target.
 */
data class Zones(
  val left: Float,
  val top: Float?,
  val right: Float,
  val bottom: Float,
  val targets: List<String> = emptyList(),
  val add: List<Int> = emptyList(),
)

/**
 * Every widget, drawn on a canvas: the home screen's (`WidgetRenderer`) and the
 * app's own Widgets pages (`WidgetPreviewView`), so the two cannot disagree. The
 * Kotlin half of `SmallCards.swift` and `WideCards.swift`.
 *
 * A canvas rather than a `RemoteViews` tree, because a tree's colours are compiled
 * resources: it could follow neither the app's own light or dark setting nor a
 * colour somebody chose, and could draw no ring, wave or bowl at all.
 *
 * The one rule is the app's: every number, word and verdict arrives decided.
 */
class WidgetArtist(
  private val brush: Brush,
  private val kind: WidgetKind,
  private val snapshot: WidgetSnapshot?,
  private val dark: Boolean,
  private val w: Float,
  private val h: Float,
  /** Inside the app's own Widgets pages. */
  private val preview: Boolean = false,
) {
  private val style = snapshot?.styles?.get(kind.reported)
  private val paint = style?.let { if (dark) it.dark else it.light }
    ?: if (dark) Paints.dark else Paints.light
  private val words = snapshot?.words ?: WidgetSnapshot.Words(null)

  private fun option(key: String) = style?.options?.get(key)

  /** The preview of a Pro widget on a free account, which wears a badge. */
  private val locked = preview && isLocked(kind, snapshot)

  private val eaten get() = option("show") == "eaten"

  fun draw() = brush.card(w, h, RADIUS, paint.surface) {
    when {
      snapshot == null -> message("food__rice-bowl", words.openTitle, words.openBody)
      // On a home screen, only that it is locked: a sample day there would read as this
      // person's own. What the widget looks like is on its page, which a tap opens.
      isLocked(kind, snapshot) && !preview ->
        message("system__crown", words.lockedTitle, words.lockedBody)
      else -> content(snapshot)
    }
    if (locked) badge(dark)
  }

  /**
   * The small mark on the app's preview of a widget that needs Pro, in the colours of the app's own. It has the
   * top right corner, so whatever a card draws there stands aside for it.
   */
  private fun badge(dark: Boolean) {
    val width = brush.measure("PRO", 11.5f, Face.DISPLAY) + 14
    val x = w - 10 - width
    brush.box(x, 10f, width, 19f, 9.5f, Paints.hex(if (dark) "#F2F5F3" else "#1C2321"))
    brush.text(
      "PRO", x + width / 2, 23.6f, 11.5f, Paints.hex(if (dark) "#1C6E44" else "#7BE3AC"),
      Face.DISPLAY, Align.CENTRE,
    )
  }

  private fun content(s: WidgetSnapshot) {
    when (kind) {
      WidgetKind.WATER -> water(s)
      // A document from before the app sent its doors has none to draw.
      WidgetKind.QUICK_LOG -> if (s.actions.isEmpty()) waiting() else quickLog(s)
      WidgetKind.WEIGHT -> s.weight?.let(::weight)
        // Signed in and never weighed. Not something a chart can stand in for.
        ?: message("body__weighing-scale", words.noWeightTitle, words.noWeightBody)
      WidgetKind.STREAK -> s.streak?.let(::streak) ?: waiting()
      WidgetKind.RHYTHM -> s.rhythm?.let(::rhythm) ?: waiting()
      WidgetKind.CALENDAR -> s.calendar?.let(::calendar) ?: waiting()
      WidgetKind.PLATE -> s.plate?.let { plate(s, it) }
        ?: message("system__camera", words.noPlateTitle, words.noPlateBody)
      else -> when {
        !s.hasBudget -> message("food__rice-bowl", words.noBudgetTitle, words.noBudgetBody)
        kind == WidgetKind.BOWL -> bowl(s)
        kind == WidgetKind.MACROS -> macros(s)
        kind == WidgetKind.DAY -> day(s)
        kind == WidgetKind.TODAY -> today(s)
        else -> kcal(s)
      }
    }
  }

  /** The history has not been published yet: the app was last open before Pro was. */
  private fun waiting() = message("food__rice-bowl", words.openTitle, words.openBody)

  private fun message(art: String, title: String, body: String) {
    val top = (h - 118f).coerceAtLeast(20f) / 2
    brush.art(art, PAD, top, 36f, 36f)
    brush.text(title, PAD, top + 60, 18f, paint.heading, Face.DISPLAY, max = w - PAD * 2)
    brush.paragraph(body, PAD, top + 68, w - PAD * 2, 12f, 4, paint.muted)
  }

  private fun figure(s: WidgetSnapshot) = if (eaten) s.kcal.eaten else s.kcal.left

  private fun caption(s: WidgetSnapshot) =
    if (eaten) words.eaten else if (s.kcal.over) words.over else words.left

  private fun bar(s: WidgetSnapshot) = if (s.kcal.over) paint.over else paint.accent

  private fun overline(value: String, x: Float, y: Float, max: Float = w - PAD * 2) =
    brush.text(value, x, y, 11f, paint.muted, max = max, spacing = 0.07f)

  /** A tile with a picture beside a word, for a button along the foot of a card. */
  private fun button(x: Float, y: Float, width: Float, height: Float, art: String, title: String) {
    brush.box(x, y, width, height, 16f, paint.soft, paint.softLine)
    val text = brush.measure(title, 14f, Face.DISPLAY).coerceAtMost(width - 44)
    val start = x + (width - text - 27) / 2
    brush.art(art, start, y + (height - 20) / 2, 20f, 20f)
    brush.text(title, start + 27, y + height / 2 + 5, 14f, paint.ink, Face.DISPLAY, max = text + 1)
  }

  private fun kcal(s: WidgetSnapshot) {
    overline(caption(s), PAD, 28f)
    val foot = h - PAD - BUTTON
    val middle = (36 + foot - 22) / 2 + 14
    val wide = brush.text(
      // A tall cell's spare height goes on the figure.
      figure(s), PAD, middle, (42 + (h - 190) * 0.4f).coerceIn(42f, 56f), paint.heading,
      // And gives way to the goal beside it, which is no use cut short.
      Face.DISPLAY, max = w - PAD * 2 - 5 - brush.measure(words.ofBudget, 11f),
    )
    brush.text(
      words.ofBudget, PAD + wide + 5, middle, 11f, paint.muted, max = w - PAD * 2 - wide - 5,
    )
    if (option("gauge") == "ticks") {
      brush.ticks(PAD, foot - 28, w - PAD * 2, 16f, s.kcal.fraction, paint.track, bar(s))
    } else {
      brush.bar(PAD, foot - 24, w - PAD * 2, 12f, s.kcal.fraction, paint.track, bar(s))
    }
    // Two, where iOS has one: an Android card can have a target per tile.
    val half = (w - PAD * 2 - GAP) / 2
    val buttons = listOf("system__camera" to words.snap, "ui__search" to words.search)
    buttons.forEachIndexed { index, (art, name) ->
      val x = PAD + index * (half + GAP)
      brush.box(x, foot, half, BUTTON, 16f, paint.soft, paint.softLine)
      // The word where the picture has not been copied across yet, or the button is blank.
      if (!brush.art(art, x + half / 2 - 12, foot + BUTTON / 2 - 12, 24f, 24f)) {
        brush.text(
          name, x + half / 2, foot + BUTTON / 2 + 4, 12f, paint.ink, align = Align.CENTRE,
          max = half - 8,
        )
      }
    }
  }

  private fun water(s: WidgetSnapshot) {
    wave(s.water.fraction, PI, Paints.faded(paint.accent, 0.28f))
    wave(s.water.fraction, 0.0, Paints.faded(paint.accent, 0.5f))
    overline(words.water, PAD, 28f)
    val wide = brush.text(
      s.water.label, PAD, 66f, 40f, paint.heading, Face.DISPLAY, max = w - PAD * 2 - 22,
    )
    brush.text(words.ml, PAD + wide + 4, 66f, 12f, paint.ink)
    brush.text(s.water.goalLabel, PAD, 84f, 12f, paint.ink, max = w - PAD * 2)
    val half = (w - PAD * 2 - GAP) / 2
    s.water.presets.take(2).forEachIndexed { index, ml ->
      val x = PAD + index * (half + GAP)
      brush.box(x, h - PAD - BUTTON, half, BUTTON, BUTTON / 2, paint.soft)
      brush.text(
        "+$ml", x + half / 2, h - PAD - BUTTON / 2 + 5.5f, 16f, paint.heading, Face.DISPLAY,
        Align.CENTRE, half - 10,
      )
    }
  }

  /** The surface of a glass of water. Never quite empty nor quite full, so it has one. */
  private fun wave(level: Double, phase: Double, colour: Int) = brush.shape(colour) {
    val y = h * (1 - (0.1f + level.coerceIn(0.0, 1.0).toFloat() * 0.78f))
    moveTo(0f, h)
    var x = 0f
    while (x <= w) {
      lineTo(x, y + 5 * sin(x / w * 2 * PI + phase).toFloat())
      x += 4
    }
    lineTo(w, y + 5 * sin(2 * PI + phase).toFloat())
    lineTo(w, h)
    close()
  }

  private fun bowl(s: WidgetSnapshot) {
    brush.text(figure(s), PAD, 40f, 32f, paint.heading, Face.DISPLAY, max = w - PAD * 2)
    overline(caption(s), PAD, 57f)
    val bowl = s.bowl ?: return
    val room = h - 66 - 14
    val width = minOf(w - PAD * 2, room * 1.36f)
    BowlArt(brush, paint, width, width / 1.36f)
      .draw((w - width) / 2, h - 14 - width / 1.36f, bowl, option("face") != "off")
  }

  private fun macros(s: WidgetSnapshot) {
    val radius = minOf(w, h) / 2 - 12
    val rings = listOf(s.carbs to paint.carbs, s.protein to paint.protein, s.fat to paint.fat)
    rings.forEachIndexed { index, (bar, colour) ->
      brush.arc(w / 2, h / 2, radius - index * 14, 11f, bar.fraction, paint.track, colour)
    }
    val (bar, name) = when (option("centre")) {
      "carbs" -> s.carbs to words.carbs
      "fat" -> s.fat to words.fat
      else -> s.protein to words.protein
    }
    brush.text(bar.label, w / 2, h / 2 + 5, 20f, paint.heading, Face.DISPLAY, Align.CENTRE, 52f)
    brush.text(name, w / 2, h / 2 + 17, 9.5f, paint.muted, align = Align.CENTRE, max = 48f)
  }

  private fun streak(streak: WidgetSnapshot.Streak) {
    brush.art(streak.art, PAD - 2, 16f, 50f, 50f)
    brush.text(streak.days, PAD + 54, 58f, 48f, paint.heading, Face.DISPLAY, max = w - PAD * 2 - 54)
    overline(streak.caption, PAD, 86f)
    brush.text(streak.best, PAD, 101f, 11f, paint.muted, max = w - PAD * 2)
    val step = (w - PAD * 2 - 15) / 6
    streak.week.forEachIndexed { index, (label, state) ->
      val x = PAD + 7.5f + index * step
      brush.text(label, x, h - PAD - 20, 10f, paint.muted, align = Align.CENTRE)
      val y = h - PAD - 7.5f
      when (state) {
        "hit" -> brush.circle(x, y, 7.5f, paint.accent)
        // Still to be won, so it is outlined in the colour it will fill with.
        "today" -> brush.circle(x, y, 7.5f, paint.accent, 2f)
        "ahead" -> brush.circle(x, y, 7.5f, paint.track, 2f)
        else -> brush.circle(x, y, 7.5f, paint.track)
      }
    }
  }

  private fun weight(weight: WidgetSnapshot.Weight) {
    var pill = 0f
    if (weight.change.isNotEmpty() && !locked) {
      pill = brush.measure(weight.change, 10f) + 14
      brush.box(
        w - PAD - pill, 15f, pill, 19f, 9.5f,
        if (weight.up) Paints.faded(paint.carbs, 0.3f) else paint.soft,
      )
      brush.text(weight.change, w - PAD - pill / 2, 28f, 10f, paint.ink, align = Align.CENTRE)
    }
    overline(words.weight, PAD, 28f, w - PAD * 2 - pill - 4)
    val wide = brush.text(
      weight.value, PAD, 68f, 38f, paint.heading, Face.DISPLAY, max = w - PAD * 2 - 20,
    )
    brush.text(weight.unit, PAD + wide + 4, 68f, 12f, paint.muted)
    brush.text(words.weightSpan, PAD, h - PAD, 10f, paint.muted, max = w - PAD * 2)
    if (option("chart") == "line") weightLine(weight.weeks) else weightBars(weight.weeks)
  }

  /** Bars scaled against each other. The current week is the one in colour. */
  private fun weightBars(weeks: List<Double>) {
    val top = 80f
    val tall = h - PAD - 16 - top
    val bar = (w - PAD * 2 - 5 * (WEEKS - 1)) / WEEKS
    weeks.forEachIndexed { index, value ->
      // A floor of a fifth, so the lightest week is still a bar.
      val height = tall * value.coerceIn(0.2, 1.0).toFloat()
      brush.box(
        PAD + index * (bar + 5), top + tall - height, bar, height, minOf(bar / 3, 5f),
        if (index == weeks.size - 1) paint.accent else paint.track,
      )
    }
  }

  private fun weightLine(weeks: List<Double>) {
    val top = 85f
    val tall = h - PAD - 21 - top
    val points = weeks.mapIndexed { index, value ->
      (PAD + 5 + (w - PAD * 2 - 10) * index / (WEEKS - 1)) to
        (top + tall * (1 - value.coerceIn(0.0, 1.0).toFloat()))
    }
    val last = points.lastOrNull() ?: return
    brush.shape(Paints.faded(paint.accent, 0.16f)) {
      moveTo(points.first().first, top + tall + 5)
      points.forEach { (x, y) -> lineTo(x, y) }
      lineTo(last.first, top + tall + 5)
      close()
    }
    brush.shape(paint.accent, 3f) {
      moveTo(points.first().first, points.first().second)
      points.drop(1).forEach { (x, y) -> lineTo(x, y) }
    }
    brush.circle(last.first, last.second, 5f, paint.accent)
  }

  private fun ring(s: WidgetSnapshot, cx: Float, cy: Float, size: Float) {
    brush.arc(cx, cy, size / 2, 12f, s.kcal.fraction, paint.track, bar(s))
    val room = size - 34
    brush.text(
      figure(s), cx, cy + size * 0.05f, size * 0.22f, paint.heading, Face.DISPLAY, Align.CENTRE, room,
    )
    brush.text(
      caption(s), cx, cy + size * 0.17f, size * 0.082f, paint.muted, align = Align.CENTRE,
      max = room - 6, spacing = 0.04f,
    )
  }

  private fun macro(
    x: Float, y: Float, width: Float, name: String, bar: WidgetSnapshot.Bar, colour: Int,
    grams: Boolean = false,
  ) {
    var room = width
    if (grams) {
      room -= brush.text(bar.label, x + width, y, 11.5f, paint.ink, align = Align.END) + 4
    }
    brush.text(name, x, y, if (grams) 11.5f else 10f, paint.muted, max = room)
    brush.bar(x, y + 5, width, 7f, bar.fraction, paint.track, colour)
  }

  private fun day(s: WidgetSnapshot) {
    val ring = dayRing()
    ring(s, PAD + ring / 2, h / 2, ring)
    val x = PAD * 2 + ring
    val room = w - x - PAD
    val top = (h - 128) / 2
    brush.text(words.total, x, top + 14, 15f, paint.heading, Face.DISPLAY, max = room)
    val third = (room - 16) / 3
    macro(x, top + 38, third, words.carbs, s.carbs, paint.carbs)
    macro(x + third + 8, top + 38, third, words.protein, s.protein, paint.protein)
    macro(x + (third + 8) * 2, top + 38, third, words.fat, s.fat, paint.fat)
    val half = (room - GAP) / 2
    button(x, top + 128 - 58, half, 50f, "system__camera", words.snap)
    button(x + half + GAP, top + 128 - 58, half, 50f, "ui__search", words.search)
  }

  private fun dayRing() = minOf(h - PAD * 2, w * 0.37f, 140f)

  private fun quickLog(s: WidgetSnapshot) {
    var room = w - PAD * 2
    if (s.hasBudget && !locked) {
      room -= 8 + brush.text(
        words.leftLine, w - PAD, 32f, 11.5f, paint.muted, align = Align.END, max = room * 0.5f,
      )
    }
    brush.text(words.logSomething, PAD, 33f, 17f, paint.heading, Face.DISPLAY, max = room)
    val doors = s.actions.take(4)
    val tile = (w - PAD * 2 - 10 * 3) / 4
    val tall = h - 45 - PAD
    doors.forEachIndexed { index, door ->
      val x = PAD + index * (tile + 10)
      val (fill, line) = paint.tiles.getOrNull(index) ?: (paint.soft to paint.softLine)
      brush.box(x, 45f, tile, tall, 16f, fill, line)
      brush.art(door.art, x + tile / 2 - 18, 45 + tall / 2 - 28, 36f, 36f)
      brush.text(
        door.label, x + tile / 2, 45 + tall / 2 + 24, 11.5f, paint.ink, align = Align.CENTRE,
        max = tile - 8,
      )
    }
  }

  private fun dayColour(state: Int) = when (state) {
    1 -> Paints.faded(paint.accent, 0.4f)
    2 -> Paints.faded(paint.accent, 0.7f)
    3 -> paint.accent
    4 -> paint.overDay
    0 -> paint.track
    else -> Color.TRANSPARENT
  }

  /** What a day's number is written in, over whatever `dayColour` put under it. */
  private fun number(state: Int) = when (state) {
    4 -> paint.onOverDay
    3 -> paint.onAccent
    1, 2 -> paint.ink
    else -> paint.muted
  }

  /** Half a year of days. The rows set the size, and the newest weeks that fit are drawn. */
  private fun rhythm(rhythm: WidgetSnapshot.Rhythm) {
    val right = if (locked) 40f else brush.text(
      rhythm.caption, w - PAD, 32f, 11.5f, paint.muted, align = Align.END, max = w * 0.5f,
    )
    brush.text(rhythm.title, PAD, 33f, 17f, paint.heading, Face.DISPLAY, max = w - PAD * 2 - right - 8)
    val gap = 3f
    val room = w - PAD * 2
    val side = (h - 44 - PAD - gap * 6) / 7
    val columns = ((room + gap) / (side + gap)).toInt().coerceAtLeast(1)
    val weeks = rhythm.weeks.takeLast(columns)
    // What the last column leaves over is shared out, so both edges line up.
    val step = if (weeks.size > 1 && weeks.size == columns) (room - side) / (weeks.size - 1) else side + gap
    val radius = if (option("shape") == "dot") side / 2 else side * 0.28f
    weeks.forEachIndexed { column, week ->
      val x = w - PAD - side - (weeks.size - 1 - column) * step
      week.forEachIndexed { row, state ->
        if (state >= 0) brush.box(x, 44 + row * (side + gap), side, side, radius, dayColour(state))
      }
    }
  }

  /** The last thing eaten, over a ruler of the day with every meal marked on it. */
  private fun plate(s: WidgetSnapshot, plate: WidgetSnapshot.Plate) {
    val foot = 70f
    brush.box(0f, 0f, w, h - foot, 0f, paint.soft)
    if (!brush.art(plate.photo, 0f, 0f, w, h - foot, fill = true)) {
      brush.art(plate.art, 0f, 8f, w, h - foot - 16)
    }
    val base = h - foot + 27
    val room = w - PAD * 2
    for (tick in 0..48) {
      val tall = tick % 12 == 0
      val x = PAD + 1 + (room - 2) * tick / 48
      brush.box(
        x - 0.5f, base - if (tall) 10f else 6f, 1f, if (tall) 10f else 6f, 0f,
        if (tall) paint.muted else Paints.faded(paint.muted, 0.45f),
      )
    }
    s.meals.forEachIndexed { index, at ->
      val tall = if (index == s.meals.size - 1) 17f else 12f
      val x = PAD + 2 + (room - 4) * at.coerceIn(0.0, 1.0).toFloat()
      brush.box(x - 2, base - tall, 4f, tall, 2f, paint.accent)
    }
    // The tall marks, named. A 24 hour figure needs no translating.
    listOf("00", "06", "12", "18", "24").forEachIndexed { index, hour ->
      val align = when (index) {
        0 -> Align.START
        4 -> Align.END
        else -> Align.CENTRE
      }
      brush.text(hour, PAD + room * index / 4, base + 10, 8.5f, paint.muted, align = align)
    }
    val detail = brush.text(
      plate.detail, w - PAD, h - 14, 12.5f, paint.muted, align = Align.END, max = room * 0.45f,
    )
    brush.text(plate.name, PAD, h - 14, 16f, paint.heading, Face.DISPLAY, max = room - detail - 8)
  }

  private fun today(s: WidgetSnapshot) {
    val over = s.kcal.over
    // Absent from a document the previous version wrote.
    val pill = if (words.verdict.isEmpty() || locked) 0f else brush.measure(words.verdict, 11.5f) + 20
    if (pill > 0) {
      brush.box(
        w - PAD - pill, 16f, pill, 24f, 12f,
        if (over) Paints.faded(paint.over, 0.14f) else paint.soft,
      )
      brush.text(
        words.verdict, w - PAD - pill / 2, 32f, 11.5f, if (over) paint.over else paint.ink,
        align = Align.CENTRE,
      )
    }
    brush.text(words.today, PAD, 35f, 20f, paint.heading, Face.DISPLAY, max = w - PAD * 2 - pill - 8)

    val ring = 116f
    ring(s, PAD + ring / 2, 52 + ring / 2, ring)
    val x = PAD + ring + 18
    val room = w - x - PAD
    macro(x, 70f, room, words.carbs, s.carbs, paint.carbs, true)
    macro(x, 107f, room, words.protein, s.protein, paint.protein, true)
    macro(x, 144f, room, words.fat, s.fat, paint.fat, true)
    brush.box(PAD, 180f, w - PAD * 2, 2f, 1f, paint.track)

    val foot = h - PAD - BUTTON
    if (s.entries.isEmpty()) {
      brush.text(words.nothingYet, PAD, 206f, 13f, paint.muted, max = w - PAD * 2)
    }
    // As many of the newest as the launcher's own cell height leaves room for.
    val rows = s.entries.takeLast(((foot - 190) / 24).toInt().coerceIn(0, s.entries.size))
    rows.forEachIndexed { index, meal ->
      val y = 205f + index * 24
      val unit = brush.text(words.kcal, w - PAD, y, 10f, paint.muted, align = Align.END)
      val figure = brush.text(
        meal.kcal, w - PAD - unit - 3, y, 14f, paint.ink, Face.DISPLAY, Align.END,
      )
      brush.text(meal.name, PAD, y, 13f, paint.ink, max = w - PAD * 2 - unit - figure - 14)
    }
    val half = (w - PAD * 2 - GAP) / 2
    button(PAD, foot, half, BUTTON, "system__camera", words.snap)
    button(PAD + half + GAP, foot, half, BUTTON, "ui__search", words.search)
  }

  private fun calendar(month: WidgetSnapshot.Month) {
    brush.text(month.title, PAD, 38f, 21f, paint.heading, Face.DISPLAY, max = w - PAD * 2)
    val column = (w - PAD * 2) / 7
    month.weekdays.forEachIndexed { index, label ->
      brush.text(label, PAD + column * (index + 0.5f), 62f, 11.5f, paint.muted, align = Align.CENTRE)
    }
    val rows = (month.cells.size + 6) / 7
    val row = (h - 70 - PAD + 4) / rows.coerceAtLeast(1)
    val size = minOf(column, row) - 3
    month.cells.forEachIndexed { index, cell ->
      if (cell.day.isEmpty()) return@forEachIndexed
      val cx = PAD + column * (index % 7 + 0.5f)
      val cy = 70 + row * (index / 7 + 0.5f)
      if (cell.art.isNotEmpty() && option("cells") != "dot") {
        val art = size - 4
        brush.art(cell.art, cx - art / 2, cy - art / 2, art, art)
      } else {
        if (cell.state > 0) brush.circle(cx, cy, size / 2 - 3, dayColour(cell.state))
        brush.text(
          cell.day, cx, cy + 4.6f, 13f, number(cell.state),
          align = Align.CENTRE,
        )
      }
      if (cell.today) brush.circle(cx, cy, size / 2, paint.accent, 2.5f)
    }
  }

  /** The regions of this card that go somewhere of their own. */
  fun zones(): Zones? {
    val s = snapshot ?: return null
    if (isLocked(kind, s)) return null
    return when (kind) {
      WidgetKind.KCAL -> if (!s.hasBudget) null
      else Zones(PAD, null, PAD, PAD, listOf("camera", "search"))
      WidgetKind.WATER -> Zones(PAD, null, PAD, PAD, add = s.water.presets.take(2))
      WidgetKind.DAY -> if (!s.hasBudget) null
      else {
        Zones(PAD * 2 + dayRing(), (h - 128) / 2 + 70, PAD, PAD, listOf("camera", "search"))
      }
      WidgetKind.TODAY -> if (!s.hasBudget) null
      else Zones(PAD, null, PAD, PAD, listOf("camera", "search"))
      WidgetKind.QUICK_LOG -> if (s.actions.isEmpty()) null
      else Zones(PAD, 45f, PAD, PAD, s.actions.take(4).map { it.target })
      else -> null
    }
  }

  companion object {
    private const val RADIUS = 26f
    private const val PAD = 16f
    private const val GAP = 8f
    const val BUTTON = 46f

    /**
     * The least room a card is laid out in, by the launcher's cells. A shorter or narrower
     * one is laid out at this and drawn smaller, since below it the lines run together.
     */
    fun least(kind: WidgetKind) = (if (kind.width > 200) 300f else 146f) to
      (if (kind.height > 200) 330f else 160f)

    /** How many weeks the chart is laid out for. Must match `WEEKS` in `snapshot.ts`. */
    private const val WEEKS = 8

    fun isLocked(kind: WidgetKind, snapshot: WidgetSnapshot?) =
      snapshot?.pro == false && !kind.isFree

    /** Where the card itself goes, under any tile that goes somewhere of its own. */
    fun target(kind: WidgetKind, snapshot: WidgetSnapshot?): String = when {
      isLocked(kind, snapshot) -> "pro"
      snapshot == null -> "open"
      kind == WidgetKind.BOWL || kind == WidgetKind.PLATE -> "camera"
      kind == WidgetKind.WEIGHT -> "weight"
      else -> "open"
    }

    /** What a screen reader says for the card, which is otherwise one picture. */
    fun spoken(kind: WidgetKind, snapshot: WidgetSnapshot?): String {
      val words = snapshot?.words ?: WidgetSnapshot.Words(null)
      if (snapshot == null) return "${words.openTitle}. ${words.openBody}"
      if (isLocked(kind, snapshot)) return "${words.lockedTitle}. ${words.lockedBody}"
      return when (kind) {
        WidgetKind.WATER -> "${words.water} ${snapshot.water.label} ${snapshot.water.goalLabel}"
        WidgetKind.WEIGHT ->
          snapshot.weight?.let { "${words.weight} ${it.value} ${it.unit}. ${it.change}" }
            ?: words.noWeightTitle
        WidgetKind.STREAK -> snapshot.streak?.let { "${it.days} ${it.caption}. ${it.best}" }
        WidgetKind.RHYTHM -> snapshot.rhythm?.let { "${it.title}. ${it.caption}" }
        WidgetKind.PLATE -> snapshot.plate?.let { "${it.name}. ${it.detail}" }
        WidgetKind.CALENDAR -> snapshot.calendar?.title
        WidgetKind.MACROS -> listOf(
          words.carbs to snapshot.carbs, words.protein to snapshot.protein, words.fat to snapshot.fat,
        ).joinToString { (name, bar) -> "$name ${bar.label}" }
        WidgetKind.QUICK_LOG -> words.logSomething
        else -> if (snapshot.hasBudget) words.leftLine else words.noBudgetTitle
      }?.takeIf { it.isNotEmpty() } ?: words.openTitle
    }
  }
}

/** The rice bowl. The Kotlin half of `WidgetBowl.swift`, and the same proportions. */
private class BowlArt(
  private val brush: Brush,
  private val paint: Paints,
  private val w: Float,
  private val h: Float,
) {
  fun draw(x: Float, y: Float, bowl: WidgetSnapshot.Bowl, face: Boolean) {
    val rim = y + h * 0.42f
    rice(x, rim, bowl.fill.coerceIn(0.0, 1.0).toFloat())
    brush.box(x + w * 0.32f, y + h * 0.91f, w * 0.36f, h * 0.09f, h * 0.045f, paint.bowl)
    brush.box(
      x + w * 0.32f, y + h * 0.91f, w * 0.36f, h * 0.09f, h * 0.045f, Color.argb(61, 0, 0, 0),
    )
    body(x + w * 0.03f, rim, w * 0.94f, h * 0.54f)
    brush.box(x, rim - h * 0.05f, w, h * 0.12f, h * 0.06f, paint.bowl)
    brush.box(
      x + w * 0.05f, rim - h * 0.03f, w * 0.9f, h * 0.03f, h * 0.015f, Color.argb(71, 255, 255, 255),
    )
    if (face) face(x + w * 0.29f, rim + h * 0.15f, w * 0.42f, h * 0.26f, bowl.mood)
  }

  private fun body(x: Float, y: Float, bw: Float, bh: Float) = brush.shape(paint.bowl) {
    moveTo(x, y)
    lineTo(x + bw, y)
    cubicTo(x + bw * 0.98f, y + bh * 0.62f, x + bw * 0.84f, y + bh, x + bw * 0.66f, y + bh)
    lineTo(x + bw * 0.34f, y + bh)
    cubicTo(x + bw * 0.16f, y + bh, x + bw * 0.02f, y + bh * 0.62f, x, y)
    close()
  }

  /** Grains heaped over the rim. Lower as the day is eaten, and gone past the budget. */
  private fun rice(x: Float, rim: Float, fill: Float) {
    if (fill <= 0.01f) return
    val tall = h * 0.42f * (0.22f + 0.7f * fill)
    val cx = x + w / 2
    val bumps = 9
    fun point(index: Int): Pair<Float, Float> {
      val angle = PI * (1 - index.toDouble() / bumps)
      return (cx + cos(angle).toFloat() * w * 0.4f) to (rim - sin(angle).toFloat() * tall)
    }
    val outline: android.graphics.Path.() -> Unit = {
      moveTo(point(0).first, point(0).second)
      for (index in 1..bumps) {
        val (ax, ay) = point(index - 1)
        val (bx, by) = point(index)
        val mx = (ax + bx) / 2
        val my = (ay + by) / 2
        // Pushed out from the centre, so every bump faces away from the heap.
        quadTo(mx + (mx - cx) * 0.16f, my + (my - rim) * 0.26f, bx, by)
      }
      close()
    }
    brush.shape(Paints.hex("#FFFDF6"), build = outline)
    brush.shape(Color.argb(26, 0, 0, 0), 1.5f, outline)
  }

  private fun face(x: Float, y: Float, fw: Float, fh: Float, mood: String) {
    val ink = Paints.hex("#1B3A2B")
    val line = maxOf(2f, fw * 0.055f)
    val size = fw * 0.14f
    for (side in listOf(0.14f, 0.86f)) {
      val cx = x + fw * side
      val cy = y + fh * 0.3f
      val blush = x + fw * if (side < 0.5f) 0.02f else 0.98f
      brush.oval(
        blush - fw * 0.085f, y + fh * 0.7f - fw * 0.05f, fw * 0.17f, fw * 0.1f,
        Paints.faded(Paints.hex("#FF4D6D"), if (mood == "sleepy") 0.2f else 0.38f),
      )
      when (mood) {
        "happy" -> brush.circle(cx, cy, size / 2, ink)
        "sleepy" -> brush.shape(ink, line) {
          moveTo(cx - size * 0.6f, cy)
          quadTo(cx, cy + size * 0.8f, cx + size * 0.6f, cy)
        }
        "full" -> brush.shape(ink, line) {
          moveTo(cx - size * 0.6f, cy + size * 0.3f)
          quadTo(cx, cy - size * 0.7f, cx + size * 0.6f, cy + size * 0.3f)
        }
        else -> brush.shape(ink, line) {
          val r = size * 0.45f
          moveTo(cx - r, cy - r)
          lineTo(cx + r, cy + r)
          moveTo(cx + r, cy - r)
          lineTo(cx - r, cy + r)
        }
      }
    }
    when (mood) {
      "sleepy" -> brush.circle(x + fw * 0.5f, y + fh * 0.66f + fw * 0.05f, fw * 0.05f + line / 2, ink, line)
      "over" -> brush.shape(ink, line) {
        moveTo(x + fw * 0.36f, y + fh * 0.8f)
        quadTo(x + fw * 0.43f, y + fh * 0.58f, x + fw * 0.5f, y + fh * 0.8f)
        quadTo(x + fw * 0.57f, y + fh * 1.02f, x + fw * 0.64f, y + fh * 0.8f)
      }
      else -> brush.shape(ink, line) {
        moveTo(x + fw * 0.34f, y + fh * 0.62f)
        quadTo(x + fw * 0.5f, y + fh * if (mood == "full") 1.25f else 1.05f, x + fw * 0.66f, y + fh * 0.62f)
      }
    }
  }
}
