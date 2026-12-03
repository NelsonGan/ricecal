import ExpoModulesCore
import ObjectiveC
import TikTokBusinessSDK
import UIKit

struct TikTokStartOptions: Record {
  @Field var appId: String = ""
  @Field var tiktokAppId: String = ""
  @Field var appSecret: String = ""
  @Field var debug: Bool = false
}

/**
 TikTok app events for ad measurement: the SDK's automatic install and app-launch
 events, an `Identify` event that ties the device to the RevenueCat app user ID
 (the SDK hashes it), and the standard `StartTrial`, `Subscribe` and `Purchase`
 events when a purchase succeeds in the app (`trackEvent`), nothing else. The SDK
 does not start on its own: nothing reaches TikTok until JavaScript calls
 `start()` (src/lib/tiktok-app-events.ts decides when, and supplies the IDs). The
 app never asks for App Tracking Transparency, and SDK 1.7 never shows the prompt
 itself, so the advertising ID it reads is all zeros; installs from TikTok's iOS
 ads are attributed through SKAdNetwork.
 */
public class TikTokAppEventsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TikTokAppEvents")

    AsyncFunction("start") { (options: TikTokStartOptions, promise: Promise) in
      TikTokAppEventsState.start(options) { promise.resolve($0) }
    }.runOnQueue(.main)

    AsyncFunction("identify") { (externalId: String) -> Bool in
      TikTokAppEventsState.identify(externalId)
    }.runOnQueue(.main)

    // A standard event (StartTrial, Subscribe, Purchase) when a purchase
    // succeeds in the app; sent at once rather than at the next 15 s flush.
    AsyncFunction("trackEvent") { (name: String, properties: [String: Any], eventId: String?) -> Bool in
      TikTokAppEventsState.track(name, properties: properties, eventId: eventId)
    }.runOnQueue(.main)
  }
}

enum TikTokAppEventsState {
  // Per process: a JavaScript reload makes a new module, not a new SDK.
  private static var started = false
  private static var identifiedAs: String?

  static func start(_ options: TikTokStartOptions, completion: @escaping (Bool) -> Void) {
    if started {
      completion(TikTokBusiness.isInitialized())
      return
    }
    // Without the guard the SDK may report purchases on its own, so it does not
    // start at all.
    guard PurchaseTrackingGuard.install(logging: options.debug) else {
      completion(false)
      return
    }
    guard !options.appId.isEmpty, !options.tiktokAppId.isEmpty, !options.appSecret.isEmpty,
      let config = TikTokConfig(
        accessToken: options.appSecret, appId: options.appId, tiktokAppId: options.tiktokAppId)
    else {
      completion(false)
      return
    }
    // The app reports trials and purchases itself (`trackEvent`), so the SDK's
    // own StoreKit purchase events would count each one twice. This only tells
    // TikTok (`auto_iap_track_config: 2`); the SDK obeys TikTok's answer, and
    // treats a failed config fetch as "on". `PurchaseTrackingGuard` is what
    // keeps it off.
    config.disablePaymentTracking()
    // No day-two retention event, and no enhanced data postback, which watches
    // screens and taps.
    config.disableRetentionTracking()
    config.disableAutoEnhancedDataPostbackEvent()
    if options.debug {
      // TikTok files debug-mode events as test events (Events Manager → Test
      // events), never as real installs.
      config.enableDebugMode()
      config.setLogLevel(TikTokLogLevelVerbose)
    }
    started = true
    TikTokBusiness.initializeSdk(config) { success, _ in
      DispatchQueue.main.async { completion(success) }
    }
  }

  static func identify(_ externalId: String) -> Bool {
    guard started, TikTokBusiness.isInitialized(), !externalId.isEmpty else { return false }
    if identifiedAs == externalId { return true }
    // Another account on the same device: the SDK identifies once until it
    // logs out (which also gives the device a new anonymous ID).
    if identifiedAs != nil { TikTokBusiness.logout() }
    TikTokBusiness.identify(
      withExternalID: externalId, externalUserName: nil, phoneNumber: nil, email: nil)
    identifiedAs = externalId
    return true
  }

  static func track(_ name: String, properties: [String: Any], eventId: String?) -> Bool {
    guard started, TikTokBusiness.isInitialized(), !name.isEmpty else { return false }
    // Purchase events also update the SKAdNetwork conversion value, from the
    // `value` and `currency` properties.
    let event = TikTokBaseEvent(eventName: name, properties: properties, eventId: eventId)
    TikTokBusiness.trackTTEvent(event)
    TikTokBusiness.explicitlyFlush()
    return true
  }
}

/**
 Keeps the SDK's automatic purchase tracking off whatever TikTok's config says.
 SDK 1.7.2 decides it in `-[TikTokBusiness getGlobalConfig:]` from the fetched
 `auto_track_Payment_enable`, which defaults to YES when the 2 s config request
 fails, and then calls `-startStoreKitObserve`, which reports every StoreKit
 transaction (renewals and restores included) as `Purchase` with no event ID.
 That method, and the two observers it starts, are replaced with no-ops before
 the SDK initializes. Returns false, so the SDK is never started, if the SDK's
 own entry point is missing (a version that renamed it).
 */
enum PurchaseTrackingGuard {
  private static var installed = false
  private static var logging = false

  static func install(logging: Bool) -> Bool {
    self.logging = logging
    if installed { return true }
    guard
      let method = class_getInstanceMethod(
        TikTokBusiness.self, NSSelectorFromString("startStoreKitObserve"))
    else { return false }
    let blocked: @convention(block) (AnyObject) -> Void = { _ in
      if PurchaseTrackingGuard.logging {
        NSLog("[TikTokAppEvents] Blocked the TikTok SDK's automatic purchase tracking")
      }
    }
    method_setImplementation(method, imp_implementationWithBlock(blocked))
    // The observers themselves, should anything else start them: StoreKit 1
    // (`TikTokPaymentObserver`, a class method that calls an instance one) and
    // StoreKit 2 (`TikTokStoreKitObserver`).
    let noop: @convention(block) (AnyObject) -> Void = { _ in }
    for (className, selector) in [
      ("TikTokPaymentObserver", "startObservingTransactions"),
      ("TikTokStoreKitObserver", "start"),
    ] {
      guard let cls = NSClassFromString(className) else { continue }
      let sel = NSSelectorFromString(selector)
      for method in [class_getClassMethod(cls, sel), class_getInstanceMethod(cls, sel)] {
        if let method { method_setImplementation(method, imp_implementationWithBlock(noop)) }
      }
    }
    installed = true
    return true
  }
}
