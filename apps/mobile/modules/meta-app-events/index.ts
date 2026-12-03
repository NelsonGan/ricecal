import { requireOptionalNativeModule } from 'expo'

/**
 * The native side of Meta app events (README: Meta app events). Null on web, in
 * tests, and in a binary built before this module landed: an over-the-air
 * update can ship this JavaScript onto an older build, which is why every
 * caller treats it as optional.
 */
export type MetaAppEventsNativeModule = {
  /** Starts the SDK with its automatic install and launch events. False without config. */
  start(debug: boolean): Promise<boolean>
  /** Keeps the SDK from starting or sending on its own on later launches. */
  disable(): Promise<void>
  /** Meta's anonymous install ID (RevenueCat's `$fbAnonId`), or null before `start()`. */
  getAnonymousId?(): Promise<string | null>
  /**
   * Android only: the SIM's and mobile network's countries (uppercase ISO), for
   * the consent-region check. Synchronous. Missing on iOS and in older builds.
   */
  getCountryHints?(): string[]
}

export function getMetaAppEventsModule(): MetaAppEventsNativeModule | null {
  return requireOptionalNativeModule<MetaAppEventsNativeModule>('MetaAppEvents')
}
