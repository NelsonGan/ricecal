import assert from 'node:assert/strict'
import { test } from 'node:test'

import { fileUrl, serveFile } from './files.ts'

const SECRET = 'a'.repeat(64)
const ORIGIN = 'https://ota.example'

/** Just enough R2: objects by key, with their HTTP metadata. */
function bucket(objects) {
  const found = (key) => {
    const entry = objects[key]
    if (!entry) return null
    return {
      size: entry.body.length,
      httpEtag: `"${key.length}"`,
      writeHttpMetadata(headers) {
        for (const [name, value] of Object.entries(entry.metadata ?? {})) headers.set(name, value)
      },
      body: new Response(entry.body).body,
    }
  }
  return { get: async (key) => found(key), head: async (key) => found(key) }
}

const env = (objects = {}) => ({ BUCKET: bucket(objects), FILE_URL_SECRET: SECRET })

test('a URL it signed serves the object, cached for a year at the edge', async () => {
  const key = 'bundles/0199/index.ios.bundle'
  const url = await fileUrl(ORIGIN, SECRET, key)
  assert.match(
    url,
    /^https:\/\/ota\.example\/files\/[A-Za-z0-9_-]{43}\/bundles\/0199\/index\.ios\.bundle$/,
  )

  const response = await serveFile(
    new Request(url),
    env({ [key]: { body: 'hermes', metadata: { 'content-type': 'application/octet-stream' } } }),
  )
  assert.equal(response.status, 200)
  assert.equal(await response.text(), 'hermes')
  assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable')
  assert.equal(response.headers.get('content-length'), '6')
})

test('the stored Cache-Control never replaces the immutable one', async () => {
  const key = 'k'
  const response = await serveFile(
    new Request(await fileUrl(ORIGIN, SECRET, key)),
    env({ [key]: { body: 'x', metadata: { 'cache-control': 'max-age=60' } } }),
  )
  assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable')
})

test('a key with spaces and reserved characters round-trips', async () => {
  const key = 'assets/a b/ä+%.png'
  const response = await serveFile(
    new Request(await fileUrl(ORIGIN, SECRET, key)),
    env({ [key]: { body: 'png' } }),
  )
  assert.equal(response.status, 200)
  assert.equal(await response.text(), 'png')
})

test('a signature for another key, or none, is a 404 and is never cached', async () => {
  const objects = { 'native-builds/ios/1/app.ipa': { body: 'ipa' }, other: { body: 'o' } }
  const signedOther = await fileUrl(ORIGIN, SECRET, 'other')
  const forged = signedOther.replace('/other', '/native-builds/ios/1/app.ipa')
  for (const url of [
    forged,
    `${ORIGIN}/files/native-builds/ios/1/app.ipa`,
    `${ORIGIN}/files/${'A'.repeat(43)}/native-builds/ios/1/app.ipa`,
    `${ORIGIN}/files/`,
  ]) {
    const response = await serveFile(new Request(url), env(objects))
    assert.equal(response.status, 404, url)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
  }
})

test('a URL signed with another secret is refused', async () => {
  const url = await fileUrl(ORIGIN, 'b'.repeat(64), 'k')
  const response = await serveFile(new Request(url), env({ k: { body: 'x' } }))
  assert.equal(response.status, 404)
})

test('a signed URL for a missing object is a 404', async () => {
  const response = await serveFile(new Request(await fileUrl(ORIGIN, SECRET, 'gone')), env())
  assert.equal(response.status, 404)
})

test('only GET and HEAD', async () => {
  const url = await fileUrl(ORIGIN, SECRET, 'k')
  const response = await serveFile(
    new Request(url, { method: 'PUT', body: 'x' }),
    env({ k: { body: 'x' } }),
  )
  assert.equal(response.status, 405)
  const head = await serveFile(new Request(url, { method: 'HEAD' }), env({ k: { body: 'xyz' } }))
  assert.equal(head.status, 200)
  assert.equal(head.headers.get('content-length'), '3')
})

test('without the secret every download is a 503, never an unsigned file', async () => {
  const url = await fileUrl(ORIGIN, SECRET, 'k')
  const response = await serveFile(new Request(url), { BUCKET: bucket({ k: { body: 'x' } }) })
  assert.equal(response.status, 503)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
})
