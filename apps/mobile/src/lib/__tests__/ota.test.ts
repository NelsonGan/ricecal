import { AppState } from 'react-native'

/**
 * The update flow's promises: it never runs in development or without a key,
 * never reloads unless the update is forced, never runs two checks at once,
 * throttles the foreground check, and reports a failure once a launch and a
 * dead network never.
 */

const wasDev = __DEV__
const originalState = AppState.currentState

function setAppState(state: typeof AppState.currentState) {
  Object.defineProperty(AppState, 'currentState', { value: state, configurable: true })
}

beforeEach(() => setAppState('active'))

let mockInstallSource: { isTestFlight: () => boolean } | null = null
jest.mock('@modules/install-source', () => ({ getInstallSourceModule: () => mockInstallSource }))

type Client = {
  checkForUpdate: jest.Mock
  reload: jest.Mock
  getBundleId: jest.Mock
  getReleaseLabel: jest.Mock
  getDefaultChannel: jest.Mock
  getChannel: jest.Mock
  isChannelSwitched: jest.Mock
  resetChannel: jest.Mock
  addListener: jest.Mock
}

function load({
  dev = false,
  apiKey = 'client-key',
  sdkThrows = false,
  defaultChannel = 'production',
  switchedTo,
}: {
  dev?: boolean
  apiKey?: string
  sdkThrows?: boolean
  defaultChannel?: string
  switchedTo?: string
} = {}) {
  // @ts-expect-error The bundler global is writable only in tests.
  global.__DEV__ = dev
  type Loaded = {
    ota: typeof import('../ota')
    status: typeof import('../ota-status')
    identity: typeof import('../ota-identity')
    errors: typeof import('../errors')
    sdk: { HotUpdater: { init: jest.Mock } }
  }
  let loaded = undefined as Loaded | undefined
  jest.isolateModules(() => {
    // `EXPO_PUBLIC_` values are inlined when a module is transformed, so the
    // key is given through the module rather than `process.env`.
    jest.doMock('../env', () => ({ env: { EXPO_PUBLIC_HOT_UPDATER_API_KEY: apiKey } }))
    // Registered on every load, because `doMock` outlives the isolated
    // registry: one case's throwing SDK would otherwise reach the next.
    jest.doMock('@hot-updater/react-native', () => {
      if (sdkThrows) {
        // What HotUpdater's `TurboModuleRegistry.getEnforcing` does in a
        // binary built without its native module.
        throw new Error("TurboModuleRegistry.getEnforcing(...): 'HotUpdater' could not be found")
      }
      const client = {
        checkForUpdate: jest.fn(() => Promise.resolve(null)),
        reload: jest.fn(() => Promise.resolve()),
        getBundleId: jest.fn(() => '00000000-0000-7000-8000-000000000000'),
        getReleaseLabel: jest.fn(() => null),
        getDefaultChannel: jest.fn(() => defaultChannel),
        getChannel: jest.fn(() => switchedTo ?? defaultChannel),
        isChannelSwitched: jest.fn(() => switchedTo !== undefined),
        resetChannel: jest.fn(() => Promise.resolve(true)),
        addListener: jest.fn(() => jest.fn()),
      }
      return {
        HotUpdater: { init: jest.fn(() => client) },
        insights: jest.fn(() => ({ id: 'insights' })),
      }
    })
    loaded = {
      sdk: sdkThrows ? { HotUpdater: { init: jest.fn() } } : require('@hot-updater/react-native'),
      errors: require('../errors'),
      identity: require('../ota-identity'),
      status: require('../ota-status'),
      ota: require('../ota'),
    }
  })
  if (!loaded) throw new Error('the modules did not load')
  const { ota, identity, errors, sdk, status } = loaded
  const client = sdk.HotUpdater.init.mock.results.at(-1)?.value as Client
  const reporter = jest.fn()
  errors.registerErrorReporter(reporter)
  return { ota, identity, client, reporter, status, init: sdk.HotUpdater.init }
}

afterEach(() => {
  setAppState(originalState)
  jest.useRealTimers()
  jest.restoreAllMocks()
  // @ts-expect-error Restore the development guard for other cases.
  global.__DEV__ = wasDev
  jest.clearAllMocks()
  mockInstallSource = null
})

function update(
  overrides: Partial<{ shouldForceUpdate: boolean; staged: boolean; status: string }> = {},
) {
  return {
    id: '0199aaaa-0000-7000-8000-000000000001',
    status: overrides.status ?? 'UPDATE',
    shouldForceUpdate: overrides.shouldForceUpdate ?? false,
    updateBundle: jest.fn(() => Promise.resolve(overrides.staged ?? true)),
  }
}

it('sends the client key, and Insights only from a release build', () => {
  const { init } = load()
  const options = init.mock.calls.at(-1)[0]
  expect(options.baseURL).toBe('https://ota.ricecal.app')
  expect(options.requestHeaders).toEqual({ 'x-api-key': 'client-key' })
  expect(options.plugins).toHaveLength(1)

  const dev = load({ dev: true }).init.mock.calls.at(-1)[0]
  expect(dev.plugins).toHaveLength(0)
})

it('records the bundle running at launch for PostHog', () => {
  const { identity } = load()
  expect(identity.otaProperties()).toEqual({
    ota_bundle_id: '00000000-0000-7000-8000-000000000000',
  })
})

it('stages an update for the next launch without reloading', async () => {
  const { ota, client } = load()
  const found = update()
  client.checkForUpdate.mockResolvedValueOnce(found)
  await ota.checkForUpdate()
  expect(client.checkForUpdate).toHaveBeenCalledWith({
    updateStrategy: 'fingerprint',
    channel: 'production',
    onError: expect.any(Function),
  })
  expect(found.updateBundle).toHaveBeenCalledTimes(1)
  expect(client.reload).not.toHaveBeenCalled()
})

it('reloads only for a forced update, and only once it is staged', async () => {
  const { ota, client } = load()
  client.checkForUpdate.mockResolvedValueOnce(update({ shouldForceUpdate: true, staged: false }))
  await ota.checkForUpdate()
  expect(client.reload).not.toHaveBeenCalled()

  client.checkForUpdate.mockResolvedValueOnce(update({ shouldForceUpdate: true }))
  await ota.checkForUpdate()
  expect(client.reload).toHaveBeenCalledTimes(1)
})

it('reloads for a step back after a disable, which the protocol marks forced', async () => {
  const { ota, client } = load()
  client.checkForUpdate.mockResolvedValueOnce(
    update({ status: 'ROLLBACK', shouldForceUpdate: true }),
  )
  await ota.checkForUpdate()
  expect(client.reload).toHaveBeenCalledTimes(1)
})

it('asks nothing in development or without a key', async () => {
  for (const options of [{ dev: true }, { apiKey: '' }]) {
    const { ota, client } = load(options)
    await ota.checkForUpdate()
    ota.startUpdateChecks()
    expect(client.checkForUpdate).not.toHaveBeenCalled()
  }
})

it('runs one check at a time', async () => {
  const { ota, client } = load()
  let answer: (value: null) => void = () => {}
  client.checkForUpdate.mockReturnValueOnce(
    new Promise((resolve) => {
      answer = resolve
    }),
  )
  const first = ota.checkForUpdate()
  const second = ota.checkForUpdate()
  expect(second).toBe(first)
  answer(null)
  await first
  expect(client.checkForUpdate).toHaveBeenCalledTimes(1)
})

it('asks again on the foreground only once the interval has passed', async () => {
  const { ota, client } = load()
  await ota.checkForUpdate(1_000)
  await ota.checkOnForeground(1_000 + ota.FOREGROUND_CHECK_INTERVAL_MS - 1)
  expect(client.checkForUpdate).toHaveBeenCalledTimes(1)
  await ota.checkOnForeground(1_000 + ota.FOREGROUND_CHECK_INTERVAL_MS)
  expect(client.checkForUpdate).toHaveBeenCalledTimes(2)
})

it('checks after launch on an idle thread and on coming back, never before', async () => {
  jest.useFakeTimers()
  const listeners: ((state: string) => void)[] = []
  const subscribe = jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((_type, listener) => {
      listeners.push(listener as (state: string) => void)
      return { remove: jest.fn() } as never
    })
  try {
    const { ota, client } = load()
    ota.startUpdateChecks()
    listeners[0]('active')
    expect(client.checkForUpdate).not.toHaveBeenCalled()
    await jest.runOnlyPendingTimersAsync()
    expect(client.checkForUpdate).toHaveBeenCalledTimes(1)
    expect(listeners).toHaveLength(1)
  } finally {
    subscribe.mockRestore()
    jest.useRealTimers()
  }
})

it('waits until active if the idle callback runs in the background', async () => {
  jest.useFakeTimers()
  const { ota, client } = load()
  const subscribe = jest
    .spyOn(AppState, 'addEventListener')
    .mockReturnValue({ remove: jest.fn() } as never)
  setAppState('background')
  ota.startUpdateChecks()
  await jest.runOnlyPendingTimersAsync()
  expect(client.checkForUpdate).not.toHaveBeenCalled()
  setAppState('active')
  subscribe.mock.calls[0][1]('active')
  expect(client.checkForUpdate).toHaveBeenCalledTimes(1)
})

it('refreshes the selection on return if the app left during the check', async () => {
  const { ota, client } = load()
  const stale = update()
  const fresh = update()
  client.checkForUpdate.mockResolvedValueOnce(stale).mockResolvedValueOnce(fresh)
  const check = ota.checkForUpdate()
  setAppState('inactive')
  await check
  expect(stale.updateBundle).not.toHaveBeenCalled()
  setAppState('active')
  await ota.checkOnForeground()
  expect(fresh.updateBundle).toHaveBeenCalledTimes(1)
})

it('does not reload when a forced download finishes in the background', async () => {
  const { ota, client } = load()
  const found = update({ shouldForceUpdate: true })
  found.updateBundle.mockImplementationOnce(async () => {
    setAppState('background')
    return true
  })
  client.checkForUpdate.mockResolvedValueOnce(found)
  await ota.checkForUpdate()
  expect(found.updateBundle).toHaveBeenCalledTimes(1)
  expect(client.reload).not.toHaveBeenCalled()
})

const interrupted = Object.assign(new Error('Failed to download bundle from server'), {
  code: 'DOWNLOAD_FAILED',
  userInfo: { stage: 'download', reason: 'network', transport: 'cancelled' },
})

it('retries a network interruption once, then respects the normal interval', async () => {
  jest.useFakeTimers()
  const { ota, client, reporter } = load()
  const found = update()
  found.updateBundle.mockRejectedValue(interrupted)
  client.checkForUpdate.mockResolvedValue(found)
  await ota.checkForUpdate()
  await jest.advanceTimersByTimeAsync(29_999)
  expect(found.updateBundle).toHaveBeenCalledTimes(1)
  await jest.advanceTimersByTimeAsync(1)
  expect(found.updateBundle).toHaveBeenCalledTimes(2)
  await jest.advanceTimersByTimeAsync(60_000)
  await ota.checkOnForeground()
  expect(found.updateBundle).toHaveBeenCalledTimes(2)
  expect(reporter).toHaveBeenCalledTimes(1)
})

it('reports what the retry met, not the lost signal before it', async () => {
  jest.useFakeTimers()
  const { ota, client, reporter } = load()
  const refused = Object.assign(new Error('Failed to download bundle from server'), {
    userInfo: { stage: 'download', reason: 'http', httpStatus: 503 },
  })
  const found = update()
  found.updateBundle.mockRejectedValueOnce(interrupted).mockRejectedValueOnce(refused)
  client.checkForUpdate.mockResolvedValue(found)
  await ota.checkForUpdate()
  expect(reporter).not.toHaveBeenCalled()
  await jest.advanceTimersByTimeAsync(30_000)
  expect(reporter).toHaveBeenCalledTimes(1)
  expect(reporter.mock.calls[0][1]).toMatchObject({ ota_reason: 'http', ota_http_status: 503 })
})

it('gives a manual check its own retry instead of using up the pending one', async () => {
  jest.useFakeTimers()
  const { ota, client } = load()
  const found = update()
  found.updateBundle.mockRejectedValue(interrupted)
  client.checkForUpdate.mockResolvedValue(found)
  await ota.checkForUpdate()
  // Try again while still offline, before the automatic retry is due.
  await jest.advanceTimersByTimeAsync(5_000)
  await ota.checkForUpdate(Date.now(), { manual: true })
  expect(found.updateBundle).toHaveBeenCalledTimes(2)
  // The early retry is still coming, 30 seconds after the tap.
  await jest.advanceTimersByTimeAsync(30_000)
  expect(found.updateBundle).toHaveBeenCalledTimes(3)
})

it('keeps the retry due in the background and stages on return without a reload', async () => {
  jest.useFakeTimers()
  const { ota, client } = load()
  const found = update({ shouldForceUpdate: true })
  found.updateBundle.mockRejectedValueOnce(interrupted)
  client.checkForUpdate.mockResolvedValue(found)
  await ota.checkForUpdate()
  setAppState('background')
  await jest.advanceTimersByTimeAsync(60_000)
  expect(client.checkForUpdate).toHaveBeenCalledTimes(1)
  setAppState('active')
  await ota.checkOnForeground()
  expect(found.updateBundle).toHaveBeenCalledTimes(2)
  expect(client.reload).not.toHaveBeenCalled()
})

it('checks again when a catalog request returns null while the app is suspended', async () => {
  jest.useFakeTimers()
  const { ota, client } = load()
  const check = ota.checkForUpdate()
  setAppState('background')
  await check
  setAppState('active')
  await ota.checkOnForeground()
  expect(client.checkForUpdate).toHaveBeenCalledTimes(2)
})

it('keeps one retry across a second trip to the background during the catalog check', async () => {
  jest.useFakeTimers()
  const { ota, client } = load()
  const found = update()
  const download = found.updateBundle.mockRejectedValue(interrupted)
  client.checkForUpdate.mockResolvedValue(found)
  await ota.checkForUpdate()
  jest.advanceTimersByTime(30_000)
  setAppState('background')
  await ota.checkForUpdate()
  expect(download).toHaveBeenCalledTimes(1)
  setAppState('active')
  await ota.checkOnForeground()
  expect(download).toHaveBeenCalledTimes(2)
  await jest.advanceTimersByTimeAsync(60_000)
  expect(download).toHaveBeenCalledTimes(2)
})

it('does not lose the retry when the wall clock moves back before the timer fires', async () => {
  jest.useFakeTimers()
  const { ota, client } = load()
  const found = update()
  const download = found.updateBundle.mockRejectedValue(interrupted)
  client.checkForUpdate.mockResolvedValue(found)
  await ota.checkForUpdate()
  jest.setSystemTime(Date.now() - 1000)
  await jest.advanceTimersByTimeAsync(30_000)
  expect(download).toHaveBeenCalledTimes(2)
})

it('keeps a forced update staged after a quick return during the launch window', async () => {
  jest.useFakeTimers()
  const { ota, client } = load()
  const subscribe = jest
    .spyOn(AppState, 'addEventListener')
    .mockReturnValue({ remove: jest.fn() } as never)
  ota.startUpdateChecks()
  const found = update({ shouldForceUpdate: true })
  found.updateBundle.mockImplementationOnce(async () => {
    for (const state of ['background', 'active'] as const) {
      setAppState(state)
      subscribe.mock.calls[0][1](state)
    }
    return true
  })
  client.checkForUpdate.mockResolvedValueOnce(found)
  await jest.runOnlyPendingTimersAsync()
  expect(found.updateBundle).toHaveBeenCalledTimes(1)
  expect(client.reload).not.toHaveBeenCalled()
})

it.each(['signature', 'storage', 'http'])('does not fast retry a %s failure', async (reason) => {
  jest.useFakeTimers()
  const { ota, client } = load()
  const found = update()
  found.updateBundle.mockRejectedValue({
    code: 'DOWNLOAD_FAILED',
    userInfo: { stage: 'download', reason },
  })
  client.checkForUpdate.mockResolvedValue(found)
  await ota.checkForUpdate()
  await jest.advanceTimersByTimeAsync(60_000)
  expect(client.checkForUpdate).toHaveBeenCalledTimes(1)
})

it('reports a failure once a launch, and a dead network never', async () => {
  const { ota, client, reporter } = load()
  client.checkForUpdate.mockRejectedValueOnce(new TypeError('Network request failed'))
  await ota.checkForUpdate()
  expect(reporter).not.toHaveBeenCalled()

  client.checkForUpdate.mockRejectedValueOnce(new Error('Signature verification failed'))
  await ota.checkForUpdate()
  client.checkForUpdate.mockRejectedValueOnce(new Error('Signature verification failed'))
  await ota.checkForUpdate()
  expect(reporter).toHaveBeenCalledTimes(1)
  expect(reporter.mock.calls[0][1]).toEqual({ scope: 'ota' })
})

it('says why a download failed, so a server fault does not read like a lost signal', async () => {
  jest.useFakeTimers()
  const report = async (userInfo: Record<string, unknown>) => {
    const { ota, client, reporter } = load()
    const found = update()
    found.updateBundle.mockRejectedValue(
      Object.assign(new Error('Failed to download bundle from server'), { userInfo }),
    )
    client.checkForUpdate.mockResolvedValue(found)
    await ota.checkForUpdate()
    await jest.advanceTimersByTimeAsync(30_000)
    return reporter.mock.calls[0][1]
  }
  expect(
    await report({ stage: 'download', reason: 'http', resource: 'patch', httpStatus: 503 }),
  ).toEqual({
    scope: 'ota',
    ota_stage: 'download',
    ota_reason: 'http',
    ota_resource: 'patch',
    ota_http_status: 503,
  })
  expect(
    await report({ stage: 'download', reason: 'network', transport: 'dns', other: 'unread' }),
  ).toEqual({
    scope: 'ota',
    ota_stage: 'download',
    ota_reason: 'network',
    ota_transport: 'dns',
  })
})

it('files a launch that rolled back as a warning', () => {
  const { init, reporter } = load()
  const { onNotifyAppReady } = init.mock.calls.at(-1)[0]
  onNotifyAppReady({ status: 'UNCHANGED' })
  expect(reporter).not.toHaveBeenCalled()
  onNotifyAppReady({
    status: 'RECOVERED',
    fromBundleId: 'artifact-bad',
    toBundleId: 'artifact-good',
    fromReleaseId: 'release-bad',
  })
  expect(reporter).toHaveBeenCalledTimes(1)
  expect(reporter.mock.calls[0][1]).toMatchObject({
    $exception_level: 'warning',
    ota_failed_bundle: 'release-bad',
    ota_restored_bundle: 'artifact-good',
  })
})

it('loads and asks nothing in a binary without the native module, instead of failing launch', async () => {
  const { ota, identity } = load({ sdkThrows: true })
  expect(ota.hotUpdater).toBeNull()
  await expect(ota.checkForUpdate()).resolves.toBeUndefined()
  expect(() => ota.startUpdateChecks()).not.toThrow()
  expect(identity.otaProperties()).toEqual({})
})

it('leaves a forced update found after the launch window for the next cold start', async () => {
  const { ota, client } = load()
  const launched = Date.now()
  ota.resetUpdateChecksForTest(launched)
  const clock = jest.spyOn(Date, 'now').mockReturnValue(launched + ota.FORCED_RELOAD_WINDOW_MS + 1)
  try {
    const found = update({ status: 'ROLLBACK', shouldForceUpdate: true })
    client.checkForUpdate.mockResolvedValueOnce(found)
    await ota.checkForUpdate(launched)
    expect(found.updateBundle).toHaveBeenCalledTimes(1)
    expect(client.reload).not.toHaveBeenCalled()

    // Coming back, even past the check interval, never reloads either: a
    // draft left on screen is still there.
    await ota.checkOnForeground(launched + ota.FOREGROUND_CHECK_INTERVAL_MS + 1)
    expect(client.reload).not.toHaveBeenCalled()
  } finally {
    clock.mockRestore()
  }
})

it('sends no Insights from a build without the client key', () => {
  const { init } = load({ apiKey: '' })
  expect(init.mock.calls.at(-1)[0].plugins).toHaveLength(0)
})

describe('update channel', () => {
  it('follows beta in a TestFlight install', async () => {
    mockInstallSource = { isTestFlight: () => true }
    const { ota, client } = load()
    expect(ota.updateChannel(client)).toBe('beta')
    await ota.checkForUpdate()
    expect(client.checkForUpdate).toHaveBeenCalledWith({
      updateStrategy: 'fingerprint',
      channel: 'beta',
      onError: expect.any(Function),
    })
  })

  it('names production in an App Store install, undoing a switch a TestFlight install saved', () => {
    mockInstallSource = { isTestFlight: () => false }
    const { ota, client } = load()
    expect(ota.updateChannel(client)).toBe('production')
  })

  it('checks production where there is no TestFlight check (Android, older builds)', () => {
    const { ota, client } = load()
    expect(ota.updateChannel(client)).toBe('production')
  })

  it('leaves a build made on a test channel on that channel', () => {
    mockInstallSource = { isTestFlight: () => true }
    const { ota, client } = load({ defaultChannel: 'ota-test' })
    expect(ota.updateChannel(client)).toBeUndefined()
  })

  it('undoes a beta switch an App Store install kept, then checks production', async () => {
    mockInstallSource = { isTestFlight: () => false }
    const { ota, client } = load({ switchedTo: 'beta' })
    await ota.checkForUpdate()
    expect(client.resetChannel).toHaveBeenCalled()
    expect(client.checkForUpdate).toHaveBeenCalledWith({
      updateStrategy: 'fingerprint',
      channel: 'production',
      onError: expect.any(Function),
    })
  })

  it('keeps a TestFlight install on the beta it switched to', async () => {
    mockInstallSource = { isTestFlight: () => true }
    const { ota, client } = load({ switchedTo: 'beta' })
    await ota.checkForUpdate()
    expect(client.resetChannel).not.toHaveBeenCalled()
  })

  it('falls back to production and reports a failing TestFlight check', () => {
    mockInstallSource = {
      isTestFlight: () => {
        throw new Error('no receipt')
      },
    }
    const { ota, client, reporter } = load()
    expect(ota.updateChannel(client)).toBe('production')
    expect(reporter).toHaveBeenCalled()
  })
})

describe('status for the Version page', () => {
  it('says updates are off where checks never run', () => {
    expect(load({ dev: true }).status.getOtaStatus()).toEqual({ phase: 'unavailable' })
    expect(load({ apiKey: '' }).status.getOtaStatus()).toEqual({ phase: 'unavailable' })
    expect(load({ sdkThrows: true }).status.getOtaStatus()).toEqual({ phase: 'unavailable' })
    expect(load().status.getOtaStatus()).toEqual({ phase: 'idle' })
  })

  it('goes from checking to up to date, or to failed when the check errors', async () => {
    const { ota, client, status } = load()
    let finish: (value: null) => void = () => {}
    client.checkForUpdate.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    const check = ota.checkForUpdate()
    expect(status.getOtaStatus()).toEqual({ phase: 'checking' })
    finish(null)
    await check
    expect(status.getOtaStatus()).toEqual({ phase: 'upToDate' })

    // HotUpdater reports a failed check through `onError` and returns null.
    client.checkForUpdate.mockImplementationOnce((options: { onError: (error: Error) => void }) => {
      options.onError(new Error('catalog 500'))
      return Promise.resolve(null)
    })
    await ota.checkForUpdate()
    expect(status.getOtaStatus()).toEqual({ phase: 'failed' })
  })

  it('shows download progress in whole percents, then ready with the release', async () => {
    const { ota, client, status } = load()
    let finish: (value: boolean) => void = () => {}
    const stop = jest.fn()
    client.addListener.mockReturnValueOnce(stop)
    client.checkForUpdate.mockResolvedValueOnce({
      ...update(),
      label: 13,
      updateBundle: jest.fn(() => new Promise<boolean>((resolve) => (finish = resolve))),
    })
    const check = ota.checkForUpdate()
    await new Promise((resolve) => setImmediate(resolve))
    expect(status.getOtaStatus()).toEqual({ phase: 'downloading', progress: 0 })
    const onProgress = client.addListener.mock.calls[0]?.[1] as (event: {
      progress: number
    }) => void
    onProgress({ progress: 0.426 })
    expect(status.getOtaStatus()).toEqual({ phase: 'downloading', progress: 0.42 })
    finish(true)
    await check
    expect(status.getOtaStatus()).toEqual({ phase: 'ready' })
    expect(stop).toHaveBeenCalledTimes(1)

    // A later check finds nothing newer than the staged update; it stays ready.
    await ota.checkForUpdate()
    expect(status.getOtaStatus()).toEqual({ phase: 'ready' })
  })

  it('fails a download that throws or cannot be staged', async () => {
    const { ota, client, status } = load()
    client.checkForUpdate.mockResolvedValueOnce({
      ...update(),
      updateBundle: jest.fn(() => Promise.reject(new Error('disk full'))),
    })
    await ota.checkForUpdate()
    expect(status.getOtaStatus()).toEqual({ phase: 'failed' })
    client.checkForUpdate.mockResolvedValueOnce(update({ staged: false }))
    await ota.checkForUpdate()
    expect(status.getOtaStatus()).toEqual({ phase: 'failed' })
  })

  it('stages a step back quietly, with nothing to restart into', async () => {
    const { ota, client, status } = load()
    client.checkForUpdate.mockResolvedValueOnce({ ...update(), label: 13 })
    await ota.checkForUpdate()
    expect(status.getOtaStatus()).toEqual({ phase: 'ready' })
    client.addListener.mockClear()
    client.checkForUpdate.mockResolvedValueOnce({ ...update({ status: 'ROLLBACK' }), label: 12 })
    await ota.checkForUpdate()
    expect(client.addListener).not.toHaveBeenCalled()
    expect(status.getOtaStatus()).toEqual({ phase: 'upToDate' })
    ota.restartToApplyUpdate()
    expect(client.reload).not.toHaveBeenCalled()
  })

  it('shows a newer Release of the running bundle as up to date', async () => {
    const { ota, client, status } = load()
    client.checkForUpdate.mockResolvedValueOnce({
      ...update(),
      transitionKind: 'ADOPT_RELEASE',
      label: 12,
    })
    await ota.checkForUpdate()
    expect(client.addListener).not.toHaveBeenCalled()
    expect(status.getOtaStatus()).toEqual({ phase: 'upToDate' })
    ota.restartToApplyUpdate()
    expect(client.reload).not.toHaveBeenCalled()
  })

  it('keeps an earlier staged update when a newer download fails', async () => {
    const { ota, client, status } = load()
    client.checkForUpdate.mockResolvedValueOnce({ ...update(), label: 13 })
    await ota.checkForUpdate()
    client.checkForUpdate.mockResolvedValueOnce({
      ...update(),
      label: 14,
      updateBundle: jest.fn(() => Promise.reject(new Error('disk full'))),
    })
    await ota.checkForUpdate()
    expect(status.getOtaStatus()).toEqual({ phase: 'ready' })
  })

  it('drops a staged update when the channel is reset', async () => {
    mockInstallSource = { isTestFlight: () => false }
    const { ota, client, status } = load()
    client.checkForUpdate.mockResolvedValueOnce({ ...update(), label: 13 })
    await ota.checkForUpdate()
    expect(status.getOtaStatus()).toEqual({ phase: 'ready' })
    client.isChannelSwitched.mockReturnValue(true)
    client.getChannel.mockReturnValue('beta')
    await ota.checkForUpdate()
    expect(client.resetChannel).toHaveBeenCalled()
    expect(status.getOtaStatus()).toEqual({ phase: 'upToDate' })
  })

  it('restarts into a staged update only when it is ready', async () => {
    const { ota, client } = load()
    ota.restartToApplyUpdate()
    expect(client.reload).not.toHaveBeenCalled()
    client.checkForUpdate.mockResolvedValueOnce(update())
    await ota.checkForUpdate()
    expect(client.reload).not.toHaveBeenCalled()
    ota.restartToApplyUpdate()
    expect(client.reload).toHaveBeenCalledTimes(1)
  })
})
