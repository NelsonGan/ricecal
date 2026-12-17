import { currentLanguage, setLanguage, storedLanguage } from '@/i18n'

/**
 * A phone with no room left. MMKV throws from `set`, and `setLanguage` runs
 * from a tap: onboarding's Continue and the preferences picker. A throw there
 * is uncaught and closes a release build, so somebody with a full phone could
 * never get past the first onboarding question (PostHog: MMKV.set failed for
 * "language", 1.4.2).
 */

const mmkv = jest.requireMock('react-native-mmkv') as { __failWrites: (on: boolean) => void }

afterEach(() => {
  mmkv.__failWrites(false)
  setLanguage('en')
})

it('switches language without throwing when the disk is full', () => {
  mmkv.__failWrites(true)

  expect(() => setLanguage('ms')).not.toThrow()
  expect(currentLanguage()).toBe('ms')
})

it('remembers the unsaved choice for the rest of the run', () => {
  // Onboarding reads it back when somebody walks back to the language screen.
  mmkv.__failWrites(true)
  setLanguage('th')

  expect(storedLanguage()).toBe('th')
})

it('lets a later write that lands replace the held choice', () => {
  mmkv.__failWrites(true)
  setLanguage('th')
  mmkv.__failWrites(false)
  setLanguage('ja')

  expect(storedLanguage()).toBe('ja')
})
