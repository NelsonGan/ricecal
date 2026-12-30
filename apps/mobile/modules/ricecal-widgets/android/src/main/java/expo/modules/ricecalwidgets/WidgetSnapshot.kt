package expo.modules.ricecalwidgets

import org.json.JSONArray
import org.json.JSONObject

/**
 * The app's `WidgetSnapshot`, as Kotlin reads it.
 *
 * Kept in step with `modules/ricecal-widgets/src/types.ts` by hand, exactly as
 * fragile as the Swift copy, so the failure is made loud in the same way: `parse`
 * returns null for anything it cannot read whole, and a null snapshot draws the
 * "open RiceCal" placeholder.
 *
 * What the Pro widgets brought is nullable, because the store outlives the build
 * that wrote it: a phone that updates overnight draws the old document until the
 * app is next opened.
 *
 * `org.json` rather than a parser with a dependency behind it. This runs inside
 * a broadcast receiver with a few milliseconds to live.
 */
data class WidgetSnapshot(
  val theme: String,
  val hasBudget: Boolean,
  val kcal: Kcal,
  val carbs: Bar,
  val protein: Bar,
  val fat: Bar,
  val water: Water,
  val weight: Weight?,
  val entries: List<Entry>,
  val pro: Boolean?,
  val words: Words,
  val styles: Map<String, Style>,
  val bowl: Bowl?,
  val streak: Streak?,
  val rhythm: Rhythm?,
  val plate: Plate?,
  val meals: List<Double>,
  val calendar: Month?,
  val actions: List<Door>,
) {
  data class Kcal(
    val left: String,
    val eaten: String,
    val fraction: Double,
    val over: Boolean,
  )

  /** `label` is the grams, "182g". */
  data class Bar(val fraction: Double, val label: String)

  data class Water(
    val label: String,
    val goalLabel: String,
    val fraction: Double,
    val presets: List<Int>,
  )

  data class Weight(
    val value: String,
    val unit: String,
    val change: String,
    val up: Boolean,
    val weeks: List<Double>,
  )

  data class Entry(val name: String, val kcal: String)

  data class Style(val light: Paints, val dark: Paints, val options: Map<String, String>)

  data class Bowl(val mood: String, val fill: Double)

  data class Streak(
    val days: String,
    val caption: String,
    val best: String,
    val art: String,
    /** Label, then `hit`, `miss`, `today` or `ahead`. */
    val week: List<Pair<String, String>>,
  )

  data class Rhythm(val title: String, val caption: String, val weeks: List<List<Int>>)

  data class Plate(val name: String, val detail: String, val art: String, val photo: String)

  data class Month(val title: String, val weekdays: List<String>, val cells: List<Cell>)

  data class Cell(val day: String, val art: String, val state: Int, val today: Boolean)

  data class Door(val target: String, val art: String, val label: String)

  /** Every word printed. English only where there is no document to read it from. */
  class Words(private val json: JSONObject?) {
    private fun word(key: String, otherwise: String) =
      json?.optString(key)?.takeIf { it.isNotEmpty() } ?: otherwise

    val left get() = word("left", "KCAL LEFT")
    val over get() = word("over", "KCAL OVER")
    val eaten get() = word("eaten", "KCAL EATEN")
    val ofBudget get() = word("ofBudget", "")
    val total get() = word("total", "")
    val leftLine get() = word("leftLine", "")
    val kcal get() = word("kcal", "kcal")
    val water get() = word("water", "WATER")
    val ml get() = word("ml", "ml")
    val weight get() = word("weight", "WEIGHT")
    val weightSpan get() = word("weightSpan", "")
    val carbs get() = word("carbs", "Carbs")
    val protein get() = word("protein", "Protein")
    val fat get() = word("fat", "Fat")
    val today get() = word("today", "Today")
    val verdict get() = word("verdict", "")
    val nothingYet get() = word("nothingYet", "Nothing logged yet")
    val snap get() = word("snap", "Snap")
    val search get() = word("search", "Search")
    val logSomething get() = word("logSomething", "Log something")
    val noBudgetTitle get() = word("noBudgetTitle", "No budget yet")
    val noBudgetBody
      get() = word("noBudgetBody", "Answer a few questions and RiceCal works one out.")
    val noWeightTitle get() = word("noWeightTitle", "No weigh-ins")
    val noWeightBody get() = word("noWeightBody", "Record one and the trend starts here.")
    val noPlateTitle get() = word("noPlateTitle", "No plates yet")
    val noPlateBody get() = word("noPlateBody", "Your next meal goes here.")
    val lockedTitle get() = word("lockedTitle", "RiceCal Pro")
    val lockedBody get() = word("lockedBody", "Tap to unlock this widget.")
    val openTitle get() = word("openTitle", "RiceCal")
    val openBody get() = word("openBody", "Open the app to bring today across.")
  }

  companion object {
    /** The only version this build understands. See `version` in `types.ts`. */
    private const val SUPPORTED_VERSION = 1

    fun parse(json: String): WidgetSnapshot? =
      runCatching { JSONObject(json) }.getOrNull()?.let(::parse)

    fun parse(root: JSONObject): WidgetSnapshot? = runCatching {
      if (root.getInt("version") != SUPPORTED_VERSION) return null
      val kcal = root.getJSONObject("kcal")
      val macros = root.getJSONObject("macros")
      val water = root.getJSONObject("water")

      WidgetSnapshot(
        theme = root.getString("theme"),
        hasBudget = root.getBoolean("hasBudget"),
        kcal = Kcal(
          left = kcal.getString("left"),
          eaten = kcal.getString("eaten"),
          fraction = kcal.getDouble("fraction"),
          over = kcal.getBoolean("over"),
        ),
        carbs = bar(macros.getJSONObject("carbs")),
        protein = bar(macros.getJSONObject("protein")),
        fat = bar(macros.getJSONObject("fat")),
        water = Water(
          label = water.getString("label"),
          goalLabel = water.getString("goalLabel"),
          fraction = water.getDouble("fraction"),
          presets = water.optJSONArray("presets")?.map { getInt(it) } ?: listOf(250, 500),
        ),
        // Genuinely absent on an account nobody has ever weighed, which is not
        // a parse failure and must not be treated as one.
        weight = root.optJSONObject("weight")?.let {
          Weight(
            value = it.getString("value"),
            unit = it.getString("unit"),
            change = it.getString("change"),
            up = it.optBoolean("up", false),
            weeks = it.getJSONArray("weeks").map { index -> getDouble(index) },
          )
        },
        entries = root.getJSONArray("entries").objects {
          Entry(it.getString("name"), it.getString("kcal"))
        },
        pro = if (root.isNull("pro")) null else root.getBoolean("pro"),
        words = Words(root.optJSONObject("words")),
        styles = root.optJSONObject("styles")?.let { styles ->
          styles.keys().asSequence().associateWith { kind ->
            val style = styles.getJSONObject(kind)
            val options = style.getJSONObject("options")
            Style(
              light = Paints.of(style.getJSONObject("light")),
              dark = Paints.of(style.getJSONObject("dark")),
              options = options.keys().asSequence().associateWith { options.getString(it) },
            )
          }
        } ?: emptyMap(),
        bowl = root.optJSONObject("bowl")?.let { Bowl(it.getString("mood"), it.getDouble("fill")) },
        streak = root.optJSONObject("streak")?.let {
          Streak(
            days = it.getString("days"),
            caption = it.getString("caption"),
            best = it.getString("best"),
            art = it.getString("art"),
            week = it.getJSONArray("week").objects { day ->
              day.getString("label") to day.getString("state")
            },
          )
        },
        rhythm = root.optJSONObject("rhythm")?.let {
          Rhythm(
            title = it.getString("title"),
            caption = it.getString("caption"),
            weeks = it.getJSONArray("weeks").map { week ->
              getJSONArray(week).map { day -> getInt(day) }
            },
          )
        },
        plate = root.optJSONObject("plate")?.let {
          Plate(
            name = it.getString("name"),
            detail = it.getString("detail"),
            art = it.getString("art"),
            photo = it.getString("photo"),
          )
        },
        meals = root.optJSONArray("meals")?.map { getDouble(it) } ?: emptyList(),
        calendar = root.optJSONObject("calendar")?.let {
          Month(
            title = it.getString("title"),
            weekdays = it.getJSONArray("weekdays").map { index -> getString(index) },
            cells = it.getJSONArray("cells").objects { cell ->
              Cell(
                day = cell.getString("day"),
                art = cell.getString("art"),
                state = cell.getInt("state"),
                today = cell.getBoolean("today"),
              )
            },
          )
        },
        actions = root.optJSONArray("actions")?.objects {
          Door(it.getString("target"), it.getString("art"), it.getString("label"))
        } ?: emptyList(),
      )
    }.getOrNull()

    private fun bar(json: JSONObject) = Bar(json.getDouble("fraction"), json.getString("label"))

    private inline fun <T> JSONArray.map(read: JSONArray.(Int) -> T): List<T> =
      (0 until length()).map { read(it) }

    private inline fun <T> JSONArray.objects(read: (JSONObject) -> T): List<T> =
      (0 until length()).map { read(getJSONObject(it)) }
  }
}
