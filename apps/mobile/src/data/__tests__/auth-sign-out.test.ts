import { onlineManager } from '@tanstack/react-query'
import { signOut } from '../auth'

/** Signing out with no connection, where the token decides whether it can. */

jest.mock('expo-apple-authentication', () => ({ AppleAuthenticationScope: {} }))
jest.mock('expo-linking', () => ({ createURL: (path: string) => path }))
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: {} } }))
const mockForgetPush = jest.fn()
jest.mock('@/lib/push', () => ({ forgetPushToken: () => mockForgetPush() }))
const mockTrack = jest.fn()
jest.mock('@/lib/analytics', () => ({ track: (event: string) => mockTrack(event) }))
const mockSignOut = jest.fn()
let mockSession: { expires_at: number } | null
jest.mock('@/lib/supabase', () => ({
  supabase: { auth: { signOut: () => mockSignOut() } },
  storedSession: () => mockSession,
}))

const inAnHour = () => ({ expires_at: Date.now() / 1000 + 3600 })

beforeEach(() => {
  jest.clearAllMocks()
  mockSession = inAnHour()
})
afterEach(() => onlineManager.setOnline(true))

it('says at once that an expired session needs a connection, and keeps its push token', async () => {
  onlineManager.setOnline(false)
  mockSession = { expires_at: Date.now() / 1000 - 60 }
  await expect(signOut()).rejects.toMatchObject({ reason: 'offline' })
  expect(mockSignOut).not.toHaveBeenCalled()
  expect(mockForgetPush).not.toHaveBeenCalled()
})

it('counts as done when only telling the server failed', async () => {
  onlineManager.setOnline(false)
  mockSignOut.mockImplementation(async () => {
    mockSession = null
    return { error: new Error('Network request failed') }
  })
  await expect(signOut()).resolves.toBeUndefined()
  expect(mockTrack).toHaveBeenCalledWith('Signed Out')
})

it('fails when the session is still there afterwards', async () => {
  mockSignOut.mockResolvedValue({ error: new Error('Network request failed') })
  await expect(signOut()).rejects.toThrow('Network request failed')
  expect(mockTrack).not.toHaveBeenCalled()
})
