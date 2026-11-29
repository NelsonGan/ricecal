import assert from 'node:assert/strict'
import test from 'node:test'
import worker from './index.ts'

/** A D1 stand-in that records what `/product` binds and reports one row written. */
function fakeDb() {
  const bound = []
  return {
    bound,
    prepare: (sql) => ({ bind: (...values) => ({ sql, values }) }),
    batch: async (statements) => {
      for (const statement of statements) bound.push(statement.values)
      return statements.map(() => ({ meta: { changes: 1 } }))
    },
  }
}

function postProduct(env, product) {
  const request = new Request('https://catalogue.test/product', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.CATALOGUE_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify(product),
  })
  return worker.fetch(request, env, { waitUntil() {} })
}

const panel = {
  name: 'Biscuits',
  brand: null,
  kcal: 480,
  carbs_g: 60,
  protein_g: 7,
  fat_g: 22,
  serving_g: 30,
}

// The edge functions send `barcode` as `Number(gtin14(code))`, so an EAN-8 such
// as 01234565 arrives as 1234565: seven digits, its zeros gone in transit.
test('/product stores a barcode sent as a number whose leading zeros were dropped', async () => {
  const env = { CATALOGUE_TOKEN: 'service-secret', DB: fakeDb() }
  const res = await postProduct(env, {
    ...panel,
    barcode: Number('00000001234565'),
    source: 'open_food_facts',
  })
  assert.equal(res.status, 200, await res.clone().text())
  assert.deepEqual(await res.json(), { ok: true, stored: true, source: 'open_food_facts' })
  // The same key `/barcode?code=01234565` looks up.
  assert.equal(env.DB.bound[1][0], 1234565)
  // The provenance row, and the key its "not already a product" guard checks.
  assert.equal(env.DB.bound[0][0], 1234565)
  assert.equal(env.DB.bound[0][2], 1234565)
})

test('/product still stores a full-length numeric barcode, and a string one', async () => {
  for (const barcode of [Number('09556001234567'), '9556001234567', '0 9556001 234567']) {
    const env = { CATALOGUE_TOKEN: 'service-secret', DB: fakeDb() }
    const res = await postProduct(env, { ...panel, barcode })
    assert.equal(res.status, 200, String(barcode))
    assert.equal(env.DB.bound[1][0], 9556001234567)
    assert.deepEqual([env.DB.bound[0][0], env.DB.bound[0][2]], [9556001234567, 9556001234567])
  }
})

test('/product still refuses a barcode that is not one', async () => {
  for (const barcode of [
    0,
    -1234565,
    12.5,
    123456789012345,
    Number.MAX_VALUE,
    '1234567',
    '',
    null,
    true,
  ]) {
    const env = { CATALOGUE_TOKEN: 'service-secret', DB: fakeDb() }
    const res = await postProduct(env, { ...panel, barcode })
    assert.equal(res.status, 400, String(barcode))
    assert.equal(env.DB.bound.length, 0)
  }
})
