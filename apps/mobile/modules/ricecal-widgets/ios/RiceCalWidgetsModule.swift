import ExpoModulesCore
import SwiftUI
import WidgetKit

/**
 The app's end of the App Group.

 Most calls are a few bytes into `UserDefaults`, so they are synchronous
 `Function`s rather than `AsyncFunction`s: the snapshot
 is written from a react-query subscription that fires whenever the day changes,
 and hopping to another queue and back would put the home screen a frame behind
 the diary for no benefit.

 The exceptions are `installedWidgetsAsync`, because WidgetKit's own answer arrives
 on a completion handler, and `setArtAsync`, which reads and shrinks pictures.
 */
public class RiceCalWidgetsModule: Module {
  private var workoutObserver: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("RiceCalWidgets")

    Function("setSnapshot") { (json: String) in
      RiceCalWidgetStore.writeSnapshot(json)
      RiceCalWidgetStore.reloadAll()
    }

    Function("setSample") { (json: String) in
      RiceCalWidgetStore.writeSample(json)
    }

    AsyncFunction("setArtAsync") { (json: String, prune: Bool) in
      if await RiceCalWidgetStore.writeArt(json, prune: prune) {
        RiceCalWidgetStore.reloadAll()
      }
    }

    // A widget inside the app, drawn by the view WidgetKit draws. See
    // `WidgetPreview` in the module's JS.
    View(RiceCalWidgetPreview.self) {
      Prop("kind") { (view: RiceCalWidgetPreview, kind: String) in view.kind = kind }
      Prop("snapshot") { (view: RiceCalWidgetPreview, json: String) in view.json = json }
      Prop("dark") { (view: RiceCalWidgetPreview, dark: Bool) in view.dark = dark }
      OnViewDidUpdateProps { (view: RiceCalWidgetPreview) in view.draw() }
    }

    Function("clearSnapshot") {
      RiceCalWidgetStore.clearSnapshot()
      RiceCalWidgetStore.reloadAll()
    }

    /**
     A no-op, and deliberately not left out of the module.

     Android needs telling which scheme a widget tap should use, because a
     widget there lives in a library that cannot read the app's own intent
     filters. Here the config plugin has already written the same value into
     the extension's Info.plist, which is strictly better: a widget with no
     snapshot on it still has to be able to open the app, and that can happen
     before JS has ever run on this install.

     Kept so the two platforms present the same module and the JS seam does not
     have to ask which one it is talking to.
     */
    Function("setScheme") { (_: String) in
    }

    Function("takePendingActions") { () -> String in
      RiceCalWidgetStore.takePendingActions()
    }

    /**
     The workout's Live Activity buttons. The intent queues what was pressed
     and posts a notification in this process; this passes it on to JS, which
     drains the queue with `takeWorkoutActions`. A launch the intent itself
     caused may post before this module exists, which is why the queue is the
     record and the event only a nudge: JS drains it on start as well.
     */
    Events("onWorkoutAction")

    OnCreate {
      self.workoutObserver = NotificationCenter.default.addObserver(
        forName: RiceCalWidgetStore.workoutActionQueued,
        object: nil,
        queue: .main
      ) { [weak self] _ in
        self?.sendEvent("onWorkoutAction", [:])
      }
    }

    OnDestroy {
      if let observer = self.workoutObserver {
        NotificationCenter.default.removeObserver(observer)
      }
    }

    Function("takeWorkoutActions") { () -> String in
      RiceCalWidgetStore.takeWorkoutActions()
    }

    /**
     The running workout's Live Activity. JSON in, for the reason the snapshot
     is: the native side only forwards it, so a dictionary parsed into Swift
     here would be one more place for the shape to drift.
     */
    Function("startWorkoutActivity") { (json: String) in
      WorkoutActivityController.start(json)
    }

    Function("endWorkoutActivity") {
      WorkoutActivityController.end()
    }

    AsyncFunction("installedWidgetsAsync") { (promise: Promise) in
      WidgetCenter.shared.getCurrentConfigurations { result in
        switch result {
        case .success(let widgets):
          /**
           One entry per PLACED widget, so the same kind twice is two rows.
           Reduced to a set of kinds here rather than in JS: what the adoption
           report asks is which widgets somebody uses, and two copies of the
           water widget is one answer to that, not two.
           */
          let kinds = Set(widgets.compactMap { RiceCalWidgetKind(rawValue: $0.kind)?.reported })
          promise.resolve(Array(kinds).sorted())
        case .failure:
          // Not an error worth raising. The service is unavailable on a
          // simulator running an OS that never had WidgetKit, and on a device
          // where the extension has not been registered yet — neither is
          // something the app can act on, and the JS side reads an empty list
          // as "none installed", which is true in both cases.
          promise.resolve([String]())
        }
      }
    }
  }
}

/// Holds the SwiftUI widget for React Native. Drawn once per change of props, with
/// all of them in hand, rather than once per prop.
final class RiceCalWidgetPreview: ExpoView {
  var kind = ""
  var json = ""
  var dark = false
  private var host: UIHostingController<AnyView>?

  func draw() {
    guard let kind = RiceCalWidgetKind(reported: kind) else { return }
    let scheme: ColorScheme = dark ? .dark : .light
    let widget = AnyView(
      RiceCalWidgetView(kind: kind, snapshot: WidgetSnapshot.parse(json))
        .environment(\.widgetPreview, true)
        .environment(\.colorScheme, scheme)
        .ignoresSafeArea())
    if let host {
      host.rootView = widget
      return
    }
    let host = UIHostingController(rootView: widget)
    host.view.backgroundColor = .clear
    host.view.isUserInteractionEnabled = false
    host.view.frame = bounds
    host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    addSubview(host.view)
    self.host = host
  }
}
