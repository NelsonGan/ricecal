import { SafeAreaProvider } from 'react-native-safe-area-context'
import { render, screen, userEvent } from '@/test-utils'
import '@/i18n'
import { ToastProvider } from '@/ui'
import { AvatarScreen } from '../AvatarScreen'

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
}

const mockMutate = jest.fn()
let mockStored: unknown
beforeEach(() => {
  mockMutate.mockClear()
  mockStored = undefined
})
jest.mock('@/data', () => ({
  useSettings: () => ({ data: { avatar: mockStored }, isPending: false, isPaused: false }),
  useProfile: () => ({ data: { sex: 'female' }, isPending: false, isPaused: false }),
  useEntitlement: () => ({ entitled: false, loading: false, unknown: false }),
  useUpdateSettings: () => ({ mutate: mockMutate }),
}))
jest.mock('@/features/paywall', () => ({ useRequirePro: () => () => false }))
jest.mock('@/lib/navigation', () => ({ useBack: () => jest.fn() }))
jest.mock('../AvatarFigure', () => ({ AvatarFigure: () => null }))

const renderScreen = () =>
  render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ToastProvider>
        <AvatarScreen />
      </ToastProvider>
    </SafeAreaProvider>,
  )

it('saves the outfit it opened on when none was ever saved', async () => {
  // Nothing saved yet: the figure everyone sees until they choose is a guess
  // from the profile, and keeping it as it is has to be a choice they can make.
  await renderScreen()
  await userEvent.setup().press(screen.getByRole('button', { name: 'Save' }))
  expect(mockMutate).toHaveBeenCalledTimes(1)
  expect(mockMutate.mock.calls[0][0].avatar).toMatchObject({ base: 'girl' })
})

it('keeps Save off for a saved outfit nobody has changed', async () => {
  mockStored = { base: 'girl' }
  await renderScreen()
  await userEvent.setup().press(screen.getByRole('button', { name: 'Save' }))
  expect(mockMutate).not.toHaveBeenCalled()
})
