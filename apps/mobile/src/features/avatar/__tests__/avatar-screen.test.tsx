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
const mockRefetch = jest.fn()
let mockStored: unknown
let mockFresh = true
let mockEntitled = false
beforeEach(() => {
  mockMutate.mockClear()
  mockRefetch.mockClear()
  mockStored = undefined
  mockFresh = true
  mockEntitled = false
})
jest.mock('@/data', () => ({
  useSettings: () => ({
    data: { avatar: mockStored },
    isPending: false,
    isPaused: false,
    isFetchedAfterMount: mockFresh,
    refetch: mockRefetch,
  }),
  useProfile: () => ({ data: { sex: 'female' }, isPending: false, isPaused: false }),
  useEntitlement: () => ({ entitled: mockEntitled, loading: false, unknown: false }),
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
  expect(mockRefetch).toHaveBeenCalled()
})

it('saves every slot of the default for a Pro account that never saved', async () => {
  mockEntitled = true
  await renderScreen()
  await userEvent.setup().press(screen.getByRole('button', { name: 'Save' }))
  expect(mockMutate.mock.calls[0][0].avatar).toEqual({
    base: 'girl',
    hair: expect.any(String),
    face: null,
    top: expect.any(String),
    bottom: expect.any(String),
    shoes: expect.any(String),
    headwear: null,
    accessory: null,
    held: null,
  })
})

it('waits for a fresh read before keeping the default', async () => {
  // A cached row from before another phone saved an outfit says there is
  // none; keeping the guess then would write it over the real one.
  mockFresh = false
  await renderScreen()
  await userEvent.setup().press(screen.getByRole('button', { name: 'Save' }))
  expect(mockMutate).not.toHaveBeenCalled()
})

it('keeps Save off for a saved outfit nobody has changed', async () => {
  mockStored = { base: 'girl' }
  await renderScreen()
  await userEvent.setup().press(screen.getByRole('button', { name: 'Save' }))
  expect(mockMutate).not.toHaveBeenCalled()
})
