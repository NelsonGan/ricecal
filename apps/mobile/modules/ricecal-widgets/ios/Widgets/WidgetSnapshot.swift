import Foundation

/**
 The app's `WidgetSnapshot`, as Swift reads it.

 Kept in step with `modules/ricecal-widgets/src/types.ts` by hand, which is
 exactly as fragile as it sounds, so the failure is made loud rather than
 quiet. `Codable` throws on a missing key, `load` below turns that into `nil`,
 and every widget draws its "open RiceCal" placeholder. A field renamed on one
 side produces blank widgets, not widgets confidently drawing zero.

 Everything the Pro widgets brought is OPTIONAL, because the store outlives the
 build that wrote it: a phone that updates the app overnight renders the old
 document until the app is next opened, and a required field would blank it.
 */
struct WidgetSnapshot: Codable {
  let version: Int
  let updatedAt: Double
  let date: String
  let theme: String
  let hasBudget: Bool
  let kcal: Kcal
  let macros: Macros
  let water: Water
  let weight: Weight?
  let entries: [Entry]

  let pro: Bool?
  let words: Words?
  let styles: [String: Style]?
  let bowl: Bowl?
  let streak: Streak?
  let rhythm: Rhythm?
  let plate: Plate?
  let meals: [Double]?
  let calendar: Month?
  let actions: [Door]?

  struct Kcal: Codable {
    let left: String
    let eaten: String
    let budget: String
    let fraction: Double
    let over: Bool
  }

  struct Bar: Codable {
    let fraction: Double
    /// The grams, "182g".
    let label: String
  }

  struct Macros: Codable {
    let carbs: Bar
    let protein: Bar
    let fat: Bar
  }

  struct Water: Codable {
    let ml: Int
    let goalMl: Int
    let label: String
    let goalLabel: String
    let fraction: Double
    let presets: [Int]?
  }

  struct Weight: Codable {
    let value: String
    let unit: String
    let change: String
    /// Whether the change is a gain. Missing reads as "not a gain".
    let up: Bool?
    let weeks: [Double]
  }

  struct Entry: Codable {
    let name: String
    let kcal: String
  }

  /// One appearance of one widget. `#RRGGBB` or `#RRGGBBAA`.
  struct Colours: Codable {
    let surface: String
    let track: String
    let ink: String
    let heading: String
    let muted: String
    let accent: String
    let onAccent: String
    let soft: String
    let softLine: String
    let over: String
    let carbs: String
    let protein: String
    let fat: String
    let bowl: String
    let overDay: String
    let onOverDay: String
    let tiles: [[String]]
  }

  struct Style: Codable {
    let light: Colours
    let dark: Colours
    let options: [String: String]
  }

  struct Bowl: Codable {
    let mood: String
    let fill: Double
  }

  struct Streak: Codable {
    struct Day: Codable {
      let label: String
      let state: String
    }
    let days: String
    let caption: String
    let best: String
    let art: String
    let week: [Day]
  }

  struct Rhythm: Codable {
    let title: String
    let caption: String
    let weeks: [[Int]]
  }

  struct Plate: Codable {
    let name: String
    let detail: String
    let art: String
    let photo: String
  }

  struct Month: Codable {
    struct Cell: Codable {
      let day: String
      let art: String
      let state: Int
      let today: Bool
    }
    let title: String
    let weekdays: [String]
    let cells: [Cell]
  }

  struct Door: Codable {
    let target: String
    let art: String
    let label: String
  }

  /**
   Every word printed, in the app's language. The values here are for a document
   from before the app sent that word, and for a widget with no document at all.

   A dictionary underneath rather than thirty stored properties: `Codable` throws on
   a missing one whatever its default, so a word added to a later version would have
   blanked every widget still holding this version's document.
   */
  struct Words: Codable {
    private var said: [String: String] = [:]

    init() {}

    init(from decoder: Decoder) throws {
      said = try decoder.singleValueContainer().decode([String: String].self)
    }

    func encode(to encoder: Encoder) throws {
      var container = encoder.singleValueContainer()
      try container.encode(said)
    }

    var left: String { said["left"] ?? "KCAL LEFT" }
    var over: String { said["over"] ?? "KCAL OVER" }
    var eaten: String { said["eaten"] ?? "KCAL EATEN" }
    var ofBudget: String { said["ofBudget"] ?? "" }
    var total: String { said["total"] ?? "" }
    var leftLine: String { said["leftLine"] ?? "" }
    var kcal: String { said["kcal"] ?? "kcal" }
    var water: String { said["water"] ?? "WATER" }
    var ml: String { said["ml"] ?? "ml" }
    var weight: String { said["weight"] ?? "WEIGHT" }
    var weightSpan: String { said["weightSpan"] ?? "" }
    var carbs: String { said["carbs"] ?? "Carbs" }
    var protein: String { said["protein"] ?? "Protein" }
    var fat: String { said["fat"] ?? "Fat" }
    var today: String { said["today"] ?? "Today" }
    var verdict: String { said["verdict"] ?? "" }
    var nothingYet: String { said["nothingYet"] ?? "Nothing logged yet" }
    var snap: String { said["snap"] ?? "Snap" }
    var search: String { said["search"] ?? "Search" }
    var logSomething: String { said["logSomething"] ?? "Log something" }
    var noBudgetTitle: String { said["noBudgetTitle"] ?? "No budget yet" }
    var noBudgetBody: String { said["noBudgetBody"] ?? "Answer a few questions and RiceCal works one out." }
    var noWeightTitle: String { said["noWeightTitle"] ?? "No weigh-ins" }
    var noWeightBody: String { said["noWeightBody"] ?? "Record one and the trend starts here." }
    var noPlateTitle: String { said["noPlateTitle"] ?? "No plates yet" }
    var noPlateBody: String { said["noPlateBody"] ?? "Your next meal goes here." }
    var lockedTitle: String { said["lockedTitle"] ?? "RiceCal Pro" }
    var lockedBody: String { said["lockedBody"] ?? "Tap to unlock this widget." }
    var openTitle: String { said["openTitle"] ?? "RiceCal" }
    var openBody: String { said["openBody"] ?? "Open the app to bring today across." }
  }

  /**
   How many bars the weight chart is laid out for. The chart divides its width by
   THIS rather than by however many arrived, so a short history is narrow bars at
   the left rather than a few fat ones filling the card. Must match `WEEKS` in
   `features/widgets/snapshot.ts`.
   */
  static let weeks = 8

  /// The only version this build understands. See `version` in `types.ts`.
  static let supportedVersion = 1

  /**
   What the app published for `day`, or nothing.

   Nothing covers a fresh install, a document this build cannot read, and one
   that is more than a day old. A document one day old is still good: the app
   wrote the next morning into it. See `RiceCalWidgetStore.snapshotJSON(on:)`.
   */
  static func load(on day: String = RiceCalWidgetStore.dayKey()) -> WidgetSnapshot? {
    RiceCalWidgetStore.snapshotJSON(on: day).flatMap(parse)
  }

  /// The invented day the phone's widget picker shows. Nothing before the app has run.
  static func sample() -> WidgetSnapshot? {
    RiceCalWidgetStore.sampleJSON().flatMap(parse)
  }

  static func parse(_ json: String) -> WidgetSnapshot? {
    guard let data = json.data(using: .utf8),
      let snapshot = try? JSONDecoder().decode(WidgetSnapshot.self, from: data),
      snapshot.version == supportedVersion
    else { return nil }
    return snapshot
  }

  /// Whether to draw the dark palette, given what the phone is doing.
  func prefersDark(system: Bool) -> Bool {
    switch theme {
    case "dark": return true
    case "light": return false
    default: return system
    }
  }
}
