import { requireOptionalNativeModule } from 'expo'

export type TikTokStartOptions = {
  /** The App Store ID or Play package name. */
  appId: string
  /** The TikTok App ID from Events Manager. */
  tiktokAppId: string
  /** The App Secret from Events Manager (the SDK calls it its access token). */
  appSecret: string
  /** Debug mode: TikTok files the events as test events, and the SDK logs. */
  debug: boolean
}

/**
 * The native side of TikTok app events (README: TikTok app events). Null on
 * web, in tests, and in a binary built before this module landed: an
 * over-the-air update can ship this JavaScript onto an older build, which is
 * why every caller treats it as optional.
 */
export type TikTokAppEventsNativeModule = {
  /** Starts the SDK with automatic install and launch events. Resolves false if it did not. */
  start(options: TikTokStartOptions): Promise<boolean>
  /**
   * Attaches the RevenueCat app user ID to the SDK's events (the SDK sends it
   * SHA-256 hashed as `external_id`), so the trial conversions the
   * ad-conversions Worker sends match this device. False before `start()`.
   */
  identify(externalId: string): Promise<boolean>
  /**
   * Sends a standard event (`StartTrial`, `Subscribe`, `Purchase`) with its
   * properties, at once. False before `start()`.
   */
  trackEvent(
    name: string,
    properties: Record<string, unknown>,
    eventId: string | null,
  ): Promise<boolean>
}

export function getTikTokAppEventsModule(): TikTokAppEventsNativeModule | null {
  return requireOptionalNativeModule<TikTokAppEventsNativeModule>('TikTokAppEvents')
}
