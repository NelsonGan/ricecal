import SwiftUI
import WidgetKit

/*
 The six small widgets. One number each, and one tap target on iOS: a
 `systemSmall` widget has exactly one (`widgetURL`), and `Link` is ignored there.
 The water buttons are the exception, being App Intents rather than links.
 */

/// KCAL: what is left, how far through it the day is, and the way to the camera.
struct KcalCard: View {
  let card: CardContext

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      WidgetCaption(text: card.caption, paint: card.paint)
      Spacer(minLength: 2)
      /*
       The figure comes first and the goal gives way. A four-figure budget with
       nothing eaten yet puts "1,880 of 1,880" on a 158pt square, which is wider
       than the square: without the priority SwiftUI shares the shortfall and
       truncates the headline number.
       */
      HStack(alignment: .firstTextBaseline, spacing: 5) {
        Text(card.figure)
          .font(WidgetFont.display(38))
          .foregroundStyle(card.paint.heading)
          .minimumScaleFactor(0.5)
          .layoutPriority(1)
        Text(card.words.ofBudget)
          .font(WidgetFont.label(11))
          .foregroundStyle(card.paint.muted)
          .minimumScaleFactor(0.7)
      }
      .lineLimit(1)
      Spacer(minLength: 2)
      if card.option("gauge") == "ticks" {
        WidgetTicks(
          fraction: card.snapshot.kcal.fraction, height: 16, track: card.paint.track,
          fill: card.bar)
      } else {
        WidgetBar(
          fraction: card.snapshot.kcal.fraction, height: 12, track: card.paint.track,
          fill: card.bar)
      }
      Spacer(minLength: 8)
      WidgetTile(
        art: "system__camera", title: card.words.snap, fill: card.paint.soft,
        line: card.paint.softLine, ink: card.paint.ink, beside: true
      )
      .frame(height: 38)
    }
    .padding(16)
  }
}

/**
 WATER: the one widget that logs something rather than pointing at it. The card
 is the glass, and it fills.

 The presets are only buttons from iOS 17. Below that a small widget has no
 controls, so the card is drawn the same and all of it opens Today.
 */
struct WaterCard: View {
  let card: CardContext

  var body: some View {
    let water = card.snapshot.water
    VStack(alignment: .leading, spacing: 0) {
      WidgetCaption(text: card.words.water, paint: card.paint)
      HStack(alignment: .firstTextBaseline, spacing: 3) {
        Text(water.label)
          .font(WidgetFont.display(36))
          .foregroundStyle(card.paint.heading)
          .minimumScaleFactor(0.5)
          .layoutPriority(1)
        Text(card.words.ml)
          .font(WidgetFont.label(12))
          .foregroundStyle(card.paint.ink)
      }
      .lineLimit(1)
      Text(water.goalLabel)
        .font(WidgetFont.label(11))
        .foregroundStyle(card.paint.ink)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
      Spacer(minLength: 6)
      HStack(spacing: 8) {
        ForEach(Array((water.presets ?? [250, 500]).enumerated()), id: \.offset) { _, ml in
          preset(ml)
        }
      }
      .frame(height: 36)
    }
    .padding(16)
    .background {
      ZStack {
        WidgetWave(level: water.fraction, phase: .pi).fill(card.paint.accent.opacity(0.28))
        WidgetWave(level: water.fraction).fill(card.paint.accent.opacity(0.5))
      }
    }
  }

  @ViewBuilder
  private func preset(_ ml: Int) -> some View {
    if #available(iOS 17.0, *), !card.preview {
      Button(intent: AddWaterIntent(millilitres: ml)) { label(ml) }
        // The system's own button chrome would put a grey capsule under a
        // control the design already draws.
        .buttonStyle(.plain)
    } else {
      label(ml)
    }
  }

  private func label(_ ml: Int) -> some View {
    Capsule()
      .fill(card.accented ? .white.opacity(0.25) : card.paint.soft)
      .overlay(
        Text("+\(ml)")
          .font(WidgetFont.display(15))
          .foregroundStyle(card.accented ? .white : card.paint.heading)
          .lineLimit(1)
          .minimumScaleFactor(0.7)
          .padding(.horizontal, 4)
      )
  }
}

/// BOWL: the budget as a bowl of rice, with a face.
struct BowlCard: View {
  let card: CardContext

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      VStack(alignment: .leading, spacing: -2) {
        Text(card.figure)
          .font(WidgetFont.display(30))
          .foregroundStyle(card.paint.heading)
          .minimumScaleFactor(0.5)
        WidgetCaption(text: card.caption, paint: card.paint)
      }
      .lineLimit(1)
      if let bowl = card.snapshot.bowl {
        WidgetBowl(
          bowl: bowl, face: card.option("face") != "off", paint: card.paint,
          accented: card.accented
        )
        .aspectRatio(1.36, contentMode: .fit)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .padding(EdgeInsets(top: 12, leading: 16, bottom: 10, trailing: 16))
  }
}

/// MACROS: three rings, and the grams of whichever one was chosen.
struct MacrosCard: View {
  let card: CardContext

  var body: some View {
    let macros = card.snapshot.macros
    let (bar, name): (WidgetSnapshot.Bar, String) = {
      switch card.option("centre") {
      case "carbs": return (macros.carbs, card.words.carbs)
      case "fat": return (macros.fat, card.words.fat)
      default: return (macros.protein, card.words.protein)
      }
    }()
    ZStack {
      ring(macros.carbs, card.paint.carbs, inset: 0)
      ring(macros.protein, card.paint.protein, inset: 14)
      ring(macros.fat, card.paint.fat, inset: 28)
      VStack(spacing: -1) {
        Text(bar.label)
          .font(WidgetFont.display(19))
          .foregroundStyle(card.paint.heading)
        Text(name)
          .font(WidgetFont.label(9))
          .foregroundStyle(card.paint.muted)
      }
      .lineLimit(1)
      .minimumScaleFactor(0.6)
      .frame(width: 48)
    }
    .padding(12)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }

  private func ring(_ bar: WidgetSnapshot.Bar, _ colour: Color, inset: CGFloat) -> some View {
    WidgetArc(fraction: bar.fraction, thickness: 11, track: card.paint.track, fill: colour)
      .padding(inset)
  }
}

/// STREAK: how many days running, and which of this week's.
struct StreakCard: View {
  let card: CardContext
  let streak: WidgetSnapshot.Streak

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(spacing: 6) {
        WidgetArt(key: streak.art).frame(width: 48, height: 48)
        Text(streak.days)
          .font(WidgetFont.display(46))
          .foregroundStyle(card.paint.heading)
          .lineLimit(1)
          .minimumScaleFactor(0.4)
      }
      .frame(height: 54)
      WidgetCaption(text: streak.caption, paint: card.paint)
      Text(streak.best)
        .font(WidgetFont.label(10))
        .foregroundStyle(card.paint.muted)
        .lineLimit(1)
      Spacer(minLength: 4)
      HStack(spacing: 0) {
        ForEach(Array(streak.week.enumerated()), id: \.offset) { index, day in
          if index > 0 { Spacer(minLength: 0) }
          VStack(spacing: 3) {
            Text(day.label)
              .font(WidgetFont.label(9))
              .foregroundStyle(card.paint.muted)
              .fixedSize()
            dot(day.state).frame(width: 14, height: 14)
          }
          .frame(width: 15)
        }
      }
    }
    .padding(16)
  }

  @ViewBuilder
  private func dot(_ state: String) -> some View {
    switch state {
    case "hit": Circle().fill(card.paint.accent)
    // Still to be won, so it is outlined in the colour it will fill with.
    case "today": Circle().strokeBorder(card.paint.accent, lineWidth: 2)
    case "ahead": Circle().strokeBorder(card.paint.track, lineWidth: 2)
    default: Circle().fill(card.paint.track)
    }
  }
}

/**
 WEIGHT: a weekly average, so the number never jumps. A bathroom scale moves a
 kilogram overnight on water alone, and a home screen tile that reported that
 would be a mood ring.
 */
struct WeightCard: View {
  let card: CardContext
  let weight: WidgetSnapshot.Weight

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack(spacing: 4) {
        WidgetCaption(text: card.words.weight, paint: card.paint)
        Spacer(minLength: 0)
        if !weight.change.isEmpty && !card.locked {
          // The pill states a figure, so it gives up nothing to the caption.
          Text(weight.change)
            .font(WidgetFont.label(10))
            .foregroundStyle(card.paint.ink)
            .padding(.horizontal, 7)
            .padding(.vertical, 3)
            .background(Capsule().fill(weight.up == true ? card.paint.carbs.opacity(0.3) : card.paint.soft))
            .lineLimit(1)
            .layoutPriority(1)
        }
      }
      HStack(alignment: .firstTextBaseline, spacing: 4) {
        Text(weight.value)
          .font(WidgetFont.display(34))
          .foregroundStyle(card.paint.heading)
          .minimumScaleFactor(0.5)
          .layoutPriority(1)
        Text(weight.unit)
          .font(WidgetFont.label(12))
          .foregroundStyle(card.paint.muted)
      }
      .lineLimit(1)
      // ON THE GEOMETRYREADER inside each chart is no ideal height, so this is
      // what makes the chart the flexible child of the stack.
      Group {
        if card.option("chart") == "line" { line } else { bars }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      Text(card.words.weightSpan)
        .font(WidgetFont.label(10))
        .foregroundStyle(card.paint.muted)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }
    .padding(16)
  }

  /// Bars scaled against each other. The current week is the one in colour.
  private var bars: some View {
    GeometryReader { geometry in
      let gap: CGFloat = 5
      let slots = CGFloat(WidgetSnapshot.weeks)
      let width = max((geometry.size.width - gap * (slots - 1)) / slots, 1)
      HStack(alignment: .bottom, spacing: gap) {
        ForEach(Array(weight.weeks.enumerated()), id: \.offset) { index, value in
          RoundedRectangle(cornerRadius: 5, style: .continuous)
            .fill(index == weight.weeks.count - 1 ? card.paint.accent : card.paint.track)
            // A floor of a fifth, so the lightest week is still a bar.
            .frame(
              width: width,
              height: geometry.size.height * max(min(max(value, 0), 1), 0.2))
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
    }
  }

  private var line: some View {
    GeometryReader { geometry in
      let points = weight.weeks.enumerated().map { index, value in
        CGPoint(
          x: 5 + (geometry.size.width - 10) * CGFloat(index) / CGFloat(max(WidgetSnapshot.weeks - 1, 1)),
          y: 5 + (geometry.size.height - 10) * (1 - min(max(value, 0), 1)))
      }
      if let first = points.first, let last = points.last {
        Path { path in
          path.move(to: CGPoint(x: first.x, y: geometry.size.height))
          points.forEach { path.addLine(to: $0) }
          path.addLine(to: CGPoint(x: last.x, y: geometry.size.height))
        }
        .fill(card.paint.accent.opacity(0.16))
        Path { path in
          path.move(to: first)
          points.dropFirst().forEach { path.addLine(to: $0) }
        }
        .stroke(card.paint.accent, style: StrokeStyle(lineWidth: 3, lineCap: .round, lineJoin: .round))
        Circle().fill(card.paint.accent).frame(width: 10, height: 10).position(last)
      }
    }
  }
}
