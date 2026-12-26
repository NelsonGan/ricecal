import { Platform } from 'react-native'

import { registerRevenueAnalytics } from '../analytics/revenue'
import { env } from '../env'
import { getMetaAttribution } from '../meta-app-events'
import {
  forgetPurchaser,
  identifyPurchaser,
  onStoreEntitlementChange,
  preparePurchaser,
  proEntitlementOf,
  readStoreEntitlement,
  setPurchasesForTest,
  syncPurchaserAnalytics,
  withPurchaser,
} from '../revenuecat'
import { getTikTokAttribution } from '../tiktok-app-events'

/**
 * The purchase SDK's identity lifecycle, the half of the paywall that lives
 * outside the paywall.
 *
 * Everything here is about order. These calls are fired and forgotten from the
 * session provider, each several awaits deep with a native round trip in the
 * middle, and every way of getting the order wrong leaves a plausible-looking
 * customer record: an email on the wrong account, or a purchase filed against
 * `$RCAnonymousID:...` by somebody who was signed in the whole time.
 *
 * The SDK is handed over rather than mocked, because `jest.mock` cannot reach it
 * behind a dynamic import. That is what `setPurchasesForTest` is for.
 */

/**
 * A provisioned key, and the REAL `isConfigured` around it. The suite's env
 * leaves both RevenueCat keys on the placeholder, which is the state where this
 * module deliberately does nothing at all — so without this every case below
 * would pass by never reaching the SDK.
 */
jest.mock('../env', () => {
  const actual = jest.requireActual('../env')
  return {
    ...actual,
    env: {
      ...actual.env,
      EXPO_PUBLIC_RC_IOS_KEY: 'rc-ios-key',
      EXPO_PUBLIC_RC_ANDROID_KEY: 'rc-android-key',
    },
  }
})

/** What `$fbAnonId` should be, per case; the real decision has its own suite. */
jest.mock('../meta-app-events', () => ({ getMetaAttribution: jest.fn(async () => null) }))
const metaAttribution = getMetaAttribution as jest.MockedFunction<typeof getMetaAttribution>

/** What `tiktok_app_id` should be, per case; the real decision has its own suite. */
jest.mock('../tiktok-app-events', () => ({ getTikTokAttribution: jest.fn(async () => null) }))
const tiktokAttribution = getTikTokAttribution as jest.MockedFunction<typeof getTikTokAttribution>

let calls: string[] = []

/** Whether the native log in answers at once, or waits to be let go. */
let holdLogIn = false
let releaseLogIn: (() => void) | null = null

/** What the fake SDK will answer `getCustomerInfo` with, per case. */
type FakeEntitlement = {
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
let activeEntitlements: Record<string, FakeEntitlement> = {}
let listeners: ((info: { entitlements: { active: typeof activeEntitlements } }) => void)[] = []

const customerInfo = () => ({ entitlements: { active: activeEntitlements } })

function fakeSdk() {
  return {
    configure: () => {},
    logIn: (id: string) => {
      calls.push(`logIn:${id}`)
      if (!holdLogIn) return Promise.resolve()
      return new Promise<void>((resolve) => {
        releaseLogIn = resolve
      })
    },
    logOut: async () => void calls.push('logOut'),
    setEmail: async (email: string | null) => void calls.push(`setEmail:${email}`),
    setFirebaseAppInstanceID: async (id: string) => void calls.push(`firebase:${id}`),
    collectDeviceIdentifiers: async () => void calls.push('collectDeviceIdentifiers'),
    getCustomerInfo: async () => {
      calls.push('getCustomerInfo')
      return customerInfo()
    },
    addCustomerInfoUpdateListener: (listener: (info: ReturnType<typeof customerInfo>) => void) => {
      listeners.push(listener)
    },
    removeCustomerInfoUpdateListener: (
      listener: (info: ReturnType<typeof customerInfo>) => void,
    ) => {
      const before = listeners.length
      listeners = listeners.filter((l) => l !== listener)
      return listeners.length < before
    },
  }
}

/** A macrotask, which drains every microtask queued behind these calls. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

beforeEach(() => {
  calls = []
  holdLogIn = false
  releaseLogIn = null
  activeEntitlements = {}
  listeners = []
  metaAttribution.mockResolvedValue(null)
  tiktokAttribution.mockResolvedValue(null)
  setPurchasesForTest(fakeSdk())
})

afterEach(() => {
  setPurchasesForTest(null)
  registerRevenueAnalytics(null)
})

const traits = (email: string | null, posthogDistinctId: string | null = 'user-1') => ({
  email,
  posthogDistinctId,
})

it('waits for account identification before allowing checkout', async () => {
  holdLogIn = true
  const login = identifyPurchaser('user-1', traits(null))
  let ready: boolean | undefined
  const checkout = preparePurchaser().then((value) => {
    ready = value
  })
  await settle()
  expect(ready).toBeUndefined()
  releaseLogIn?.()
  await Promise.all([login, checkout])
  expect(ready).toBe(true)
  await forgetPurchaser()
  expect(await preparePurchaser()).toBe(false)
})

it('keeps the native purchaser fixed until a purchase or restore finishes', async () => {
  await identifyPurchaser('user-1', traits(null))
  let complete!: () => void
  const operation = withPurchaser(async () => {
    calls.push('purchase:start')
    await new Promise<void>((resolve) => {
      complete = resolve
    })
    calls.push('purchase:finish')
    return 'receipt'
  })
  await settle()
  const nextLogin = identifyPurchaser('user-2', traits(null, 'user-2'))
  await settle()
  expect(calls).not.toContain('logIn:user-2')
  complete()
  expect(await operation).toBe('receipt')
  await nextLogin
  expect(calls.indexOf('purchase:finish')).toBeLessThan(calls.indexOf('logIn:user-2'))
})

it('does not start a purchase when the account changes while checkout is preparing', async () => {
  holdLogIn = true
  const login = identifyPurchaser('user-1', traits(null))
  const purchase = jest.fn(async () => {})
  const operation = withPurchaser(purchase)
  const rejected = expect(operation).rejects.toMatchObject({ name: 'PurchasesUnavailable' })
  await settle()
  const logout = forgetPurchaser()
  releaseLogIn?.()
  await Promise.all([login, logout, rejected])
  expect(purchase).not.toHaveBeenCalled()
})

it('unlocks identity changes after a failed native purchase', async () => {
  await identifyPurchaser('user-1', traits(null))
  await expect(
    withPurchaser(async () => {
      throw new Error('declined')
    }),
  ).rejects.toThrow('declined')
  await identifyPurchaser('user-2', traits(null, 'user-2'))
  expect(calls).toContain('logIn:user-2')
})

describe('production revenue linking', () => {
  const wasDev = __DEV__
  const originalFetch = global.fetch
  beforeEach(() => {
    // @ts-expect-error The bundler global is writable only in this test.
    global.__DEV__ = false
  })
  afterEach(() => {
    // @ts-expect-error Restore the development guard for other cases.
    global.__DEV__ = wasDev
    global.fetch = originalFetch
  })

  it('only confirms GA4 after RevenueCat accepts the real installation ID', async () => {
    const confirm = jest.fn()
    registerRevenueAnalytics({
      link: async () => ({ appInstanceId: 'real-installation', confirm }),
    })
    const request = jest
      .fn()
      .mockResolvedValueOnce({ status: 500 })
      .mockResolvedValue({ status: 200 })
    global.fetch = request
    await identifyPurchaser('user-1', traits(null))
    expect(confirm).not.toHaveBeenCalled()
    await syncPurchaserAnalytics()
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(JSON.parse(request.mock.calls[1][1].body).attributes).toMatchObject({
      $firebaseAppInstanceId: { value: 'real-installation' },
      $posthogUserId: { value: 'user-1' },
    })
  })

  it('retries a failed Firebase delivery after a PostHog-only upload succeeds', async () => {
    const confirm = jest.fn()
    const link = jest
      .fn()
      .mockResolvedValueOnce({ appInstanceId: 'real-installation', confirm })
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ appInstanceId: 'real-installation', confirm })
    registerRevenueAnalytics({ link })
    const request = jest
      .fn()
      .mockResolvedValueOnce({ status: 500 })
      .mockResolvedValue({ status: 200 })
    global.fetch = request
    await identifyPurchaser('user-1', traits(null))
    await syncPurchaserAnalytics()
    expect(confirm).not.toHaveBeenCalled()
    await syncPurchaserAnalytics()
    expect(request).toHaveBeenCalledTimes(3)
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('does not hold the purchase lifecycle on a stalled Firebase installation lookup', async () => {
    jest.useFakeTimers()
    let release!: (value: { appInstanceId: string; confirm: () => Promise<void> }) => void
    const confirm = jest.fn()
    registerRevenueAnalytics({
      link: () =>
        new Promise((resolve) => {
          release = resolve
        }),
    })
    global.fetch = jest.fn().mockResolvedValue({ status: 200 })
    try {
      const login = identifyPurchaser('user-1', traits(null))
      await jest.advanceTimersByTimeAsync(5000)
      await login
      release({ appInstanceId: 'late-installation', confirm })
      await jest.advanceTimersByTimeAsync(0)
      expect(confirm).not.toHaveBeenCalled()
      expect(global.fetch).not.toHaveBeenCalled()
    } finally {
      jest.useRealTimers()
    }
  })

  it('does not confirm an upload that completes after sign-out', async () => {
    const confirm = jest.fn()
    registerRevenueAnalytics({
      link: async () => ({ appInstanceId: 'real-installation', confirm }),
    })
    let finish!: (response: { status: number }) => void
    global.fetch = jest.fn(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve as typeof finish
        }),
    )
    const login = identifyPurchaser('user-1', traits(null))
    await settle()
    const logout = forgetPurchaser()
    finish({ status: 200 })
    await Promise.all([login, logout])
    expect(confirm).not.toHaveBeenCalled()
  })

  describe("Meta's anonymous ID", () => {
    const os = Platform.OS
    const sent = (request: jest.Mock, call: number) =>
      JSON.parse(request.mock.calls[call][1].body).attributes
    afterEach(() => {
      Platform.OS = os
    })

    it('goes up with the revenue identifiers, and collects iOS device identifiers once', async () => {
      metaAttribution.mockResolvedValue({ kind: 'set', id: 'XZ-anon' })
      const request = jest.fn().mockResolvedValue({ status: 200 })
      global.fetch = request
      await identifyPurchaser('user-1', traits(null))
      expect(sent(request, 0)).toMatchObject({
        $fbAnonId: { value: 'XZ-anon' },
        $posthogUserId: { value: 'user-1' },
      })
      await syncPurchaserAnalytics()
      expect(calls.filter((c) => c === 'collectDeviceIdentifiers')).toHaveLength(1)
      // Nothing changed, so nothing is sent again this launch.
      expect(request).toHaveBeenCalledTimes(1)
    })

    it('never collects device identifiers on Android, where that means the Android ID', async () => {
      Platform.OS = 'android'
      metaAttribution.mockResolvedValue({ kind: 'set', id: 'XZ-anon' })
      global.fetch = jest.fn().mockResolvedValue({ status: 200 })
      await identifyPurchaser('user-1', traits(null))
      expect(calls).not.toContain('collectDeviceIdentifiers')
      expect(sent(global.fetch as jest.Mock, 0).$fbAnonId.value).toBe('XZ-anon')
    })

    it('deletes the ID in a region that needs consent', async () => {
      metaAttribution.mockResolvedValue({ kind: 'clear' })
      global.fetch = jest.fn().mockResolvedValue({ status: 200 })
      await identifyPurchaser('user-1', traits(null))
      expect(sent(global.fetch as jest.Mock, 0).$fbAnonId).toMatchObject({ value: null })
      expect(calls).not.toContain('collectDeviceIdentifiers')
    })

    it('leaves the attribute alone when Meta app events did not start', async () => {
      global.fetch = jest.fn().mockResolvedValue({ status: 200 })
      await identifyPurchaser('user-1', traits(null))
      expect(sent(global.fetch as jest.Mock, 0)).not.toHaveProperty('$fbAnonId')
    })

    it('takes the write-once refusal as delivered, and sends a new ID again', async () => {
      metaAttribution.mockResolvedValue({ kind: 'set', id: 'XZ-anon' })
      const request = jest.fn().mockResolvedValue({
        status: 400,
        json: async () => ({ attribute_errors: [{ code: 8215, key_name: '$fbAnonId' }] }),
      })
      global.fetch = request
      await identifyPurchaser('user-1', traits(null))
      await syncPurchaserAnalytics()
      expect(request).toHaveBeenCalledTimes(1)
      metaAttribution.mockResolvedValue({ kind: 'clear' })
      await syncPurchaserAnalytics()
      expect(request).toHaveBeenCalledTimes(2)
      expect(sent(request, 1).$fbAnonId.value).toBeNull()
    })

    it('does not let a failing device-identifier call hold up the revenue identifiers', async () => {
      metaAttribution.mockResolvedValue({ kind: 'set', id: 'XZ-anon' })
      const sdk = fakeSdk()
      setPurchasesForTest({
        ...sdk,
        collectDeviceIdentifiers: () => Promise.reject(new Error('native')),
      })
      const confirm = jest.fn()
      registerRevenueAnalytics({
        link: async () => ({ appInstanceId: 'real-installation', confirm }),
      })
      global.fetch = jest.fn().mockResolvedValue({ status: 200 })
      await identifyPurchaser('user-1', traits(null))
      expect(sent(global.fetch as jest.Mock, 0)).toMatchObject({
        $firebaseAppInstanceId: { value: 'real-installation' },
        $posthogUserId: { value: 'user-1' },
        $fbAnonId: { value: 'XZ-anon' },
      })
      expect(confirm).toHaveBeenCalledTimes(1)
    })

    it('tries the device identifiers again after a failure', async () => {
      metaAttribution.mockResolvedValue({ kind: 'set', id: 'XZ-anon' })
      let attempts = 0
      setPurchasesForTest({
        ...fakeSdk(),
        collectDeviceIdentifiers: () => {
          attempts += 1
          return attempts === 1 ? Promise.reject(new Error('native')) : Promise.resolve()
        },
      })
      global.fetch = jest.fn().mockResolvedValue({ status: 200 })
      await identifyPurchaser('user-1', traits(null))
      await settle()
      await syncPurchaserAnalytics()
      await settle()
      await syncPurchaserAnalytics()
      expect(attempts).toBe(2)
    })
  })

  describe("TikTok's marker", () => {
    const os = Platform.OS
    const sent = (request: jest.Mock, call: number) =>
      JSON.parse(request.mock.calls[call][1].body).attributes
    afterEach(() => {
      Platform.OS = os
    })

    it('goes up with the revenue identifiers for the account TikTok identified', async () => {
      tiktokAttribution.mockResolvedValue({ kind: 'set', tiktokAppId: '7715056534060859393' })
      const request = jest.fn().mockResolvedValue({ status: 200 })
      global.fetch = request
      await identifyPurchaser('user-1', traits(null))
      expect(tiktokAttribution).toHaveBeenCalledWith('user-1')
      expect(sent(request, 0)).toMatchObject({
        tiktok_app_id: { value: '7715056534060859393' },
        $posthogUserId: { value: 'user-1' },
      })
      // The IP and IDFV help the relay's match on iOS, collected once.
      await syncPurchaserAnalytics()
      expect(calls.filter((c) => c === 'collectDeviceIdentifiers')).toHaveLength(1)
      expect(request).toHaveBeenCalledTimes(1)
    })

    it('collects iOS device identifiers once for Meta and TikTok together', async () => {
      metaAttribution.mockResolvedValue({ kind: 'set', id: 'XZ-anon' })
      tiktokAttribution.mockResolvedValue({ kind: 'set', tiktokAppId: '7715056534060859393' })
      global.fetch = jest.fn().mockResolvedValue({ status: 200 })
      await identifyPurchaser('user-1', traits(null))
      await syncPurchaserAnalytics()
      expect(calls.filter((c) => c === 'collectDeviceIdentifiers')).toHaveLength(1)
      expect(sent(global.fetch as jest.Mock, 0)).toMatchObject({
        $fbAnonId: { value: 'XZ-anon' },
        tiktok_app_id: { value: '7715056534060859393' },
      })
    })

    it('never collects device identifiers on Android', async () => {
      Platform.OS = 'android'
      tiktokAttribution.mockResolvedValue({ kind: 'set', tiktokAppId: '7715056634166247476' })
      global.fetch = jest.fn().mockResolvedValue({ status: 200 })
      await identifyPurchaser('user-1', traits(null))
      expect(calls).not.toContain('collectDeviceIdentifiers')
      expect(sent(global.fetch as jest.Mock, 0).tiktok_app_id.value).toBe('7715056634166247476')
    })

    it('deletes the marker in a region that needs consent, and leaves it alone otherwise', async () => {
      tiktokAttribution.mockResolvedValue({ kind: 'clear' })
      global.fetch = jest.fn().mockResolvedValue({ status: 200 })
      await identifyPurchaser('user-1', traits(null))
      expect(sent(global.fetch as jest.Mock, 0).tiktok_app_id).toMatchObject({ value: null })

      tiktokAttribution.mockResolvedValue(null)
      await identifyPurchaser('user-2', traits(null))
      expect(sent(global.fetch as jest.Mock, 1)).not.toHaveProperty('tiktok_app_id')
    })
  })
})

describe('a development bundle', () => {
  const originalFetch = global.fetch
  afterEach(() => {
    global.fetch = originalFetch
    env.EXPO_PUBLIC_META_APP_EVENTS_DEV = undefined
    env.EXPO_PUBLIC_TIKTOK_APP_EVENTS_DEV = undefined
  })

  it('sends RevenueCat nothing by default', async () => {
    metaAttribution.mockResolvedValue({ kind: 'set', id: 'XZ-anon' })
    global.fetch = jest.fn().mockResolvedValue({ status: 200 })
    await identifyPurchaser('user-1', traits(null))
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it("sends only Meta's ID when asked to, to verify ad measurement", async () => {
    env.EXPO_PUBLIC_META_APP_EVENTS_DEV = '1'
    metaAttribution.mockResolvedValue({ kind: 'set', id: 'XZ-anon' })
    global.fetch = jest.fn().mockResolvedValue({ status: 200 })
    await identifyPurchaser('user-1', traits(null))
    const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)
    expect(Object.keys(body.attributes)).toEqual(['$fbAnonId'])
  })

  it("sends only TikTok's marker when asked to, to verify ad measurement", async () => {
    env.EXPO_PUBLIC_TIKTOK_APP_EVENTS_DEV = '1'
    tiktokAttribution.mockResolvedValue({ kind: 'set', tiktokAppId: '7715056534060859393' })
    global.fetch = jest.fn().mockResolvedValue({ status: 200 })
    await identifyPurchaser('user-1', traits(null))
    const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)
    expect(Object.keys(body.attributes)).toEqual(['tiktok_app_id'])
  })
})

it('names the account before it says anything about them', async () => {
  await identifyPurchaser('user-1', traits('one@example.com'))

  // An attribute is filed against whichever app user id the SDK is holding, so
  // an email set first lands on the anonymous customer the process started as,
  // and the real account stays blank.
  expect(calls).toEqual(['logIn:user-1', 'setEmail:one@example.com'])
})

it('deletes the address for an account that has none, rather than skipping it', async () => {
  await identifyPurchaser('user-1', traits(null))

  expect(calls).toContain('setEmail:null')
})

/** A build that sends nothing to PostHog claims no distinct id there either. */
it('leaves the distinct id alone when PostHog was told nothing', async () => {
  await identifyPurchaser('user-1', traits('one@example.com', null))

  expect(calls).toEqual(['logIn:user-1', 'setEmail:one@example.com'])
})

/**
 * THE ONE THAT COSTS SOMEBODY THEIR SUBSCRIPTION.
 *
 * A sign-out arrives while the log in before it is still in flight, which is
 * what an account switch is: two auth events a few milliseconds apart, both
 * fired and forgotten. Overlapping, the `logOut` can finish first and leave the
 * SDK anonymous for somebody who is signed in, and the email that follows the
 * log in lands on whichever customer the SDK holds by then.
 */
it('keeps a sign-out behind the sign-in it followed', async () => {
  holdLogIn = true

  const identifying = identifyPurchaser('user-1', traits('one@example.com'))
  const forgetting = forgetPurchaser()

  // None of the sign-out may have run yet: the sign-in has not finished saying
  // who this is.
  await settle()
  expect(calls).toEqual(['logIn:user-1'])

  releaseLogIn?.()
  await Promise.all([identifying, forgetting])

  expect(calls).toEqual(['logIn:user-1', 'setEmail:one@example.com', 'logOut'])
})

/**
 * And a second account behind the first, which is the same race one step later:
 * the earlier person's address must not reach the later person's record.
 */
it('finishes with one account before it starts on the next', async () => {
  holdLogIn = true

  const first = identifyPurchaser('user-1', traits('one@example.com'))
  await settle()
  const second = identifyPurchaser('user-2', traits('two@example.com', 'user-2'))

  releaseLogIn?.()
  await first
  // The second log in is held too, since the fake holds every one of them.
  await settle()
  releaseLogIn?.()
  await second

  expect(calls).toEqual([
    'logIn:user-1',
    'setEmail:one@example.com',
    'logIn:user-2',
    'setEmail:two@example.com',
  ])
})

/**
 * THE STORE'S OWN ANSWER.
 *
 * These are the half of the entitlement that does not go through Postgres, and
 * they are worth testing precisely because the other half already is: the two
 * disagree on purpose for the seconds between a purchase settling and the
 * webhook writing the row, and it is that window this reading exists to cover.
 */

const entitlement = (over: Partial<FakeEntitlement> = {}): FakeEntitlement => ({
  isActive: true,
  willRenew: true,
  periodType: 'NORMAL',
  expirationDate: '2027-01-01T00:00:00Z',
  productIdentifier: 'com.nelsongan.ricecal.pro.yearly',
  isSandbox: false,
  ...over,
})

it('reads the pro entitlement out of the store', async () => {
  activeEntitlements = { pro: entitlement() }

  await expect(readStoreEntitlement()).resolves.toEqual({
    active: true,
    trial: false,
    expiresAt: '2027-01-01T00:00:00Z',
    trialStartedAt: null,
    productId: 'com.nelsongan.ricecal.pro.yearly',
    willRenew: true,
    billingIssue: false,
    sandbox: false,
  })
})

it('says when a cancelled trial will not renew', () => {
  const read = proEntitlementOf({
    entitlements: { active: { pro: entitlement({ periodType: 'TRIAL', willRenew: false }) } },
  })
  expect(read).toMatchObject({ trial: true, willRenew: false })
})

it('tells a failing payment from a cancellation, which both stop `willRenew`', () => {
  const read = (over: Partial<FakeEntitlement>) =>
    proEntitlementOf({
      entitlements: { active: { pro: entitlement({ willRenew: false, ...over }) } },
    }).billingIssue
  const at = '2026-12-20T00:00:00Z'

  expect(read({ billingIssueDetectedAt: at })).toBe(true)
  expect(read({ unsubscribeDetectedAt: at })).toBe(false)
  expect(read({ billingIssueDetectedAt: at, unsubscribeDetectedAt: at })).toBe(false)
})

it('reads a free trial as entitled, and says it is a trial', () => {
  const read = proEntitlementOf({
    entitlements: {
      active: {
        pro: entitlement({ periodType: 'TRIAL', latestPurchaseDate: '2026-12-25T00:00:00Z' }),
      },
    },
  })

  // The trial is what the user pressed the button for, so an app that did not
  // count it as entitled would show the paywall to somebody who had just
  // started one — which is exactly what a status-only mirror does while the
  // webhook is in flight.
  expect(read.active).toBe(true)
  expect(read.trial).toBe(true)
  expect(read.trialStartedAt).toBe('2026-12-25T00:00:00Z')
})

it('is not entitled by somebody else’s entitlement', () => {
  // An entitlement that is not ours unlocks nothing. RevenueCat keys `active`
  // by identifier, so a project that ever sells a second one must not have it
  // read as this one.
  const read = proEntitlementOf({ entitlements: { active: { other: entitlement() } } })
  expect(read.active).toBe(false)
})

it('takes RevenueCat word for active rather than re-reading the date', () => {
  // Deliberately the opposite of `isEntitledRow`, which second-guesses its own
  // row because that row is a copy of an event and can be stale. This is the
  // SDK's reading of a receipt it has just validated, and it already accounts
  // for the grace period — an expiry in the past with `isActive` true is a
  // subscription in its billing grace period, not a lapsed one.
  const read = proEntitlementOf({
    entitlements: { active: { pro: entitlement({ expirationDate: '2000-01-01T00:00:00Z' }) } },
  })
  expect(read.active).toBe(true)
})

it('reports nothing to ask rather than a no when the SDK is unusable', async () => {
  setPurchasesForTest(null)
  // No key in the test env, so `ensurePurchasesConfigured` answers false. Null
  // is the answer that keeps "there is no store here" apart from "the store
  // says you have not paid" — read as the latter, a build with no RevenueCat in
  // it would override a perfectly good subscription.
  await expect(readStoreEntitlement()).resolves.toBeNull()
})

it('forwards store changes until it is unsubscribed', async () => {
  const seen: boolean[] = []
  const stop = onStoreEntitlementChange((e) => seen.push(e.active))
  await settle()

  for (const l of listeners) l({ entitlements: { active: { pro: entitlement() } } })
  expect(seen).toEqual([true])

  stop()
  for (const l of listeners) l({ entitlements: { active: { pro: entitlement() } } })
  // Nothing new: the listener was detached, so a change arriving after the
  // subscriber has gone cannot write into a cache it no longer owns.
  expect(seen).toEqual([true])
})

it('retries a failed RevenueCat login before checkout', async () => {
  const sdk = fakeSdk()
  sdk.logIn = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
  setPurchasesForTest(sdk)
  await identifyPurchaser('user-1', traits('one@example.com'))
  expect(await preparePurchaser()).toBe(true)
  expect(sdk.logIn).toHaveBeenCalledTimes(2)
})

it('refuses checkout when RevenueCat still cannot identify the account', async () => {
  const sdk = fakeSdk()
  sdk.logIn = jest.fn().mockRejectedValue(new Error('offline'))
  setPurchasesForTest(sdk)
  await identifyPurchaser('user-1', traits('one@example.com'))
  expect(await preparePurchaser()).toBe(false)
})
