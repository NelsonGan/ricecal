import { Platform } from 'react-native'
import { ga4CollectionEnabled } from './analytics/ga4'
import { revenueAnalyticsLink } from './analytics/revenue'
import { env, isConfigured } from './env'
import { getMetaAttribution } from './meta-app-events'
import { deliverRevenueAttributes } from './revenuecat-attributes'
import { getTikTokAttribution } from './tiktok-app-events'

/**
 * The RevenueCat SDK's lifecycle: configure it, tell it who is signed in, and
 * forget them on the way out.
 *
 * Its own file rather than a corner of `startup.ts`, because `session.tsx` needs
 * the identify half and `startup.ts` imports native analytics at module scope,
 * which jest cannot load. This module keeps native analytics behind a bridge.
 *
 * The import is the fragile part rather than the key: `react-native-purchases`
 * reaches for its native module at module scope, so pulling it in threw on any
 * build with no RevenueCat pod, before anything had rendered. Hence the dynamic
 * import in `loadPurchases`, and every call being wrapped.
 */

/**
 * The slice of the SDK this app uses, written out for the reason
 * `AnalyticsClient` is: naming the real type would import the module, which is
 * what this file exists to defer. Checked against the real thing at the loader
 * below, where a mismatch is a compile error.
 */
type PurchasesSdk = {
  configure(options: { apiKey: string }): void
  logIn(appUserId: string): Promise<unknown>
  logOut(): Promise<unknown>
  setEmail(email: string | null): Promise<void>
  setFirebaseAppInstanceID?(id: string): Promise<void>
  collectDeviceIdentifiers?(): Promise<void>
  getCustomerInfo(): Promise<StoreCustomerInfo>
  addCustomerInfoUpdateListener(listener: (info: StoreCustomerInfo) => void): void
  removeCustomerInfoUpdateListener(listener: (info: StoreCustomerInfo) => void): boolean
}

/**
 * The slice of RevenueCat's `CustomerInfo` this app reads, written out for the
 * reason the rest of `PurchasesSdk` is. The methods above use method shorthand
 * deliberately: TypeScript checks those bivariantly, so a listener typed against
 * this subset still accepts the SDK's own wider one.
 */
type StoreCustomerInfo = {
  entitlements: {
    active: Record<string, StoreEntitlementInfo | undefined>
  }
}

type StoreEntitlementInfo = {
  isActive: boolean
  willRenew: boolean
  periodType: string
  expirationDate: string | null
  latestPurchaseDate?: string | null
  productIdentifier: string
  isSandbox: boolean
  unsubscribeDetectedAt?: string | null
  billingIssueDetectedAt?: string | null
}

const loadPurchases = async (): Promise<PurchasesSdk> =>
  (await import('react-native-purchases')).default

let load = loadPurchases

/**
 * Hand this module a stand-in SDK, and start from nothing. The only way there is
 * one: jest keeps the dynamic import above a real one and the VM refuses it
 * without `--experimental-vm-modules`, so a suite cannot reach these calls
 * through `jest.mock`. The configure latch and the queue reset with it.
 */
export function setPurchasesForTest(fake: PurchasesSdk | null): void {
  load = fake ? async () => fake : loadPurchases
  configured = null
  lifecycle = Promise.resolve()
  purchaser = null
  identifiedUserId = null
  lastDelivery = null
  deviceIdentifiersFor = null
}

let configured: Promise<boolean> | null = null

/**
 * Whether the SDK is usable, configuring it if nobody has yet.
 *
 * One shared promise. `initServices` fires this from a `useEffect` without
 * awaiting it, so a synchronous "is it ready" check answered false for a moment
 * after launch, and `usePlanPrices` runs with `retry: false`, so one early call
 * cached "unavailable" and the paywall showed dashes for the session.
 *
 * Awaiting a shared promise removes the window: whoever needs the SDK first
 * starts the work, everybody else waits on the same result.
 */
export function ensurePurchasesConfigured(): Promise<boolean> {
  configured ??= configureOnce()
  return configured
}

function purchasesApiKey(): string {
  // THE TEST STORE WINS IN DEVELOPMENT, and only there. `__DEV__` is a literal
  // Metro replaces, so this branch is not merely unreachable in a release
  // bundle — it is not in it. See `EXPO_PUBLIC_RC_TEST_STORE_KEY` for why a
  // simulator needs a store of its own at all.
  if (__DEV__ && isConfigured(env.EXPO_PUBLIC_RC_TEST_STORE_KEY)) {
    return env.EXPO_PUBLIC_RC_TEST_STORE_KEY as string
  }
  return Platform.OS === 'ios' ? env.EXPO_PUBLIC_RC_IOS_KEY : env.EXPO_PUBLIC_RC_ANDROID_KEY
}

/** The paywall and SDK must agree, including the development-only Test Store. */
export function hasPurchasesConfiguration(): boolean {
  return isConfigured(purchasesApiKey())
}

/** Answers whether it configured, so the caller can log a skip. */
export function configurePurchases(): Promise<boolean> {
  return ensurePurchasesConfigured()
}

async function configureOnce(): Promise<boolean> {
  const apiKey = purchasesApiKey()
  if (!isConfigured(apiKey)) return false

  try {
    const Purchases = await load()
    // No `appUserID` here on purpose. This runs in the root layout, above the
    // session provider, so there is nobody to name yet — the SDK starts
    // anonymous and `identifyPurchaser` names the account as soon as there is
    // one. Passing a null id would be the same anonymous state with an extra
    // way to get it wrong.
    Purchases.configure({ apiKey })
    return true
  } catch (error) {
    if (__DEV__) {
      console.log('[revenuecat] could not load (is the pod in this build?):', error)
    }
    return false
  }
}

/**
 * The identity calls, one at a time and in the order they were made.
 *
 * Both functions below are fired and forgotten from the session provider, each
 * several awaits deep with a native round trip in the middle, and an account
 * switch reorders them:
 *
 * - A sign-out landing between a log in and the attributes that follow it files
 *   one person's email against whoever the SDK is holding by then.
 * - A `logOut` completing after the `logIn` it was meant to precede leaves the
 *   SDK anonymous while somebody is signed in.
 *
 * Ordering by call rather than completion costs nothing and matches what the auth
 * events said.
 */
let lifecycle: Promise<void> = Promise.resolve()
let purchaser: { userId: string; traits: PurchaserTraits } | null = null
let identifiedUserId: string | null = null
let lastDelivery: string | null = null
/** The account and ad markers the iOS device identifiers were last collected for. */
let deviceIdentifiersFor: string | null = null

function inOrder(work: () => Promise<void>): Promise<void> {
  // `then(work, work)`, so a link that somehow rejects does not strand every
  // call behind it; the `catch` then keeps the chain itself settled, because a
  // caller that does not await must not be able to raise an unhandled
  // rejection out of a promise nobody is holding.
  const done = lifecycle.then(work, work)
  lifecycle = done.catch(() => {})
  return lifecycle
}

/**
 * What RevenueCat is told about the person, beside which account they are. Both
 * are nullable and null is ordinary: a provider that gave no address has no
 * email, and PostHog knows nobody in a build that does not send. A type rather
 * than two optional arguments, so a new call site decides about each.
 */
export type PurchaserTraits = {
  /** The address on the Supabase account, for support to search the dashboard by. */
  email: string | null
  /** What PostHog knows this person by, or null if nothing was sent. */
  posthogDistinctId: string | null
}

/**
 * Tell RevenueCat which account is buying, and what we know about them.
 *
 * The webhook depends on the id: `app_user_id` is what arrives at the
 * `revenuecat` edge function and the only thing tying a purchase to a row in
 * `subscriptions`. Left anonymous, the webhook has no account to credit and
 * somebody who has paid stays behind the paywall for good.
 *
 * The id is the Supabase uuid and must not become the email. An address changes,
 * and the moment somebody changed theirs the SDK would log in as a different
 * customer and a paying user would stop being entitled. An email is also
 * guessable, and a guessable app user id plus the public SDK key is enough to ask
 * about somebody else's purchases.
 */
export function identifyPurchaser(userId: string, traits: PurchaserTraits): Promise<void> {
  purchaser = { userId, traits }
  return inOrder(async () => {
    if (!(await ensurePurchasesConfigured())) return
    try {
      const Purchases = await load()
      identifiedUserId = null
      await Purchases.logIn(userId)
      identifiedUserId = userId

      // After the log in, never before: an attribute is filed against whichever
      // app user id the SDK holds at the time, which before this call is the
      // anonymous one. This is also why the two live in one function rather than
      // beside it.
      //
      // Null deletes the attribute, which is honest for an account with no
      // address.
      await Purchases.setEmail(traits.email)

      // The tie to PostHog (`$posthogUserId`) is uploaded with the other
      // analytics attributes below; the SDK has no setter for it.
      await syncAnalyticsAttributes(userId, traits, Purchases)
    } catch (error) {
      if (__DEV__) console.log('[revenuecat] identify failed:', error)
    }
  })
}

/**
 * Forget them on the way out, so the next account on this handset does not
 * inherit the last one's entitlement. Through `inOrder`, because this is the call
 * whose reordering leaves a signed-in person anonymous.
 */
export function forgetPurchaser(): Promise<void> {
  purchaser = null
  lastDelivery = null
  return inOrder(async () => {
    identifiedUserId = null
    if (!(await ensurePurchasesConfigured())) return
    try {
      const Purchases = await load()
      await Purchases.logOut()
    } catch (error) {
      if (__DEV__) console.log('[revenuecat] logOut failed:', error)
    }
  })
}

/**
 * Ad measurement may run in a development bundle only when asked to
 * (`EXPO_PUBLIC_META_APP_EVENTS_DEV=1` or `EXPO_PUBLIC_TIKTOK_APP_EVENTS_DEV=1`),
 * to verify it on a dev client. Product analytics never does.
 */
const adMeasurementInDevelopment = () =>
  __DEV__ &&
  (env.EXPO_PUBLIC_META_APP_EVENTS_DEV === '1' || env.EXPO_PUBLIC_TIKTOK_APP_EVENTS_DEV === '1')

/** Analytics is best-effort; a stalled native bridge must not hold checkout forever. */
async function syncAnalyticsAttributes(userId: string, traits: PurchaserTraits, sdk: PurchasesSdk) {
  const analytics = !__DEV__ && env.EXPO_PUBLIC_ANALYTICS_ENABLED !== 'false'
  if (!analytics && !adMeasurementInDevelopment()) return
  const target = purchaser
  if (!target || target.userId !== userId) return
  let finished = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const current = () => !finished && purchaser === target && identifiedUserId === userId
  const sync = async () => {
    // Side by side: the Meta and TikTok lookups are each bounded at a second
    // and a half of the five this has, and never throw, so checkout waits on
    // them at most that.
    const [link, meta, tiktok] = await Promise.all([
      analytics && ga4CollectionEnabled(__DEV__, env.EXPO_PUBLIC_GA4_ENABLED)
        ? revenueAnalyticsLink(userId).catch(() => null)
        : null,
      getMetaAttribution(),
      getTikTokAttribution(userId),
    ])
    if (!current()) return
    const values: Record<string, string | null> = {}
    // The tie between the two platforms, passed in rather than assumed.
    // RevenueCat files the purchase events it forwards to PostHog under this
    // attribute, falling back to the app user id. Both are the Supabase uuid
    // today, which is what stops being true when one side changes. Null means
    // PostHog was told nothing, and the attribute is left alone rather than
    // pointed at a person PostHog has never heard of.
    if (analytics && traits.posthogDistinctId) values.$posthogUserId = traits.posthogDistinctId
    if (link) {
      values.$firebaseAppInstanceId = link.appInstanceId
      // This setter caches locally. HTTP delivery below is the acknowledgement;
      // failure of the local cache must not prevent that independent delivery.
      await sdk.setFirebaseAppInstanceID?.(link.appInstanceId).catch(() => {})
    }
    // RevenueCat's Meta Ads integration sends trials and purchases to Meta's
    // Conversions API only for a customer with `$fbAnonId`, which is set only
    // where Meta app events started and deleted (null) where the region needs
    // consent (README: Meta app events). Only through this upload, never the
    // SDK's setter: the attribute is write-once, and the SDK's own batch would
    // fail on it.
    if (meta) values.$fbAnonId = meta.kind === 'set' ? meta.id : null
    // The ad-conversions Worker relays a trial converting to paid to TikTok's
    // Events API only for a customer with `tiktok_app_id`, set where TikTok app
    // events started and identified this account, deleted where the region
    // needs consent (README: TikTok app events).
    if (tiktok) values.tiktok_app_id = tiktok.kind === 'set' ? tiktok.tiktokAppId : null
    // On iOS the IP and IDFV improve both networks' match; Android skips the
    // call, which would also collect the Android ID. Fired, not awaited, so ad
    // measurement can never hold up the revenue identifiers above.
    const markers = [
      meta?.kind === 'set' ? meta.id : null,
      tiktok?.kind === 'set' ? tiktok.tiktokAppId : null,
    ]
    const device = markers.some(Boolean) ? JSON.stringify([userId, ...markers]) : null
    if (device && Platform.OS === 'ios' && deviceIdentifiersFor !== device) {
      deviceIdentifiersFor = device
      void Promise.resolve()
        .then(() => sdk.collectDeviceIdentifiers?.())
        .catch(() => {
          // Try again on the next sync (foreground, checkout) rather than
          // going without the IP and IDFV for the rest of this launch.
          if (deviceIdentifiersFor === device) deviceIdentifiersFor = null
        })
    }
    if (!current() || !Object.keys(values).length) return
    const signature = JSON.stringify([userId, values])
    if (lastDelivery !== signature) {
      if (!(await deliverRevenueAttributes(purchasesApiKey(), userId, values)) || !current()) return
      lastDelivery = signature
    }
    if (current()) await link?.confirm()
  }
  try {
    await Promise.race([
      sync(),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 5000)
      }),
    ])
  } finally {
    finished = true
    clearTimeout(timer)
  }
}

/** Retry a failed login or attribute delivery on startup, foreground and checkout. */
export function syncPurchaserAnalytics(): Promise<void> {
  const target = purchaser
  return inOrder(async () => {
    if (!target || purchaser !== target) return
    if (!(await ensurePurchasesConfigured())) return
    try {
      const sdk = await load()
      if (identifiedUserId !== target.userId) {
        identifiedUserId = null
        await sdk.logIn(target.userId)
        identifiedUserId = target.userId
        if (purchaser !== target) return
        await sdk.setEmail(target.traits.email)
      }
      await syncAnalyticsAttributes(target.userId, target.traits, sdk)
    } catch (error) {
      if (__DEV__) console.log('[revenuecat] analytics linking failed:', error)
    }
  })
}

/** A fast checkout must never buy on the anonymous customer before login completes. */
export async function preparePurchaser(): Promise<boolean> {
  const target = purchaser
  await lifecycle
  if (!target || purchaser !== target) return false
  await syncPurchaserAnalytics()
  return purchaser === target && identifiedUserId === target.userId
}

export class PurchasesUnavailable extends Error {
  constructor() {
    super('Purchases are not configured yet')
    this.name = 'PurchasesUnavailable'
  }
}

/** Keep receipt ownership fixed through the store call, including offering lookup. */
export async function withPurchaser<T>(work: () => Promise<T>): Promise<T> {
  const target = purchaser
  if (!(await preparePurchaser())) throw new PurchasesUnavailable()
  const operation = lifecycle.then(async () => {
    if (!target || purchaser !== target || identifiedUserId !== target.userId)
      throw new PurchasesUnavailable()
    return work()
  })
  // Identity changes made while the store sheet is open wait for its result.
  // A rejected purchase still releases the queue and reaches its caller.
  lifecycle = operation.then(
    () => {},
    () => {},
  )
  return operation
}

/**
 * The entitlement this app sells. Must match the identifier in RevenueCat and
 * `ENTITLEMENT` in the `revenuecat` edge function.
 */
export const PRO_ENTITLEMENT = 'pro'

/**
 * What the store says this account is entitled to, as RevenueCat's SDK holds it.
 *
 * The second source, and the app needs both. `subscriptions` is what the server
 * reads and the only thing that can refuse a request, but it is filled by a
 * webhook, so it lags the purchase and in a sandbox never arrives at all. Read
 * alone, that gap is a user who has just paid being shown the paywall.
 *
 * The SDK knows the moment the store settles, because it holds the receipt it
 * validated: the store's own answer cached on the device rather than a claim the
 * client is making about itself.
 *
 * Null means there is nothing to ask, which is not the same as "not entitled".
 */
export type StoreEntitlement = {
  active: boolean
  /** Whether this period is the free trial, which the plan line prints. */
  trial: boolean
  /** Null for a plan that never expires, exactly as `current_period_end` is. */
  expiresAt: string | null
  /** The purchased trial's start, for progress independent of today's offer. */
  trialStartedAt: string | null
  productId: string | null
  /**
   * Whether the store will charge at the end of this period. False once a
   * trial is cancelled, which is when its reminder must stop: it would tell
   * somebody who already cancelled that they are about to pay.
   */
  willRenew: boolean
  /**
   * The last payment failed and nobody has cancelled, so the store keeps trying.
   * RevenueCat says `willRenew: false` then too. Absent from an answer saved by
   * an older version.
   */
  billingIssue?: boolean
  /**
   * A sandbox purchase. Worth having on hand: the webhook deliberately refuses
   * to grant on one, so a tester whose store says yes and whose mirror says no
   * is looking at that rule rather than at a bug.
   */
  sandbox: boolean
}

/**
 * Reads the `pro` entitlement out of a customer info payload. Exported for tests,
 * which is the only way to exercise it: the SDK is behind a dynamic import jest
 * cannot follow.
 */
export function proEntitlementOf(info: StoreCustomerInfo): StoreEntitlement {
  const pro = info?.entitlements?.active?.[PRO_ENTITLEMENT]
  // `active` is RevenueCat's own answer and it already accounts for the expiry,
  // the grace period and a refund. It is not second-guessed against the date
  // here, unlike the mirror in Postgres — that one is a copy of an event and can
  // be stale, this one is the SDK's own reading of a receipt.
  if (!pro?.isActive) {
    return {
      active: false,
      trial: false,
      expiresAt: null,
      trialStartedAt: null,
      productId: null,
      willRenew: false,
      billingIssue: false,
      sandbox: false,
    }
  }
  const trial = pro.periodType?.toUpperCase() === 'TRIAL'
  return {
    active: true,
    trial,
    expiresAt: pro.expirationDate ?? null,
    trialStartedAt: trial ? (pro.latestPurchaseDate ?? null) : null,
    productId: pro.productIdentifier ?? null,
    willRenew: pro.willRenew === true,
    billingIssue: Boolean(pro.billingIssueDetectedAt) && !pro.unsubscribeDetectedAt,
    sandbox: pro.isSandbox === true,
  }
}

/** Asks the SDK. Null when there is no SDK to ask — see `StoreEntitlement`. */
export async function readStoreEntitlement(): Promise<StoreEntitlement | null> {
  if (!(await ensurePurchasesConfigured())) return null
  try {
    const Purchases = await load()
    return proEntitlementOf(await Purchases.getCustomerInfo())
  } catch (error) {
    if (__DEV__) console.log('[revenuecat] could not read customer info:', error)
    return null
  }
}

/**
 * Calls back whenever RevenueCat's idea of this customer changes, and returns the
 * way to stop. This is what makes a purchase land without a refetch, and it is
 * the earliest warning that the webhook is about to write our own mirror, which
 * is why the subscriber invalidates that query too.
 *
 * A no-op unsubscribe when the SDK is unusable, so a caller's cleanup is the same
 * shape either way.
 */
export function onStoreEntitlementChange(
  listener: (entitlement: StoreEntitlement) => void,
): () => void {
  let cancelled = false
  let detach: (() => void) | null = null

  void (async () => {
    if (!(await ensurePurchasesConfigured())) return
    try {
      const Purchases = await load()
      const forward = (info: StoreCustomerInfo) => listener(proEntitlementOf(info))
      // The await above means this can resolve after the caller has already
      // unmounted, so the latch is checked before anything is attached rather
      // than only in the cleanup.
      if (cancelled) return
      Purchases.addCustomerInfoUpdateListener(forward)
      detach = () => Purchases.removeCustomerInfoUpdateListener(forward)
    } catch (error) {
      if (__DEV__) console.log('[revenuecat] could not listen for changes:', error)
    }
  })()

  return () => {
    cancelled = true
    detach?.()
    detach = null
  }
}
