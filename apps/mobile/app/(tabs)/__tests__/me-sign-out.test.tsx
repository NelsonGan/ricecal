import '@/i18n'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { render, screen, userEvent } from '@/test-utils'
import { ToastProvider } from '@/ui'
import MeScreen from '../me'

const mockSignOut = jest.fn()
jest.mock('@/data', () => {
  const none = () => ({ data: undefined })
  return {
    storedImageSource: () => undefined,
    useAvatarUrl: none,
    useCurrentWeight: () => undefined,
    useEntitlement: () => ({ entitled: true, loading: false, unknown: false }),
    useHealthConnection: none,
    useMealTimes: none,
    useProfile: none,
    useSession: () => ({ session: { user: {} } }),
    useSettings: none,
    useStreak: none,
    useTargets: none,
    useUserId: () => 'cook',
  }
})
jest.mock('@/data/auth', () => ({
  signOut: () => mockSignOut(),
  asAuthProblem: (error: unknown) => error,
}))
jest.mock('@/features/auth', () => ({
  useAuthMessage: jest.requireActual('@/features/auth/useAuthMessage').useAuthMessage,
}))
jest.mock('@/features/paywall', () => ({ usePlanSummary: () => ({ state: 'none', plan: null }) }))
jest.mock('@/features/settings', () => ({ HelpSheet: () => null, Money2TimeSheet: () => null }))
jest.mock('@/ui/ProRing', () => ({ ProRing: () => null }))
jest.mock('@/lib/rating', () => ({ askForRating: jest.fn() }))
jest.mock('@/lib/ota-status', () => ({ useOtaStatus: () => ({ phase: 'idle' }) }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))

it('says why when signing out did not work', async () => {
  mockSignOut.mockRejectedValue({ reason: 'offline' })
  const user = userEvent.setup()
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 393, height: 852 },
        insets: { top: 59, left: 0, right: 0, bottom: 34 },
      }}
    >
      <ToastProvider>
        <MeScreen />
      </ToastProvider>
    </SafeAreaProvider>,
  )
  await user.press(screen.getByText('Sign out'))
  await user.press(screen.getAllByText('Sign out').at(-1) as never)

  expect(mockSignOut).toHaveBeenCalledTimes(1)
  expect(
    await screen.findByText('No connection. Try again when you are back online.'),
  ).toBeOnTheScreen()
})
