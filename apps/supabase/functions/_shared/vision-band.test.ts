// A vision answer with no calorie band.
//
//   deno test --no-lock --allow-env --config scan-meal/deno.json _shared/
//
// A band of 0-0 is not a small band, it is no band, and the dish tier then has
// nothing to hold a catalogue row to: a lunchbox whose meat the model priced at
// 400 kcal was logged at 36. The parts are the model's own arithmetic, so the
// band comes back from them.

import { createMeter } from './entitlement.ts'
import { analysePhoto, bandFromParts, type VisionItem } from './llm.ts'

const eq = (got: unknown, want: unknown, what: string) => {
  if (got !== want) throw new Error(`${what}: expected ${want}, got ${got}`)
}

const part = (name: string, count: number, kcal: number) => ({
  name,
  count,
  grams: 50,
  kcal,
  carbs_g: null,
  protein_g: null,
  fat_g: null,
})

const item = (over: Partial<VisionItem>): VisionItem => ({
  name: 'Lunchbox',
  specific_query: 'lunchbox',
  generic_query: 'rice box',
  count: 1,
  components: [],
  grams: null,
  serving_hint: null,
  kcal_low: 0,
  kcal_high: 0,
  confidence: 0.6,
  suggested_edits: [],
  icon: null,
  ...over,
})

Deno.test('a missing band is the sum of the priced parts, 10% either side', () => {
  const got = bandFromParts(
    item({ components: [part('luncheon meat', 8, 50), part('fried egg', 1, 100)] }),
  )
  eq(got.kcal_low, 450, 'low')
  eq(got.kcal_high, 550, 'high')
})

Deno.test('a shared plate is bounded at the share that was eaten', () => {
  const got = bandFromParts(
    item({ count: 0.5, components: [part('rice', 1, 400), part('chicken', 1, 200)] }),
  )
  eq(got.kcal_low, 270, 'low')
  eq(got.kcal_high, 330, 'high')
})

Deno.test('a band that forgot the counts is rebuilt from the parts', () => {
  // Five 30 g wontons at 60 kcal and the rest, bounded as if there were one.
  const got = bandFromParts(
    item({
      kcal_low: 420,
      kcal_high: 560,
      components: [part('pork wonton', 5, 60), part('egg noodles', 1, 340), part('soup', 1, 40)],
    }),
  )
  eq(got.kcal_low, 612, 'low')
  eq(got.kcal_high, 748, 'high')
})

Deno.test('a band the model gave is left exactly as it was', () => {
  const given = item({ kcal_low: 500, kcal_high: 650, components: [part('rice', 1, 300)] })
  eq(bandFromParts(given), given, 'item')
})

Deno.test('with nothing priced there is nothing to put back', () => {
  const bare = item({})
  eq(bandFromParts(bare), bare, 'item')
})

Deno.test('analysePhoto puts the band back before the cascade reads it', async () => {
  const previous = Deno.env.get('MOCK_AI')
  Deno.env.set('MOCK_AI', 'true')
  try {
    const vision = await analysePhoto(
      null,
      {
        vision: {
          scene: 'composite',
          // A raw model answer, which is the point: no kcal_low or kcal_high.
          items: [
            {
              name: 'Stir-fried cabbage with luncheon meat',
              specific_query: 'luncheon meat',
              count: 1,
              components: [part('luncheon meat', 8, 50), part('cabbage', 1, 30)],
            } as unknown as VisionItem,
          ],
        },
      },
      createMeter(),
    )
    eq(vision.items[0].kcal_low, 387, 'low')
    eq(vision.items[0].kcal_high, 473, 'high')
  } finally {
    if (previous === undefined) Deno.env.delete('MOCK_AI')
    else Deno.env.set('MOCK_AI', previous)
  }
})
