import { createMMKV } from 'react-native-mmkv'

import { scrub } from '../scrub'

const { __failWrites } = require('react-native-mmkv') as { __failWrites: (on: boolean) => void }

/**
 * Whether the bytes are gone is MMKV's file, which only a device has. What is
 * pinned here is that a store comes out holding what it went in with.
 */
const storage = createMMKV({ id: 'scrub-test' })

beforeEach(() => {
  storage.clearAll()
  storage.set('outbox:user-1', 'a workout not sent yet')
})
afterEach(() => __failWrites(false))

it('writes one value longer than the file, and takes it out again', () => {
  const written = jest.fn()
  scrub({
    ...storage,
    byteSize: 1000,
    trim: jest.fn(),
    set: (key: string, value: string) => written(key, value.length),
  } as never)
  // Four times the content, or the largest page there is, whichever is more.
  expect(written.mock.calls).toEqual([['.blank', 64 * 1024 + 4000]])
})

it('leaves what the store still holds', () => {
  scrub(storage)
  expect(storage.getAllKeys()).toEqual(['outbox:user-1'])
  expect(storage.getString('outbox:user-1')).toBe('a workout not sent yet')
})

it('survives a phone with no room left', () => {
  __failWrites(true)
  expect(() => scrub(storage)).not.toThrow()
  expect(storage.getAllKeys()).toEqual(['outbox:user-1'])
})
