import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ENV, webhook } from './fixtures.mjs'
import { handleRequest } from './index.ts'

const post = (body, headers = { Authorization: ENV.REVENUECAT_WEBHOOK_AUTH }) =>
  new Request('https://ad-conversions.ricecal.app/revenuecat', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

const tiktok = (answer = { code: 0 }) => {
  const calls = []
  const fetcher = async (_url, init) => {
    calls.push(JSON.parse(init.body))
    return new Response(JSON.stringify(answer), { status: 200 })
  }
  return { calls, fetcher }
}

test('answers only POST /revenuecat', async () => {
  const other = await handleRequest(new Request('https://x/elsewhere'), ENV)
  assert.equal(other.status, 404)
  const get = await handleRequest(new Request('https://x/revenuecat'), ENV)
  assert.equal(get.status, 405)
})

test('refuses everything until the webhook secret is set, then checks it', async () => {
  const { fetcher, calls } = tiktok()
  const open = await handleRequest(
    post(webhook()),
    { ...ENV, REVENUECAT_WEBHOOK_AUTH: '' },
    fetcher,
  )
  assert.equal(open.status, 503)
  const wrong = await handleRequest(post(webhook(), { Authorization: 'Bearer nope' }), ENV, fetcher)
  assert.equal(wrong.status, 401)
  const missing = await handleRequest(post(webhook(), {}), ENV, fetcher)
  assert.equal(missing.status, 401)
  assert.equal(calls.length, 0)
})

test('relays a trial conversion and answers 200', async () => {
  const { fetcher, calls } = tiktok()
  const response = await handleRequest(post(webhook()), ENV, fetcher)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { ok: true, sent: 2 })
  assert.deepEqual(
    calls[0].data.map((e) => e.event),
    ['Subscribe', 'Purchase'],
  )
})

test('answers 200 to what it skips, so RevenueCat does not retry it', async () => {
  const { fetcher, calls } = tiktok()
  const response = await handleRequest(
    post(webhook({ type: 'INITIAL_PURCHASE', period_type: 'TRIAL', is_trial_conversion: false })),
    ENV,
    fetcher,
  )
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { ok: true, sent: 0, skipped: 'event_type' })
  assert.equal(calls.length, 0)
})

test('answers 200 to a transfer, which names no app user, so RevenueCat does not retry it', async () => {
  // RevenueCat's TRANSFER carries transferred_from / transferred_to in place of
  // app_user_id (event-types-and-fields, "Transfer"). It is never sent on.
  const { fetcher, calls } = tiktok()
  const body = webhook({
    type: 'TRANSFER',
    app_user_id: undefined,
    transferred_from: ['$RCAnonymousID:0000'],
    transferred_to: ['0b9d6b1a-2f6c-4a8e-9c1d-1234567890ab'],
  })
  const response = await handleRequest(post(body), ENV, fetcher)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { ok: true, sent: 0, skipped: 'event_type' })
  assert.equal(calls.length, 0)
})

test('skips a trial conversion with no app user rather than sending it unattributed', async () => {
  const { fetcher, calls } = tiktok()
  const response = await handleRequest(post(webhook({ app_user_id: undefined })), ENV, fetcher)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { ok: true, sent: 0, skipped: 'no_user' })
  assert.equal(calls.length, 0)
})

test('asks RevenueCat to retry without a token, or when TikTok may take it later', async () => {
  const { fetcher } = tiktok()
  const noToken = await handleRequest(post(webhook()), { ...ENV, TIKTOK_ACCESS_TOKEN: '' }, fetcher)
  assert.equal(noToken.status, 503)
  const limited = tiktok({ code: 40100 })
  assert.equal((await handleRequest(post(webhook()), ENV, limited.fetcher)).status, 502)
  // Partial success: one of the two events failed, so the whole webhook is
  // resent and TikTok drops the copy of the other by event_id.
  const partial = tiktok({ code: 20001, message: 'partial success' })
  assert.equal((await handleRequest(post(webhook()), ENV, partial.fetcher)).status, 502)
  const down = async () => new Response('bad gateway', { status: 502 })
  assert.equal((await handleRequest(post(webhook()), ENV, down)).status, 502)
})

test('answers 200 to a permanent refusal, so RevenueCat stops retrying it', async () => {
  // 40001: a permission error, as for an ad account without the allowlist.
  const refused = tiktok({ code: 40001, message: 'no permission' })
  const response = await handleRequest(post(webhook()), ENV, refused.fetcher)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    ok: false,
    sent: 0,
    error: 'upstream_rejected',
    code: 40001,
  })
})

test('rejects bodies that are not RevenueCat events', async () => {
  assert.equal((await handleRequest(post('{'), ENV)).status, 400)
  assert.equal((await handleRequest(post({ event: {} }), ENV)).status, 400)
  const huge = post('x'.repeat(70 * 1024))
  assert.equal((await handleRequest(huge, ENV)).status, 413)
})
