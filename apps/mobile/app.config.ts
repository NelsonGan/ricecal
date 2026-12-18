import type { ConfigContext, ExpoConfig } from 'expo/config'

// The plugin owns the three derived names; see `withEasExtension` below for why
// this file needs them rather than working them out again.
const { WIDGET_TARGET, appGroupFor, widgetBundleId } = require('./plugins/withWidgets') as {
  WIDGET_TARGET: string
  appGroupFor: (bundleId: string) => string
  widgetBundleId: (bundleId: string) => string
}
const { WATCH_TARGET, watchBundleId } = require('./plugins/withWatch') as {
  WATCH_TARGET: string
  watchBundleId: (bundleId: string) => string
}

const { SHARE_TARGET, shareBundleId } = require('./plugins/withShareExtension') as {
  SHARE_TARGET: string
  shareBundleId: (bundleId: string) => string
}

const appJson = require('./app.json') as { expo: ExpoConfig }
const baseConfig = appJson.expo

/**
 * `pnpm ios` sets APP_VARIANT=simulator. The two variants are exclusive: a local
 * simulator build is unsigned and collides with nothing, so it keeps the release
 * identifiers and drops an entitlement.
 *
 * It exists for one reason, `com.apple.developer.applesignin`. Expo CLI forces
 * development code signing for a simulator build carrying that entitlement, and
 * this machine has no signing identity, so `expo run:ios` refuses before it
 * compiles with a message about physical devices.
 *
 * Dropping Apple Sign-In locally removes the entitlement and the build proceeds
 * unsigned. The cost is that "Continue with Apple" fails at `signInAsync` in a
 * `pnpm ios` build; email and Google are untouched, and EAS builds carry the
 * entitlement as before.
 *
 * Installing a development certificate makes this variant unnecessary, and also
 * fixes the SecureStore keychain failures noted in src/lib/supabase.ts.
 */
const IS_SIMULATOR_VARIANT = process.env.APP_VARIANT === 'simulator'

function applySimulatorVariant(cfg: ExpoConfig): ExpoConfig {
  const ios = { ...cfg.ios }
  ios.usesAppleSignIn = false

  // Dropping the plugin from the list is necessary but NOT sufficient — Expo
  // autolinking re-applies expo-apple-authentication's own app.plugin.js at
  // prebuild time, so ./plugins/withoutAppleSignIn deletes the entitlement the
  // autolinked plugin puts back. Appended last so its mod runs after that one.
  const plugins = (cfg.plugins ?? []).filter((plugin) => {
    const name = Array.isArray(plugin) ? plugin[0] : plugin
    return typeof name !== 'string' || name !== 'expo-apple-authentication'
  })

  return { ...cfg, ios, plugins: [...plugins, './plugins/withoutAppleSignIn'] }
}

/**
 * Tells EAS that the widget and share extensions and the watch app exist. EAS resolves credentials from the
 * app config before it builds anything, and the Xcode project does not exist yet
 * under Continuous Native Generation, so without this block the server prebuilds
 * a second target it has no profile for and signing fails.
 *
 * The names come from the plugin rather than being written out again, because
 * they are derived from the bundle id and a hand-copied one becomes a credential
 * for a target that no longer exists the first time the app is renamed.
 */
function withEasExtension(cfg: ExpoConfig): ExpoConfig {
  const bundleId = cfg.ios?.bundleIdentifier
  if (!bundleId) return cfg

  return {
    ...cfg,
    extra: {
      ...cfg.extra,
      eas: {
        ...cfg.extra?.eas,
        build: {
          ...cfg.extra?.eas?.build,
          experimental: {
            ...cfg.extra?.eas?.build?.experimental,
            ios: {
              ...cfg.extra?.eas?.build?.experimental?.ios,
              appExtensions: [
                {
                  targetName: WIDGET_TARGET,
                  bundleIdentifier: widgetBundleId(bundleId),
                  entitlements: {
                    'com.apple.security.application-groups': [appGroupFor(bundleId)],
                  },
                },
                // The Apple Watch app, a target of its own with its own
                // profile, which records workouts into HealthKit.
                {
                  targetName: WATCH_TARGET,
                  bundleIdentifier: watchBundleId(bundleId),
                  entitlements: {
                    'com.apple.developer.healthkit': true,
                    'com.apple.developer.healthkit.access': [],
                  },
                },
                // "Share to RiceCal", which opens the app on a shared post's
                // link. No entitlements: it hands the link over by URL.
                {
                  targetName: SHARE_TARGET,
                  bundleIdentifier: shareBundleId(bundleId),
                },
              ],
            },
          },
        },
      },
    },
  }
}

/**
 * PostHog reads minified Hermes frames and unsymbolicated native crashes unless
 * the build uploads its source map and debug symbols. The upload needs a
 * personal API key, which exists only in the EAS `production` environment, so
 * the plugin that adds the upload steps is applied only when that key is there:
 * local, simulator, internal and development builds keep building exactly as
 * before. `eas-build-post-install` in package.json installs the CLI it calls
 * under the same condition.
 */
function withPostHogSymbolUpload(cfg: ExpoConfig): ExpoConfig {
  if (!process.env.POSTHOG_CLI_API_KEY?.trim()) return cfg
  return {
    ...cfg,
    plugins: [
      ...(cfg.plugins ?? []),
      ['posthog-react-native/expo', { uploadNativeSymbols: true, skipOnConflict: true }],
    ],
  }
}

/**
 * Google Maps draws the maps on Android (react-native-maps; iOS uses Apple
 * Maps, which needs no key). README: Meal locations. The key is restricted to
 * the Maps SDK for Android and comes from the environment (the EAS env var for
 * store builds, `apps/mobile/.env.local` locally), so this public repository
 * never holds it.
 *
 * The Maps SDK crashes on a missing key but only logs an authorization failure
 * on a wrong one, so a build without it gets a placeholder: a blank Android
 * map with everything else working. A production Android build refuses to
 * start without the real one, since a blank map in a store build is a bug
 * nobody would see until a user did.
 */
const MISSING_GOOGLE_MAPS_KEY = 'missing-google-maps-android-key'

function withGoogleMapsKey(cfg: ExpoConfig): ExpoConfig {
  const apiKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY?.trim()
  if (
    !apiKey &&
    process.env.EAS_BUILD_PROFILE === 'production' &&
    process.env.EAS_BUILD_PLATFORM === 'android'
  ) {
    throw new Error('GOOGLE_MAPS_ANDROID_API_KEY is not set for this production Android build.')
  }
  return {
    ...cfg,
    plugins: [
      ...(cfg.plugins ?? []),
      ['react-native-maps', { androidGoogleMapsApiKey: apiKey || MISSING_GOOGLE_MAPS_KEY }],
    ],
  }
}

/**
 * Over-the-air updates (README: Over-the-air updates). Every build embeds the
 * channel it takes updates from, `production` as app.json says. A local
 * release build made to try an update sets `HOT_UPDATER_CHANNEL` to a channel
 * no store build uses (`ota-test`), so nothing deployed to try it can reach a
 * customer and nothing customers get reaches it.
 *
 * A production EAS build refuses a test channel, a missing client key and an
 * update server other than ota.ricecal.app. The last two matter as much as the
 * first: a store build that cannot ask our server for updates could only ever
 * be fixed by another store release.
 */
const HOT_UPDATER_PLUGIN = '@hot-updater/expo'

function withUpdateChannel(cfg: ExpoConfig): ExpoConfig {
  const channel = process.env.HOT_UPDATER_CHANNEL?.trim()
  if (process.env.EAS_BUILD_PROFILE === 'production') {
    if (channel && channel !== 'production') {
      throw new Error(`HOT_UPDATER_CHANNEL=${channel} is set for a production build.`)
    }
    if (!/^[A-Za-z0-9_-]{16,}$/.test(process.env.EXPO_PUBLIC_HOT_UPDATER_API_KEY ?? '')) {
      throw new Error('EXPO_PUBLIC_HOT_UPDATER_API_KEY is not set for this production build.')
    }
    // A store build that asks another server for updates could never be
    // corrected over the air. The override exists for a local `wrangler dev`.
    if (process.env.EXPO_PUBLIC_HOT_UPDATER_URL?.trim()) {
      throw new Error('EXPO_PUBLIC_HOT_UPDATER_URL is set for a production build.')
    }
  }
  if (!channel) return cfg
  return {
    ...cfg,
    plugins: (cfg.plugins ?? []).map((plugin) =>
      Array.isArray(plugin) && plugin[0] === HOT_UPDATER_PLUGIN
        ? [HOT_UPDATER_PLUGIN, { ...plugin[1], channel }]
        : plugin,
    ),
  }
}

/**
 * The store version (CFBundleShortVersionString, versionName). Not in app.json
 * on purpose: app.json is a fingerprint input (hot-updater.config.ts), so a
 * weekly version bump there would leave every version before it without
 * updates, though a version number changes nothing JavaScript can call.
 * version.json, which the fingerprint does not read, holds the lowest version
 * the next store build may have; the store build passes APP_VERSION, the higher
 * of that and the last store version with its patch raised
 * (.github/scripts/store-version.sh; README: Over-the-air updates). Raise
 * version.json in a pull request for a minor or major release. Money2Time
 * does the same.
 */
function appVersion(): string {
  const version =
    process.env.APP_VERSION?.trim() || (require('./version.json') as { version: string }).version
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`The app version must be MAJOR.MINOR.PATCH (got "${version}").`)
  }
  return version
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const merged: ExpoConfig = {
    ...baseConfig,
    ...config,
    version: appVersion(),
    extra: {
      ...baseConfig.extra,
      ...config.extra,
      // Stamped on every PostHog event as `app_variant`, so a development or
      // simulator build that is told to send (`EXPO_PUBLIC_POSTHOG_DEV=1`) is
      // filtered out of production reports by the project's test-account filter.
      appVariant: process.env.APP_VARIANT || 'production',
    },
  }

  const mapped = withUpdateChannel(withGoogleMapsKey(merged))
  if (IS_SIMULATOR_VARIANT)
    return withPostHogSymbolUpload(withEasExtension(applySimulatorVariant(mapped)))
  return withPostHogSymbolUpload(withEasExtension(mapped))
}
