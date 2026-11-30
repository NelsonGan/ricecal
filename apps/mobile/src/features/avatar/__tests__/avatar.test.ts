import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { hiddenRegion } from '../clipPath'
import { EDGE_STEP, EDGES, HAIR_CROWNS, SPANS } from '../clips.generated'
import { AVATAR_LAYERS, HAT_HAIR_CLIP } from '../layers.generated'
import { calorieMood, MOODS, moodPose } from '../mood'
import { REACH } from '../rig'
import { buildStack } from '../stack'
import { CROPS, PORTRAIT_CROP, tileCrop } from '../tiles'
import { ACTIONS, DISSOLVE_MS, sample, windowOpacity } from '../timeline'
import {
  BASES,
  defaultOutfit,
  FREE_TILES,
  freeOutfit,
  freeSave,
  HIDES_HAIR,
  hidesAccessory,
  isFreeItem,
  itemsFor,
  type Outfit,
  parseOutfit,
  SLOTS,
  serialiseOutfit,
  tilesFor,
  WARDROBE,
  withBase,
} from '../wardrobe'

const has = (name: string) => name in AVATAR_LAYERS

/** Every item draws at least one layer on the canvas. */
function layersOfItem(slot: string, item: string): string[] {
  const names =
    slot === 'hair'
      ? [`hair-${item}-front`, `hair-${item}-back`]
      : slot === 'headwear'
        ? [`hat-${item}`]
        : slot === 'accessory'
          ? [`acc-${item}`]
          : slot === 'face'
            ? [`mark-${item}`]
            : [`${slot}-${item}`]
  return names.filter(has)
}

describe('calorieMood', () => {
  const mood = (eatenKcal: number, logged = eatenKcal > 0) =>
    calorieMood({ eatenKcal, budgetKcal: 2000, logged })

  it('is hungry before anything is logged', () => {
    expect(mood(0)).toBe('hungry')
  })

  it('counts a logged zero-calorie drink as a started day', () => {
    expect(mood(0, true)).toBe('onTrack')
  })

  it('walks through the day in order', () => {
    expect(mood(600)).toBe('onTrack')
    expect(mood(1500)).toBe('close')
    expect(mood(1900)).toBe('satisfied')
    expect(mood(2000)).toBe('satisfied')
    // A little over the target is still a day that went to plan.
    expect(mood(2100)).toBe('satisfied')
    expect(mood(2200)).toBe('over')
    expect(mood(2700)).toBe('stuffed')
  })

  it('never divides by a missing budget', () => {
    expect(calorieMood({ eatenKcal: 500, budgetKcal: 0, logged: true })).toBe('onTrack')
  })
})

describe('poses', () => {
  it('moves a thumbs up to the free hand when something is held', () => {
    expect(moodPose('close', false)).toMatchObject({ armL: 'pocket', armR: 'thumb' })
    expect(moodPose('close', true)).toMatchObject({ armL: 'thumb', armR: 'hold' })
  })

  it('ends the eating motion on the new mood, with the spoon first', () => {
    const motion = ACTIONS.eating('over', false)
    expect(motion.segments[0]?.pose).toMatchObject({ face: 'bite', armR: 'eat', spoon: 'full' })
    expect(motion.segments.at(-1)?.pose).toEqual(moodPose('over', false))
    for (const track of Object.values(motion.channels)) {
      expect(track.every(([t]) => t >= 0 && t <= motion.duration)).toBe(true)
      // keys in time order, or sampling would jump
      expect(track.every(([t], i) => i === 0 || t >= (track[i - 1]?.[0] ?? 0))).toBe(true)
    }
  })

  it('brings the arm down before the hand goes back to the tummy', () => {
    const motion = ACTIONS.eating('onTrack', false)
    const handBack = motion.segments.find((s) => s.pose.armR !== 'eat')?.from ?? 0
    expect(sample(motion.channels.lift, handBack, 0)).toBeCloseTo(0, 2)
  })
})

describe('the drawings', () => {
  it('has every item of every slot', () => {
    for (const slot of SLOTS) {
      for (const item of WARDROBE[slot]) {
        expect([slot, item, layersOfItem(slot, item).length > 0]).toEqual([slot, item, true])
      }
    }
  })

  it('has every face on both bases, the eating ones included', () => {
    for (const base of BASES) {
      for (const mood of MOODS) {
        const face = moodPose(mood, false).face
        expect([`face-${base}-${face}`, has(`face-${base}-${face}`)]).toEqual([
          `face-${base}-${face}`,
          true,
        ])
      }
      expect([`face-${base}-bite`, has(`face-${base}-bite`)]).toEqual([`face-${base}-bite`, true])
      expect([`face-${base}-chew`, has(`face-${base}-chew`)]).toEqual([`face-${base}-chew`, true])
    }
  })

  it('has both halves of every arm pose the moods and eating use', () => {
    const poses = new Set<string>()
    for (const mood of MOODS) {
      for (const holding of [false, true]) {
        const pose = moodPose(mood, holding)
        poses.add(`arm-L-${pose.armL}-over`)
        poses.add(`arm-R-${pose.armR}-over`)
      }
    }
    poses.add('arm-R-eat-over')
    for (const name of poses) expect([name, has(name)]).toEqual([name, true])
    expect(['held-spoon-full', has('held-spoon-full')]).toEqual(['held-spoon-full', true])
    expect(['held-spoon-empty', has('held-spoon-empty')]).toEqual(['held-spoon-empty', true])
  })

  it('keeps every drawing inside the room the figure is drawn into', () => {
    for (const [name, layer] of Object.entries(AVATAR_LAYERS)) {
      expect([name, layer.y >= -REACH]).toEqual([name, true])
      expect([name, layer.x >= 0 && layer.x + layer.w <= 504]).toEqual([name, true])
      expect([name, layer.y + layer.h <= 768]).toEqual([name, true])
    }
  })

  it('knows how far down each hat covers the hair', () => {
    for (const hat of WARDROBE.headwear) {
      expect(HAT_HAIR_CLIP[hat] === null).toBe(HIDES_HAIR.has(hat))
    }
  })
})

describe('the wardrobe', () => {
  it('offers at most 25 pieces in a slot', () => {
    for (const slot of SLOTS) expect([slot, WARDROBE[slot].length <= 25]).toEqual([slot, true])
  })

  it('names every piece once', () => {
    for (const slot of SLOTS) expect(new Set(WARDROBE[slot]).size).toBe(WARDROBE[slot].length)
  })
})

describe('the customise tiles', () => {
  const PREFIX = { face: 'mark', headwear: 'hat', accessory: 'acc', held: 'held' } as const

  it('shows every face detail, hat, extra and held piece whole, in a square', () => {
    for (const base of BASES)
      for (const slot of ['face', 'headwear', 'accessory', 'held'] as const) {
        const crop = tileCrop(slot, defaultOutfit(base))
        expect(crop.w).toBe(crop.h)
        for (const item of itemsFor(base, slot)) {
          const name = `${PREFIX[slot]}-${item}`
          const layer = AVATAR_LAYERS[name as keyof typeof AVATAR_LAYERS]
          expect([
            base,
            name,
            layer.x >= crop.x &&
              layer.y >= crop.y &&
              layer.x + layer.w <= crop.x + crop.w &&
              layer.y + layer.h <= crop.y + crop.h,
          ]).toEqual([base, name, true])
        }
      }
  })

  it('shows each hairstyle’s sides and crown, letting long hair run off the bottom', () => {
    for (const base of BASES) {
      const crop = tileCrop('hair', defaultOutfit(base))
      for (const item of itemsFor(base, 'hair'))
        for (const part of ['front', 'back']) {
          const layer = AVATAR_LAYERS[`hair-${item}-${part}` as keyof typeof AVATAR_LAYERS]
          if (!layer) continue
          expect([item, layer.x >= crop.x && layer.x + layer.w <= crop.x + crop.w]).toEqual([
            item,
            true,
          ])
          expect([item, layer.y >= crop.y]).toEqual([item, true])
        }
    }
  })

  it('frames every tile of a slot alike, whatever is chosen in it', () => {
    // The crop takes no piece, so a beard tile is not zoomed out beside a
    // moustache: only what the base can wear sizes it.
    for (const base of BASES)
      for (const slot of SLOTS) {
        const crop = tileCrop(slot, defaultOutfit(base))
        expect([base, slot, crop.w]).toEqual([base, slot, crop.h])
      }
    expect(tileCrop('top', defaultOutfit('guy'))).toEqual(CROPS.top)
    // Pigtails reach past the hair window, so every girl's hair tile grows with them.
    expect(tileCrop('hair', defaultOutfit('girl')).w).toBeGreaterThan(CROPS.hair.w)
    // Every face detail fits its window, so face tiles stay close up.
    expect(tileCrop('face', defaultOutfit('guy'))).toEqual(CROPS.face)
    expect(tileCrop('face', defaultOutfit('girl'))).toEqual(CROPS.face)
  })

  it('centres the head slots on the face', () => {
    for (const base of BASES)
      for (const slot of ['hair', 'face', 'headwear', 'accessory'] as const) {
        const crop = tileCrop(slot, defaultOutfit(base))
        expect([base, slot, Math.abs(crop.x + crop.w / 2 - 248) <= 8]).toEqual([base, slot, true])
      }
  })

  it('fits the extra still worn under a hat tile, the None tile included', () => {
    const worn = { ...defaultOutfit('girl'), accessory: 'bunny-ears' as const }
    const ears = AVATAR_LAYERS['acc-bunny-ears']
    const crop = tileCrop('headwear', worn)
    expect(crop.y).toBeLessThanOrEqual(ears.y)
    expect(crop.x + crop.w).toBeGreaterThanOrEqual(ears.x + ears.w)
  })
})

describe('parseOutfit', () => {
  it('starts an account that never saved one on its profile’s base', () => {
    expect(parseOutfit({}, 'girl')).toEqual(defaultOutfit('girl'))
    expect(parseOutfit(null, 'guy').hair).toBe('bedhead')
  })

  it('reads a saved outfit', () => {
    const saved = { ...defaultOutfit('guy'), top: 'batik', headwear: 'songkok' }
    expect(parseOutfit(saved, 'girl')).toEqual(saved)
  })

  it('reads a face detail, and none when it is unknown or not the base’s', () => {
    expect(parseOutfit({ base: 'guy', face: 'freckles' }, 'guy').face).toBe('freckles')
    expect(parseOutfit({ base: 'guy', face: 'tattoo' }, 'guy').face).toBeNull()
    expect(parseOutfit({ base: 'girl', face: 'beard' }, 'girl').face).toBeNull()
    // An outfit saved before the face slot existed has no face key at all.
    expect(parseOutfit({ base: 'girl', hair: 'bob' }, 'guy').face).toBeNull()
  })

  it('falls back per slot on an id this build does not know', () => {
    const outfit = parseOutfit(
      { base: 'girl', hair: 'mohawk', top: 'batik', headwear: 'crown' },
      'guy',
    )
    expect(outfit).toMatchObject({ base: 'girl', hair: 'chopstick-bun', top: 'batik' })
    expect(outfit.headwear).toBeNull()
  })

  it('shows a free account its first-row pieces and the default for the rest', () => {
    const saved: Outfit = {
      ...defaultOutfit('girl'),
      hair: 'bob',
      top: 'puff',
      shoes: 'green',
      headwear: 'tudung',
      accessory: 'cat-eye',
    }
    expect(freeOutfit(saved)).toEqual({
      ...defaultOutfit('girl'),
      hair: 'bob',
      shoes: 'green',
      accessory: 'cat-eye',
    })
  })
})

describe('the free wardrobe', () => {
  it('is the first row of every slot, and holds every default', () => {
    for (const base of BASES) {
      const plain = defaultOutfit(base)
      for (const slot of SLOTS) {
        const tiles = tilesFor(base, slot)
        expect(tiles.filter((item) => isFreeItem(base, slot, item))).toEqual(
          tiles.slice(0, FREE_TILES),
        )
        expect(isFreeItem(base, slot, plain[slot])).toBe(true)
      }
    }
  })

  it('is the list Postgres enforces on what friends see', () => {
    const sql = readFileSync(
      join(__dirname, '../../../../../supabase/schemas/98_social_avatar.sql'),
      'utf8',
    )
    const body = sql.match(/avatar_free_items\(\)[\s\S]*?select '([\s\S]*?)'::jsonb/)
    if (!body?.[1]) throw new Error('private.avatar_free_items not found')
    const expected = Object.fromEntries(
      BASES.map((base) => [
        base,
        Object.fromEntries(
          SLOTS.map((slot) => [
            slot,
            tilesFor(base, slot)
              .slice(0, FREE_TILES)
              .filter((item) => item !== null),
          ]),
        ),
      ]),
    )
    expect(JSON.parse(body[1])).toEqual(expected)
  })

  it('saves what a free account chose without losing a Pro piece saved before', () => {
    const saved: Outfit = { ...defaultOutfit('girl'), top: 'kebaya', headwear: 'tudung' }
    const shown = freeOutfit(saved)
    const current = { ...shown, shoes: 'green' as const }
    expect(freeSave(saved, shown, current, new Set(['shoes']))).toEqual({
      ...saved,
      shoes: 'green',
    })
  })

  it('writes a slot chosen to read the same as the default shown over a Pro piece', () => {
    const saved: Outfit = { ...defaultOutfit('girl'), top: 'kebaya' }
    const shown = freeOutfit(saved)
    expect(freeSave(saved, shown, shown, new Set(['top'])).top).toBe('tee')
  })

  it('takes off a kept Pro extra that a hat chosen here would hide', () => {
    const saved: Outfit = { ...defaultOutfit('guy'), accessory: 'pencil' }
    const shown = freeOutfit(saved)
    const current = { ...shown, headwear: 'bucket' as const }
    expect(freeSave(saved, shown, current, new Set(['headwear']))).toMatchObject({
      headwear: 'bucket',
      accessory: null,
    })
  })

  it('keeps a Pro piece through a change of base that still wears it', () => {
    const saved: Outfit = { ...defaultOutfit('girl'), top: 'polo' }
    const shown = freeOutfit(saved)
    const current = withBase(shown, 'guy')
    expect(freeSave(saved, shown, current, new Set())).toMatchObject({ base: 'guy', top: 'polo' })
  })
})

describe('buildStack', () => {
  const names = (outfit = defaultOutfit('guy'), mood = moodPose('onTrack', false)) =>
    buildStack(outfit, mood).map((entry) => entry.name)

  it('draws hair behind the body and in front of the face', () => {
    const stack = names({ ...defaultOutfit('girl'), hair: 'long' })
    expect(stack.indexOf('hair-long-back')).toBeGreaterThanOrEqual(0)
    expect(stack.indexOf('hair-long-back')).toBeLessThan(stack.indexOf('body'))
    expect(stack.indexOf('face-girl-on-track')).toBeLessThan(stack.indexOf('hair-long-front'))
  })

  it('puts the arm a sleeve covers under the top and the hand over it', () => {
    const stack = names(defaultOutfit('guy'), moodPose('satisfied', false))
    expect(stack.indexOf('arm-L-belly-under')).toBeLessThan(stack.indexOf('top-tee'))
    expect(stack.indexOf('arm-L-belly-over')).toBeGreaterThan(stack.indexOf('top-tee'))
  })

  it('hides the hair and ears under a tudung', () => {
    const stack = names({ ...defaultOutfit('girl'), headwear: 'tudung' })
    expect(stack.some((name) => name.startsWith('hair-'))).toBe(false)
    expect(stack).not.toContain('ears')
    expect(stack).toContain('hat-tudung')
  })

  it('draws a face detail on every expression, under a fringe', () => {
    const outfit = { ...defaultOutfit('girl'), hair: 'hime' as const, face: 'freckles' as const }
    for (const mood of MOODS) {
      const stack = names(outfit, moodPose(mood, false))
      const face = stack.findIndex((name) => name.startsWith('face-girl-'))
      expect(stack.indexOf('mark-freckles')).toBeGreaterThan(face)
      expect(stack.indexOf('mark-freckles')).toBeLessThan(stack.indexOf('hair-hime-front'))
    }
    const bite = ACTIONS.eating('onTrack', false).segments[0]?.pose ?? moodPose('onTrack', false)
    const eating = buildStack(outfit, bite)
    expect(eating.find((entry) => entry.name === 'mark-freckles')?.bone).toBe('head')
  })

  it('hides the hair under every colour of tudung', () => {
    for (const tudung of ['tudung', 'tudung-navy', 'tudung-sage', 'tudung-cream'] as const) {
      const stack = names({ ...defaultOutfit('girl'), headwear: tudung })
      expect(stack.some((name) => name.startsWith('hair-'))).toBe(false)
      expect(stack).toContain(`hat-${tudung}-drape`)
    }
  })

  it('leaves out an earring or a flower under a tudung, and keeps glasses', () => {
    const girl = { ...defaultOutfit('girl'), headwear: 'tudung-sage' as const }
    expect(names({ ...girl, accessory: 'hoops' })).not.toContain('acc-hoops')
    expect(names({ ...girl, accessory: 'flower' })).not.toContain('acc-flower')
    expect(names({ ...girl, accessory: 'glasses' })).toContain('acc-glasses')
    expect(names({ ...defaultOutfit('girl'), accessory: 'hoops' })).toContain('acc-hoops')
  })

  it('leaves out cat ears under any hat, and keeps earrings under a cap', () => {
    const guy = { ...defaultOutfit('guy'), headwear: 'cap' as const }
    expect(names({ ...guy, accessory: 'cat-ears' })).not.toContain('acc-cat-ears')
    expect(names({ ...guy, accessory: 'headphones' })).toContain('acc-headphones')
    expect(names({ ...guy, accessory: 'goggles' })).not.toContain('acc-goggles')
    expect(hidesAccessory('cap', 'hoops')).toBe(false)
    expect(hidesAccessory(null, 'cat-ears')).toBe(false)
  })

  it('cuts the hair under a hat along the hat, and a bun along its hair line', () => {
    const under = (hair: Outfit['hair'], headwear: Outfit['headwear']) =>
      buildStack({ ...defaultOutfit('girl'), hair, headwear }, moodPose('onTrack', false)).find(
        (entry) => entry.name === `hair-${hair}-front`,
      )?.clip
    expect(under('pigtails', 'cap')?.edge).toBe('hat-cap')
    expect(under('pigtails', 'cap')?.crown).toEqual(HAIR_CROWNS['cap pigtails'])
    expect(under('chopstick-bun', 'cap')?.top).toBe(HAT_HAIR_CLIP.cap)
    expect(under('pigtails', null)).toBeUndefined()
    // A ponytail rises from behind the head, and the hat is drawn over it.
    expect(under('ponytail', 'cap')).toBeUndefined()
    // A tudung hides the hair whole, so nothing of it is drawn to cut.
    expect(under('pigtails', 'tudung')).toBeUndefined()
  })

  it('has an edge for every hat that cuts the hair and for every bottom', () => {
    for (const [hat, line] of Object.entries(HAT_HAIR_CLIP))
      if (line !== null) expect([hat, `hat-${hat}` in EDGES]).toEqual([hat, true])
    for (const bottom of WARDROBE.bottom)
      expect([bottom, `bottom-${bottom}` in EDGES]).toEqual([bottom, true])
  })

  it('hides a boot above the hem of the bottom worn over it', () => {
    const stack = buildStack(
      { ...defaultOutfit('guy'), bottom: 'jeans', shoes: 'rain-boots' },
      moodPose('onTrack', false),
    )
    // A tall boot is hidden above the hem across the leg; other shoes keep the hem's curve.
    expect(stack.find((entry) => entry.name === 'shoes-rain-boots')?.clip).toEqual({
      edge: 'bottom-jeans-boot',
    })
    const sneakers = buildStack(
      { ...defaultOutfit('guy'), bottom: 'jeans', shoes: 'sneakers' },
      moodPose('onTrack', false),
    )
    expect(sneakers.find((entry) => entry.name === 'shoes-sneakers')?.clip).toEqual({
      edge: 'bottom-jeans',
    })
  })

  it('hides what a brim over the ears would leave as a fragment', () => {
    expect(hidesAccessory('straw', 'pencil')).toBe(true)
    expect(hidesAccessory('terendak', 'headphones')).toBe(true)
    expect(hidesAccessory('bucket', 'pencil')).toBe(true)
    // A flower still reads as tucked under a bucket hat's brim.
    expect(hidesAccessory('bucket', 'flower')).toBe(false)
    expect(hidesAccessory('fedora', 'headphones')).toBe(false)
    expect(hidesAccessory('graduation', 'pencil')).toBe(true)
    // Hoops hang below even a straw hat's brim.
    expect(hidesAccessory('straw', 'hoops')).toBe(false)
  })

  it('hides the body beside the bottom worn over it', () => {
    const stack = buildStack(
      { ...defaultOutfit('guy'), bottom: 'sarong' },
      moodPose('onTrack', false),
    )
    expect(stack.find((entry) => entry.name === 'body')?.clip).toEqual({ span: 'bottom-sarong' })
    for (const bottom of WARDROBE.bottom)
      expect([bottom, `bottom-${bottom}` in SPANS]).toEqual([bottom, true])
  })

  it('keeps a rumbling tummy under what the hand holds', () => {
    const stack = names({ ...defaultOutfit('guy'), held: 'satay' }, moodPose('hungry', true))
    expect(stack.indexOf('fx-rumble')).toBeLessThan(stack.indexOf('held-satay'))
    // A dumbbell's plate sits where the marks are, so they are left out.
    const dumbbell = names({ ...defaultOutfit('guy'), held: 'dumbbell' }, moodPose('hungry', true))
    expect(dumbbell).not.toContain('fx-rumble')
    // Every other effect is still drawn over the figure.
    const full = names(defaultOutfit('guy'), moodPose('stuffed', false))
    expect(full.at(-1)).toBe('fx-stuffed')
  })

  it('draws what sits on the upper lip over glasses, and the rest under them', () => {
    const lip = names(
      { ...defaultOutfit('guy'), face: 'handlebar', accessory: 'square-glasses' },
      moodPose('onTrack', false),
    )
    expect(lip.indexOf('mark-handlebar')).toBeGreaterThan(lip.indexOf('acc-square-glasses'))
    const cheek = names(
      { ...defaultOutfit('guy'), face: 'freckles', accessory: 'square-glasses' },
      moodPose('onTrack', false),
    )
    expect(cheek.indexOf('mark-freckles')).toBeLessThan(cheek.indexOf('acc-square-glasses'))
  })

  it('makes the guy and girl cards wide enough for the widest hair and extra', () => {
    for (const name of Object.keys(AVATAR_LAYERS) as (keyof typeof AVATAR_LAYERS)[]) {
      if (!name.startsWith('hair-') && !name.startsWith('acc-')) continue
      const box = AVATAR_LAYERS[name]
      expect([
        name,
        box.x >= PORTRAIT_CROP.x && box.x + box.w <= PORTRAIT_CROP.x + PORTRAIT_CROP.w,
      ]).toEqual([name, true])
    }
  })

  it('describes each clip as one hidden region', () => {
    expect(hiddenRegion({ top: 140 })).toBe('M-400 -400H904V140H-400Z')
    const scraps = hiddenRegion({ top: 140, scraps: [[10, 150, 4, 2]] })
    expect(scraps.endsWith('M10 150h4v2h-4Z')).toBe(true)
    // A hat hides everything above its foot over the crown only; beside it
    // the hat is drawn over what it covers, so pigtails stand beside it whole.
    const edge = EDGES['hat-cap']
    const crown = HAIR_CROWNS['cap pigtails']
    const d = hiddenRegion({ edge: 'hat-cap', crown })
    const x = edge.x + crown[0] * EDGE_STEP
    expect(d.startsWith(`M${x} -400H${x + EDGE_STEP}V${edge.bottoms[crown[0]]}`)).toBe(true)
    expect(crown[0]).toBeGreaterThan(0)
    expect(crown[1]).toBeLessThan(edge.bottoms.length - 1)
    // A bottom's hem runs on out to either side, so a boot is hidden beside it too.
    expect(hiddenRegion({ edge: 'bottom-jeans' }).startsWith('M-400 -400H904')).toBe(true)
  })

  it('puts the held item in the hand that holds it', () => {
    const stack = names({ ...defaultOutfit('guy'), held: 'satay' }, moodPose('onTrack', true))
    expect(stack).toContain('held-satay')
    expect(stack).toContain('arm-R-hold-over')
  })

  it('grows a sprout out of the hair rather than over it', () => {
    const stack = names({ ...defaultOutfit('girl'), accessory: 'sprout' })
    expect(stack.indexOf('acc-sprout')).toBeGreaterThanOrEqual(0)
    expect(stack.indexOf('acc-sprout')).toBeLessThan(stack.indexOf('hair-chopstick-bun-front'))
    const glasses = names({ ...defaultOutfit('girl'), accessory: 'glasses' })
    expect(glasses.indexOf('acc-glasses')).toBeGreaterThan(
      glasses.indexOf('hair-chopstick-bun-front'),
    )
  })

  it('draws what the hand holds over its wrist and under its fist', () => {
    const stack = names({ ...defaultOutfit('guy'), held: 'corn' }, moodPose('onTrack', true))
    expect(stack.indexOf('arm-R-hold-wrist')).toBeGreaterThanOrEqual(0)
    expect(stack.indexOf('arm-R-hold-wrist')).toBeLessThan(stack.indexOf('held-corn'))
    expect(stack.indexOf('held-corn')).toBeLessThan(stack.indexOf('arm-R-hold-over'))
  })

  it('keeps the hands and what they hold in front of a tudung’s drape', () => {
    const girl = { ...defaultOutfit('girl'), headwear: 'tudung' as const, held: 'satay' as const }
    const holding = names(girl, moodPose('onTrack', true))
    expect(holding.indexOf('hat-tudung-drape')).toBeLessThan(holding.indexOf('held-satay'))
    const thumbs = names(girl, moodPose('close', false))
    expect(thumbs.indexOf('hat-tudung-drape')).toBeLessThan(thumbs.indexOf('arm-R-thumb-over'))
  })
})

describe('withBase', () => {
  it('keeps what the new base also wears and swaps the rest for its defaults', () => {
    const girl = { ...defaultOutfit('girl'), bottom: 'skirt' as const, headwear: 'tudung' as const }
    expect(withBase({ ...girl, top: 'batik' }, 'guy')).toMatchObject({
      base: 'guy',
      top: 'batik',
      bottom: 'shorts',
      headwear: null,
    })
  })

  it('swaps the hair for the new base’s own', () => {
    expect(withBase(defaultOutfit('girl'), 'guy').hair).toBe('bedhead')
    expect(withBase({ ...defaultOutfit('girl'), hair: 'bob' }, 'guy').hair).toBe('bedhead')
  })
})

describe('serialiseOutfit', () => {
  it('stores every slot, and reads back to the same outfit', () => {
    const outfit = { ...defaultOutfit('girl'), headwear: 'tudung' as const }
    expect(parseOutfit(serialiseOutfit(outfit), 'guy')).toEqual(outfit)
  })

  it('keeps what a later version stored that this one cannot read', () => {
    const stored = { ...defaultOutfit('guy'), hair: 'mohawk', face: 'scar', cape: 'red' }
    const read = parseOutfit(stored, 'guy')
    expect(read.hair).toBe('bedhead')
    expect(serialiseOutfit({ ...read, top: 'hoodie' }, stored)).toEqual({
      ...stored,
      top: 'hoodie',
    })
    // What was changed is written, unknown or not before.
    expect(serialiseOutfit({ ...read, hair: 'buzz' }, stored)).toMatchObject({ hair: 'buzz' })
    // So is the default chosen over an unknown hairstyle.
    expect(serialiseOutfit(read, stored, new Set(['hair']))).toMatchObject({ hair: 'bedhead' })
  })

  it('writes the hat with a chosen extra, so an unknown hat cannot hide it', () => {
    const stored = { ...defaultOutfit('girl'), headwear: 'future-hat' }
    const read = parseOutfit(stored, 'girl')
    expect(
      serialiseOutfit({ ...read, accessory: 'cat-ears' }, stored, new Set(['accessory'])),
    ).toMatchObject({ headwear: null, accessory: 'cat-ears' })
  })
})

describe('timeline sampling', () => {
  it('eases between keys and holds past the ends', () => {
    const track = [
      [0, 0],
      [100, 10],
    ] as const
    expect(sample(track, -5, 0)).toBe(0)
    expect(sample(track, 50, 0)).toBeCloseTo(5)
    expect(sample(track, 25, 0)).toBeLessThan(2.5)
    expect(sample(track, 500, 0)).toBe(10)
    expect(sample(undefined, 50, 3)).toBe(3)
  })

  it('fades a drawing in and cuts it once the next has faded in over it', () => {
    const w = [[100, 300]] as const
    expect(windowOpacity(50, w)).toBe(0)
    expect(windowOpacity(100 + DISSOLVE_MS / 2, w)).toBeCloseTo(0.5)
    expect(windowOpacity(200, w)).toBe(1)
    expect(windowOpacity(300 + DISSOLVE_MS / 2, w)).toBe(1)
    expect(windowOpacity(300 + DISSOLVE_MS, w)).toBe(0)
    expect(windowOpacity(0, [[0, 100]])).toBe(1)
  })
})

describe('the shipped drawings', () => {
  it('ships no drawing that no outfit, mood or motion can show', () => {
    const used = new Set<string>()
    const draw = (outfit: Outfit, holding: boolean, mood: (typeof MOODS)[number]) => {
      for (const entry of buildStack(outfit, moodPose(mood, holding))) used.add(entry.name)
      for (const segment of ACTIONS.eating(mood, holding).segments)
        for (const entry of buildStack(outfit, segment.pose)) used.add(entry.name)
    }
    for (const base of BASES)
      for (const slot of SLOTS)
        for (const item of itemsFor(base, slot))
          for (const mood of MOODS) {
            const outfit = { ...defaultOutfit(base), [slot]: item } as Outfit
            draw(outfit, outfit.held !== null, mood)
            draw({ ...outfit, held: 'satay' }, true, mood)
          }
    expect(Object.keys(AVATAR_LAYERS).filter((name) => !used.has(name))).toEqual([])
  })
})

describe('each base’s wardrobe', () => {
  it('keeps a beard off the girl and a tudung off the guy', () => {
    expect(itemsFor('girl', 'face')).not.toContain('beard')
    expect(itemsFor('guy', 'face')).toContain('beard')
    expect(itemsFor('guy', 'headwear')).not.toContain('tudung-navy')
    expect(itemsFor('girl', 'headwear')).toContain('tudung-navy')
  })

  it('keeps the guy out of skirts and the girl out of kain pelikat', () => {
    expect(itemsFor('guy', 'bottom')).not.toContain('skirt')
    expect(itemsFor('guy', 'bottom')).not.toContain('kain-batik')
    expect(itemsFor('guy', 'headwear')).not.toContain('tudung')
    expect(itemsFor('guy', 'top')).not.toContain('puff')
    expect(itemsFor('girl', 'bottom')).not.toContain('sarong')
    expect(itemsFor('girl', 'headwear')).not.toContain('songkok')
  })

  it('offers every item to at least one base', () => {
    for (const slot of SLOTS)
      for (const item of WARDROBE[slot])
        expect([slot, item, BASES.some((b) => itemsFor(b, slot).includes(item as never))]).toEqual([
          slot,
          item,
          true,
        ])
  })

  it('reads a stored piece the base does not wear as the default', () => {
    expect(parseOutfit({ base: 'guy', bottom: 'skirt', headwear: 'tudung' }, 'guy')).toMatchObject({
      bottom: 'shorts',
      headwear: null,
    })
  })
})
