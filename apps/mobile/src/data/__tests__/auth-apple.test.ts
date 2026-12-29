import { signInWithApple } from '../auth'

/**
 * Apple gives the name to the app, once, and the server has already named the
 * account by then. So the name has to be written over that placeholder, and
 * over nothing somebody chose.
 */

const mockSignIn = jest.fn()
jest.mock('expo-apple-authentication', () => ({
  isAvailableAsync: jest.fn(),
  signInAsync: (...args: unknown[]) => mockSignIn(...args),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}))

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { scheme: 'ricecal' } },
}))

jest.mock('@/lib/analytics', () => ({ forgetPerson: jest.fn(), track: jest.fn() }))

const mockOr = jest.fn()
const mockEq = jest.fn(() => ({ or: mockOr }))
const mockUpdate = jest.fn(() => ({ eq: mockEq }))
jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      signInWithIdToken: jest.fn(async () => ({ data: {}, error: null })),
      getSession: jest.fn(async () => ({ data: { session: null } })),
      getUser: jest.fn(async () => ({ data: { user: { id: 'cook' } } })),
    },
    from: jest.fn(() => ({ update: mockUpdate })),
  },
}))

beforeEach(() => {
  jest.clearAllMocks()
  mockOr.mockResolvedValue({ error: null })
})

it('writes the name Apple gave over the one the account was made with', async () => {
  mockSignIn.mockResolvedValue({
    identityToken: 'token',
    fullName: { givenName: 'Mei', familyName: 'Tan' },
  })
  await signInWithApple()
  expect(mockUpdate).toHaveBeenCalledWith({ display_name: 'Mei Tan' })
  expect(mockEq).toHaveBeenCalledWith('id', 'cook')
  expect(mockOr).toHaveBeenCalledWith('display_name.eq."",display_name.like.user.*')
})

it('trims the name and cuts it to what the profile holds', async () => {
  mockSignIn.mockResolvedValue({
    identityToken: 'token',
    fullName: { givenName: '  Mei ', familyName: `${'🍚'.repeat(80)} ` },
  })
  await signInWithApple()
  expect(mockUpdate).toHaveBeenCalledWith({ display_name: `Mei ${'🍚'.repeat(56)}` })
})

it('writes nothing when Apple gave a blank name', async () => {
  mockSignIn.mockResolvedValue({
    identityToken: 'token',
    fullName: { givenName: ' ', familyName: '' },
  })
  await signInWithApple()
  expect(mockUpdate).not.toHaveBeenCalled()
})

it('signs in without the name when it cannot be saved, and does not log it', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
  mockOr.mockResolvedValue({ error: { code: '23514', message: 'Failing row contains (Mei Tan)' } })
  mockSignIn.mockResolvedValue({
    identityToken: 'token',
    fullName: { givenName: 'Mei', familyName: 'Tan' },
  })
  await expect(signInWithApple()).resolves.toBeUndefined()
  expect(warn).toHaveBeenCalledTimes(1)
  expect(JSON.stringify(warn.mock.calls)).toContain('23514')
  expect(JSON.stringify(warn.mock.calls)).not.toContain('Mei')
  warn.mockRestore()
})

it('writes nothing when Apple gave no name', async () => {
  mockSignIn.mockResolvedValue({ identityToken: 'token', fullName: null })
  await signInWithApple()
  expect(mockUpdate).not.toHaveBeenCalled()
})
