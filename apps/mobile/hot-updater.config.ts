/**
 * HotUpdater's CLI (README: Over-the-air updates): `hot-updater deploy`,
 * `bundle`, `native-build import|find|mark`, `fingerprint`, `doctor`.
 *
 * The CLI reaches the OTA server's D1 database and R2 bucket directly, with
 * the account-owned token "ricecal-ota-cli" (D1 Write, and object read/write
 * on `ricecal-ota` only). Its R2 key pair is derived from that token. All of
 * them, the account id and the bundle signing key come from the environment:
 * `.env.hotupdater` beside this file locally (gitignored; copy it from the
 * main checkout's `.secrets/ricecal-ota.env`), GitHub secrets in CI. None of
 * them is ever in this repo, which is public.
 *
 * Expo's prebuild evaluates this file too (the `@hot-updater/expo` config
 * plugin reads `updateStrategy`) on machines that hold none of those, which
 * is why every credential is read lazily through `secret()` or an
 * environment variable, never at load.
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { d1Database, r2Storage } from '@hot-updater/cloudflare'
import { expo } from '@hot-updater/expo'
import { defineConfig, secret } from 'hot-updater'
import { apiKeys, insights, remoteConfig } from 'hot-updater/plugins'

if (existsSync('.env.hotupdater')) process.loadEnvFile('.env.hotupdater')

/**
 * The account id is a plain string in both adapters' types, not a lazy
 * secret, so an unset one is an empty string here. Anything that then talks
 * to Cloudflare fails with Cloudflare's not-found, while prebuild, which never
 * does, is unaffected.
 */
const accountId = process.env.HOT_UPDATER_CLOUDFLARE_ACCOUNT_ID ?? ''

/**
 * PostHog reads an OTA bundle's crash stacks only with its source map, and
 * HotUpdater's source map plugins cover Sentry, Datadog and BugSnag. This does
 * for PostHog what `posthog-react-native`'s Xcode and Gradle steps do for a
 * store build (README: Error tracking): after each platform's bundle is built
 * and before anything is uploaded, it copies the debug id Metro's PostHog
 * serializer put in the packager map onto the Hermes map, then uploads that,
 * under the same release coordinates the store build uses.
 *
 * It runs where PostHog's credentials are: `POSTHOG_CLI_API_KEY` in the
 * environment, or in `.env.local` beside this file, which is where the CI
 * deploy puts them (it pulls the EAS `production` environment there; the CLI
 * is pointed at the file, because nothing loads it into this process). CI also
 * sets `OTA_SOURCE_MAPS=required`, and then credentials that are nowhere fail
 * the deploy, as does a failed upload, as both fail a store build: an update
 * whose crashes nobody can read is not one to ship. A local test deploy has
 * neither and uploads nothing. The maps never reach R2; the build adapter
 * keeps them local.
 */
type BuildAdapterFactory = ReturnType<typeof expo>

const DOTENV = '.env.local'
const hasPostHogKey = (dotenv: string) =>
  Boolean(process.env.POSTHOG_CLI_API_KEY?.trim()) ||
  (existsSync(dotenv) && /^POSTHOG_CLI_API_KEY=\S/m.test(readFileSync(dotenv, 'utf8')))

export function withPostHogSourceMaps(factory: BuildAdapterFactory): BuildAdapterFactory {
  return (context) => {
    const adapter = factory(context)
    return {
      ...adapter,
      async build(options) {
        const result = await adapter.build(options)
        const dotenv = join(context.cwd, DOTENV)
        if (!hasPostHogKey(dotenv)) {
          if (process.env.OTA_SOURCE_MAPS === 'required') {
            throw new Error(
              `OTA_SOURCE_MAPS=required, but POSTHOG_CLI_API_KEY is neither in the environment nor in ${DOTENV}.`,
            )
          }
          return result
        }
        const app = JSON.parse(readFileSync(join(context.cwd, 'app.json'), 'utf8')).expo
        // The store version the update goes out under, as the deploy job
        // passes it (the newest store build's); version.json's otherwise.
        const version =
          process.env.APP_VERSION?.trim() ||
          JSON.parse(readFileSync(join(context.cwd, 'version.json'), 'utf8')).version
        const bundle = join(result.buildPath, `index.${options.platform}.bundle`)
        const release = [
          '--release-name',
          options.platform === 'ios' ? app.ios.bundleIdentifier : app.android.package,
          '--release-version',
          version,
        ]
        const run = (args: string[]) =>
          execFileSync('posthog-cli', args, {
            stdio: 'inherit',
            // Read only when the key is not already in the environment.
            env: { ...process.env, POSTHOG_CLI_DOTENV_FILE: dotenv },
          })
        // The build directory also contains Metro's map. Hermes upload
        // rejects it because only the composed map has function offsets.
        const maps = mkdtempSync(join(tmpdir(), 'ota-maps-'))
        try {
          const composed = join(maps, `index.${options.platform}.bundle.map`)
          copyFileSync(`${bundle}.hbc.map`, composed)
          run([
            'hermes',
            'clone',
            '--minified-map-path',
            `${bundle}.map`,
            '--composed-map-path',
            composed,
            ...release,
          ])
          run(['hermes', 'upload', '--directory', maps, ...release])
        } finally {
          rmSync(maps, { recursive: true, force: true })
        }
        return result
      },
    }
  }
}

// Hot Updater checks every content-addressed file before uploading it. One
// paginated R2 listing per deploy replaces thousands of HEAD requests on a
// warm bucket. Never persist the index across runs or use it during pruning.
type Storage = ReturnType<typeof r2Storage>
export function withAssetIndex(storage: Storage): Storage {
  let index: Promise<Set<string> | null> | undefined
  return {
    ...storage,
    async exists(input) {
      if (input.storageUri.includes('/assets/sha256/')) {
        index ??= storage
          .listObjects('assets/sha256')
          .then((objects) => new Set(objects.map((object) => object.storageUri)))
          .catch(() => {
            console.warn('R2 asset listing failed. Checking each object directly.')
            return null
          })
        if ((await index)?.has(input.storageUri)) return { exists: true }
      }
      // This also sees assets uploaded by the first platform after the list.
      return storage.exists(input)
    },
  }
}

const storage = r2Storage({
  bucketName: 'ricecal-ota',
  accountId,
  credentials: {
    accessKeyId: secret('HOT_UPDATER_CLOUDFLARE_R2_ACCESS_KEY_ID'),
    secretAccessKey: secret('HOT_UPDATER_CLOUDFLARE_R2_SECRET_ACCESS_KEY'),
  },
})

export default defineConfig({
  // The OTA bundle is `expo export:embed` through the app's own Metro config,
  // so PostHog's serializer gives it debug ids as the store build's has.
  build: withPostHogSourceMaps(
    expo({ sourcemap: true, resetCache: !process.env.EXPO_METRO_CACHE_OUTPUT_DIR }),
  ),

  storage: process.env.OTA_ASSET_INDEX === '1' ? withAssetIndex(storage) : storage,
  database: d1Database({
    databaseId: 'e5a945a6-3032-4e79-84ee-864f887d8dd2',
    accountId,
    cloudflareApiToken: secret('HOT_UPDATER_CLOUDFLARE_API_TOKEN'),
  }),
  // The OTA Worker's plugins, in its order (apps/cloudflare/workers/ota).
  plugins: [insights(), apiKeys(), remoteConfig()],

  // A bundle reaches only store builds whose native interface hashes the
  // same (README: Over-the-air updates, "What needs a store build").
  updateStrategy: 'fingerprint',
  fingerprint: {
    /**
     * HotUpdater's fingerprint covers what JavaScript can call: React
     * Native, every linked native package by version, patches, and the
     * native files of `modules/`. It deliberately leaves out config plugins
     * and native resources. These are what this app builds its binary from
     * beyond that: the app config and its plugins, the widget, watch and
     * share targets, the Firebase files and the icons and splash. A change to
     * any of them has to reach people as a store build, so it changes the
     * fingerprint, which is what sends a merge to the store instead of OTA.
     * The version is not: it lives in version.json, outside the fingerprint,
     * so the weekly store build's version bump keeps updates reaching the
     * versions before it (README: Over-the-air updates).
     */
    extraSources: [
      'app.json',
      'app.config.ts',
      'eas.json',
      'plugins/**',
      'widgets/**',
      'watch/**',
      'share/**',
      'GoogleService-Info.plist',
      'google-services.json',
      'firebase.json',
      'assets/icon*.png',
      'assets/android-icon-*.png',
      'assets/splash-banner*.png',
      'assets/studio/splash*.png',
    ],
    // Raise when JavaScript starts to depend on a native change none of the
    // above can see.
    nativeVersion: 1,
  },

  // Bundles are RSA-signed, and every store build embeds the public key
  // (`keys/public-key.pem`, through the config plugin in app.json), so a phone
  // installs nothing the key did not sign, whatever R2 or the Worker serves.
  // HOT_UPDATER_BUNDLE_SIGNING_KEY in the environment.
  signing: secret('bundle-signing-key'),

  console: { gitUrl: 'https://github.com/NelsonGan/ricecal' },
})
