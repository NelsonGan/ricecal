import SwiftUI
import WidgetKit

/**
 The colours one card is drawn in, as SwiftUI colours.

 They come from the app (`styles` in `types.ts`), which works them out from the
 design tokens. The two built-in palettes are what a document from before that,
 or no document at all, falls back to.
 */
struct Paint {
  var surface: Color
  var track: Color
  var ink: Color
  var heading: Color
  var muted: Color
  var accent: Color
  var onAccent: Color
  var soft: Color
  var softLine: Color
  var over: Color
  var carbs: Color
  var protein: Color
  var fat: Color
  var bowl: Color
  var overDay: Color
  var onOverDay: Color
  var tiles: [(fill: Color, line: Color)]

  init(_ colours: WidgetSnapshot.Colours) {
    surface = Palette.hex(colours.surface)
    track = Palette.hex(colours.track)
    ink = Palette.hex(colours.ink)
    heading = Palette.hex(colours.heading)
    muted = Palette.hex(colours.muted)
    accent = Palette.hex(colours.accent)
    onAccent = Palette.hex(colours.onAccent)
    soft = Palette.hex(colours.soft)
    softLine = Palette.hex(colours.softLine)
    over = Palette.hex(colours.over)
    carbs = Palette.hex(colours.carbs)
    protein = Palette.hex(colours.protein)
    fat = Palette.hex(colours.fat)
    bowl = Palette.hex(colours.bowl)
    overDay = Palette.hex(colours.overDay)
    onOverDay = Palette.hex(colours.onOverDay)
    tiles = colours.tiles.map { pair in
      (Palette.hex(pair.first ?? ""), Palette.hex(pair.last ?? ""))
    }
  }

  init(_ palette: Palette) {
    surface = palette.surface
    track = palette.track
    ink = palette.ink
    heading = palette.heading
    muted = palette.muted
    accent = palette.pandan
    onAccent = palette.onWater
    soft = palette.pandanSoft
    softLine = palette.pandanSoftLine
    over = palette.hibiscus
    carbs = palette.kaya
    protein = palette.hibiscus
    fat = palette.teh
    bowl = palette.pandan
    overDay = palette.kaya
    onOverDay = palette.kayaInk
    tiles = [
      (palette.pandanSoft, palette.pandanSoftLine), (palette.kayaSoft, palette.kayaSoftLine),
      (palette.hibiscusSoft, palette.hibiscusSoftLine), (palette.waterSoft, palette.waterSoftLine),
    ]
  }

  /**
   A tinted or clear home screen, and the lock screen.

   The system throws the hues away there and keeps only how opaque each thing is,
   so a track and the bar in it, both solid colours, came out as one white bar.
   Here the difference is opacity.
   */
  static let accented: Paint = {
    var paint = Paint(Palette.dark)
    paint.surface = .clear
    paint.track = .white.opacity(0.22)
    paint.ink = .white
    paint.heading = .white
    paint.muted = .white.opacity(0.7)
    paint.accent = .white
    paint.onAccent = .black
    paint.soft = .white.opacity(0.16)
    paint.softLine = .clear
    paint.over = .white
    paint.carbs = .white
    paint.protein = .white
    paint.fat = .white
    paint.bowl = .white
    paint.overDay = .white.opacity(0.55)
    paint.onOverDay = .white
    paint.tiles = Array(repeating: (Color.white.opacity(0.16), Color.clear), count: 4)
    return paint
  }()
}

/// Everything a card draws from. Handed down rather than looked up, so a card is
/// a function of it.
struct CardContext {
  let kind: RiceCalWidgetKind
  let snapshot: WidgetSnapshot
  let paint: Paint
  /// Inside the app's own Widgets pages, where nothing can be pressed.
  let preview: Bool
  /// The preview of a Pro widget on a free account. The badge takes the top right corner, so
  /// whatever a card has there stands aside.
  let locked: Bool
  /// The system is keeping only opacity. See `Paint.accented`.
  let accented: Bool

  var words: WidgetSnapshot.Words { snapshot.words ?? WidgetSnapshot.Words() }

  func option(_ key: String) -> String? { snapshot.styles?[kind.reported]?.options[key] }

  /// The headline figure, by the widget's `show` option.
  var showsEaten: Bool { option("show") == "eaten" }
  var figure: String { showsEaten ? snapshot.kcal.eaten : snapshot.kcal.left }
  var caption: String {
    if showsEaten { return words.eaten }
    return snapshot.kcal.over ? words.over : words.left
  }
  var bar: Color { snapshot.kcal.over ? paint.over : paint.accent }
}

private struct WidgetPreviewKey: EnvironmentKey {
  static let defaultValue = false
}

extension EnvironmentValues {
  var widgetPreview: Bool {
    get { self[WidgetPreviewKey.self] }
    set { self[WidgetPreviewKey.self] = newValue }
  }
}

/**
 A picture out of the shared store.

 A missing one draws nothing and holds its place: the app copies the pictures
 across after the document that names them, so a first render can be a moment
 ahead of them.
 */
struct WidgetArt: View {
  let key: String
  var fill = false

  var body: some View {
    if let image = RiceCalWidgetStore.art(key) ?? shipped {
      picture(Image(uiImage: image).resizable())
    } else {
      Color.clear
    }
  }

  /// The bowl on the placeholder, which is drawn when the store is empty: before the
  /// first launch, and after a sign-out has cleared it.
  private var shipped: UIImage? {
    key == "food__rice-bowl" ? UIImage(named: "wg-mark") : nil
  }

  @ViewBuilder
  private func picture(_ image: Image) -> some View {
    // A tinted home screen would flatten a drawing into a white silhouette.
    if #available(iOS 18.0, *) {
      image.widgetAccentedRenderingMode(.fullColor)
        .aspectRatio(contentMode: fill ? .fill : .fit)
    } else {
      image.aspectRatio(contentMode: fill ? .fill : .fit)
    }
  }
}
