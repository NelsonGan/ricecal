import type * as HotUpdaterSdk from '@hot-updater/react-native'
import { getInstallSourceModule } from '@modules/install-source'
import { AppState } from 'react-native'

import { env } from './env'
import { type ErrorContext, reportError, reportMessage } from './errors'
import { setRunningBundle } from './ota-identity'
import { type OtaStatus, setOtaStatus } from './ota-status'

/**
 * Over-the-air updates (README: Over-the-air updates).
 *
 * THE RULE THIS FILE KEEPS: an update never stands between a person and the
 * app. The launch runs whatever JavaScript is already on the phone, the
 * store build's own or the last update that started cleanly, and nothing
 * here waits on the network before the first screen. Once the app is up and
 * the thread is idle it asks the server, downloads any update in the
 * background and stages it. A staged update runs at the next cold start.
 * Two things reload the running app sooner: an update deployed as forced
 * (`hot-updater deploy -f`), and a step back after the running bundle was
 * disabled (`hot-updater bundle disable`), which HotUpdater's protocol always
 * marks forced, since a disabled bundle is one somebody decided should not
 * run. Even they never pull the app out from under somebody: a reload throws
 * away whatever is only on screen (a meal being described, a form half
 * filled), and an app brought back from the background still has that on
 * screen. So they reload only within moments of a cold launch, before anybody
 * can have started anything; found later, they wait for the next cold start
 * like any other update.
 *
 * The native side does the rest without this file: it starts a newly staged
 * bundle on probation, and when that launch crashes or never draws its first
 * screen it puts the previous bundle back on the next start and never
 * installs that one again (automatic rollback).
 *
 * A TestFlight install follows the `beta` channel, which CI deploys every app
 * merge to an hour before production (README: Over-the-air updates).
 * TestFlight and the App Store install the same binary, built on
 * `production`, so the channel is chosen at each check (`updateChannel`)
 * rather than when the app is built. Money2Time does the same.
 *
 * Loaded through `startup.ts`, which `app/_layout.tsx` imports at module
 * scope, and so before PostHog starts: `HotUpdater.init` has to run once at
 * module scope, and the bundle id it reports first is the one PostHog stamps
 * on every event. `startup.ts` imports it ahead of `posthog.ts` for that.
 */

/** The OTA Worker (apps/cloudflare/workers/ota). Overridable for a local `wrangler dev`. */
const BASE_URL = env.EXPO_PUBLIC_HOT_UPDATER_URL || 'https://ota.ricecal.app'
/**
 * The client key the Worker's `apiKeys()` plugin checks. Not a secret: every
 * copy of the app carries it, and it grants reads of the update catalog and
 * Insights writes, nothing else. It is still kept out of the repo, in the
 * EAS `production` environment, so a fork does not ship with ours.
 */
const API_KEY = env.EXPO_PUBLIC_HOT_UPDATER_API_KEY || ''

/** How often coming back to the app may ask again. Launches always ask. */
export const FOREGROUND_CHECK_INTERVAL_MS = 30 * 60 * 1000
const DOWNLOAD_RETRY_MS = 30_000

/**
 * How soon after a cold launch a forced update may still reload the app:
 * about the time the first check takes, and too short for anybody to have
 * started something they would lose.
 */
export const FORCED_RELOAD_WINDOW_MS = 10 * 1000

/** When this JavaScript started running: the cold launch, or the last reload. */
let launchedAt = Date.now()
let hasBackgrounded = AppState.currentState === 'background'

/**
 * An update check that fails because the phone is offline, or the request
 * timed out, is the network, not news: the next launch asks again.
 */
function isNetworkFailure(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /network request failed|fetch failed|timed? ?out|abort|offline|internet connection/i.test(
    message,
  )
}

/**
 * What HotUpdater says about a failed download or install: fixed codes and an
 * HTTP status, never a URL.
 */
type FailureInfo = {
  stage?: string
  reason?: string
  resource?: string
  transport?: string
  httpStatus?: number
}

function failureInfo(error: unknown): FailureInfo {
  return (error as { userInfo?: FailureInfo } | null)?.userInfo ?? {}
}

/**
 * The message is "Failed to download bundle from server" whether the phone
 * lost its signal or the server refused, so the codes go beside it.
 */
function failureContext(error: unknown): ErrorContext {
  const { stage, reason, resource, transport, httpStatus } = failureInfo(error)
  return {
    ...(stage ? { ota_stage: stage } : {}),
    ...(reason ? { ota_reason: reason } : {}),
    ...(resource ? { ota_resource: resource } : {}),
    ...(transport ? { ota_transport: transport } : {}),
    ...(httpStatus ? { ota_http_status: httpStatus } : {}),
  }
}

let reportedThisLaunch = false

/** At most one report a launch, and none for a network that is simply down. */
function reportUpdateFailure(error: unknown): void {
  if (reportedThisLaunch || isNetworkFailure(error)) return
  reportedThisLaunch = true
  reportError(error, { scope: 'ota', ...failureContext(error) })
}

/**
 * Required rather than imported: the SDK reaches for its native module the
 * moment it is evaluated (`TurboModuleRegistry.getEnforcing`), so in a binary
 * without it an import would throw before any `try` here could catch it, and
 * take the root layout down with it.
 */
function loadSdk(): typeof HotUpdaterSdk | null {
  try {
    return require('@hot-updater/react-native') as typeof HotUpdaterSdk
  } catch (error) {
    if (__DEV__) console.warn('[ota] HotUpdater is unavailable in this binary', error)
    return null
  }
}

function createClient() {
  const sdk = loadSdk()
  if (!sdk) return null
  const { HotUpdater, insights } = sdk
  try {
    return HotUpdater.init({
      baseURL: BASE_URL,
      requestHeaders: API_KEY ? { 'x-api-key': API_KEY } : {},
      // Insights (launches, downloads, crashes that rolled back) go to our
      // own Worker, keyed by a random install id. No user id is ever set.
      // A development build checks nothing, so it reports nothing either.
      // Without a key the server would refuse its reports anyway.
      plugins: __DEV__ || !API_KEY ? [] : [insights()],
      onError: reportUpdateFailure,
      onNotifyAppReady(result) {
        if (result.status !== 'RECOVERED') return
        // The update this phone downloaded crashed before its first screen,
        // and native put the previous bundle back. Insights counts it too;
        // this puts it beside the crash it caused in error tracking.
        reportMessage('[ota] an update crashed at launch and was rolled back', {
          scope: 'ota',
          ota_failed_bundle: result.fromReleaseId ?? result.fromBundleId,
          ota_restored_bundle: result.toReleaseId ?? result.toBundleId,
        })
      },
    })
  } catch (error) {
    // A binary without HotUpdater's native module (a dev client built before
    // it landed). The app runs; it just cannot update over the air.
    if (__DEV__) console.warn('[ota] HotUpdater is unavailable in this binary', error)
    return null
  }
}

export const hotUpdater = createClient()

// Checks never run in these builds (`checkForUpdate`), so the Version page says
// so from the start.
if (!hotUpdater || !API_KEY || __DEV__) setOtaStatus({ phase: 'unavailable' })

try {
  if (hotUpdater) {
    setRunningBundle({
      bundleId: hotUpdater.getBundleId(),
      release: hotUpdater.getReleaseLabel(),
    })
  }
} catch {
  // An id PostHog cannot stamp is not worth a launch.
}

/** The channel store builds are built with. */
export const PRODUCTION_CHANNEL = 'production'
/** The channel a TestFlight install follows instead. */
export const BETA_CHANNEL = 'beta'

/**
 * The channel to check: `beta` in a TestFlight install, `production` in any
 * other store install. Always named, never left to HotUpdater's saved choice:
 * the App Store version installed over a TestFlight one of the same build
 * keeps that install's data, and with it the switch to `beta`, which
 * `checkForUpdate` undoes. A build made on another channel (`ota-test`, README:
 * Over-the-air updates) keeps its own. Android has no TestFlight check (it
 * cannot tell a Play testing track from production), so it always checks
 * `production`.
 */
export function updateChannel(
  client: Pick<HotUpdaterSdk.HotUpdaterInstance, 'getDefaultChannel'>,
): string | undefined {
  if (client.getDefaultChannel() !== PRODUCTION_CHANNEL) return undefined
  let testFlight = false
  try {
    testFlight = getInstallSourceModule()?.isTestFlight() ?? false
  } catch (error) {
    reportUpdateFailure(error)
  }
  return testFlight ? BETA_CHANNEL : PRODUCTION_CHANNEL
}

let nextCheckAt = 0
let inFlight: Promise<void> | null = null
let nextIsRetry = false
let retryTimer: ReturnType<typeof setTimeout> | null = null
/**
 * Whether this session downloaded a newer bundle, which a restart would run.
 * It outlives a later check that finds nothing or fails: that bundle is still
 * staged.
 */
let staged = false

/** Where the Version page rests between checks. */
function showSettled(phase: 'idle' | 'upToDate' | 'failed'): void {
  const status: OtaStatus = staged ? { phase: 'ready' } : { phase }
  setOtaStatus(status)
}

// Don't spend the next half hour waiting on a transfer that never started.
// Recheck the catalog on return so the selection is still current.
function deferIfInactive(isRetry: boolean): boolean {
  if (AppState.currentState === 'active') return false
  nextCheckAt = 0
  nextIsRetry = isRetry
  showSettled('idle')
  return true
}

/**
 * Asks once, downloads in the background, stages. Never throws, and never
 * runs two at a time. `now` is for tests.
 */
export function checkForUpdate(
  now: number = Date.now(),
  { manual = false }: { manual?: boolean } = {},
): Promise<void> {
  if (inFlight) return inFlight
  if (!hotUpdater || !API_KEY || __DEV__ || AppState.currentState !== 'active') {
    return Promise.resolve()
  }
  nextCheckAt = now + FOREGROUND_CHECK_INTERVAL_MS
  if (retryTimer !== null) clearTimeout(retryTimer)
  retryTimer = null
  // A tap on the Version page gets its own early retry rather than using up
  // one an interrupted download is waiting on.
  const isRetry = manual ? false : nextIsRetry
  nextIsRetry = false
  const client = hotUpdater
  inFlight = (async () => {
    // A staged update stays on the page while the next check runs.
    if (!staged) setOtaStatus({ phase: 'checking' })
    try {
      const channel = updateChannel(client)
      // HotUpdater refuses to check another channel while the install is
      // switched to one (an App Store install that kept a TestFlight install's
      // `beta`), so the switch is undone first. That stages the store build's
      // own bundle, which the check below replaces with the production update,
      // if there is one.
      if (channel && client.isChannelSwitched() && client.getChannel() !== channel) {
        // A successful reset drops whatever was staged.
        if (await client.resetChannel()) {
          staged = false
          setOtaStatus({ phase: 'checking' })
        }
        if (deferIfInactive(isRetry)) return
      }
      // A failed check comes back as null too, after `onError`; this tells
      // the two apart for the Version page.
      let checkFailed = false
      const update = await client.checkForUpdate({
        updateStrategy: 'fingerprint',
        ...(channel ? { channel } : {}),
        onError: (error) => {
          checkFailed = true
          reportUpdateFailure(error)
        },
      })
      if (deferIfInactive(isRetry)) return
      if (!update) {
        showSettled(checkFailed ? 'failed' : 'upToDate')
        return
      }
      // An update, or a step back when the running one was disabled: staged
      // either way, and run at the next cold start unless it is forced.
      // The Version page shows only a download of a newer bundle: a step back
      // stages quietly, and a newer Release of a bundle already selected
      // (`ADOPT_RELEASE`) downloads nothing, and when that bundle is the one
      // running there is nothing new to restart into.
      const isRollback = update.status === 'ROLLBACK'
      const adopts = update.transitionKind === 'ADOPT_RELEASE'
      const showsDownload = !isRollback && !adopts
      // Whole percents, so the Version page redraws at most a hundred times.
      const stopProgress = showsDownload
        ? client.addListener('onProgress', ({ progress }) => {
            setOtaStatus({ phase: 'downloading', progress: Math.floor(progress * 100) / 100 })
          })
        : () => {}
      if (showsDownload) setOtaStatus({ phase: 'downloading', progress: 0 })
      let didStage: boolean
      try {
        didStage = await update.updateBundle()
      } finally {
        stopProgress()
      }
      if (!didStage) {
        showSettled('failed')
        reportUpdateFailure(new Error(`[ota] could not stage ${update.id}`))
        return
      }
      // A step back replaces anything staged before; a newer Release of the
      // staged bundle leaves it staged, and of the running one, there is
      // still nothing new to restart into.
      if (isRollback) staged = false
      else if (!adopts) staged = true
      showSettled('upToDate')
      // Staged either way; only a forced one, found straight after a cold
      // launch, runs now rather than at the next one.
      if (
        update.shouldForceUpdate &&
        !hasBackgrounded &&
        AppState.currentState === 'active' &&
        Date.now() - launchedAt < FORCED_RELOAD_WINDOW_MS
      ) {
        await client.reload()
      }
    } catch (error) {
      // Native keeps any bundle staged earlier, so the page goes back to it.
      showSettled('failed')
      // The SDK also uses DOWNLOAD_FAILED for storage and protocol errors.
      // Only a network interruption gets one early retry, while active.
      const info = failureInfo(error)
      if (!isRetry && info.stage === 'download' && info.reason === 'network') {
        nextIsRetry = true
        nextCheckAt = Date.now() + DOWNLOAD_RETRY_MS
        retryTimer = setTimeout(() => {
          // The timer measured the delay even if the wall clock moved back.
          retryTimer = null
          nextCheckAt = 0
          void checkForUpdate()
        }, DOWNLOAD_RETRY_MS)
        // The retry reports what it meets. Reporting the lost signal here
        // would spend the launch's one report on it.
        return
      }
      reportUpdateFailure(error)
    }
  })().finally(() => {
    inFlight = null
  })
  return inFlight
}

/**
 * Restarts into a staged update when somebody asks for it on the Version page.
 * Never called on its own: an update otherwise waits for the next cold start.
 */
export function restartToApplyUpdate(): void {
  if (!hotUpdater || !staged) return
  hotUpdater.reload().catch(reportUpdateFailure)
}

/** Coming back to the app asks again, at most once per interval. `now` is for tests. */
export function checkOnForeground(now: number = Date.now()): Promise<void> {
  if (now < nextCheckAt) return Promise.resolve()
  return checkForUpdate(now)
}

/** However busy the thread stays after launch, the first check waits no longer. */
const FIRST_CHECK_LATEST_MS = 3000

let started = false

/**
 * Called by `initServices`, which runs after the root layout has committed:
 * the first check waits for an idle thread on top of that, so it is never
 * work done before the first screen.
 */
export function startUpdateChecks(): void {
  if (started) return
  started = true
  if (!hotUpdater || !API_KEY || __DEV__) return

  if (AppState.currentState === 'background') hasBackgrounded = true
  let firstCheckDue = false
  const first = () => {
    firstCheckDue = true
    void checkOnForeground()
  }
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(first, { timeout: FIRST_CHECK_LATEST_MS })
  } else {
    setTimeout(first, 0)
  }
  AppState.addEventListener('change', (state) => {
    if (state === 'background') hasBackgrounded = true
    if (firstCheckDue && state === 'active') void checkOnForeground()
  })
}

/** For tests: forget the clock and the listener. */
export function resetUpdateChecksForTest(now: number = Date.now()): void {
  started = false
  nextCheckAt = 0
  if (retryTimer !== null) clearTimeout(retryTimer)
  retryTimer = null
  inFlight = null
  reportedThisLaunch = false
  launchedAt = now
  nextIsRetry = false
  hasBackgrounded = false
  staged = false
}
