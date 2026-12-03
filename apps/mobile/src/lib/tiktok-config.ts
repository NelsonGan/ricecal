import { env, isConfigured } from './env'

/**
 * TikTok app events configuration (README: TikTok app events). No native
 * import, so tests and the service can read it; Money2Time keeps the same in
 * `constants/tiktok.ts`.
 *
 * Each store app is its own app data source in TikTok Events Manager (ad
 * account 7715057548025675828, shared with Money2Time), with its own TikTok App
 * ID and App Secret. The IDs are public and checked in, like Meta's app ID; the
 * ad-conversions Worker has the same ones in its `wrangler.jsonc`.
 */
export const TIKTOK_APPS = {
  ios: { appId: '6795558595', tiktokAppId: '7715056534060859393' },
  android: { appId: 'com.nelsongan.ricecal', tiktokAppId: '7715056634166247476' },
} as const

export type TikTokAppConfig = {
  /** The App Store ID or Play package name. */
  appId: string
  /** The TikTok App ID from Events Manager. */
  tiktokAppId: string
  /** The App Secret from Events Manager (the SDK calls it its access token). */
  appSecret: string
}

function secret(raw: string | undefined): string | null {
  const trimmed = raw?.trim()
  return trimmed && isConfigured(trimmed) ? trimmed : null
}

/**
 * This platform's configuration, or null when its App Secret is not in the
 * build. The secrets are EAS environment variables for store builds and
 * `.env.local` locally. Like every `EXPO_PUBLIC_` value they are inlined into
 * the bundle, since the SDK signs its requests with them on the device; they
 * stay out of the repository all the same.
 */
export function getTikTokAppConfig(platform: string): TikTokAppConfig | null {
  if (platform === 'ios') {
    const appSecret = secret(env.EXPO_PUBLIC_TIKTOK_IOS_APP_SECRET)
    return appSecret ? { ...TIKTOK_APPS.ios, appSecret } : null
  }
  if (platform === 'android') {
    const appSecret = secret(env.EXPO_PUBLIC_TIKTOK_ANDROID_APP_SECRET)
    return appSecret ? { ...TIKTOK_APPS.android, appSecret } : null
  }
  return null
}

