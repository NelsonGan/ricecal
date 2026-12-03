import { getTikTokAppEventsModule } from '@modules/tiktok-app-events'
import { Platform } from 'react-native'
import { decideAdMeasurementForLaunch } from './ad-measurement'
import { env, isConfigured } from './env'

/**
 * TikTok app events: lets TikTok Ads Manager count the installs, app launches,
 * free trials and purchases its ads bring in, so a campaign shows a real cost
 * per install and per trial, and an App promotion campaign can optimise for
 * them. Design and privacy rules: the README's "TikTok app events".
 *
 * The SDK sends its automatic install and app-launch events, one `Identify`
 * event per launch with the RevenueCat app user ID (the Supabase uuid, which
 * the SDK hashes with SHA-256 before it leaves the device), and `StartTrial`,
 * `Subscribe` and `Purchase` the moment a purchase succeeds in the app
 * (`reportTikTokPurchase`). It never gets an advertising ID, a meal, a weight
 * or anything a user types, and the app never asks for App Tracking
 * Transparency. A trial that converts to paid a week later, usually with the
 * app closed, reaches TikTok from the ad-conversions Worker instead, which
 * relays RevenueCat's webhook for customers with the `tiktok_app_id` attribute
 * (`getTikTokAttribution`).
 *
 * It starts only where `decideAdMeasurementForLaunch` (`ad-measurement.ts`,
 * shared with Meta) allows, with `EXPO_PUBLIC_TIKTOK_APP_EVENTS_DEV=1` to send
 * from a development bundle (as TikTok test events), and only when this
 * platform's App Secret is in the build. The SDK does not load without
 * `start()`, so a launch that does not start sends TikTok nothing.
 */

/**
 * Each store app is its own app data source in TikTok Events Manager (ad
 * account 7715057548025675828, shared with Money2Time), with its own TikTok App
 * ID and App Secret. The IDs are public and checked in, like Meta's app ID; the
 * ad-conversions Worker has the same ones in its `wrangler.jsonc`.
 */
export const TIKTOK_APPS = {
  ios: { appId: '6795558595', tiktokAppId: '7715056534060859393' },
  android: { appId: 'com.nelsongan.ricecal', tiktokAppId: '7715056634166247476' },
} as const

export type TikTokAppConfig = {
  /** The App Store ID or Play package name. */
  appId: string
  /** The TikTok App ID from Events Manager. */
  tiktokAppId: string
  /** The App Secret from Events Manager (the SDK calls it its access token). */
  appSecret: string
}

function secret(raw: string | undefined): string | null {
  const trimmed = raw?.trim()
  return trimmed && isConfigured(trimmed) ? trimmed : null
}

/**
 * This platform's configuration, or null when its App Secret is not in the
 * build. The secrets are EAS environment variables for store builds and
 * `.env.local` locally. Like every `EXPO_PUBLIC_` value they are inlined into
 * the bundle, since the SDK signs its requests with them on the device; they
 * stay out of the repository all the same.
 */
export function getTikTokAppConfig(platform: string): TikTokAppConfig | null {
  if (platform === 'ios') {
    const appSecret = secret(env.EXPO_PUBLIC_TIKTOK_IOS_APP_SECRET)
    return appSecret ? { ...TIKTOK_APPS.ios, appSecret } : null
  }
  if (platform === 'android') {
    const appSecret = secret(env.EXPO_PUBLIC_TIKTOK_ANDROID_APP_SECRET)
    return appSecret ? { ...TIKTOK_APPS.android, appSecret } : null
  }
  return null
}

let started = false
/** Resolves true once the SDK started on this launch; null when it was not asked to. */
let startResult: Promise<boolean> | null = null
/** The TikTok App ID this launch started with. */
let startedTikTokAppId: string | null = null
/** This launch started in TikTok's debug mode, so every event is a test event. */
let startedInDebug = false
/** This launch did not start because the device region needs consent. */
let consentRegionLaunch = false

/** Called once at launch (`app/_layout.tsx`). Never throws; measurement is best effort. */
export function startTikTokAppEvents(): void {
  if (started) return
  started = true
  try {
    const native = getTikTokAppEventsModule()
    if (!native) return
    const decision = decideAdMeasurementForLaunch(env.EXPO_PUBLIC_TIKTOK_APP_EVENTS_DEV === '1')
    if (!decision.start) {
      consentRegionLaunch = decision.reason === 'consent_region'
      return
    }
    const config = getTikTokAppConfig(Platform.OS)
    if (!config) return
    startedTikTokAppId = config.tiktokAppId
    startedInDebug = decision.debug
    startResult = Promise.resolve(native.start({ ...config, debug: decision.debug })).then(
      (ok) => ok === true,
      () => false,
    )
  } catch {
    // The decision or the native call threw: this launch does not measure.
  }
}

/**
 * Bounds each native call, so a stalled SDK never holds up the RevenueCat
 * attributes upload, which has five seconds for everything it sends.
 */
export const TIKTOK_TIMEOUT_MS = 1_500

/**
 * A native call timed out once: the SDK counts as not started for the rest of
 * the launch, so a stalled SDK costs one wait, not one per sync or purchase.
 */
let stalled = false

const TIMED_OUT = Symbol('timed out')

/** The native call's answer, or `fallback` after a timeout, which marks the SDK stalled. */
function withTimeout<T>(promise: Promise<T>, fallback: T): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    promise,
    new Promise<typeof TIMED_OUT>((resolve) => {
      timeout = setTimeout(() => resolve(TIMED_OUT), TIKTOK_TIMEOUT_MS)
    }),
  ])
    .then((value) => {
      if (value !== TIMED_OUT) return value as T
      stalled = true
      return fallback
    })
    .finally(() => clearTimeout(timeout))
}

/** Whether the SDK started on this launch; false at once after any timeout. */
async function sdkStarted(): Promise<boolean> {
  if (!startResult || stalled) return false
  return withTimeout(startResult, false)
}

/**
 * What RevenueCat's `tiktok_app_id` attribute should be on this launch, for
 * the ad-conversions Worker: `set` it to the TikTok App ID where TikTok app
 * events started and identified this customer, `clear` it where the region
 * needs consent (someone who moved there must stop reaching TikTok), or null to
 * leave it alone (development, preview, Play pre-launch, no App Secret, no
 * native module, or a start that failed). Never throws.
 */
export type TikTokAttribution = { kind: 'set'; tiktokAppId: string } | { kind: 'clear' } | null

export async function getTikTokAttribution(appUserId: string): Promise<TikTokAttribution> {
  if (consentRegionLaunch) return { kind: 'clear' }
  try {
    if (!startedTikTokAppId || !(await sdkStarted())) return null
    const native = getTikTokAppEventsModule()
    if (typeof native?.identify !== 'function') return null
    const identified = await withTimeout(Promise.resolve(native.identify(appUserId)), false)
    return identified === true ? { kind: 'set', tiktokAppId: startedTikTokAppId } : null
  } catch {
    return null
  }
}

/** A purchase that just succeeded in the app (`data/purchases.ts`). */
export type TikTokPurchase = {
  /** A free trial started, a subscription was bought, or lifetime Pro was. */
  kind: 'trial' | 'subscription' | 'lifetime'
  productId: string
  /** What the customer paid, in `currency`; null when the store did not say. */
  price: number | null
  currency: string | null
  /** The store transaction, as the event's ID; null when the store gave none. */
  transactionId: string | null
  /**
   * A sandbox purchase: TestFlight, App Review, a Play license tester. Never
   * reported, except from a build in TikTok's debug mode, whose events TikTok
   * files as test events.
   */
  sandbox: boolean
}

export type TikTokStandardEventName = 'StartTrial' | 'Subscribe' | 'Purchase'

export type TikTokStandardEvent = {
  name: TikTokStandardEventName
  properties: Record<string, unknown>
}

/**
 * TikTok's standard events for a purchase: `StartTrial` for a free trial
 * (nothing charged, so no value), `Subscribe` and `Purchase` for a paid
 * subscription, `Purchase` for lifetime Pro, those two with the price and
 * currency the store charged. A trial that converts to paid days later is not
 * seen here; the ad-conversions Worker reports it.
 */
export function tiktokEventsForPurchase(purchase: TikTokPurchase): TikTokStandardEvent[] {
  const content = { content_id: purchase.productId, quantity: 1 }
  if (purchase.kind === 'trial') {
    return [
      {
        name: 'StartTrial',
        properties: {
          content_type: 'product',
          content_id: purchase.productId,
          contents: [content],
        },
      },
    ]
  }
  const paid =
    purchase.price !== null &&
    Number.isFinite(purchase.price) &&
    purchase.price > 0 &&
    purchase.currency
      ? { value: purchase.price, currency: purchase.currency.toUpperCase() }
      : null
  const properties = {
    content_type: 'product',
    content_id: purchase.productId,
    contents: [paid ? { ...content, price: paid.value } : content],
    ...(paid ?? {}),
  }
  const names: TikTokStandardEventName[] =
    purchase.kind === 'subscription' ? ['Subscribe', 'Purchase'] : ['Purchase']
  return names.map((name) => ({ name, properties }))
}

/**
 * Sends TikTok the standard events for a purchase that just succeeded, when
 * TikTok app events started on this launch. Resolves the names TikTok's SDK
 * accepted (none when it did not start, or on any failure). Never throws, and
 * callers do not wait for it.
 */
export async function reportTikTokPurchase(
  purchase: TikTokPurchase,
): Promise<TikTokStandardEventName[]> {
  try {
    if (purchase.sandbox && !startedInDebug) return []
    if (!(await sdkStarted())) return []
    const native = getTikTokAppEventsModule()
    if (typeof native?.trackEvent !== 'function') return []
    const sent: TikTokStandardEventName[] = []
    for (const event of tiktokEventsForPurchase(purchase)) {
      const ok = await withTimeout(
        Promise.resolve(native.trackEvent(event.name, event.properties, purchase.transactionId)),
        false,
      )
      if (ok === true) sent.push(event.name)
      if (stalled) break
    }
    return sent
  } catch {
    return []
  }
}
