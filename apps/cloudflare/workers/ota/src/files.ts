/**
 * Where a phone downloads an update's files from.
 *
 * HotUpdater's own Cloudflare Worker hands out presigned URLs on R2's S3
 * endpoint (`<account>.r2.cloudflarestorage.com`). That endpoint answers from
 * the bucket's region and nothing caches it, so a phone in London fetched a
 * bundle from Singapore on every update. Here the update server hands out URLs
 * on this Worker instead, and Workers Cache (`cache` in wrangler.jsonc) keeps
 * every file at the edge after the first request for it, in two tiers, so a
 * file is read from R2 about once in its life.
 *
 * A URL is `/files/<sig>/<key>`, where `sig` is an HMAC of the key under
 * `FILE_URL_SECRET`. Only the update server can make one, and it makes them
 * only for files it is serving to a phone, so the native builds that share
 * the bucket (`native-builds/...`, the store binaries `hot-updater native-build
 * import` registers) and anything else in it cannot be fetched by guessing a
 * key. The signature has no expiry on purpose: an expiring one changes the
 * URL, and the URL is the cache key, so every file would be fetched again
 * from R2 when it rolled over. What a signed URL reaches is an OTA file every
 * phone on that release already downloads.
 *
 * Every object an update is made of is written once under a key derived from
 * its content and never rewritten (README: Over-the-air updates, "Caching"),
 * which is what makes `immutable` true.
 */

export const FILES_PREFIX = '/files/'

/** A year, the most any cache honours. */
const IMMUTABLE = 'public, max-age=31536000, immutable'
const NOT_FOUND = 'private, no-store'

const encoder = new TextEncoder()
const keys = new Map<string, Promise<CryptoKey>>()

function hmacKey(secret: string): Promise<CryptoKey> {
  let key = keys.get(secret)
  if (!key) {
    key = crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign', 'verify'],
    )
    keys.set(secret, key)
  }
  return key
}

function base64url(bytes: ArrayBuffer): string {
  let text = ''
  for (const byte of new Uint8Array(bytes)) text += String.fromCharCode(byte)
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]{43}$/.test(text)) return null
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** The key's path segments, each percent-encoded, so `/` stays a separator. */
function encodeKey(key: string): string {
  return key.split('/').map(encodeURIComponent).join('/')
}

/** The download URL of one object in the bucket. */
export async function fileUrl(origin: string, secret: string, key: string): Promise<string> {
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(key))
  return `${origin}${FILES_PREFIX}${base64url(signature)}/${encodeKey(key)}`
}

type FileEnv = { BUCKET: R2Bucket; FILE_URL_SECRET?: string }

function notFound(): Response {
  return Response.json(
    { error: 'Not found' },
    { status: 404, headers: { 'cache-control': NOT_FOUND } },
  )
}

/**
 * Serves `/files/<sig>/<key>`. A wrong or missing signature is a 404, the
 * same as a missing object, so the route says nothing about what the bucket
 * holds. Range is ignored and the whole file is sent, which HTTP allows: the
 * SDK downloads whole files, and a cached 200 is what the edge can reuse.
 */
export async function serveFile(request: Request, env: FileEnv): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, {
      status: 405,
      headers: { allow: 'GET, HEAD', 'cache-control': NOT_FOUND },
    })
  }
  const secret = env.FILE_URL_SECRET
  if (!secret) {
    return Response.json(
      { error: 'Downloads are not configured' },
      { status: 503, headers: { 'cache-control': NOT_FOUND } },
    )
  }

  const rest = new URL(request.url).pathname.slice(FILES_PREFIX.length)
  const slash = rest.indexOf('/')
  if (slash <= 0) return notFound()
  const signature = fromBase64url(rest.slice(0, slash))
  let key: string
  try {
    key = rest
      .slice(slash + 1)
      .split('/')
      .map(decodeURIComponent)
      .join('/')
  } catch {
    return notFound()
  }
  if (!signature || !key) return notFound()

  // `verify` compares in constant time, so a timing difference cannot walk a
  // forged signature towards a real one.
  const valid = await crypto.subtle.verify(
    'HMAC',
    await hmacKey(secret),
    signature,
    encoder.encode(key),
  )
  if (!valid) return notFound()

  const object = request.method === 'HEAD' ? await env.BUCKET.head(key) : await env.BUCKET.get(key)
  if (!object) return notFound()

  const headers = new Headers()
  object.writeHttpMetadata(headers)
  headers.set('cache-control', IMMUTABLE)
  headers.set('etag', object.httpEtag)
  headers.set('content-length', String(object.size))
  if (!headers.has('content-type')) headers.set('content-type', 'application/octet-stream')
  const body = 'body' in object ? (object as R2ObjectBody).body : null
  return new Response(body, { status: 200, headers })
}
