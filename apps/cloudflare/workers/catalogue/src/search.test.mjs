// The search against a real SQLite holding the real schema: the ranking lives
// half in one SQL statement and half in the Worker, so neither can be graded by
// a stand-in that hands back whatever the test wrote.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import worker from './index.ts'
import { normalize } from './text.ts'

const SCHEMA = readFileSync(
  new URL('../../../d1/food-catalogue/schema.sql', import.meta.url),
  'utf8',
)

/** `foods` in rowid order: `{ id, name, aliases?, servings?, ...columns }`. */
function catalogue(foods) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(SCHEMA)
  const insert = (table, row) => {
    const names = Object.keys(row)
    sqlite
      .prepare(`insert into ${table} (${names.join()}) values (${names.map(() => '?').join()})`)
      .run(...Object.values(row))
  }
  foods.forEach(({ aliases = [], servings = [], ...food }, i) => {
    const macros = { place: 'MY', kcal: 100, carbs_g: 1, protein_g: 1, fat_g: 1 }
    insert('food', { slug: food.id, ...macros, name_norm: normalize(food.name), ...food })
    for (const alias of aliases)
      insert('food_alias', { food_id: food.id, alias, alias_norm: normalize(alias) })
    for (const serving of servings) insert('food_serving', { food_id: food.id, ...serving })
    insert('fts_map', { rowid: i + 1, food_id: food.id })
    insert('food_fts', { rowid: i + 1, name: food.name, brand: '', aliases: aliases.join(' ') })
    insert('food_trgm', { rowid: i + 1, text: normalize([food.name, ...aliases].join(' ')) })
  })

  const run = (sql, values) => ({ results: sqlite.prepare(sql).all(...values) })
  const db = {
    sqlite,
    trips: 0,
    prepare: (sql) => ({
      bind: (...values) => ({
        sql,
        values,
        all: async () => {
          db.trips++
          return run(sql, values)
        },
      }),
    }),
    batch: async (statements) => {
      db.trips++
      return statements.map(({ sql, values }) => run(sql, values))
    },
  }
  return db
}

async function search(db, q, limit = 10) {
  const res = await worker.fetch(
    new Request(`https://catalogue.test/search?q=${encodeURIComponent(q)}&limit=${limit}`, {
      headers: { authorization: 'Bearer service-secret' },
    }),
    { CATALOGUE_TOKEN: 'service-secret', DB: db },
    { waitUntil() {} },
  )
  assert.equal(res.status, 200, await res.clone().text())
  return (await res.json()).foods
}

const MENU = [
  { id: 'fried', name: 'Fried Chicken Rice' },
  {
    id: 'rice',
    name: 'Chicken Rice',
    verified: 1,
    aliases: ['Nasi Ayam'],
    servings: [
      { slug: 'half', label: '1/2 plate', factor: 0.5, grams: null, is_default: 0, position: 2 },
      { slug: 'plate', label: '1 plate', factor: 1, grams: 350, is_default: 1, position: 1 },
      { slug: 'bowl', label: '1 bowl', factor: 0.133333, grams: 47.5, is_default: 0, position: 2 },
    ],
  },
  { id: 'lemak', name: 'Nasi Lemak', aliases: ['Coconut Rice'] },
  { id: 'tarik', name: 'Teh Tarik' },
]

test('a search is one trip to D1, dishes and portions included', async () => {
  const db = catalogue(MENU)
  const foods = await search(db, 'chicken rice')
  assert.equal(db.trips, 1)
  assert.equal(foods[0].id, 'rice', 'the exact name comes first')

  const { servings, default_serving_id, serving_label, serving_g, verified, name } = foods[0]
  assert.deepEqual(
    { default_serving_id, serving_label, serving_g, verified, name },
    {
      default_serving_id: 'rice:plate',
      serving_label: '1 plate',
      serving_g: 350,
      verified: true,
      name: 'Chicken Rice',
    },
  )
  // By position, then label.
  assert.deepEqual(servings, [
    {
      id: 'rice:plate',
      label: '1 plate',
      factor: 1,
      grams: 350,
      is_default: true,
      position: 1,
      slug: 'plate',
    },
    {
      id: 'rice:bowl',
      label: '1 bowl',
      factor: 0.133333,
      grams: 47.5,
      is_default: false,
      position: 2,
      slug: 'bowl',
    },
    {
      id: 'rice:half',
      label: '1/2 plate',
      factor: 0.5,
      grams: null,
      is_default: false,
      position: 2,
      slug: 'half',
    },
  ])
  // Nothing the statement needed for itself reaches the app.
  for (const food of foods) assert.equal('hits' in food || 'portions' in food, false)
})

test('an alias, a misspelling and a dish with no portions are all found', async () => {
  const db = catalogue(MENU)
  assert.equal((await search(db, 'nasi ayam'))[0].id, 'rice')
  assert.equal((await search(db, 'lemk'))[0].id, 'lemak')
  const [tea] = await search(db, 'teh tarik')
  assert.deepEqual([tea.id, tea.servings, tea.default_serving_id], ['tarik', [], null])
  assert.deepEqual(await search(db, 'zzzz'), [])
})

test('dishes nothing tells apart keep the catalogue order, and the limit holds', async () => {
  // Identical rows tie in every arm, past the shortlist's hundred.
  const db = catalogue(Array.from({ length: 150 }, (_, i) => ({ id: `egg-${i}`, name: 'Egg' })))
  const foods = await search(db, 'egg', 50)
  assert.deepEqual(
    foods.map((food) => food.id),
    Array.from({ length: 50 }, (_, i) => `egg-${i}`),
  )
})

test('a catalogue without the trigram counts still answers', async () => {
  const db = catalogue(MENU)
  db.sqlite.exec('drop table food_trgm_vocab')
  const { error } = console
  console.error = () => {}
  try {
    assert.equal((await search(db, 'lemk'))[0].id, 'lemak')
  } finally {
    console.error = error
  }
})
