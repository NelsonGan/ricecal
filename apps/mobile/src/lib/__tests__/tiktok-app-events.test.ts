jest.mock('@modules/tiktok-app-events', () => ({ getTikTokAppEventsModule: jest.fn() }))
jest.mock('@modules/meta-app-events', () => ({ getMetaAppEventsModule: jest.fn(() => null) }))
jest.mock('expo-localization', () => ({
  getLocales: jest.fn(() => [{ regionCode: 'MY' }]),
  getCalendars: jest.fn(() => [{ timeZone: 'Asia/Kuala_Lumpur' }]),
}))
jest.mock('@react-native-firebase/app', () => ({
  getUtils: jest.fn(() => ({ isRunningInTestLab: false })),
}))

import { env as sharedEnv } from '../env'
import { tiktokEventsForPurchase } from '../tiktok-app-events'
import { getTikTokAppConfig, TIKTOK_APPS } from '../tiktok-config'

type Api = typeof import('../tiktok-app-events')
type Env = typeof sharedEnv

/** This case's TikTok settings, applied to every copy of `env` a case loads. */
let tiktokEnv: Partial<Env> = {}
const applyEnv = (target: Env) => Object.assign(target, tiktokEnv)

beforeEach(() => {
  tiktokEnv = {
    EXPO_PUBLIC_TIKTOK_IOS_APP_SECRET: 'ios-secret',
    EXPO_PUBLIC_TIKTOK_ANDROID_APP_SECRET: 'android-secret',
    EXPO_PUBLIC_TIKTOK_APP_EVENTS_DEV: undefined,
  }
  applyEnv(sharedEnv)
})

afterAll(() => {
  sharedEnv.EXPO_PUBLIC_TIKTOK_IOS_APP_SECRET = undefined
  sharedEnv.EXPO_PUBLIC_TIKTOK_ANDROID_APP_SECRET = undefined
})

/** A fresh module per case: the service starts at most once per launch. */
function load(native: unknown): Api {
  let api!: Api
  jest.isolateModules(() => {
    ;(require('@modules/tiktok-app-events').getTikTokAppEventsModule as jest.Mock).mockReturnValue(
      native,
    )
    applyEnv(require('../env').env)
    api = require('../tiktok-app-events')
  })
  return api
}

/** Runs `work` as a release bundle, which is what the store ships. */
function asRelease<T>(work: () => T): T {
  const wasDev = __DEV__
  // @ts-expect-error The bundler global is writable only in tests.
  global.__DEV__ = false
  try {
    return work()
  } finally {
    // @ts-expect-error Restore the development guard for other cases.
    global.__DEV__ = wasDev
  }
}

const nativeModule = (overrides: Record<string, unknown> = {}) => ({
  start: jest.fn(async () => true),
  identify: jest.fn(async () => true),
  trackEvent: jest.fn(async () => true),
  ...overrides,
})

describe('getTikTokAppConfig', () => {
  it('pairs each store app with its TikTok App ID and App Secret', () => {
    expect(getTikTokAppConfig('ios')).toEqual({
      appId: '6795558595',
      tiktokAppId: '7715056534060859393',
      appSecret: 'ios-secret',
    })
    expect(getTikTokAppConfig('android')).toEqual({
      appId: 'com.nelsongan.ricecal',
      tiktokAppId: '7715056634166247476',
      appSecret: 'android-secret',
    })
    expect(TIKTOK_APPS.ios.appId).toMatch(/^\d+$/)
  })

  it('is off without the App Secret, with the placeholder, and on web', () => {
    sharedEnv.EXPO_PUBLIC_TIKTOK_IOS_APP_SECRET = ' '
    sharedEnv.EXPO_PUBLIC_TIKTOK_ANDROID_APP_SECRET = undefined
    expect(getTikTokAppConfig('ios')).toBeNull()
    expect(getTikTokAppConfig('android')).toBeNull()
    sharedEnv.EXPO_PUBLIC_TIKTOK_IOS_APP_SECRET = 'REPLACE_ME'
    expect(getTikTokAppConfig('ios')).toBeNull()
    expect(getTikTokAppConfig('web')).toBeNull()
  })
})

describe('startTikTokAppEvents', () => {
  it('does nothing without the native module', () => {
    expect(() => asRelease(() => load(null).startTikTokAppEvents())).not.toThrow()
  })

  it('starts a store build once per launch with the configured IDs', () => {
    const native = nativeModule()
    const { startTikTokAppEvents } = load(native)
    asRelease(() => {
      startTikTokAppEvents()
      startTikTokAppEvents()
    })
    expect(native.start).toHaveBeenCalledTimes(1)
    expect(native.start).toHaveBeenCalledWith({
      appId: '6795558595',
      tiktokAppId: '7715056534060859393',
      appSecret: 'ios-secret',
      debug: false,
    })
  })

  it('never starts without the App Secret', () => {
    tiktokEnv.EXPO_PUBLIC_TIKTOK_IOS_APP_SECRET = undefined
    const native = nativeModule()
    asRelease(() => load(native).startTikTokAppEvents())
    expect(native.start).not.toHaveBeenCalled()
  })

  it('keeps development bundles quiet unless asked, then sends test events', () => {
    const quiet = nativeModule()
    load(quiet).startTikTokAppEvents()
    expect(quiet.start).not.toHaveBeenCalled()

    tiktokEnv.EXPO_PUBLIC_TIKTOK_APP_EVENTS_DEV = '1'
    const debug = nativeModule()
    load(debug).startTikTokAppEvents()
    expect(debug.start).toHaveBeenCalledWith(expect.objectContaining({ debug: true }))
  })

  it('never starts where ad measurement needs consent', () => {
    jest.requireMock('expo-localization').getLocales.mockReturnValueOnce([{ regionCode: 'FR' }])
    const native = nativeModule()
    asRelease(() => load(native).startTikTokAppEvents())
    expect(native.start).not.toHaveBeenCalled()
  })

  it('swallows a native failure', async () => {
    const native = nativeModule({ start: jest.fn(() => Promise.reject(new Error('x'))) })
    expect(() => asRelease(() => load(native).startTikTokAppEvents())).not.toThrow()
    await Promise.resolve()
    expect(native.start).toHaveBeenCalled()
  })
})

describe('getTikTokAttribution', () => {
  it('identifies the account and marks it once the SDK started', async () => {
    const native = nativeModule()
    const api = load(native)
    asRelease(() => api.startTikTokAppEvents())
    await expect(api.getTikTokAttribution('user-1')).resolves.toEqual({
      kind: 'set',
      tiktokAppId: '7715056534060859393',
    })
    expect(native.identify).toHaveBeenCalledWith('user-1')
  })

  it('leaves the marker alone when TikTok did not start, failed or cannot identify', async () => {
    const notStarted = load(nativeModule())
    await expect(notStarted.getTikTokAttribution('user-1')).resolves.toBeNull()

    const failed = load(nativeModule({ start: jest.fn(() => Promise.reject(new Error('x'))) }))
    asRelease(() => failed.startTikTokAppEvents())
    await expect(failed.getTikTokAttribution('user-1')).resolves.toBeNull()

    const refused = load(nativeModule({ start: jest.fn(async () => false) }))
    asRelease(() => refused.startTikTokAppEvents())
    await expect(refused.getTikTokAttribution('user-1')).resolves.toBeNull()

    const notIdentified = load(nativeModule({ identify: jest.fn(async () => false) }))
    asRelease(() => notIdentified.startTikTokAppEvents())
    await expect(notIdentified.getTikTokAttribution('user-1')).resolves.toBeNull()

    const development = load(nativeModule())
    development.startTikTokAppEvents()
    await expect(development.getTikTokAttribution('user-1')).resolves.toBeNull()
  })

  it('asks to delete the marker in a consent region', async () => {
    jest.requireMock('expo-localization').getLocales.mockReturnValueOnce([{ regionCode: 'DE' }])
    const api = load(nativeModule())
    asRelease(() => api.startTikTokAppEvents())
    await expect(api.getTikTokAttribution('user-1')).resolves.toEqual({ kind: 'clear' })
  })

  it('gives up on a stalled SDK instead of holding up the attributes upload', async () => {
    jest.useFakeTimers()
    try {
      const api = load(nativeModule({ start: jest.fn(() => new Promise<boolean>(() => {})) }))
      asRelease(() => api.startTikTokAppEvents())
      const pending = api.getTikTokAttribution('user-1')
      await jest.advanceTimersByTimeAsync(api.TIKTOK_TIMEOUT_MS)
      await expect(pending).resolves.toBeNull()
    } finally {
      jest.useRealTimers()
    }
  })
})

describe('tiktokEventsForPurchase', () => {
  const base = {
    productId: 'ricecal_pro_yearly',
    price: 119.9,
    currency: 'myr',
    transactionId: 'GPA.1',
    sandbox: false,
  }

  it('starts a trial without a value, since nothing was charged', () => {
    expect(tiktokEventsForPurchase({ ...base, kind: 'trial' })).toEqual([
      {
        name: 'StartTrial',
        properties: {
          content_type: 'product',
          content_id: 'ricecal_pro_yearly',
          contents: [{ content_id: 'ricecal_pro_yearly', quantity: 1 }],
        },
      },
    ])
  })

  it('reports a paid subscription as Subscribe and Purchase, with what was paid', () => {
    const events = tiktokEventsForPurchase({ ...base, kind: 'subscription' })
    expect(events.map((e) => e.name)).toEqual(['Subscribe', 'Purchase'])
    for (const event of events) {
      expect(event.properties).toEqual({
        content_type: 'product',
        content_id: 'ricecal_pro_yearly',
        contents: [{ content_id: 'ricecal_pro_yearly', quantity: 1, price: 119.9 }],
        value: 119.9,
        currency: 'MYR',
      })
    }
  })

  it('reports lifetime Pro as a Purchase only, and leaves out a value it does not have', () => {
    const lifetime = tiktokEventsForPurchase({ ...base, kind: 'lifetime' })
    expect(lifetime.map((e) => e.name)).toEqual(['Purchase'])
    const unpriced = tiktokEventsForPurchase({ ...base, kind: 'lifetime', price: null })
    expect(unpriced[0].properties).not.toHaveProperty('value')
    expect(unpriced[0].properties).not.toHaveProperty('currency')
  })
})

describe('reportTikTokPurchase', () => {
  const purchase = {
    kind: 'subscription' as const,
    productId: 'ricecal_pro_yearly',
    price: 119.9,
    currency: 'MYR',
    transactionId: 'GPA.1',
    sandbox: false,
  }

  it('sends each event with the transaction as its ID once the SDK started', async () => {
    const native = nativeModule()
    const api = load(native)
    asRelease(() => api.startTikTokAppEvents())
    await expect(api.reportTikTokPurchase(purchase)).resolves.toEqual(['Subscribe', 'Purchase'])
    expect(native.trackEvent).toHaveBeenCalledWith(
      'Subscribe',
      expect.objectContaining({ value: 119.9, currency: 'MYR' }),
      'GPA.1',
    )
  })

  it('sends nothing when TikTok did not start, and never throws', async () => {
    const native = nativeModule()
    const api = load(native)
    await expect(api.reportTikTokPurchase(purchase)).resolves.toEqual([])
    expect(native.trackEvent).not.toHaveBeenCalled()

    const throwing = load(nativeModule({ trackEvent: jest.fn(() => Promise.reject(new Error())) }))
    asRelease(() => throwing.startTikTokAppEvents())
    await expect(throwing.reportTikTokPurchase(purchase)).resolves.toEqual([])
  })

  it('never reports a sandbox purchase from a store build', async () => {
    const native = nativeModule()
    const api = load(native)
    asRelease(() => api.startTikTokAppEvents())
    await expect(api.reportTikTokPurchase({ ...purchase, sandbox: true })).resolves.toEqual([])
    expect(native.trackEvent).not.toHaveBeenCalled()
  })

  it('reports a sandbox purchase in debug mode, where TikTok files it as a test event', async () => {
    tiktokEnv.EXPO_PUBLIC_TIKTOK_APP_EVENTS_DEV = '1'
    const native = nativeModule()
    const api = load(native)
    api.startTikTokAppEvents()
    await expect(api.reportTikTokPurchase({ ...purchase, sandbox: true })).resolves.toEqual([
      'Subscribe',
      'Purchase',
    ])
  })

  it('stops waiting on a start that timed out once', async () => {
    jest.useFakeTimers()
    try {
      const native = nativeModule({ start: jest.fn(() => new Promise<boolean>(() => {})) })
      const api = load(native)
      asRelease(() => api.startTikTokAppEvents())
      const first = api.reportTikTokPurchase(purchase)
      await jest.advanceTimersByTimeAsync(api.TIKTOK_TIMEOUT_MS)
      await expect(first).resolves.toEqual([])
      // Answered at once, with no second wait.
      await expect(api.reportTikTokPurchase(purchase)).resolves.toEqual([])
      await expect(api.getTikTokAttribution('user-1')).resolves.toBeNull()
      expect(native.trackEvent).not.toHaveBeenCalled()
    } finally {
      jest.useRealTimers()
    }
  })
})
