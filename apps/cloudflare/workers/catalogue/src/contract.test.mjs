// Both ends of `/product`: the edge functions' real `cacheProduct` talking to this
// Worker's real handler. A unit test on either side passed while the pair
// refused every packet whose code starts with zeros (the sender's number had
// lost them), so the wire itself is what is tested here.
import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import worker from './index.ts'

const env = new Map([
  ['CATALOGUE_URL', 'https://catalogue.test'],
  ['CATALOGUE_TOKEN', 'service-secret'],
])
// `catalogue.ts` reads its settings through Deno.env; both globals are put
// back after this file so nothing else in the process sees them.
const realFetch = globalThis.fetch
const realDeno = globalThis.Deno
after(() => {
  globalThis.fetch = realFetch
  globalThis.Deno = realDeno
})
globalThis.Deno = { env: { get: (name) => env.get(name) } }
const { cacheProduct } = await import('../../../../supabase/functions/_shared/catalogue.ts')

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

const cola = {
  name: 'Cola',
  brand: null,
  kcal: 42,
  carbs_g: 10.6,
  protein_g: 0,
  fat_g: 0,
  serving_g: 330,
  source: 'open_food_facts',
}

for (const [label, barcode, key] of [
  ['an EAN-8 with a leading zero (04963406)', 4963406, 4963406],
  ['a UPC-A read as EAN-13 (0049000006346)', 49000006346, 49000006346],
  ['a full EAN-13', 9556001234567, 9556001234567],
]) {
  test(`the edge functions can store ${label} in the catalogue`, async () => {
    const DB = fakeDb()
    globalThis.fetch = (input, init) =>
      worker.fetch(
        new Request(input, init),
        { CATALOGUE_TOKEN: 'service-secret', DB },
        { waitUntil() {} },
      )
    // The callers pass the barcode as the column's type, a number.
    assert.equal(await cacheProduct({ ...cola, barcode }), 'stored')
    assert.ok(
      DB.bound.some((values) => Number(values[0]) === key),
      JSON.stringify(DB.bound),
    )
  })
}
