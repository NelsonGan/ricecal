import { getMetaAppEventsModule } from '@modules/meta-app-events'
import Constants from 'expo-constants'
import { getCalendars, getLocales } from 'expo-localization'
import { Platform } from 'react-native'
import { env } from './env'

/**
 * When this launch may send ad measurement: Meta app events, TikTok app events,
 * and the trials and purchases RevenueCat and the ad-conversions Worker report
 * for them. One rule for every ad network (README: Meta app events, TikTok app
 * events). Nothing is sent:
 *
 * - in a development bundle, unless the network's own `EXPO_PUBLIC_…_DEV=1`
 *   (then with the SDK's debug logging on);
 * - in any release build that is not the store's (`preview`), which only
 *   testers install;
 * - on Google Play's pre-launch test devices (Firebase Test Lab), which are not
 *   installs from ads;
 * - when the device's region is in the EEA (with the EU's outermost regions and
 *   Åland), the UK and its Crown Dependencies and Gibraltar, or Switzerland,
 *   where ad measurement needs consent the app does not ask for.
 *
 * The ad-conversions Worker keeps a copy of the region list
 * (apps/cloudflare/workers/ad-conversions/src/consent-regions.ts);
 * `ad-measurement.test.ts` keeps the two equal.
 */

/**
 * EEA (EU, Iceland, Liechtenstein, Norway), the UK and Switzerland, plus the
 * places a device reports under their own region code while the GDPR or a
 * GDPR-equivalent law applies: the EU's outermost regions and Åland, and the
 * Crown Dependencies and Gibraltar.
 */
export const AD_CONSENT_REGIONS: ReadonlySet<string> = new Set([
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

export type AdMeasurementDecision =
  | { start: true; debug: boolean }
  | {
      start: false
      reason: 'platform' | 'development' | 'preview' | 'test_lab' | 'consent_region'
    }

export function decideAdMeasurement(input: {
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
}): AdMeasurementDecision {
  if (input.platform !== 'ios' && input.platform !== 'android') {
    return { start: false, reason: 'platform' }
  }
  if (input.isDevelopment && !input.devOverride) return { start: false, reason: 'development' }
  if (!input.isDevelopment && input.appVariant !== 'production') {
    return { start: false, reason: 'preview' }
  }
  if (input.runningInTestLab) return { start: false, reason: 'test_lab' }
  const consentRegion = input.regionCodes.some((code) =>
    AD_CONSENT_REGIONS.has((code ?? '').toUpperCase()),
  )
  if (consentRegion || isConsentTimeZone(input.timeZone)) {
    return { start: false, reason: 'consent_region' }
  }
  return { start: true, debug: input.isDevelopment }
}

/**
 * The build's variant as `posthog.ts`'s `appVariant` reads it, without
 * importing that file and the native PostHog client with it: a release build
 * with analytics off is an internal build made by hand (the `preview` value
 * outlived the EAS profile of that name).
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
 *
 * The SIM and network are read by the Meta module's `getCountryHints`, a plain
 * TelephonyManager call that loads no Meta SDK; TikTok ships in the same
 * binary, so it asks the same module rather than carrying a second copy.
 */
function deviceCountries(): (string | null | undefined)[] {
  const locale = getLocales()[0]?.regionCode
  if (Platform.OS !== 'android') return [locale]
  try {
    const hints = getMetaAppEventsModule()?.getCountryHints?.() ?? []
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

/**
 * This launch's decision for one ad network, `devOverride` being that
 * network's `EXPO_PUBLIC_…_DEV=1`. Throws only if the platform APIs do; callers
 * catch, and a launch whose decision threw sends nothing.
 */
export function decideAdMeasurementForLaunch(devOverride: boolean): AdMeasurementDecision {
  const isDevelopment = __DEV__
  return decideAdMeasurement({
    platform: Platform.OS,
    isDevelopment,
    devOverride,
    appVariant: isDevelopment ? 'development' : releaseVariant(),
    runningInTestLab: isRunningInTestLab(),
    regionCodes: deviceCountries(),
    timeZone: deviceTimeZone(),
  })
}
