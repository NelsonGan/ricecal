import SwiftUI
import WidgetKit

/**
 Any widget, from its kind and a document. The one view WidgetKit draws on the
 home screen and the app draws on its Widgets pages, which is why it is compiled
 into both.

 What every widget has in common is settled here: which palette, whether it is
 locked, what stands in when there is nothing to draw, and where a tap on the
 card goes.
 */
struct RiceCalWidgetView: View {
  let kind: RiceCalWidgetKind
  let snapshot: WidgetSnapshot?

  @Environment(\.colorScheme) private var colorScheme
  @Environment(\.widgetRenderingMode) private var renderingMode
  @Environment(\.widgetPreview) private var preview

  var body: some View {
    let accented = renderingMode != .fullColor
    let paint = accented ? .accented : self.paint
    content(paint: paint, accented: accented)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .overlay(alignment: .topTrailing) {
        if locked && preview && kind != .lock { ProBadge(dark: isDark) }
      }
      .widgetSurface(kind == .lock ? .clear : paint.surface, preview: preview)
      .widgetURL(target.map { WidgetLink.open(kind, target: $0) })
  }

  private var isDark: Bool {
    snapshot?.prefersDark(system: colorScheme == .dark) ?? (colorScheme == .dark)
  }

  private var paint: Paint {
    let dark = isDark
    if let style = snapshot?.styles?[kind.reported] {
      return Paint(dark ? style.dark : style.light)
    }
    return Paint(dark ? Palette.dark : Palette.light)
  }

  private var locked: Bool { snapshot?.pro == false && !kind.isFree }

  /**
   Where the card itself goes, under any tile that goes somewhere of its own.

   Nowhere on the water card once its presets are buttons: a tap that missed one is
   far more likely to be a miss than a request for a screen.
   */
  private var target: String? {
    if locked { return "pro" }
    if snapshot == nil { return "open" }
    switch kind {
    case .kcal, .bowl, .plate: return "camera"
    case .water:
      if #available(iOS 17.0, *) { return nil }
      return "water"
    case .weight: return "weight"
    default: return "open"
    }
  }

  @ViewBuilder
  private func content(paint: Paint, accented: Bool) -> some View {
    let words = snapshot?.words ?? WidgetSnapshot.Words()
    if kind == .lock {
      LockCard(snapshot: snapshot, locked: locked)
    } else if locked && !preview {
      // On a home screen, only that it is locked: a sample day there would read as this
      // person's own. What the widget looks like is on its page, which a tap opens.
      WidgetMessage(
        paint: paint, art: "system__crown", title: words.lockedTitle, message: words.lockedBody)
    } else if let snapshot {
      card(
        CardContext(
          kind: kind, snapshot: snapshot, paint: paint, preview: preview, locked: locked,
          accented: accented))
    } else {
      WidgetMessage(
        paint: paint, art: "food__rice-bowl", title: words.openTitle, message: words.openBody)
    }
  }

  @ViewBuilder
  private func card(_ card: CardContext) -> some View {
    let snapshot = card.snapshot
    let words = card.words
    switch kind {
    case .water: WaterCard(card: card)
    case .quickLog:
      // A document from before the app sent its doors has none to draw.
      if (snapshot.actions ?? []).isEmpty {
        waiting(card)
      } else {
        QuickLogCard(card: card)
      }
    case .weight:
      if let weight = snapshot.weight {
        WeightCard(card: card, weight: weight)
      } else {
        // Signed in and never weighed. Not something a chart can stand in for.
        WidgetMessage(
          paint: card.paint, art: "body__weighing-scale", title: words.noWeightTitle,
          message: words.noWeightBody)
      }
    case .streak:
      if let streak = snapshot.streak {
        StreakCard(card: card, streak: streak)
      } else {
        waiting(card)
      }
    case .rhythm:
      if let rhythm = snapshot.rhythm {
        RhythmCard(card: card, rhythm: rhythm)
      } else {
        waiting(card)
      }
    case .calendar:
      if let month = snapshot.calendar {
        CalendarCard(card: card, month: month)
      } else {
        waiting(card)
      }
    case .plate:
      if let plate = snapshot.plate {
        PlateCard(card: card, plate: plate)
      } else {
        WidgetMessage(
          paint: card.paint, art: "system__camera", title: words.noPlateTitle,
          message: words.noPlateBody)
      }
    default:
      if !snapshot.hasBudget {
        WidgetMessage(
          paint: card.paint, art: "food__rice-bowl", title: words.noBudgetTitle,
          message: words.noBudgetBody)
      } else {
        switch kind {
        case .bowl: BowlCard(card: card)
        case .macros: MacrosCard(card: card)
        case .day: DayCard(card: card)
        case .today: TodayCard(card: card)
        default: KcalCard(card: card)
        }
      }
    }
  }

  /// The history has not been published yet: the app was last open before Pro was.
  private func waiting(_ card: CardContext) -> some View {
    WidgetMessage(
      paint: card.paint, art: "food__rice-bowl", title: card.words.openTitle,
      message: card.words.openBody)
  }
}

/// The small mark on the app's preview of a widget that needs Pro, in the colours of the
/// app's own. Never on a home screen.
struct ProBadge: View {
  let dark: Bool

  var body: some View {
    Text("PRO")
      .font(WidgetFont.display(11))
      .foregroundStyle(Palette.hex(dark ? "1C6E44" : "7BE3AC"))
      .padding(.horizontal, 7)
      .frame(height: 18)
      .background(
        Capsule().fill(Palette.hex(dark ? "F2F5F3" : "1C2321"))
      )
      .padding(10)
      .accessibilityHidden(true)
  }
}

/// What a widget draws when it has nothing to draw.
struct WidgetMessage: View {
  let paint: Paint
  let art: String
  let title: String
  let message: String

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Spacer(minLength: 0)
      WidgetArt(key: art).frame(width: 34, height: 34)
      Text(title)
        .font(WidgetFont.display(17))
        .foregroundStyle(paint.heading)
        .lineLimit(2)
      Text(message)
        .font(WidgetFont.body(12))
        .foregroundStyle(paint.muted)
        .lineLimit(4)
      Spacer(minLength: 0)
    }
    .minimumScaleFactor(0.75)
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(16)
  }
}

/**
 The lock screen's three shapes, by one option: calories, water or protein. The
 system paints these in its own colour, so what is drawn is only light and faint.
 */
struct LockCard: View {
  let snapshot: WidgetSnapshot?
  let locked: Bool

  @Environment(\.widgetFamily) private var family
  @Environment(\.widgetPreview) private var preview

  var body: some View {
    if preview {
      // The two larger shapes, side by side on a dark ground like a lock screen.
      HStack(spacing: 22) {
        circle.frame(width: 76, height: 76)
        rectangle.frame(width: 172, height: 76)
      }
      .foregroundStyle(.white)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(
        LinearGradient(
          colors: [Palette.hex("1B8A4E"), Palette.hex("12261C")], startPoint: .topLeading,
          endPoint: .bottomTrailing))
    } else {
      switch family {
      case .accessoryRectangular: rectangle
      case .accessoryInline: Text(line)
      default: circle
      }
    }
  }

  private var words: WidgetSnapshot.Words { snapshot?.words ?? WidgetSnapshot.Words() }

  /// The figure, what it is, and how full.
  private var reading: (value: String, name: String, detail: String, fraction: Double)? {
    guard let snapshot, !locked else { return nil }
    switch snapshot.styles?["lock"]?.options["show"] {
    case "water":
      let water = snapshot.water
      return (water.label, words.water, water.goalLabel, water.fraction)
    case "protein":
      let protein = snapshot.macros.protein
      return (protein.label, words.protein, "", protein.fraction)
    default:
      guard snapshot.hasBudget else { return nil }
      return (
        snapshot.kcal.left, snapshot.kcal.over ? words.over : words.left, words.ofBudget,
        snapshot.kcal.fraction
      )
    }
  }

  private var line: String {
    guard let reading else { return locked ? words.lockedTitle : words.openTitle }
    return "\(reading.value) \(reading.name.lowercased())"
  }

  private var circle: some View {
    ZStack {
      WidgetArc(
        fraction: reading?.fraction ?? 0, thickness: 6, track: .white.opacity(0.25), fill: .white)
      if let reading {
        Text(reading.value)
          .font(WidgetFont.display(18))
          .lineLimit(1)
          .minimumScaleFactor(0.5)
          .padding(.horizontal, 9)
      } else {
        Image(systemName: locked ? "lock.fill" : "fork.knife").font(.system(size: 18))
      }
    }
  }

  private var rectangle: some View {
    VStack(alignment: .leading, spacing: 1) {
      if let reading {
        Text(reading.name)
          .font(WidgetFont.label(12))
          .opacity(0.75)
        HStack(alignment: .firstTextBaseline, spacing: 4) {
          Text(reading.value).font(WidgetFont.display(24)).layoutPriority(1)
          Text(reading.detail).font(WidgetFont.label(12)).opacity(0.75)
        }
        WidgetTicks(
          fraction: reading.fraction, height: 12, track: .white.opacity(0.25), fill: .white)
      } else {
        Text(locked ? words.lockedTitle : words.openTitle).font(WidgetFont.display(16))
        Text(locked ? words.lockedBody : words.openBody).font(WidgetFont.body(12)).opacity(0.75)
          .lineLimit(2)
      }
    }
    .lineLimit(1)
    .minimumScaleFactor(0.6)
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}
