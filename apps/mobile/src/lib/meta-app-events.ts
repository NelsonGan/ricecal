import { getMetaAppEventsModule, type MetaAppEventsNativeModule } from '@modules/meta-app-events'
import Constants from 'expo-constants'
import { getCalendars, getLocales } from 'expo-localization'
import { Platform } from 'react-native'
import { env } from './env'

/**
 * Meta app events: lets Meta Ads Manager count the installs and app launches
 * its ads bring in, so a campaign shows a real cost per install and an App
 * promotion campaign can optimise for installs. Design and privacy rules: the
 * README's "Meta app events".
 *
 * The SDK sends only its automatic install and app-launch events. It never gets
 * the account id, an advertising ID, a meal, a weight or anything a user types,
 * and the app never asks for App Tracking Transparency. Its anonymous install ID
 * goes to RevenueCat (`getMetaAttribution`), whose Meta Ads integration sends
 * Meta trials and purchases server side. It does not start:
 *
 * - in a development bundle, unless `EXPO_PUBLIC_META_APP_EVENTS_DEV=1` (then
 *   with the SDK's request logging on);
 * - in any release build that is not the store's (`preview`), which only
 *   testers install;
 * - on Google Play's pre-launch test devices (Firebase Test Lab), which are not
 *   installs from ads;
 * - when the device's region is in the EEA (with the EU's outermost regions and
 *   Åland), the UK and its Crown Dependencies and Gibraltar, or Switzerland,
 *   where ad measurement needs consent the app does not ask for.
 *
 * Neither SDK loads without `start()`. A launch that does not start calls
 * `disable()`, which on iOS turns off the automatic logging an earlier start
 * remembered.
 */

/**
 * EEA (EU, Iceland, Liechtenstein, Norway), the UK and Switzerland, plus the
 * places a device reports under their own region code while the GDPR or a
 * GDPR-equivalent law applies: the EU's outermost regions and Åland, and the
 * Crown Dependencies and Gibraltar.
 */
export const META_CONSENT_REGIONS: ReadonlySet<string> = new Set([
  'AT',
  'BE',
  'BG',
  'HR',
  'CY',
  'CZ',
  'DK',
  'EE',
  'FI',
  'FR',
  'DE',
  'GR',
  'HU',
  'IE',
  'IT',
  'LV',
  'LT',
  'LU',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SK',
  'SI',
  'ES',
  'SE',
  'IS',
  'LI',
  'NO',
  'GB',
  'CH',
  // EU outermost regions and Åland (CLDR's IC and EA: Canary Islands, Ceuta and Melilla).
  'AX',
  'GF',
  'GP',
  'MQ',
  'RE',
  'YT',
  'MF',
  'IC',
  'EA',
  // Crown Dependencies and Gibraltar.
  'GG',
  'JE',
  'IM',
  'GI',
])

/**
 * Time zones outside `Europe/` that belong to a consent region: the EU's
 * outermost regions, the Atlantic islands, Iceland, the Faroes and Svalbard.
 */
const CONSENT_TIME_ZONES: ReadonlySet<string> = new Set([
  'Africa/Ceuta',
  'America/Cayenne',
  'America/Guadeloupe',
  'America/Marigot',
  'America/Martinique',
  'Arctic/Longyearbyen',
  'Atlantic/Azores',
  'Atlantic/Canary',
  'Atlantic/Faroe',
  'Atlantic/Madeira',
  'Atlantic/Reykjavik',
  'Indian/Mayotte',
  'Indian/Reunion',
])

/**
 * Whether the device's time zone puts it in a consent region. Every `Europe/`
 * zone counts, which also skips Russia, Ukraine, Turkey and the western
 * Balkans: they are not campaign markets, and over-skipping is the safe side.
 */
export function isConsentTimeZone(timeZone: string | null | undefined): boolean {
  if (!timeZone) return false
  return timeZone.startsWith('Europe/') || CONSENT_TIME_ZONES.has(timeZone)
}

export type MetaAppEventsDecision =
  | { start: true; debug: boolean }
  | {
      start: false
      reason: 'platform' | 'development' | 'preview' | 'test_lab' | 'consent_region'
    }

export function decideMetaAppEvents(input: {
  platform: string
  isDevelopment: boolean
  devOverride: boolean
  /** `production` for a store build; anything else is internal. */
  appVariant: string
  runningInTestLab: boolean
  /** Every country the device reports: its region setting, SIM or network. */
  regionCodes: readonly (string | null | undefined)[]
  /** The device's IANA time zone, which follows where the phone is. */
  timeZone: string | null | undefined
}): MetaAppEventsDecision {
  if (input.platform !== 'ios' && input.platform !== 'android') {
    return { start: false, reason: 'platform' }
  }
  if (input.isDevelopment && !input.devOverride) return { start: false, reason: 'development' }
  if (!input.isDevelopment && input.appVariant !== 'production') {
    return { start: false, reason: 'preview' }
  }
  if (input.runningInTestLab) return { start: false, reason: 'test_lab' }
  const consentRegion = input.regionCodes.some((code) =>
    META_CONSENT_REGIONS.has((code ?? '').toUpperCase()),
  )
  if (consentRegion || isConsentTimeZone(input.timeZone)) {
    return { start: false, reason: 'consent_region' }
  }
  return { start: true, debug: input.isDevelopment }
}

/**
 * The build's variant as `posthog.ts`'s `appVariant` reads it, without
 * importing that file and the native PostHog client with it: a release build
 * with analytics off is the internal `preview` profile.
 */
function releaseVariant(): string {
  if (env.EXPO_PUBLIC_ANALYTICS_ENABLED === 'false') return 'preview'
  const variant = Constants.expoConfig?.extra?.appVariant
  return typeof variant === 'string' && variant ? variant : 'production'
}

/**
 * Whether this run is a Firebase Test Lab device, which is what Google Play's
 * pre-launch report runs every uploaded build on. Firebase reads the Android
 * `firebase.test.lab` system setting; iOS always answers false. A failure to
 * ask reads as a real device, so a broken check can never hide real installs.
 */
function isRunningInTestLab(): boolean {
  if (Platform.OS !== 'android') return false
  try {
    // Required lazily, so a bundle on a binary without the native module
    // cannot fail at module load.
    const firebase = require('@react-native-firebase/app') as {
      getUtils: () => { isRunningInTestLab?: boolean }
    }
    return firebase.getUtils().isRunningInTestLab === true
  } catch {
    return false
  }
}

/**
 * The countries the device reports. On iOS the region is its own setting
 * (Settings > General > Language & Region), so it is used as is. On Android
 * the locale's country is only the language's: "English (United Kingdom)" is
 * common in Malaysia and would wrongly read as the UK, while a German on
 * "English (United States)" would read as the US. So Android uses the SIM's
 * and the network's countries, and the locale only when it has neither.
 */
function deviceCountries(native: MetaAppEventsNativeModule): (string | null | undefined)[] {
  const locale = getLocales()[0]?.regionCode
  if (Platform.OS !== 'android') return [locale]
  try {
    const hints = native.getCountryHints?.() ?? []
    return hints.length > 0 ? hints : [locale]
  } catch {
    return [locale]
  }
}

function deviceTimeZone(): string | null {
  try {
    return getCalendars()[0]?.timeZone ?? null
  } catch {
    return null
  }
}

let started = false
/** Resolves true once the SDK started on this launch; null when it was not asked to. */
let startResult: Promise<boolean> | null = null
/** This launch did not start because the device region needs consent. */
let consentRegionLaunch = false

/** Called once at launch (`app/_layout.tsx`). Never throws; measurement is best effort. */
export function startMetaAppEvents(): void {
  if (started) return
  started = true
  try {
    const native = getMetaAppEventsModule()
    if (!native) return
    const isDevelopment = __DEV__
    const decision = decideMetaAppEvents({
      platform: Platform.OS,
      isDevelopment,
      devOverride: env.EXPO_PUBLIC_META_APP_EVENTS_DEV === '1',
      appVariant: isDevelopment ? 'development' : releaseVariant(),
      runningInTestLab: isRunningInTestLab(),
      regionCodes: deviceCountries(native),
      timeZone: deviceTimeZone(),
    })
    if (decision.start) {
      startResult = Promise.resolve(native.start(decision.debug)).then(
        (ok) => ok === true,
        () => false,
      )
    } else {
      consentRegionLaunch = decision.reason === 'consent_region'
      void Promise.resolve(native.disable()).catch(() => {})
    }
  } catch {
    // Nothing to undo: no start was asked for.
  }
}

/**
 * Bounds the whole lookup, so a stalled SDK never holds up the RevenueCat
 * attributes upload, which has five seconds for everything it sends.
 */
export const META_ID_TIMEOUT_MS = 1_500

function withTimeout<T>(promise: Promise<T>, fallback: T): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    promise,
    new Promise<T>((resolve) => {
      timeout = setTimeout(() => resolve(fallback), META_ID_TIMEOUT_MS)
    }),
  ]).finally(() => clearTimeout(timeout))
}

/**
 * What RevenueCat's `$fbAnonId` should be on this launch, for its Meta Ads
 * integration: `set` the ID where Meta app events started, `clear` it where the
 * region needs consent (someone who moved there must stop reaching Meta), or
 * null to leave it alone (development, preview, Play pre-launch, no native
 * module). Never throws.
 */
export type MetaAttribution = { kind: 'set'; id: string } | { kind: 'clear' } | null

export async function getMetaAttribution(): Promise<MetaAttribution> {
  if (consentRegionLaunch) return { kind: 'clear' }
  const id = await getMetaAnonymousId()
  return id ? { kind: 'set', id } : null
}

/**
 * Meta's anonymous install ID, or null when Meta app events did not start on
 * this launch, so RevenueCat never sends Meta a purchase the rules above would
 * keep from it. Never throws, and answers within `META_ID_TIMEOUT_MS`.
 */
export function getMetaAnonymousId(): Promise<string | null> {
  return withTimeout(readAnonymousId(), null)
}

async function readAnonymousId(): Promise<string | null> {
  if (!startResult || !(await startResult)) return null
  try {
    const native = getMetaAppEventsModule()
    if (typeof native?.getAnonymousId !== 'function') return null
    const id = await native.getAnonymousId()
    return typeof id === 'string' && id.length > 0 ? id : null
  } catch {
    return null
  }
}
