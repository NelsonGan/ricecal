import { storedThemePreference, storeThemePreference } from '@/theme/preference'

/**
 * A phone with no room left. MMKV throws from `set`, and the theme is written
 * from the appearance picker's tap, where a throw closes a release build.
 */

const mmkv = jest.requireMock('react-native-mmkv') as { __failWrites: (on: boolean) => void }

afterEach(() => {
  mmkv.__failWrites(false)
  storeThemePreference('system')
})

it('stores the choice without throwing when the disk is full, and keeps it for the run', () => {
  mmkv.__failWrites(true)

  expect(() => storeThemePreference('dark')).not.toThrow()
  expect(storedThemePreference()).toBe('dark')
})

it('lets a later write that lands replace the held choice', () => {
  mmkv.__failWrites(true)
  storeThemePreference('dark')
  mmkv.__failWrites(false)
  storeThemePreference('light')

  expect(storedThemePreference()).toBe('light')
})
