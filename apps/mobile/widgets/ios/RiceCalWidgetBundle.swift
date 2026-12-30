import SwiftUI
import WidgetKit

/**
 The extension's entry point, and the whole of what it publishes.

 One job each, and nothing to configure from the home screen: how each looks is
 chosen on its page in the app, where it can be seen while it is chosen.

 Built in halves because a `WidgetBundle` body holds ten at most.
 */
@main
struct RiceCalWidgetBundle: WidgetBundle {
  var body: some Widget {
    SmallWidgets().body
    WideWidgets().body
    LockWidget()
    // Not a widget anybody places: the lock screen and Dynamic Island while a
    // workout runs. It lives in this bundle because ActivityKit draws a Live
    // Activity from the app's widget extension and nowhere else.
    WorkoutLiveActivity()
  }
}

private struct SmallWidgets: WidgetBundle {
  var body: some Widget {
    KcalWidget()
    WaterWidget()
    BowlWidget()
    MacrosWidget()
    StreakWidget()
    WeightWidget()
  }
}

private struct WideWidgets: WidgetBundle {
  var body: some Widget {
    DayWidget()
    QuickLogWidget()
    RhythmWidget()
    PlateWidget()
    TodayWidget()
    CalendarWidget()
  }
}

/// What every widget's configuration has in common.
private func configuration(
  _ kind: RiceCalWidgetKind, name: String, description: String, families: [WidgetFamily]
) -> some WidgetConfiguration {
  StaticConfiguration(kind: kind.rawValue, provider: RiceCalProvider()) { entry in
    RiceCalWidgetView(kind: kind, snapshot: entry.snapshot)
  }
  .configurationDisplayName(name)
  .description(description)
  .supportedFamilies(families)
  .edgeToEdge()
}

extension WidgetConfiguration {
  /**
   From iOS 17 WidgetKit insets a widget's content by a margin of its own. Every
   card pads itself instead: a photograph and a waterline have to reach the edge,
   and the app's preview of a widget has no system margin to match.
   */
  fileprivate func edgeToEdge() -> some WidgetConfiguration {
    if #available(iOS 17.0, *) {
      return contentMarginsDisabled()
    } else {
      return self
    }
  }
}

struct KcalWidget: Widget {
  var body: some WidgetConfiguration {
    configuration(
      .kcal, name: "Calories", description: "What is left of today, and the way to the camera.",
      families: [.systemSmall])
  }
}

struct WaterWidget: Widget {
  var body: some WidgetConfiguration {
    configuration(
      .water, name: "Water", description: "A drink logged without opening the app.",
      families: [.systemSmall])
  }
}

struct BowlWidget: Widget {
  var body: some WidgetConfiguration {
    configuration(
      .bowl, name: "Rice bowl", description: "A bowl of what is left, and how it feels about it. Part of RiceCal Pro.",
      families: [.systemSmall])
  }
}

struct MacrosWidget: Widget {
  var body: some WidgetConfiguration {
    configuration(
      .macros, name: "Macro rings", description: "Carbs, protein and fat, a ring each. Part of RiceCal Pro.",
      families: [.systemSmall])
  }
}

struct StreakWidget: Widget {
  var body: some WidgetConfiguration {
    configuration(
      .streak, name: "Streak", description: "The days running, and this week. Part of RiceCal Pro.",
      families: [.systemSmall])
  }
}

struct WeightWidget: Widget {
  var body: some WidgetConfiguration {
    configuration(
      .weight, name: "Weight", description: "The weekly average, and the eight weeks behind it. Part of RiceCal Pro.",
      families: [.systemSmall])
  }
}

struct DayWidget: Widget {
  var body: some WidgetConfiguration {
    configuration(
      .day, name: "Day", description: "The ring and the macros, with a way into logging. Part of RiceCal Pro.",
      families: [.systemMedium])
  }
}

struct QuickLogWidget: Widget {
  var body: some WidgetConfiguration {
    configuration(
      .quickLog, name: "Quick log", description: "Four shortcuts of your choosing. Part of RiceCal Pro.",
      families: [.systemMedium])
  }
}

struct RhythmWidget: Widget {
  var body: some WidgetConfiguration {
    configuration(
      .rhythm, name: "Rhythm", description: "Months of days, coloured by how they went. Part of RiceCal Pro.",
      families: [.systemMedium])
  }
}

struct PlateWidget: Widget {
  var body: some WidgetConfiguration {
    configuration(
      .plate, name: "Last plate", description: "What you last ate, over the hours of the day. Part of RiceCal Pro.",
      families: [.systemMedium])
  }
}

struct TodayWidget: Widget {
  var body: some WidgetConfiguration {
    configuration(
      .today, name: "Today", description: "The ring, the macros and what you have eaten so far. Part of RiceCal Pro.",
      families: [.systemLarge])
  }
}

struct CalendarWidget: Widget {
  var body: some WidgetConfiguration {
    configuration(
      .calendar, name: "Food calendar", description: "The month, a dish a day. Part of RiceCal Pro.",
      families: [.systemLarge])
  }
}

struct LockWidget: Widget {
  var body: some WidgetConfiguration {
    configuration(
      .lock, name: "Lock screen", description: "Calories, water or protein. Part of RiceCal Pro.",
      families: [.accessoryCircular, .accessoryRectangular, .accessoryInline])
  }
}
