package expo.modules.tiktokappevents

import android.app.Application
import com.tiktok.TikTokBusinessSdk
import com.tiktok.appevents.base.TTBaseEvent
import com.tiktok.iap.TTInAppPurchaseWrapper
import com.tiktok.iap.billing.GPBillVersions
import com.tiktok.iap.billing.client.IBillingProxy
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import org.json.JSONArray
import org.json.JSONObject

class TikTokStartOptions : Record {
  @Field val appId: String = ""
  @Field val tiktokAppId: String = ""
  @Field val appSecret: String = ""
  @Field val debug: Boolean = false
}

/**
 * TikTok app events for ad measurement: the SDK's automatic install and
 * app-launch events, an `Identify` event that ties the device to the RevenueCat
 * app user ID (the SDK hashes it), and the standard `StartTrial`, `Subscribe`
 * and `Purchase` events when a purchase succeeds in the app (`trackEvent`),
 * nothing else. The SDK has no startup provider, so it does not load, and makes
 * no request, until JavaScript calls `start()` (src/lib/tiktok-app-events.ts
 * decides when, and supplies the IDs). Advertising-ID collection is off, and the
 * AD_ID permission the SDK's manifest adds stays blocked (app.json).
 */
class TikTokAppEventsModule : Module() {
  companion object {
    // Per process, not per module instance: a JavaScript reload makes a new
    // instance, and the SDK refuses a second initialization anyway.
    @Volatile private var started = false
    // Set on the SDK's worker thread, read on the main queue.
    @Volatile private var initialized = false
    private var identifiedAs: String? = null
  }

  override fun definition() = ModuleDefinition {
    Name("TikTokAppEvents")

    AsyncFunction("start") { options: TikTokStartOptions, promise: Promise ->
      if (started) {
        promise.resolve(initialized)
        return@AsyncFunction
      }
      val application = appContext.reactContext?.applicationContext as? Application
      // Without the guard the SDK may report purchases on its own, so it does
      // not start at all.
      if (application == null || options.appId.isEmpty() || options.tiktokAppId.isEmpty() ||
        options.appSecret.isEmpty() || !PurchaseTrackingGuard.install(options.debug)
      ) {
        promise.resolve(false)
        return@AsyncFunction
      }
      val config = TikTokBusinessSdk.TTConfig(application, options.appSecret)
        .setAppId(options.appId)
        .setTTAppId(options.tiktokAppId)
        .disableAdvertiserIDCollection()
        // The app reports trials and purchases itself (`trackEvent`), so the
        // SDK's own Play Billing purchase events would count each one twice.
        // This only tells TikTok (`auto_iap_track_config: 2`); the SDK obeys
        // TikTok's answer, and stays "on" when the config fetch fails.
        // `PurchaseTrackingGuard` is what keeps it off.
        .disableAutoIapTrack()
        // No day-two retention event, and no enhanced data postback, which
        // watches screens and taps.
        .disableRetentionLogging()
        .disableAutoEnhancedDataPostbackEvent()
      if (options.debug) {
        // TikTok files debug-mode events as test events (Events Manager →
        // Test events), never as real installs.
        config.openDebugMode().setLogLevel(TikTokBusinessSdk.LogLevel.DEBUG)
      }
      started = true
      TikTokBusinessSdk.initializeSdk(
        config,
        object : TikTokBusinessSdk.TTInitCallback {
          override fun success() {
            initialized = true
            if (options.debug) {
              android.util.Log.d(
                "TikTokAppEvents",
                "purchase tracking guard holds=${PurchaseTrackingGuard.holds()} " +
                  "autoTrackPaymentEnable=${TTInAppPurchaseWrapper.autoTrackPaymentEnable}",
              )
            }
            promise.resolve(true)
          }

          override fun fail(code: Int, msg: String?) {
            promise.resolve(false)
          }
        },
      )
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("identify") { externalId: String ->
      if (!initialized || externalId.isEmpty()) return@AsyncFunction false
      if (identifiedAs == externalId) return@AsyncFunction true
      // Another account on the same device: the SDK identifies once until it
      // logs out (which also gives the device a new anonymous ID).
      if (identifiedAs != null) TikTokBusinessSdk.logout()
      TikTokBusinessSdk.identify(externalId, null, null, null)
      identifiedAs = externalId
      true
    }.runOnQueue(Queues.MAIN)

    // A standard event (StartTrial, Subscribe, Purchase) when a purchase
    // succeeds in the app; sent at once rather than at the next 15 s flush.
    AsyncFunction("trackEvent") { name: String, properties: Map<String, Any?>, eventId: String? ->
      if (!initialized || name.isEmpty()) return@AsyncFunction false
      val builder = TTBaseEvent.newBuilder(name, eventId ?: "")
      for ((key, value) in properties) {
        if (value != null) builder.addProperty(key, toJson(value))
      }
      TikTokBusinessSdk.trackTTEvent(builder.build())
      TikTokBusinessSdk.flush()
      true
    }.runOnQueue(Queues.MAIN)
  }

  // The bridge hands over maps, lists and boxed numbers; the SDK wants JSON.
  private fun toJson(value: Any?): Any? = when (value) {
    is Map<*, *> -> JSONObject().apply {
      for ((k, v) in value) if (k != null && v != null) put(k.toString(), toJson(v))
    }
    is List<*> -> JSONArray().apply { value.forEach { put(toJson(it)) } }
    else -> value
  }
}

/**
 * Keeps the SDK's automatic purchase tracking off whatever TikTok's config says.
 * SDK 1.7.1 starts `TTInAppPurchaseWrapper.autoTrackPaymentEnable` at true and
 * only a successful config fetch can turn it off; while on, it queries Play
 * Billing's purchase history on every pause and reports what it finds. Every
 * such query goes through the wrapper's billing proxy, so the proxy is
 * replaced with one that does nothing (the SDK's consumer rules keep
 * `com.tiktok.**` unobfuscated, so the field keeps its name in release builds),
 * and the switches are set off too. Returns false, so the SDK is never
 * started, if the proxy cannot be replaced (a version that renamed it).
 */
private object PurchaseTrackingGuard {
  @Volatile private var installed = false
  @Volatile var logging = false

  private object NoBillingProxy : IBillingProxy {
    override fun getVersion(): GPBillVersions.GPBillingVer = GPBillVersions.GPBillingVer.NONE
    override fun init() = blocked("init")
    override fun queryPurchaseHistory() = blocked("queryPurchaseHistory")

    private fun blocked(call: String) {
      if (logging) android.util.Log.d("TikTokAppEvents", "Blocked the SDK's purchase tracking ($call)")
    }
  }

  fun install(logging: Boolean): Boolean {
    this.logging = logging
    if (installed) return true
    return try {
      val proxy = TTInAppPurchaseWrapper::class.java.getDeclaredField("sBillingProxy")
      proxy.isAccessible = true
      proxy.set(null, NoBillingProxy)
      TTInAppPurchaseWrapper.autoTrackPaymentEnable = false
      TTInAppPurchaseWrapper.autoTrackPaymentHistory = false
      TTInAppPurchaseWrapper.autoTrackPaymentTypes.clear()
      installed = true
      true
    } catch (_: Throwable) {
      false
    }
  }

  /** For the debug log: whether the SDK's purchase queries still reach nothing. */
  fun holds(): Boolean = try {
    val proxy = TTInAppPurchaseWrapper::class.java.getDeclaredField("sBillingProxy")
    proxy.isAccessible = true
    proxy.get(null) === NoBillingProxy
  } catch (_: Throwable) {
    false
  }
}
