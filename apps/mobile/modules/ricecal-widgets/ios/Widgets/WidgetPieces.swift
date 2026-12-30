import SwiftUI

/**
 The parts more than one widget is made of.

 Everything here takes a fraction and draws it. None of it decides anything:
 what "88%" means, and whether that is a good day, was settled in the app before
 the snapshot was written. See the header of `types.ts`.
 */

/// Clamped here as well as in the app. A fraction is a number off a JSON document
/// that outlives the build that wrote it, and a bar wider than its track paints
/// outside the card.
private func clamped(_ fraction: Double) -> Double { min(max(fraction, 0), 1) }

/// A rounded track with a fill in it. The design's one progress shape.
struct WidgetBar: View {
  let fraction: Double
  let height: CGFloat
  let track: Color
  let fill: Color

  var body: some View {
    GeometryReader { geometry in
      ZStack(alignment: .leading) {
        Capsule().fill(track)
        Capsule().fill(fill).frame(width: geometry.size.width * clamped(fraction))
      }
    }
    .frame(height: height)
  }
}

/// The same bar as a row of ticks, the way a kitchen scale's dial is marked.
struct WidgetTicks: View {
  let fraction: Double
  let height: CGFloat
  let track: Color
  let fill: Color
  static let count = 24

  var body: some View {
    let filled = Int((clamped(fraction) * Double(Self.count)).rounded())
    HStack(spacing: 0) {
      ForEach(0..<Self.count, id: \.self) { index in
        Capsule()
          .fill(index < filled ? fill : track)
          .frame(width: 3, height: index == filled - 1 ? height : height * 0.7)
        if index < Self.count - 1 { Spacer(minLength: 0) }
      }
    }
    .frame(height: height)
  }
}

/// One ring, filled from the top and clockwise.
struct WidgetArc: View {
  let fraction: Double
  let thickness: CGFloat
  let track: Color
  let fill: Color

  var body: some View {
    ZStack {
      Circle().inset(by: thickness / 2).stroke(track, lineWidth: thickness)
      Circle()
        .inset(by: thickness / 2)
        .trim(from: 0, to: clamped(fraction))
        .stroke(fill, style: StrokeStyle(lineWidth: thickness, lineCap: .round))
        .rotationEffect(.degrees(-90))
    }
  }
}

/**
 The calorie ring, with its figure inside.

 Over budget is a FULL ring in hibiscus rather than a second lap. A ring that
 wrapped would show 2,300 of 2,100 as a tenth of a circle, which reads as a day
 barely started.
 */
struct WidgetRing: View {
  let card: CardContext
  let size: CGFloat
  let thickness: CGFloat

  var body: some View {
    ZStack {
      WidgetArc(
        fraction: card.snapshot.kcal.fraction, thickness: thickness, track: card.paint.track,
        fill: card.bar)
      VStack(spacing: 1) {
        Text(card.figure)
          .font(WidgetFont.display(size * 0.22))
          .foregroundStyle(card.paint.heading)
        Text(card.caption)
          .font(WidgetFont.label(size * 0.082))
          .kerning(0.4)
          .foregroundStyle(card.paint.muted)
      }
      .minimumScaleFactor(0.6)
      .lineLimit(1)
      .padding(.horizontal, thickness + 3)
    }
    .frame(width: size, height: size)
  }
}

/// A tile with a picture over a word, or beside it.
struct WidgetTile: View {
  let art: String
  let title: String
  let fill: Color
  let line: Color
  let ink: Color
  var beside = false

  var body: some View {
    RoundedRectangle(cornerRadius: 16, style: .continuous)
      .fill(fill)
      .overlay(
        RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(line, lineWidth: 2)
      )
      .overlay(
        Group {
          if beside {
            HStack(spacing: 7) { contents(picture: 20) }
          } else {
            VStack(spacing: 4) { contents(picture: 32) }
          }
        }
        .padding(.horizontal, 6)
      )
  }

  @ViewBuilder
  private func contents(picture: CGFloat) -> some View {
    WidgetArt(key: art).frame(width: picture, height: picture)
    Text(title)
      .font(beside ? WidgetFont.display(14) : WidgetFont.label(11))
      .foregroundStyle(ink)
      .lineLimit(1)
      .minimumScaleFactor(0.7)
  }
}

/// One macro: its name, its grams when there is room, and how full it is.
struct WidgetMacroBar: View {
  let name: String
  let bar: WidgetSnapshot.Bar
  let colour: Color
  let paint: Paint
  /// The medium widget has room for the name alone; the large adds the grams.
  var showGrams = false

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack(spacing: 3) {
        // Shrinks for its width and never for its height: beside a ring, SwiftUI took
        // the squeeze out of the name rather than the gaps.
        Text(name).foregroundStyle(paint.muted).minimumScaleFactor(0.7)
          .fixedSize(horizontal: false, vertical: true)
          .frame(maxWidth: .infinity, alignment: .leading)
        if showGrams {
          Text(bar.label).foregroundStyle(paint.ink).fixedSize()
        }
      }
      .font(WidgetFont.label(showGrams ? 12 : 10))
      .lineLimit(1)
      WidgetBar(fraction: bar.fraction, height: 7, track: paint.track, fill: colour)
    }
  }
}

/// A screaming-quiet section label: "KCAL LEFT", "WATER", "WEIGHT".
struct WidgetCaption: View {
  let text: String
  let paint: Paint

  var body: some View {
    Text(text)
      .font(WidgetFont.label(11))
      .kerning(0.8)
      .foregroundStyle(paint.muted)
      .lineLimit(1)
      .minimumScaleFactor(0.7)
  }
}

/// The surface of a glass of water, seen from the side.
struct WidgetWave: Shape {
  /// 0..1, how full.
  let level: Double
  var phase: Double = 0

  func path(in rect: CGRect) -> Path {
    // A preview is first laid out in no room at all.
    guard rect.width > 0 else { return Path() }
    // Never quite empty and never quite full, so there is always a waterline.
    let y = rect.height * (1 - (0.1 + clamped(level) * 0.78))
    let swell: CGFloat = 5
    var path = Path()
    path.move(to: CGPoint(x: 0, y: rect.height))
    path.addLine(to: CGPoint(x: 0, y: y + swell * sin(phase)))
    for step in stride(from: CGFloat(0), through: rect.width, by: 4) {
      let angle = Double(step / rect.width) * 2 * .pi + phase
      path.addLine(to: CGPoint(x: step, y: y + swell * sin(angle)))
    }
    // The step rarely lands on the edge, and closing from short of it cut a sliver.
    path.addLine(to: CGPoint(x: rect.width, y: y + swell * sin(2 * .pi + phase)))
    path.addLine(to: CGPoint(x: rect.width, y: rect.height))
    path.closeSubpath()
    return path
  }
}
