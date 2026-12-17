/**
 * RiceCal's over-the-air update server (README: Over-the-air updates).
 *
 * HotUpdater's own server (`@hot-updater/server`) on D1 and R2, as
 * `hot-updater init` would deploy it, with one change: the download URLs it
 * gives phones point at this Worker's `/files/` route (files.ts), which the
 * edge caches, instead of at R2's uncached S3 endpoint.
 *
 * Only `handlers.client` is mounted: the update check, artifact resolution,
 * Insights reports and Remote Config, each behind the client API key
 * (`apiKeys()`). The admin handler, which the Console and Insights queries
 * use, is not reachable here at all. The CLI and a local `hot-updater
 * console` reach D1 and R2 directly with their own credentials.
 *
 * The plugins are the managed Worker's, in its order, so this server and the
 * CLI (`apps/mobile/hot-updater.config.ts`, which must list the same) agree on
 * the schema the migrations in `apps/cloudflare/d1/ota` create.
 */

import { d1Database, r2Storage } from '@hot-updater/cloudflare/worker'
import { createHotUpdater } from '@hot-updater/server'
import { apiKeys, insights, remoteConfig } from '@hot-updater/server/plugins'

import { FILES_PREFIX, fileUrl, serveFile } from './files.ts'

export type Env = {
  DB: D1Database
  BUCKET: R2Bucket
  BUCKET_NAME: string
  /** Where `/files/` URLs point: this Worker's public origin. */
  FILES_ORIGIN: string
  /** Signs `/files/` URLs. A Worker secret, never in this repo. */
  FILE_URL_SECRET?: string
}

function createServer(env: Env) {
  const storage = r2Storage({ bucket: env.BUCKET, bucketName: env.BUCKET_NAME })
  return createHotUpdater({
    database: d1Database(env.DB),
    plugins: [insights(), apiKeys(), remoteConfig()],
    storage: {
      ...storage,
      async getDownloadUrl({ storageUri }: { storageUri: string }) {
        const secret = env.FILE_URL_SECRET
        if (!secret) throw new Error('FILE_URL_SECRET is not set')
        const url = new URL(storageUri)
        if (url.protocol !== 'r2:' || url.hostname !== env.BUCKET_NAME) {
          throw new Error(`Not an object in ${env.BUCKET_NAME}: ${storageUri}`)
        }
        const key = decodeURIComponent(url.pathname.slice(1))
        return { url: await fileUrl(env.FILES_ORIGIN, secret, key) }
      },
    },
  })
}

type Server = ReturnType<typeof createServer>

/**
 * One server per isolate. It holds the 5-second catalog memo that, with the
 * edge cache, keeps an update check from reading D1 on most requests.
 */
let server: Server | undefined

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (pathname.startsWith(FILES_PREFIX)) return serveFile(request, env)
    server ??= createServer(env)
    return server.handlers.client(request)
  },
} satisfies ExportedHandler<Env>
