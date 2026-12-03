import { Platform } from 'react-native'

jest.mock('@modules/meta-app-events', () => ({ getMetaAppEventsModule: jest.fn() }))
jest.mock('expo-localization', () => ({
  getLocales: jest.fn(() => [{ regionCode: 'MY' }]),
  getCalendars: jest.fn(() => [{ timeZone: 'Asia/Kuala_Lumpur' }]),
}))
jest.mock('@react-native-firebase/app', () => ({
  getUtils: jest.fn(() => ({ isRunningInTestLab: false })),
}))

type Api = typeof import('../meta-app-events')

/** A fresh module per case: the service starts at most once per launch. */
function load(native: unknown): Api {
  let api!: Api
  jest.isolateModules(() => {
    ;(require('@modules/meta-app-events').getMetaAppEventsModule as jest.Mock).mockReturnValue(
      native,
    )
    api = require('../meta-app-events')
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
  disable: jest.fn(async () => {}),
  getAnonymousId: jest.fn(async () => 'XZ-anon'),
  ...overrides,
})

describe('startMetaAppEvents', () => {
  it('does nothing without the native module', () => {
    expect(() => asRelease(() => load(null).startMetaAppEvents())).not.toThrow()
  })

  it('switches the SDK off when this launch may not measure, once per launch', () => {
    const native = nativeModule()
    const { startMetaAppEvents } = load(native)
    // A development bundle, as the suite runs.
    startMetaAppEvents()
    startMetaAppEvents()
    expect(native.start).not.toHaveBeenCalled()
    expect(native.disable).toHaveBeenCalledTimes(1)
  })

  it('starts a store build once per launch', () => {
    const native = nativeModule()
    const { startMetaAppEvents } = load(native)
    asRelease(() => {
      startMetaAppEvents()
      startMetaAppEvents()
    })
    expect(native.start).toHaveBeenCalledTimes(1)
    expect(native.start).toHaveBeenCalledWith(false)
    expect(native.disable).not.toHaveBeenCalled()
  })

  it('stays off on a Play pre-launch device', () => {
    const firebase = jest.requireMock('@react-native-firebase/app')
    firebase.getUtils.mockReturnValueOnce({ isRunningInTestLab: true })
    const os = Platform.OS
    Platform.OS = 'android'
    try {
      const native = nativeModule()
      asRelease(() => load(native).startMetaAppEvents())
      expect(native.start).not.toHaveBeenCalled()
      expect(native.disable).toHaveBeenCalledTimes(1)
    } finally {
      Platform.OS = os
    }
  })

  it('reads a broken Test Lab check as a real device', () => {
    const firebase = jest.requireMock('@react-native-firebase/app')
    firebase.getUtils.mockImplementationOnce(() => {
      throw new Error('no native module')
    })
    const os = Platform.OS
    Platform.OS = 'android'
    try {
      const native = nativeModule()
      asRelease(() => load(native).startMetaAppEvents())
      expect(native.start).toHaveBeenCalledTimes(1)
    } finally {
      Platform.OS = os
    }
  })

  it('reads an Android phone by its SIM and network, not its language', () => {
    const os = Platform.OS
    Platform.OS = 'android'
    const localization = jest.requireMock('expo-localization')
    try {
      // "English (United Kingdom)" on a Malaysian SIM in Kuala Lumpur is measured.
      localization.getLocales.mockReturnValueOnce([{ regionCode: 'GB' }])
      const malaysian = nativeModule({ getCountryHints: jest.fn(() => ['MY', 'MY']) })
      asRelease(() => load(malaysian).startMetaAppEvents())
      expect(malaysian.start).toHaveBeenCalledTimes(1)

      // "English (United States)" on a German SIM is not.
      localization.getLocales.mockReturnValueOnce([{ regionCode: 'US' }])
      const german = nativeModule({ getCountryHints: jest.fn(() => ['DE', 'DE']) })
      asRelease(() => load(german).startMetaAppEvents())
      expect(german.start).not.toHaveBeenCalled()
      expect(german.disable).toHaveBeenCalledTimes(1)

      // No SIM, or an older build: the locale is all there is.
      localization.getLocales.mockReturnValueOnce([{ regionCode: 'FR' }])
      const noSim = nativeModule({ getCountryHints: jest.fn(() => []) })
      asRelease(() => load(noSim).startMetaAppEvents())
      expect(noSim.start).not.toHaveBeenCalled()

      const broken = nativeModule({
        getCountryHints: jest.fn(() => {
          throw new Error('no telephony')
        }),
      })
      asRelease(() => load(broken).startMetaAppEvents())
      expect(broken.start).toHaveBeenCalledTimes(1)
    } finally {
      Platform.OS = os
    }
  })

  it('stays off when the time zone is European, whatever the region says', () => {
    const localization = jest.requireMock('expo-localization')
    localization.getCalendars.mockReturnValueOnce([{ timeZone: 'Europe/Paris' }])
    const native = nativeModule()
    asRelease(() => load(native).startMetaAppEvents())
    expect(native.start).not.toHaveBeenCalled()
    expect(native.disable).toHaveBeenCalledTimes(1)
  })

  it('swallows a native failure', async () => {
    const native = nativeModule({ start: jest.fn(() => Promise.reject(new Error('x'))) })
    asRelease(() => load(native).startMetaAppEvents())
    await Promise.resolve()
    expect(native.start).toHaveBeenCalled()
  })
})

describe('getMetaAttribution', () => {
  it('sets the ID once the SDK started on this launch', async () => {
    const api = load(nativeModule())
    asRelease(() => api.startMetaAppEvents())
    await expect(api.getMetaAnonymousId()).resolves.toBe('XZ-anon')
    await expect(api.getMetaAttribution()).resolves.toEqual({ kind: 'set', id: 'XZ-anon' })
  })

  it('leaves the ID alone when Meta app events did not start, so RevenueCat sends Meta nothing', async () => {
    const native = nativeModule()
    const api = load(native)
    await expect(api.getMetaAttribution()).resolves.toBeNull()
    api.startMetaAppEvents()
    await expect(api.getMetaAttribution()).resolves.toBeNull()
    expect(native.getAnonymousId).not.toHaveBeenCalled()
  })

  it('asks to delete the ID in a consent region', async () => {
    const localization = jest.requireMock('expo-localization')
    localization.getLocales.mockReturnValueOnce([{ regionCode: 'DE' }])
    const native = nativeModule()
    const api = load(native)
    asRelease(() => api.startMetaAppEvents())
    await expect(api.getMetaAttribution()).resolves.toEqual({ kind: 'clear' })
    expect(native.getAnonymousId).not.toHaveBeenCalled()
  })

  it('returns null when the start failed, the build lacks the call or it throws', async () => {
    const failed = load(nativeModule({ start: jest.fn(() => Promise.reject(new Error('x'))) }))
    asRelease(() => failed.startMetaAppEvents())
    await expect(failed.getMetaAttribution()).resolves.toBeNull()

    const older = load(nativeModule({ getAnonymousId: undefined }))
    asRelease(() => older.startMetaAppEvents())
    await expect(older.getMetaAttribution()).resolves.toBeNull()

    const throwing = load(
      nativeModule({ getAnonymousId: jest.fn(() => Promise.reject(new Error('x'))) }),
    )
    asRelease(() => throwing.startMetaAppEvents())
    await expect(throwing.getMetaAttribution()).resolves.toBeNull()
  })

  it('gives up on a stalled SDK instead of holding up the attributes upload', async () => {
    jest.useFakeTimers()
    try {
      const stalledStart = load(nativeModule({ start: jest.fn(() => new Promise(() => {})) }))
      asRelease(() => stalledStart.startMetaAppEvents())
      const first = stalledStart.getMetaAttribution()
      await jest.advanceTimersByTimeAsync(stalledStart.META_ID_TIMEOUT_MS)
      await expect(first).resolves.toBeNull()

      const stalledId = load(nativeModule({ getAnonymousId: jest.fn(() => new Promise(() => {})) }))
      asRelease(() => stalledId.startMetaAppEvents())
      const second = stalledId.getMetaAttribution()
      await jest.advanceTimersByTimeAsync(stalledId.META_ID_TIMEOUT_MS)
      await expect(second).resolves.toBeNull()
    } finally {
      jest.useRealTimers()
    }
  })
})
