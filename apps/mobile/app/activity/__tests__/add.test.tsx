import '@/i18n'
import { render, screen, userEvent } from '@/test-utils'
import { ToastProvider } from '@/ui'
import AddActivityScreen from '../add'

/**
 * Adding an activity by hand. What is pinned is the save: one id for the page,
 * so a save whose reply was lost and is tapped again lands on the same row
 * instead of counting the calories twice, and one save per tap however fast
 * the taps come.
 */

type Options = { onSuccess?: () => void; onError?: () => void; onSettled?: () => void }
const mockMutate = jest.fn<void, [{ id: string; kind: string; kcal: number }, Options]>()
const mockParams: { id?: string; date?: string } = { date: '2026-11-28' }

jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams }))
jest.mock('@/lib/navigation', () => ({ useBack: () => jest.fn() }))
jest.mock('@/lib/online', () => ({ useOnline: () => true }))
jest.mock('@/data', () => ({
  dateKey: jest.requireActual('@/data/client').dateKey,
  useActivitySession: () => ({
    data: undefined,
    isPending: false,
    isPaused: false,
    isError: false,
  }),
  useDeleteActivitySession: () => ({ mutateAsync: jest.fn() }),
  useSaveManualActivity: () => ({ mutate: mockMutate, isPending: false }),
}))
jest.mock('@/features/workouts', () => ({
  useDeleteConfirm: () => ({ button: () => null, dialog: null }),
  useEnergyBody: () => ({ weightKg: 70, restingKcalPerDay: 1680 }),
  WheelSheet: () => null,
}))

const user = userEvent.setup()

beforeEach(() => mockMutate.mockReset())

async function fillIn() {
  await render(
    <ToastProvider>
      <AddActivityScreen />
    </ToastProvider>,
  )
  await user.press(screen.getByText('Choose an activity'))
  await user.press(screen.getByText('Badminton'))
  await user.press(screen.getByText(/Use estimate/))
}

it('saves the activity picked, with the calories filled in', async () => {
  await fillIn()
  await user.press(screen.getByText('Add'))
  expect(mockMutate).toHaveBeenCalledTimes(1)
  expect(mockMutate.mock.calls[0][0]).toMatchObject({ kind: 'badminton', kcal: 158 })
})

it('sends a save tapped again after a failure under the same id', async () => {
  await fillIn()
  await user.press(screen.getByText('Add'))
  const first = mockMutate.mock.calls[0]
  first[1].onError?.()
  first[1].onSettled?.()
  await user.press(screen.getByText('Add'))
  expect(mockMutate).toHaveBeenCalledTimes(2)
  expect(mockMutate.mock.calls[1][0].id).toBe(first[0].id)
})

it('sends one save for two taps while the first is on its way', async () => {
  await fillIn()
  await user.press(screen.getByText('Add'))
  await user.press(screen.getByText('Add'))
  expect(mockMutate).toHaveBeenCalledTimes(1)
})
