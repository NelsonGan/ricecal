import { PHOTO_CAPTION_MAX, photoCaption } from '@/data/groups'
import { setEnergyUnit } from '@/i18n'
import { MENTION, MENTION_ALL, mentionChoices, mentionedHandle, mentionQuery } from '../mentions'
import { quoteText, shareText } from '../shareText'

const person = (id: string, name: string, handle: string) => ({
  id,
  name,
  handle,
  avatar_path: null,
})

describe('photoCaption', () => {
  it('takes the camera the server writes off the front', () => {
    expect(photoCaption('📷')).toBe('')
    expect(photoCaption('📷 Worth the queue')).toBe('Worth the queue')
  })

  it('leaves any other body alone', () => {
    expect(photoCaption('Worth the queue')).toBe('Worth the queue')
  })

  it('leaves room for the camera and its space in a message of 500, as Postgres counts', () => {
    // char_length counts code points; the camera is two UTF-16 units.
    expect([...`📷 ${'a'.repeat(PHOTO_CAPTION_MAX)}`].length).toBe(500)
  })
})

describe('shareText', () => {
  afterEach(() => setEnergyUnit('kcal'))

  it('says a shared meal in kilojoules when the app does', () => {
    setEnergyUnit('kj')
    expect(shareText('Ayam masak merah (299 kcal)', true)).toBe('Ayam masak merah (1,251 kJ)')
  })

  it('leaves a workout, and everything in kilocalories, as the server wrote it', () => {
    expect(shareText('Ayam masak merah (299 kcal)', true)).toBe('Ayam masak merah (299 kcal)')
    setEnergyUnit('kj')
    expect(shareText('Push day (45 min)', true)).toBe('Push day (45 min)')
  })

  it('quotes a shared meal or recipe as its card says it', () => {
    setEnergyUnit('kj')
    expect(quoteText({ body: 'Laksa (432 kcal)', is_food: true })).toBe('Laksa (1,807 kJ)')
    expect(quoteText({ body: 'Rendang (299 kcal)', is_food: false, is_recipe: true })).toBe(
      'Rendang (1,251 kJ)',
    )
  })

  it('never rewrites what a member typed', () => {
    setEnergyUnit('kj')
    const typed = 'Had roti canai (300 kcal)'
    expect(quoteText({ body: typed, is_food: false, is_recipe: false })).toBe(typed)
    // From a server that does not say whether it was a recipe.
    expect(quoteText({ body: typed, is_food: false })).toBe(typed)
  })
})

describe('mentionQuery', () => {
  it('finds the @ being typed before the caret', () => {
    expect(mentionQuery('lunch @mi', 9)).toEqual({ query: 'mi', start: 6 })
    expect(mentionQuery('@', 1)).toEqual({ query: '', start: 0 })
  })

  it('ignores an address inside a word and an @ already finished', () => {
    expect(mentionQuery('mail@mi', 7)).toBeNull()
    expect(mentionQuery('@mina hi', 8)).toBeNull()
  })

  it('reads only up to the caret', () => {
    expect(mentionQuery('hi @mi and more', 6)).toEqual({ query: 'mi', start: 3 })
  })
})

describe('mentionChoices', () => {
  const members = [
    person('1', 'Mina Tan', 'mina.tan'),
    person('2', 'Arun Kumar', 'arun_k'),
    person('3', 'Lily Lim', 'lilylim'),
  ]

  it('matches a handle or any word of a name', () => {
    expect(mentionChoices(members, 'ar').map((m) => m.id)).toEqual(['2'])
    expect(mentionChoices(members, 'lim').map((m) => m.id)).toEqual(['3'])
    expect(mentionChoices(members, 'tan').map((m) => m.id)).toEqual(['1'])
  })

  it('offers every member, not a first few, since a group holds twenty', () => {
    const many = Array.from({ length: 19 }, (_, i) =>
      person(String(i), `Member ${i}`, `member${i}`),
    )
    expect(mentionChoices(many, '')).toHaveLength(19)
  })

  it('reads @all as a mention of everyone', () => {
    expect(mentionedHandle('all', new Set([MENTION_ALL]))).toBe('all')
    expect(mentionedHandle('all.', new Set([MENTION_ALL]))).toBe('all')
  })

  it('offers everyone on a bare @', () => {
    expect(mentionChoices(members, '')).toHaveLength(3)
  })

  it('skips a member with no handle rather than throwing', () => {
    // Someone who never set up a feed profile has none.
    const nameless = {
      id: '4',
      name: null,
      handle: null,
      avatar_path: null,
    } as unknown as (typeof members)[0]
    expect(mentionChoices([...members, nameless], '').map((m) => m.id)).toEqual(['1', '2', '3'])
  })
})

describe('mentionedHandle', () => {
  const handles = new Set(['ana', 'mei.', 'ana.lim'])

  it('reads a handle that ends a sentence without its full stop', () => {
    expect(mentionedHandle('ana.', handles)).toBe('ana')
    expect(mentionedHandle('ANA', handles)).toBe('ana')
  })

  it('keeps a full stop that is part of a handle', () => {
    expect(mentionedHandle('mei.', handles)).toBe('mei.')
  })

  it('does not shorten a longer handle into a member', () => {
    expect(mentionedHandle('ana.lim', handles)).toBe('ana.lim')
    expect(mentionedHandle('ana.limx', handles)).toBeNull()
  })

  it('finds mentions only at a word start', () => {
    const runs = [...'hi @ana. mail@ana @mei. '.matchAll(MENTION)].map((m) => m[2])
    expect(runs).toEqual(['ana.', 'mei.'])
  })
})
