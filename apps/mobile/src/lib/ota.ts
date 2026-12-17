import type * as HotUpdaterSdk from '@hot-updater/react-native'
import { AppState } from 'react-native'

import { env } from './env'
import { reportError, reportMessage } from './errors'
import { setRunningBundle } from './ota-identity'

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
 * filled), so it happens only when the app has just opened or come back, and
 * otherwise waits for the next time it does.
 *
 * The native side does the rest without this file: it starts a newly staged
 * bundle on probation, and when that launch crashes or never draws its first
 * screen it puts the previous bundle back on the next start and never
 * installs that one again (automatic rollback).
 *
 * Imported for its side effect at the top of `app/_layout.tsx`, before
 * PostHog starts: `HotUpdater.init` has to run once at module scope, and the
 * bundle id it reports first is the one PostHog stamps on every event.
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

/**
 * How soon after the app opens or comes back a forced update may still
 * reload it: about the time the first check takes, and too short for anybody
 * to have started something they would lose.
 */
export const FORCED_RELOAD_WINDOW_MS = 10 * 1000

/** When the app last opened or came back to the front. */
let activeSince = Date.now()
/** A forced update is staged and waits for the app to come back. */
let reloadOnReturn = false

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

let reportedThisLaunch = false

/** At most one report a launch, and none for a network that is simply down. */
function reportUpdateFailure(error: unknown): void {
  if (reportedThisLaunch || isNetworkFailure(error)) return
  reportedThisLaunch = true
  reportError(error, { scope: 'ota' })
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

let lastCheckAt = 0
let inFlight: Promise<void> | null = null

/**
 * Asks once, downloads in the background, stages. Never throws, and never
 * runs two at a time. `now` is for tests.
 */
export function checkForUpdate(now: number = Date.now()): Promise<void> {
  if (inFlight) return inFlight
  if (!hotUpdater || !API_KEY || __DEV__) return Promise.resolve()
  lastCheckAt = now
  const client = hotUpdater
  inFlight = (async () => {
    try {
      const update = await client.checkForUpdate({ updateStrategy: 'fingerprint' })
      if (!update) return
      // An update, or a step back when the running one was disabled: staged
      // either way, and run at the next cold start unless it is forced.
      const staged = await update.updateBundle()
      if (!staged) {
        reportUpdateFailure(new Error(`[ota] could not stage ${update.id}`))
        return
      }
      if (!update.shouldForceUpdate) return
      if (Date.now() - activeSince < FORCED_RELOAD_WINDOW_MS) await client.reload()
      else reloadOnReturn = true
    } catch (error) {
      reportUpdateFailure(error)
    } finally {
      inFlight = null
    }
  })()
  return inFlight
}

/**
 * Coming back to the app: a forced update that was waiting reloads now, before
 * anything new is on screen; otherwise it asks again, at most once per
 * interval. `now` is for tests.
 */
export function checkOnForeground(now: number = Date.now()): Promise<void> {
  activeSince = now
  if (reloadOnReturn && hotUpdater) {
    reloadOnReturn = false
    return hotUpdater.reload().catch(reportUpdateFailure)
  }
  if (now - lastCheckAt < FOREGROUND_CHECK_INTERVAL_MS) return Promise.resolve()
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

  const first = () => void checkForUpdate()
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(first, { timeout: FIRST_CHECK_LATEST_MS })
  } else {
    setTimeout(first, 0)
  }
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void checkOnForeground()
  })
}

/** For tests: forget the clock and the listener. */
export function resetUpdateChecksForTest(now: number = Date.now()): void {
  started = false
  lastCheckAt = 0
  inFlight = null
  reportedThisLaunch = false
  activeSince = now
  reloadOnReturn = false
}
