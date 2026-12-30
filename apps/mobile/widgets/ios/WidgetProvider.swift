import SwiftUI
import WidgetKit

/// One entry: whatever the app last published for that day.
struct RiceCalEntry: TimelineEntry {
  let date: Date
  let snapshot: WidgetSnapshot?
}

/**
 The timeline every RiceCal widget shares.

 It has exactly two entries and no refresh policy worth the name, because the
 app is what moves these numbers: `WidgetSync` writes the App Group and asks
 WidgetKit to reload the moment the day changes. A widget that polled on its own
 would be a second, slower answer to a question already answered.

 The second entry is midnight, when nothing about the diary changes and every
 figure on the card becomes wrong. It draws the morning the app wrote in advance,
 or the placeholder where there is none.
 */
struct RiceCalProvider: TimelineProvider {
  func placeholder(in context: Context) -> RiceCalEntry {
    RiceCalEntry(date: Date(), snapshot: .sample())
  }

  func getSnapshot(in context: Context, completion: @escaping (RiceCalEntry) -> Void) {
    // The gallery is `isPreview`, and it is shown to somebody who has not added
    // the widget yet. Real figures there would be an empty card on a fresh
    // account, which is the worst possible advertisement for the feature.
    completion(RiceCalEntry(date: Date(), snapshot: context.isPreview ? .sample() : .load()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<RiceCalEntry>) -> Void) {
    let now = Date()
    var entries = [RiceCalEntry(date: now, snapshot: .load())]
    if let midnight = Calendar.current.nextDate(
      after: now,
      matching: DateComponents(hour: 0, minute: 0, second: 5),
      matchingPolicy: .nextTime
    ) {
      entries.append(
        RiceCalEntry(
          date: midnight, snapshot: .load(on: RiceCalWidgetStore.dayKey(midnight))))
    }
    // `.atEnd` rather than a fixed interval: the only two things that can change
    // what is drawn are the app publishing again (which reloads directly) and
    // the day ending (which is the last entry).
    completion(Timeline(entries: entries, policy: .atEnd))
  }
}
