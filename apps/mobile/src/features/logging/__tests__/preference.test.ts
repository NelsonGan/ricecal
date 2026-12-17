import { storedLogPanel, storeLogPanel } from '@/features/logging/preference'

/**
 * A phone with no room left. MMKV throws from `set`, and the log sheet writes
 * the open panel from an effect each time it opens, where a throw takes the
 * sheet down before a meal can be logged.
 */

const mmkv = jest.requireMock('react-native-mmkv') as { __failWrites: (on: boolean) => void }

afterEach(() => mmkv.__failWrites(false))

it('remembers the panel for the run without throwing when the disk is full', () => {
  mmkv.__failWrites(true)

  expect(() => storeLogPanel('user-a', 'search')).not.toThrow()
  expect(storedLogPanel('user-a')).toBe('search')
  // Kept per account, as a written choice is.
  expect(storedLogPanel('user-b')).toBe('camera')
})

it('lets a later write that lands replace the held panel', () => {
  mmkv.__failWrites(true)
  storeLogPanel('user-c', 'search')
  mmkv.__failWrites(false)
  storeLogPanel('user-c', 'describe')

  expect(storedLogPanel('user-c')).toBe('describe')
})
