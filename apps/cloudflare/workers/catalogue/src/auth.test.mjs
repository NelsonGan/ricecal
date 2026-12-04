import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { verifyUser } from './auth.ts'

const url = 'https://project.supabase.test'
const kid = 'key-1'
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
  'sign',
  'verify',
])
const publicJwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid, alg: 'ES256' }

const realFetch = globalThis.fetch
after(() => {
  globalThis.fetch = realFetch
})
globalThis.fetch = async (input) => {
  assert.equal(String(input), `${url}/auth/v1/.well-known/jwks.json`)
  return Response.json({ keys: [publicJwk] })
}

const b64url = (data) => Buffer.from(data).toString('base64url')
const part = (value) => b64url(JSON.stringify(value))
const claims = (over = {}) => ({
  sub: 'user-1',
  aud: 'authenticated',
  iss: `${url}/auth/v1`,
  exp: Math.floor(Date.now() / 1000) + 600,
  ...over,
})

async function es256(payload, header = { alg: 'ES256', kid, typ: 'JWT' }) {
  const signing = `${part(header)}.${part(payload)}`
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    pair.privateKey,
    new TextEncoder().encode(signing),
  )
  return `${signing}.${b64url(new Uint8Array(signature))}`
}

test('a token Supabase signed for a signed-in user verifies', async () => {
  assert.deepEqual(await verifyUser(await es256(claims()), url), { id: 'user-1' })
})

// `alg` comes from the caller. Trusting it accepts the two classic forgeries.
test('alg none, with no signature, is refused', async () => {
  const token = `${part({ alg: 'none', kid })}.${part(claims())}.`
  assert.equal(await verifyUser(token, url), null)
})

test('HS256 signed with the public key as the secret is refused', async () => {
  const header = { alg: 'HS256', kid, typ: 'JWT' }
  const signing = `${part(header)}.${part(claims())}`
  const secret = new TextEncoder().encode(JSON.stringify(publicJwk))
  const key = await crypto.subtle.importKey(
    'raw',
    secret,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signing))
  assert.equal(await verifyUser(`${signing}.${b64url(new Uint8Array(mac))}`, url), null)
})

test('a valid signature over the wrong audience, issuer, expiry or subject is refused', async () => {
  for (const over of [
    { aud: 'anon' },
    { iss: 'https://elsewhere.supabase.test/auth/v1' },
    { exp: Math.floor(Date.now() / 1000) - 3600 },
    { sub: '' },
  ]) {
    assert.equal(await verifyUser(await es256(claims(over)), url), null, JSON.stringify(over))
  }
})

test('a tampered payload is refused', async () => {
  const [header, , signature] = (await es256(claims())).split('.')
  assert.equal(
    await verifyUser(`${header}.${part(claims({ sub: 'someone-else' }))}.${signature}`, url),
    null,
  )
})
