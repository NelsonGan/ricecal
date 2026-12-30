import Foundation
import ImageIO
import UIKit
import UniformTypeIdentifiers
import WidgetKit

/**
 The one piece of code the app and the widget extension both run.

 They are separate processes with separate bundles, so nothing else crosses:
 the app cannot draw a widget and the widget cannot reach Supabase. What they
 share is an App Group container, and this is the whole of what goes in it — the
 snapshot the app publishes, and the taps the widget owes the app.

 IT DELIBERATELY IMPORTS NOTHING FROM EXPO. The file is compiled into the pod
 that backs the JS module *and* into the widget extension target (the config
 plugin in `plugins/withWidgets.js` adds it to both), and an extension cannot
 link ExpoModulesCore.
 */
public enum RiceCalWidgetStore {
  /**
   The App Group, read from the Info.plist rather than hardcoded.

   The bundle identifier moves with the build variant — `com.nelsongan.ricecal`
   for the store build, `.dev` on top of it for an EAS development client — and
   an App Group has to be a real entitlement on whichever one is running. So the
   config plugin derives `group.<bundleId>` at prebuild time and writes it into
   the entitlements AND into this key, on both targets. A constant here would be
   right for exactly one of the two variants and silently empty on the other.
   */
  public static let appGroup: String =
    Bundle.main.object(forInfoDictionaryKey: "RiceCalAppGroup") as? String ?? ""

  private static let snapshotKey = "snapshot"
  private static let sampleKey = "sample"
  private static let pendingKey = "pendingActions"

  private static var defaults: UserDefaults? {
    guard !appGroup.isEmpty else { return nil }
    return UserDefaults(suiteName: appGroup)
  }

  // MARK: - The snapshot

  /**
   What the app published for `day`, or nil.

   A document describes one day. The one before that is still worth something: the
   app wrote the next morning into it (`fresh`), which is laid over the top here,
   so a phone nobody has opened yet shows a full budget rather than last night's
   figures. It has no morning after that one, so a second day unopened is nil and
   the widget asks for the app.
   */
  public static func snapshotJSON(on day: String) -> String? {
    document(on: day).flatMap(encode)
  }

  private static func document(on day: String) -> [String: Any]? {
    guard let json = defaults?.string(forKey: snapshotKey), let data = json.data(using: .utf8),
      var document = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
      let date = document["date"] as? String
    else { return nil }
    if date == day { return document }
    guard let fresh = document["fresh"] as? [String: Any], dayAfter(date) == day else { return nil }
    document.merge(fresh) { _, new in new }
    document["fresh"] = nil
    document["date"] = day
    return document
  }

  private static func encode(_ document: [String: Any]) -> String? {
    (try? JSONSerialization.data(withJSONObject: document))
      .flatMap { String(data: $0, encoding: .utf8) }
  }

  /// A new one each time. WidgetKit asks for several widgets' timelines at once, and
  /// a formatter whose zone is being set is not safe to share between them.
  private static func dayFormat() -> DateFormatter {
    let formatter = DateFormatter()
    formatter.calendar = Calendar(identifier: .gregorian)
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.dateFormat = "yyyy-MM-dd"
    return formatter
  }

  /// `yyyy-MM-dd` in the phone's own zone, which is the key the app writes.
  public static func dayKey(_ at: Date = Date()) -> String {
    dayFormat().string(from: at)
  }

  private static func dayAfter(_ day: String) -> String? {
    dayFormat().date(from: day)
      .flatMap { Calendar(identifier: .gregorian).date(byAdding: .day, value: 1, to: $0) }
      .map { dayKey($0) }
  }

  public static func writeSnapshot(_ json: String) {
    defaults?.set(json, forKey: snapshotKey)
  }

  /// The invented day the phone's widget picker shows, in the account's language.
  public static func sampleJSON() -> String? {
    defaults?.string(forKey: sampleKey)
  }

  public static func writeSample(_ json: String) {
    defaults?.set(json, forKey: sampleKey)
  }

  public static func clearSnapshot() {
    guard let defaults else { return }
    defaults.removeObject(forKey: snapshotKey)
    defaults.removeObject(forKey: sampleKey)
    defaults.removeObject(forKey: pendingKey)
    clearArt()
    // The workout's too: an exercise name in the notice words, and presses
    // for a workout that belonged to the account signing out.
    defaults.removeObject(forKey: workoutKey)
    defaults.removeObject(forKey: restNoticeKey)
  }

  // MARK: - Pictures

  /**
   The drawings and the photograph the widgets show, one file each, named by the
   key the document uses.

   Copied in by the app because an extension can read neither the app's bundle nor
   the network, and shrunk on the way: an extension is killed at about 30 MB, and
   a month of full-size drawings is most of that.
   */
  private static var artFolder: URL? {
    guard !appGroup.isEmpty else { return nil }
    return FileManager.default
      .containerURL(forSecurityApplicationGroupIdentifier: appGroup)?
      .appendingPathComponent("art", isDirectory: true)
  }

  /// Every write is on this queue, so a sign-out waits for one that is under way.
  private static let artQueue = DispatchQueue(label: "com.ricecal.widget-art")
  /// Moved on by a sign-out. A picture asked for before it is not written after it.
  private static var artGeneration = 0

  public static func art(_ key: String) -> UIImage? {
    artFolder.flatMap { UIImage(contentsOfFile: $0.appendingPathComponent(key).path) }
  }

  /// Whether a picture is here, without decoding it to find out.
  public static func hasArt(_ key: String) -> Bool {
    guard !key.isEmpty, let folder = artFolder else { return false }
    return FileManager.default.fileExists(atPath: folder.appendingPathComponent(key).path)
  }

  /**
   Copies in the pictures not already here and, with `prune`, deletes the ones not
   named. Answers whether anything was added.
   */
  public static func writeArt(_ json: String, prune: Bool) async -> Bool {
    guard let folder = artFolder, let data = json.data(using: .utf8),
      let items = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]]
    else { return false }
    let files = FileManager.default
    let generation = artQueue.sync { artGeneration }
    var keys = Set<String>()
    var added = false

    for item in items {
      // A key is a file name, so one that could climb out of the folder is not one.
      guard let key = item["key"] as? String, !key.isEmpty, !key.contains("/"), !key.hasPrefix(".")
      else { continue }
      keys.insert(key)
      let file = folder.appendingPathComponent(key)
      guard !files.fileExists(atPath: file.path), let uri = item["uri"] as? String,
        let url = URL(string: uri), let pixels = item["px"] as? Int,
        let source = try? await URLSession.shared.data(from: url).0,
        let small = shrink(source, to: pixels, aspect: item["aspect"] as? Double)
      else { continue }
      artQueue.sync {
        guard generation == artGeneration else { return }
        try? files.createDirectory(at: folder, withIntermediateDirectories: true)
        if (try? small.write(to: file, options: .atomic)) != nil { added = true }
      }
    }

    if prune {
      artQueue.sync {
        guard generation == artGeneration else { return }
        for name in (try? files.contentsOfDirectory(atPath: folder.path)) ?? []
        where !keys.contains(name) {
          try? files.removeItem(at: folder.appendingPathComponent(name))
        }
      }
    }
    return added
  }

  private static func clearArt() {
    artQueue.sync {
      artGeneration += 1
      if let folder = artFolder { try? FileManager.default.removeItem(at: folder) }
    }
  }

  /// Shrunk while decoding, so a photograph is never in memory at its full size.
  /// With an `aspect`, the middle is cut out at that shape, and it is the piece kept
  /// that comes out `pixels` wide: measured on the whole, an upright photograph left a
  /// strip half as sharp as it is drawn.
  private static func shrink(_ data: Data, to pixels: Int, aspect: Double?) -> Data? {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
      let size = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      var across = size[kCGImagePropertyPixelWidth] as? Double,
      var down = size[kCGImagePropertyPixelHeight] as? Double, across > 0, down > 0
    else { return nil }
    // Stored on its side, for the camera orientations from five up.
    if let turned = size[kCGImagePropertyOrientation] as? Int, turned >= 5 {
      swap(&across, &down)
    }
    let longest = max(across, down)
    let kept = aspect.map { min(across, down * $0) } ?? longest
    let most = min(Double(pixels) * longest / kept, longest)
    guard let whole = CGImageSourceCreateThumbnailAtIndex(
        source, 0,
        [
          kCGImageSourceCreateThumbnailFromImageAlways: true,
          kCGImageSourceCreateThumbnailWithTransform: true,
          kCGImageSourceThumbnailMaxPixelSize: Int(most.rounded()),
        ] as CFDictionary)
    else { return nil }
    var image = whole
    if let aspect, aspect > 0 {
      let width = min(Double(whole.width), Double(whole.height) * aspect)
      let height = width / aspect
      image =
        whole.cropping(
          to: CGRect(
            x: (Double(whole.width) - width) / 2, y: (Double(whole.height) - height) / 2,
            width: width, height: height)) ?? whole
    }
    let picture = UIImage(cgImage: image)
    let opaque = image.alphaInfo == .none || image.alphaInfo == .noneSkipLast
      || image.alphaInfo == .noneSkipFirst
    return opaque ? picture.jpegData(compressionQuality: 0.82) : picture.pngData()
  }

  // MARK: - Water added on the widget

  /**
   Record a drink the widget could not send itself, and move the figure it is
   showing so the button does something the moment it is pressed.

   The two writes are one action and are done here together rather than by the
   caller, because they have to agree: a snapshot bumped without a queued action
   is a drink the server never hears about, and a queued action without the bump
   is a button that appears to do nothing until the app is next opened.

   NOT ATOMIC ACROSS PROCESSES, and it does not need to be. The app drains the
   queue on foreground, which is a moment the widget is not being tapped, and
   the failure this would guard against — a drink pressed in the same
   millisecond as the drain — costs 250 ml on one day.
   */
  public static func addWater(ml: Int, date: String, at: Date = Date()) {
    enqueue(
      ["type": "water", "ml": ml, "date": date, "at": Int(at.timeIntervalSince1970 * 1000)],
      at: pendingKey)
    bumpWater(by: ml)
  }

  /// Read the queue and empty it. The app's half of `addWater`.
  public static func takePendingActions() -> String {
    guard let defaults else { return "[]" }
    let json = defaults.string(forKey: pendingKey) ?? "[]"
    defaults.removeObject(forKey: pendingKey)
    return json
  }

  // MARK: - Buttons pressed on the workout's Live Activity

  private static let workoutKey = "workoutActions"
  private static let restNoticeKey = "workoutRestNotice"

  /**
   Held around the read-append-write and the read-and-remove. Unlike the water
   queue, this one is drained in the moment it is filled: the press itself
   wakes the app's JS to take it, on another thread of the same process, and a
   quick double tap on +15 could otherwise apply the first press twice or lose
   the second.
   */
  private static let workoutLock = NSLock()

  /// Posted in the app's process once a Live Activity button has queued an action.
  public static let workoutActionQueued = Notification.Name("RiceCalWorkoutActionQueued")

  /**
   Queue a button pressed on the workout's Live Activity for the app to apply.

   The workout lives in the app's own storage, which the intent cannot write,
   so it leaves the action here and the app's JS applies it: at once when it
   is running, and on its next launch when it is not.
   */
  public static func queueWorkoutAction(_ action: [String: Any]) {
    guard defaults != nil else { return }
    workoutLock.lock()
    enqueue(action, at: workoutKey)
    workoutLock.unlock()
    NotificationCenter.default.post(name: workoutActionQueued, object: nil)
  }

  /// Read the workout queue and empty it. The app's half of `queueWorkoutAction`.
  public static func takeWorkoutActions() -> String {
    guard let defaults else { return "[]" }
    workoutLock.lock()
    defer { workoutLock.unlock() }
    let json = defaults.string(forKey: workoutKey) ?? "[]"
    defaults.removeObject(forKey: workoutKey)
    return json
  }

  /**
   The "rest is over" notice's words, in the user's language, written by the
   app whenever it updates the activity. A button that moves the rest has to
   move the notice with it, possibly before the app's JS has run at all, and
   the words are the app's to choose.
   */
  public static func setRestNotice(title: String, body: String, tickBody: String?) {
    var words = ["title": title, "body": body]
    if let tickBody { words["tickBody"] = tickBody }
    defaults?.set(words, forKey: restNoticeKey)
  }

  /// `tickBody` names the exercise a tick on the activity would start a rest for.
  public static func restNotice() -> (title: String, body: String, tickBody: String?)? {
    guard let stored = defaults?.dictionary(forKey: restNoticeKey) as? [String: String],
      let title = stored["title"], let body = stored["body"]
    else { return nil }
    return (title, body, stored["tickBody"])
  }

  /// Adds one entry to the end of the queue stored under `key`, written back as JSON.
  private static func enqueue(_ entry: [String: Any], at key: String) {
    guard let defaults else { return }
    var queue: [[String: Any]] = []
    if let json = defaults.string(forKey: key), let data = json.data(using: .utf8),
      let parsed = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]]
    {
      queue = parsed
    }
    queue.append(entry)
    if let encoded = try? JSONSerialization.data(withJSONObject: queue),
      let json = String(data: encoded, encoding: .utf8)
    {
      defaults.set(json, forKey: key)
    }
  }

  /**
   Move the water figure in the stored snapshot, in place.

   Re-serialising the whole snapshot rather than keeping a separate override,
   because the widget reads exactly one document and a second source of truth
   beside it would be a third place for the tank to disagree with the app.

   `label` is rewritten here, and it is the one number the widget formats for
   itself. The rule everywhere else is that the app formats and the widget
   draws; this is the exception the interactive button forces, since the app is
   not running. Grouping is a thousands separator in the one locale this app
   ships, which is what `NumberFormatter` with `.decimal` produces.
   */
  private static func bumpWater(by ml: Int) {
    // Through `document(on:)`, so the first drink of a morning nobody has opened the
    // app in lands on the new day rather than on last night's total.
    guard var snapshot = document(on: dayKey()),
      var water = snapshot["water"] as? [String: Any],
      let current = water["ml"] as? Int,
      let goal = water["goalMl"] as? Int
    else { return }

    let next = max(0, current + ml)
    water["ml"] = next
    water["label"] = decimal(next)
    water["fraction"] = goal > 0 ? min(1, Double(next) / Double(goal)) : 0
    snapshot["water"] = water
    if let updated = encode(snapshot) { writeSnapshot(updated) }
  }

  private static func decimal(_ value: Int) -> String {
    let formatter = NumberFormatter()
    formatter.numberStyle = .decimal
    return formatter.string(from: NSNumber(value: value)) ?? String(value)
  }

  // MARK: - Redrawing

  public static func reloadAll() {
    WidgetCenter.shared.reloadAllTimelines()
  }
}

/**
 The widgets, and the two names each of them has.

 `kind` is what WidgetKit keys a timeline on and what appears in the widget
 gallery's plist; `reported` is the word the app and PostHog use. They are kept
 apart on purpose (see `WidgetKind` in the module's `types.ts`) and this is the
 only place the translation happens.
 */
public enum RiceCalWidgetKind: String, CaseIterable {
  case kcal = "RiceCalKcal"
  case water = "RiceCalWater"
  case weight = "RiceCalWeight"
  case day = "RiceCalDay"
  case quickLog = "RiceCalQuickLog"
  case today = "RiceCalToday"
  case bowl = "RiceCalBowl"
  case macros = "RiceCalMacros"
  case streak = "RiceCalStreak"
  case rhythm = "RiceCalRhythm"
  case plate = "RiceCalPlate"
  case calendar = "RiceCalCalendar"
  case lock = "RiceCalLock"

  public var reported: String {
    switch self {
    case .kcal: return "kcal"
    case .water: return "water"
    case .weight: return "weight"
    case .day: return "day"
    case .quickLog: return "quick_log"
    case .today: return "today"
    case .bowl: return "bowl"
    case .macros: return "macros"
    case .streak: return "streak"
    case .rhythm: return "rhythm"
    case .plate: return "plate"
    case .calendar: return "calendar"
    case .lock: return "lock"
    }
  }

  public init?(reported: String) {
    guard let kind = Self.allCases.first(where: { $0.reported == reported }) else { return nil }
    self = kind
  }

  /// The two a free account keeps. The same pair as `FREE_WIDGETS` in `types.ts`.
  public var isFree: Bool { self == .kcal || self == .water }
}
