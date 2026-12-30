package expo.modules.ricecalwidgets

import android.graphics.Color
import org.json.JSONArray
import org.json.JSONObject

/**
 * The colours one card is drawn in. They come from the app (`styles` in
 * `types.ts`), which works them out from the design tokens. `light` and `dark`
 * here are for a widget placed before the app has published anything.
 */
data class Paints(
  val surface: Int,
  val track: Int,
  val ink: Int,
  val heading: Int,
  val muted: Int,
  val accent: Int,
  val onAccent: Int,
  val soft: Int,
  val softLine: Int,
  val over: Int,
  val carbs: Int,
  val protein: Int,
  val fat: Int,
  val bowl: Int,
  /** A day over budget, on a grid of days, and a number on it. */
  val overDay: Int,
  val onOverDay: Int,
  /** The quick log tiles, fill then outline. */
  val tiles: List<Pair<Int, Int>>,
) {
  companion object {
    fun of(json: JSONObject) = Paints(
      surface = hex(json.getString("surface")),
      track = hex(json.getString("track")),
      ink = hex(json.getString("ink")),
      heading = hex(json.getString("heading")),
      muted = hex(json.getString("muted")),
      accent = hex(json.getString("accent")),
      onAccent = hex(json.getString("onAccent")),
      soft = hex(json.getString("soft")),
      softLine = hex(json.getString("softLine")),
      over = hex(json.getString("over")),
      carbs = hex(json.getString("carbs")),
      protein = hex(json.getString("protein")),
      fat = hex(json.getString("fat")),
      bowl = hex(json.getString("bowl")),
      overDay = hex(json.getString("overDay")),
      onOverDay = hex(json.getString("onOverDay")),
      tiles = json.getJSONArray("tiles").let { tiles ->
        (0 until tiles.length()).map {
          val pair: JSONArray = tiles.getJSONArray(it)
          hex(pair.getString(0)) to hex(pair.getString(1))
        }
      },
    )

    /** `#RRGGBB` or `#RRGGBBAA`, as the web writes it. Android's own order is alpha first. */
    fun hex(value: String): Int =
      if (value.length == 9) Color.parseColor("#${value.substring(7)}${value.substring(1, 7)}")
      else Color.parseColor(value)

    fun faded(colour: Int, opacity: Float): Int =
      Color.argb(
        (Color.alpha(colour) * opacity).toInt(),
        Color.red(colour),
        Color.green(colour),
        Color.blue(colour),
      )

    val light = builtIn("#FFFFFF", "#EDF1EE", "#1C2321", "#1B3A2B", "#6E7B74", "#2FBF71")
    val dark = builtIn("#1A2220", "#2E3936", "#F2F5F3", "#F2F5F3", "#8B9A94", "#38D07E")

    private fun builtIn(
      surface: String,
      track: String,
      ink: String,
      heading: String,
      muted: String,
      accent: String,
    ) = Paints(
      surface = hex(surface),
      track = hex(track),
      ink = hex(ink),
      heading = hex(heading),
      muted = hex(muted),
      accent = hex(accent),
      onAccent = hex(surface),
      soft = hex(track),
      softLine = hex(track),
      over = hex("#FF4D6D"),
      carbs = hex("#FFC145"),
      protein = hex("#FF4D6D"),
      fat = hex("#C98B5E"),
      bowl = hex(accent),
      overDay = hex("#FFC145"),
      onOverDay = hex("#3D2B14"),
      tiles = List(4) { hex(track) to hex(track) },
    )
  }
}
