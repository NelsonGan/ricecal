import SwiftUI
import WidgetKit

/*
 The medium and large widgets. These families take a `Link` per region, so a tile
 opens what it names. A `Link` claims its own region and nothing claims what is
 between them, so every card also has a `widgetURL` underneath
 (`RiceCalWidgetView`).
 */

/// A region that opens one screen. Plain content inside the app's own pages.
struct Door<Content: View>: View {
  let card: CardContext
  let target: String
  @ViewBuilder let content: Content

  var body: some View {
    if card.preview {
      content
    } else {
      Link(destination: WidgetLink.open(card.kind, target: target)) { content }
    }
  }
}

private struct SnapAndSearch: View {
  let card: CardContext

  var body: some View {
    HStack(spacing: 8) {
      Door(card: card, target: "camera") {
        WidgetTile(
          art: "system__camera", title: card.words.snap, fill: card.paint.soft,
          line: card.paint.softLine, ink: card.paint.ink, beside: true)
      }
      Door(card: card, target: "search") {
        WidgetTile(
          art: "ui__search", title: card.words.search, fill: card.paint.soft,
          line: card.paint.softLine, ink: card.paint.ink, beside: true)
      }
    }
  }
}

private struct MacroBars: View {
  let card: CardContext
  var showGrams = false

  var body: some View {
    let macros = card.snapshot.macros
    Group {
      WidgetMacroBar(
        name: card.words.carbs, bar: macros.carbs, colour: card.paint.carbs, paint: card.paint,
        showGrams: showGrams)
      WidgetMacroBar(
        name: card.words.protein, bar: macros.protein, colour: card.paint.protein,
        paint: card.paint, showGrams: showGrams)
      WidgetMacroBar(
        name: card.words.fat, bar: macros.fat, colour: card.paint.fat, paint: card.paint,
        showGrams: showGrams)
    }
  }
}

/// DAY: the ring, the macros, and two ways into logging.
struct DayCard: View {
  let card: CardContext

  var body: some View {
    HStack(spacing: 16) {
      WidgetRing(card: card, size: 118, thickness: 12)
      VStack(alignment: .leading, spacing: 10) {
        Text(card.words.total)
          .font(WidgetFont.display(15))
          .foregroundStyle(card.paint.heading)
          .lineLimit(1)
          .minimumScaleFactor(0.7)
        HStack(spacing: 8) { MacroBars(card: card) }
        SnapAndSearch(card: card).frame(height: 42)
      }
    }
    .padding(16)
    .frame(maxHeight: .infinity)
  }
}

/// QUICK LOG: four doors, chosen in the app.
struct QuickLogCard: View {
  let card: CardContext

  var body: some View {
    VStack(alignment: .leading, spacing: 11) {
      HStack {
        Text(card.words.logSomething)
          .font(WidgetFont.display(16))
          .foregroundStyle(card.paint.heading)
        Spacer(minLength: 6)
        // The one widget that works on an account with no budget: the doors are
        // there whether or not a target has been computed.
        if card.snapshot.hasBudget && !card.locked {
          Text(card.words.leftLine)
            .font(WidgetFont.label(11))
            .foregroundStyle(card.paint.muted)
        }
      }
      .lineLimit(1)
      .minimumScaleFactor(0.7)
      HStack(spacing: 10) {
        ForEach(Array((card.snapshot.actions ?? []).prefix(4).enumerated()), id: \.offset) {
          index, door in
          let tile = card.paint.tiles.indices.contains(index) ? card.paint.tiles[index] : nil
          Door(card: card, target: door.target) {
            WidgetTile(
              art: door.art, title: door.label, fill: tile?.fill ?? card.paint.soft,
              line: tile?.line ?? card.paint.softLine, ink: card.paint.ink)
          }
        }
      }
    }
    .padding(16)
  }
}

/// RHYTHM: half a year of days. Deeper is closer to the budget; the odd colour is over it.
struct RhythmCard: View {
  let card: CardContext
  let rhythm: WidgetSnapshot.Rhythm

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(alignment: .firstTextBaseline) {
        Text(rhythm.title)
          .font(WidgetFont.display(16))
          .foregroundStyle(card.paint.heading)
        Spacer(minLength: 6)
        if !card.locked {
          Text(rhythm.caption)
            .font(WidgetFont.label(11))
            .foregroundStyle(card.paint.muted)
        }
      }
      .lineLimit(1)
      .minimumScaleFactor(0.7)
      GeometryReader { geometry in
        // The rows set the size, and as many of the newest weeks as fit are drawn.
        let gap: CGFloat = 3
        // Never below nothing: a preview is first laid out in no room at all.
        let side = max((geometry.size.height - gap * 6) / 7, 1)
        let columns = max(Int((geometry.size.width + gap) / (side + gap)), 1)
        let weeks = Array(rhythm.weeks.suffix(columns))
        // What the last column leaves over is shared out, so both edges line up.
        let spread =
          weeks.count > 1
          ? (geometry.size.width - side * CGFloat(weeks.count)) / CGFloat(weeks.count - 1) : gap
        HStack(spacing: weeks.count == columns ? spread : gap) {
          ForEach(Array(weeks.enumerated()), id: \.offset) { _, week in
            VStack(spacing: gap) {
              ForEach(Array(week.enumerated()), id: \.offset) { _, state in
                RoundedRectangle(
                  cornerRadius: card.option("shape") == "dot" ? side / 2 : side * 0.28,
                  style: .continuous
                )
                .fill(card.dayColour(state))
                .frame(width: side, height: side)
              }
            }
          }
        }
        .frame(maxWidth: .infinity, alignment: .trailing)
      }
    }
    .padding(16)
  }
}

extension CardContext {
  /// A day's square. See `WidgetRhythm.weeks` in `types.ts` for the numbers.
  func dayColour(_ state: Int) -> Color {
    switch state {
    case 1: return paint.accent.opacity(0.4)
    case 2: return paint.accent.opacity(0.7)
    case 3: return paint.accent
    case 4: return paint.overDay
    case 0: return paint.track
    default: return .clear
    }
  }
}

/**
 PLATE: the last thing eaten, over a ruler of the day with every meal marked on it.
 The newest mark is the tall one.
 */
struct PlateCard: View {
  let card: CardContext
  let plate: WidgetSnapshot.Plate

  var body: some View {
    VStack(spacing: 0) {
      Color.clear
        .overlay {
          if RiceCalWidgetStore.hasArt(plate.photo) {
            WidgetArt(key: plate.photo, fill: true)
          } else {
            // A drawing is not a photograph: it stands on a coloured ground.
            WidgetArt(key: plate.art).padding(.vertical, 8)
          }
        }
        .background(card.paint.soft)
        .clipped()
      VStack(spacing: 2) {
        ruler
        hours
        HStack(alignment: .firstTextBaseline, spacing: 8) {
          Text(plate.name)
            .font(WidgetFont.display(15))
            .foregroundStyle(card.paint.heading)
          Spacer(minLength: 4)
          Text(plate.detail)
            .font(WidgetFont.label(12))
            .foregroundStyle(card.paint.muted)
            .layoutPriority(1)
        }
        .lineLimit(1)
      }
      .padding(EdgeInsets(top: 8, leading: 16, bottom: 9, trailing: 16))
    }
  }

  /// The ruler's tall marks, named. A 24 hour figure needs no translating.
  private var hours: some View {
    HStack(spacing: 0) {
      ForEach([0, 6, 12, 18, 24], id: \.self) { hour in
        if hour > 0 { Spacer(minLength: 0) }
        Text(String(format: "%02d", hour))
      }
    }
    .font(WidgetFont.label(8))
    .foregroundStyle(card.paint.muted)
    .frame(height: 9)
  }

  private var ruler: some View {
    let meals = card.snapshot.meals ?? []
    return Canvas { context, size in
      // A tick every half hour, and a taller one every six.
      for tick in 0...48 {
        let x = 1 + (size.width - 2) * CGFloat(tick) / 48
        let tall = tick % 12 == 0
        context.fill(
          Path(CGRect(x: x - 0.5, y: size.height - (tall ? 10 : 6), width: 1, height: tall ? 10 : 6)),
          with: .color(tall ? card.paint.muted : card.paint.muted.opacity(0.45)))
      }
      for (index, at) in meals.enumerated() {
        let x = 2 + (size.width - 4) * min(max(at, 0), 1)
        let height: CGFloat = index == meals.count - 1 ? 17 : 12
        context.fill(
          Path(
            roundedRect: CGRect(x: x - 2, y: size.height - height, width: 4, height: height),
            cornerRadius: 2),
          with: .color(card.paint.accent))
      }
    }
    .frame(height: 17)
  }
}

/// TODAY: the Today screen without its chrome.
struct TodayCard: View {
  let card: CardContext

  var body: some View {
    let over = card.snapshot.kcal.over
    VStack(alignment: .leading, spacing: 13) {
      HStack {
        Text(card.words.today)
          .font(WidgetFont.display(19))
          .foregroundStyle(card.paint.heading)
        Spacer(minLength: 6)
        // The verdict is the app's, not this widget's: two surfaces about one day
        // must not disagree.
        // Absent from a document the previous version wrote.
        if !card.words.verdict.isEmpty && !card.locked {
          Text(card.words.verdict)
            .font(WidgetFont.label(11))
            .foregroundStyle(over ? card.paint.over : card.paint.ink)
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .background(Capsule().fill(over ? card.paint.over.opacity(0.14) : card.paint.soft))
        }
      }
      .lineLimit(1)
      HStack(spacing: 18) {
        WidgetRing(card: card, size: 116, thickness: 12)
        VStack(alignment: .leading, spacing: 9) { MacroBars(card: card, showGrams: true) }
      }
      Rectangle().fill(card.paint.track).frame(height: 2)
      meals
      Spacer(minLength: 0)
      SnapAndSearch(card: card).frame(height: 44)
    }
    .padding(16)
  }

  @ViewBuilder
  private var meals: some View {
    if card.snapshot.entries.isEmpty {
      Text(card.words.nothingYet)
        .font(WidgetFont.body(13))
        .foregroundStyle(card.paint.muted)
    } else {
      VStack(spacing: 8) {
        ForEach(Array(card.snapshot.entries.enumerated()), id: \.offset) { _, meal in
          HStack(spacing: 10) {
            Text(meal.name)
              .font(WidgetFont.label(13))
              .foregroundStyle(card.paint.ink)
            Spacer(minLength: 4)
            HStack(alignment: .firstTextBaseline, spacing: 3) {
              Text(meal.kcal)
                .font(WidgetFont.display(14))
                .foregroundStyle(card.paint.ink)
              Text(card.words.kcal)
                .font(WidgetFont.label(10))
                .foregroundStyle(card.paint.muted)
            }
            .layoutPriority(1)
          }
          .lineLimit(1)
        }
      }
    }
  }
}

/// CALENDAR: the month, with what was eaten on each day of it.
struct CalendarCard: View {
  let card: CardContext
  let month: WidgetSnapshot.Month

  var body: some View {
    let rows = stride(from: 0, to: month.cells.count, by: 7).map {
      Array(month.cells[$0..<min($0 + 7, month.cells.count)])
    }
    VStack(alignment: .leading, spacing: 8) {
      Text(month.title)
        .font(WidgetFont.display(20))
        .foregroundStyle(card.paint.heading)
        .lineLimit(1)
      HStack(spacing: 0) {
        ForEach(Array(month.weekdays.enumerated()), id: \.offset) { _, label in
          Text(label)
            .font(WidgetFont.label(11))
            .foregroundStyle(card.paint.muted)
            .frame(maxWidth: .infinity)
        }
      }
      VStack(spacing: 2) {
        ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
          HStack(spacing: 0) {
            ForEach(Array(row.enumerated()), id: \.offset) { _, cell in
              day(cell).frame(maxWidth: .infinity, maxHeight: .infinity)
            }
          }
        }
      }
    }
    .padding(16)
  }

  @ViewBuilder
  private func day(_ cell: WidgetSnapshot.Month.Cell) -> some View {
    ZStack {
      if !cell.art.isEmpty && card.option("cells") != "dot" {
        WidgetArt(key: cell.art).padding(2)
      } else {
        if cell.state > 0 {
          Circle().fill(card.dayColour(cell.state)).padding(4)
            // Tinted, the number on it can only be white, so the dot cannot be.
            .opacity(card.accented ? 0.45 : 1)
        }
        Text(cell.day)
          .font(WidgetFont.label(13))
          .foregroundStyle(number(cell.state))
      }
      if cell.today {
        Circle().strokeBorder(card.paint.accent, lineWidth: 2.5).aspectRatio(1, contentMode: .fit)
      }
    }
  }

  /// What a day's number is written in, over whatever `dayColour` put under it.
  private func number(_ state: Int) -> Color {
    if card.accented { return .white }
    switch state {
    case 4: return card.paint.onOverDay
    case 3: return card.paint.onAccent
    case 1, 2: return card.paint.ink
    default: return card.paint.muted
    }
  }
}
