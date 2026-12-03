import { SafeAreaProvider } from 'react-native-safe-area-context'

import '@/i18n'
import { act, render, screen, userEvent } from '@/test-utils'
import { Button } from '@/ui'
import { useStartWorkoutSheet } from '../StartWorkoutSheet'

/**
 * Today's "Start workout" asks which workout before it opens the logger.
 *
 * It used to start a blank one at once, so somebody with a push day saved had
 * to add every exercise again. What is pinned: a routine starts with its own
 * exercises and counts as a routine start, the empty choice is still there,
 * and nothing starts until the sheet has gone (the logger is a screen, and
 * pushing one while the sheet's modal leaves presents nothing on iOS).
 */

const mockStart = jest.fn()
const mockPush = jest.fn()
let mockRoutines: { data?: unknown[]; isPending: boolean; isPaused: boolean; isError: boolean }

jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('@/data', () => ({ useRoutines: () => mockRoutines }))
jest.mock('../library', () => ({ useExerciseLibrary: () => ({ byId: () => undefined }) }))
jest.mock('../start', () => ({
  ...jest.requireActual('../start'),
  useWorkoutStarter: () => ({ start: mockStart, dialog: null, running: false }),
}))

const user = userEvent.setup()

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
}

const PUSH_DAY = {
  id: 'r1',
  name: 'Push day',
  exercises: [
    {
      exercise_id: 'bench-press-barbell',
      exercise_name: 'Bench Press (Barbell)',
      tracking: 'weight_reps',
      sets: [{ type: 'normal', weight_kg: 60, reps: 8 }],
    },
  ],
}

function Harness() {
  const picker = useStartWorkoutSheet()
  return (
    <>
      <Button onPress={picker.open}>Open</Button>
      {picker.sheet}
    </>
  )
}

const open = async () => {
  await render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <Harness />
    </SafeAreaProvider>,
  )
  await user.press(screen.getByText('Open'))
}

/** The sheet's window finishing its exit, which the test renderer never does itself. */
const dismissed = () => act(() => screen.getByTestId('sheet-modal').props.onDismiss?.())

beforeEach(() => {
  mockStart.mockClear()
  mockPush.mockClear()
  mockRoutines = { data: [PUSH_DAY], isPending: false, isPaused: false, isError: false }
})

it('starts a routine with its exercises once the sheet has gone', async () => {
  await open()
  expect(screen.getByText('My routines')).toBeOnTheScreen()

  await user.press(screen.getByText('Push day'))
  expect(mockStart).not.toHaveBeenCalled()

  await dismissed()
  expect(mockStart).toHaveBeenCalledTimes(1)
  expect(mockStart.mock.calls[0][0]).toMatchObject({
    name: 'Push day',
    source: 'routine',
    routineId: 'r1',
    plans: [expect.objectContaining({ exerciseId: 'bench-press-barbell' })],
  })
})

it('still offers an empty workout, counted as Today’s', async () => {
  await open()
  await user.press(screen.getByText('Start empty workout'))
  await dismissed()
  expect(mockStart).toHaveBeenCalledWith(expect.objectContaining({ source: 'today' }))
  expect(mockStart.mock.calls[0][0].plans).toBeUndefined()
})

it('points somebody with no routines at the templates', async () => {
  mockRoutines = { data: [], isPending: false, isPaused: false, isError: false }
  await open()
  expect(screen.getByText('No routines yet')).toBeOnTheScreen()

  await user.press(screen.getByText('Explore templates'))
  await dismissed()
  expect(mockPush).toHaveBeenCalledWith('/workout/templates')
  expect(mockStart).not.toHaveBeenCalled()
})

it('says the routines could not load rather than that there are none', async () => {
  mockRoutines = { data: undefined, isPending: false, isPaused: false, isError: true }
  await open()
  expect(screen.queryByText('No routines yet')).toBeNull()
  expect(screen.getByText('Start empty workout')).toBeOnTheScreen()
})
