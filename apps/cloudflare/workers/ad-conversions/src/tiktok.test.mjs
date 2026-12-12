import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ENV, webhook } from './fixtures.mjs'
import { parseWebhook } from './revenuecat.ts'
import {
  accessTokenFor,
  buildTikTokEvents,
  isRetryable,
  sendTikTokEvents,
  sha256Hex,
} from './tiktok.ts'

const plan = (overrides, attributes, env = ENV) =>
  buildTikTokEvents(parseWebhook(webhook(overrides, attributes)), env)

test('a trial converting to paid becomes Subscribe and Purchase, with what was paid', async () => {
  const result = await plan()
  assert.equal(result.kind, 'send')
  assert.equal(result.platform, 'android')
  assert.equal(result.eventSourceId, '7715056634166247476')
  assert.equal(result.testEventCode, null)
  assert.deepEqual(
    result.events.map((e) => e.event),
    ['Subscribe', 'Purchase'],
  )
  const [subscribe] = result.events
  assert.equal(subscribe.event_id, 'evt-1')
  assert.equal(subscribe.event_time, 1_800_000_000)
  assert.deepEqual(subscribe.app, { app_id: 'com.nelsongan.ricecal', app_name: 'RiceCal' })
  assert.deepEqual(subscribe.properties, {
    currency: 'MYR',
    value: 119.9,
    content_type: 'product',
    contents: [{ content_id: 'ricecal_pro_yearly', price: 119.9, quantity: 1 }],
    order_id: 'GPA.3300-0000-0000-00001',
  })
})

test('matches on the SHA-256 of the app user ID, as the SDK identified it', async () => {
  const result = await plan()
  assert.equal(
    result.events[0].user.external_id,
    await sha256Hex('0b9d6b1a-2f6c-4a8e-9c1d-1234567890ab'),
  )
  assert.match(result.events[0].user.external_id, /^[0-9a-f]{64}$/)
  assert.equal(result.events[0].user.idfv, undefined)
})

test('adds the IDFV, IP and ATT status on iOS', async () => {
  const result = await plan(
    { store: 'APP_STORE' },
    { tiktok_app_id: '7715056534060859393', $idfv: 'IDFV-1', $ip: '203.0.113.7' },
  )
  assert.equal(result.eventSourceId, '7715056534060859393')
  assert.deepEqual(result.events[0].app, { app_id: '6795558595', app_name: 'RiceCal' })
  assert.deepEqual(result.events[0].user, {
    external_id: await sha256Hex('0b9d6b1a-2f6c-4a8e-9c1d-1234567890ab'),
    ip: '203.0.113.7',
    idfv: 'IDFV-1',
    att_status: 'NOT_DETERMINED',
  })
})

test('sends nothing the app already reported, and nothing else', async () => {
  for (const overrides of [
    { type: 'INITIAL_PURCHASE', period_type: 'TRIAL', is_trial_conversion: false },
    { type: 'INITIAL_PURCHASE', period_type: 'NORMAL', is_trial_conversion: false },
    { type: 'NON_RENEWING_PURCHASE', is_trial_conversion: false },
    { type: 'RENEWAL', is_trial_conversion: false },
    { type: 'CANCELLATION' },
    { type: 'EXPIRATION' },
    { type: 'TEST' },
  ]) {
    assert.deepEqual(await plan(overrides), { kind: 'skip', reason: 'event_type' })
  }
})

test('skips customers TikTok never identified, consent regions and family sharing', async () => {
  assert.deepEqual(await plan({}, {}), { kind: 'skip', reason: 'no_tiktok_identity' })
  for (const country of ['DE', 'gb', 'CH']) {
    assert.deepEqual(await plan({ country_code: country }), {
      kind: 'skip',
      reason: 'consent_region',
    })
  }
  assert.deepEqual(await plan({ is_family_share: true }), { kind: 'skip', reason: 'family_share' })
})

test('skips other stores, a missing price and an unconfigured app', async () => {
  assert.deepEqual(await plan({ store: 'STRIPE' }), { kind: 'skip', reason: 'store' })
  assert.deepEqual(await plan({ price_in_purchased_currency: null, price: null }), {
    kind: 'skip',
    reason: 'no_charge',
  })
  assert.deepEqual(await plan({}, undefined, { ...ENV, TIKTOK_ANDROID_APP_ID: ' ' }), {
    kind: 'skip',
    reason: 'not_configured',
  })
})

test('falls back to the US dollar price when the purchased currency is missing', async () => {
  const result = await plan({ price_in_purchased_currency: null })
  assert.equal(result.events[0].properties.currency, 'USD')
  assert.equal(result.events[0].properties.value, 25.43)
})

test('sends sandbox purchases only as test events, and only with a test code', async () => {
  assert.deepEqual(await plan({ environment: 'SANDBOX' }), { kind: 'skip', reason: 'sandbox' })
  const result = await plan({ environment: 'SANDBOX' }, undefined, {
    ...ENV,
    TIKTOK_TEST_EVENT_CODE: 'TEST123',
  })
  assert.equal(result.testEventCode, 'TEST123')
  const production = await plan({}, undefined, { ...ENV, TIKTOK_TEST_EVENT_CODE: 'TEST123' })
  assert.equal(production.testEventCode, null)
})

test('prefers a per-platform access token', () => {
  assert.equal(accessTokenFor('ios', ENV), 'test-access-token')
  assert.equal(accessTokenFor('ios', { ...ENV, TIKTOK_IOS_ACCESS_TOKEN: 'ios-token' }), 'ios-token')
  assert.equal(accessTokenFor('android', { TIKTOK_ACCESS_TOKEN: ' ' }), null)
})

test("posts the Events API body and reads TikTok's code", async () => {
  const result = await plan({}, undefined, { ...ENV, TIKTOK_TEST_EVENT_CODE: '' })
  const calls = []
  const ok = await sendTikTokEvents(result, 'token', async (url, init) => {
    calls.push({ url, init })
    return new Response(JSON.stringify({ code: 0, message: 'OK' }), { status: 200 })
  })
  assert.deepEqual(ok, { ok: true })
  assert.equal(calls[0].url, 'https://business-api.tiktok.com/open_api/v1.3/event/track/')
  assert.equal(calls[0].init.headers['Access-Token'], 'token')
  const body = JSON.parse(calls[0].init.body)
  assert.equal(body.event_source, 'app')
  assert.equal(body.event_source_id, '7715056634166247476')
  assert.equal(body.test_event_code, undefined)
  assert.equal(body.data.length, 2)

  const refused = await sendTikTokEvents(
    result,
    'token',
    async () => new Response(JSON.stringify({ code: 40001, message: 'no permission' })),
  )
  assert.deepEqual(refused, { ok: false, status: 200, code: 40001, retryable: false })
  const offline = await sendTikTokEvents(result, 'token', async () => {
    throw new Error('offline')
  })
  assert.deepEqual(offline, { ok: false, status: 0, code: null, retryable: true })
})

test('retries only what may pass next time', () => {
  // No answer, server errors and an answer that was not TikTok's.
  assert.equal(isRetryable(0, null), true)
  assert.equal(isRetryable(503, null), true)
  assert.equal(isRetryable(429, null), true)
  assert.equal(isRetryable(200, null), true)
  // Partial success (one of Subscribe and Purchase failed): resent, and TikTok
  // drops the copy of the one that arrived by event_id.
  assert.equal(isRetryable(200, 20001), true)
  // Rate limits, service errors and maintenance.
  for (const code of [40016, 40100, 40132, 40133, 50000, 50002, 60001]) {
    assert.equal(isRetryable(200, code), true, String(code))
  }
  // Permanent: a bad token, no permission (the Events API allowlist), bad input.
  for (const code of [40001, 40002, 40105, 40118]) {
    assert.equal(isRetryable(200, code), false, String(code))
  }
  assert.equal(isRetryable(401, null), false)
  assert.equal(isRetryable(400, 40002), false)
})

test('reads an event with no app user, and skips it only once its type would be sent', async () => {
  const transfer = parseWebhook(
    webhook({ type: 'TRANSFER', app_user_id: undefined, transferred_to: ['u'] }),
  )
  assert.equal(transfer.appUserId, null)
  assert.deepEqual(await buildTikTokEvents(transfer, ENV), { kind: 'skip', reason: 'event_type' })
  assert.deepEqual(await plan({ app_user_id: undefined }), { kind: 'skip', reason: 'no_user' })
})
