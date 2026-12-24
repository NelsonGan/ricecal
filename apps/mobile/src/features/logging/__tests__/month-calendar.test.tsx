import { Skia } from '@shopify/react-native-skia'
import { useState } from 'react'

import '@/i18n'
import { act, fireEvent, render, screen, userEvent, waitFor } from '@/test-utils'
import { ToastProvider } from '@/ui'
import { titleParts } from '../calendar/CalendarPage'
import type { PageTurn } from '../calendar/pageTurn'
import { MonthCalendar } from '../MonthCalendar'

/**
 * The month as a pad of paper. The turn itself is drawn by Skia and is not
 * here; what is, is everything the pages say and lead to.
 */

const TODAY = '2026-08-19'

let mockFocused = true
jest.mock('expo-router/react-navigation', () => ({ useIsFocused: () => mockFocused }))

// Reduced motion takes the path with no picture in it: the month just changes.
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('react-native-reanimated'),
  useReducedMotion: () => true,
}))

// Drawn by Skia, which Jest has none of.
let mockTurn: PageTurn
jest.mock('../calendar/CurlCanvas', () => ({
  CurlCanvas: ({ turn }: { turn: PageTurn }) => {
    mockTurn = turn
    return null
  },
}))

const mockMark = (kcal: number) => ({ entryCount: 1, kcal, goalKcal: 2000, activeKcal: 0 })

jest.mock('@/data', () => {
  const { dateKey } = jest.requireActual('@/data/client')
  return {
    dateKey,
    storedImageSource: () => undefined,
    useDayMarks: () => ({
      data: { '2026-08-03': mockMark(1800), '2026-08-04': mockMark(2600) },
      isSuccess: true,
    }),
    useDayPlates: () => ({
      data: {
        '2026-08-03': { date: '2026-08-03', name: 'Laksa', icon: { set: 'dishes', name: 'laksa' } },
      },
    }),
    useMealPhotoUrl: () => ({ data: undefined, isLoading: false }),
    useOutbox: () => [],
    useSettings: () => ({ data: { activity_extends_budget: true } }),
    useUserId: () => 'someone',
    useWorkoutDates: () => ({ data: { '2026-08-03': ['a', 'b'] } }),
  }
})

const onSelect = jest.fn()
const onMonth = jest.fn()
let setMonth: (month: string) => void

function Harness() {
  const [month, set] = useState('2026-08-01')
  setMonth = set
  return (
    <ToastProvider>
      <MonthCalendar
        month={month}
        onMonthChange={(next) => {
          onMonth(next)
          set(next)
        }}
        onSelect={onSelect}
        today={TODAY}
      />
    </ToastProvider>
  )
}

const user = userEvent.setup()

beforeEach(() => {
  mockFocused = true
  onSelect.mockClear()
  onMonth.mockClear()
  jest
    .spyOn(Skia.Surface, 'Make')
    .mockReturnValue({ makeImageSnapshot: () => ({}) } as ReturnType<typeof Skia.Surface.Make>)
})

it('opens the day that is tapped, and says how it went', async () => {
  await render(<Harness />)
  await user.press(screen.getByLabelText(/3 August.*under.*workout logged/i))
  expect(onSelect).toHaveBeenCalledWith('2026-08-03')
  expect(screen.getByLabelText(/20 August/)).toBeDisabled()
})

it('counts the month under the page', async () => {
  await render(<Harness />)
  expect(screen.getByLabelText('1 Under goal')).toBeOnTheScreen()
  expect(screen.getByLabelText('1 Over goal')).toBeOnTheScreen()
  // The 1st to the 18th, less the two logged. Today is not over yet.
  expect(screen.getByLabelText('16 Not logged')).toBeOnTheScreen()
  expect(screen.getByLabelText('2 Workouts')).toBeOnTheScreen()
})

it('turns back with the arrow, and not past this month', async () => {
  await render(<Harness />)
  expect(screen.getByLabelText('The month after')).toBeDisabled()
  await user.press(screen.getByLabelText('The month before'))
  await waitFor(() => expect(onMonth).toHaveBeenCalledWith('2026-07-01'))
  expect(await screen.findByLabelText(/31 July/)).toBeOnTheScreen()
})

it('goes a month for every tap, also while a page is turning', async () => {
  await render(<Harness />)
  const back = screen.getByLabelText('The month before')
  for (let tap = 0; tap < 5; tap += 1) await fireEvent.press(back)
  expect(await screen.findByLabelText(/31 March/)).toBeOnTheScreen()
  expect(onMonth).toHaveBeenLastCalledWith('2026-03-01')
})

it('turns back after more taps than there are months ahead', async () => {
  await render(<Harness />)
  await user.press(screen.getByLabelText('The month before'))
  await screen.findByLabelText(/31 July/)
  await waitFor(() => expect(screen.getByLabelText('The month after')).toBeEnabled())
  const on = screen.getByLabelText('The month after')
  const back = screen.getByLabelText('The month before')
  for (let tap = 0; tap < 3; tap += 1) await fireEvent.press(on)
  await fireEvent.press(back)
  await waitFor(() =>
    expect(onMonth.mock.calls.flat()).toEqual(['2026-07-01', '2026-08-01', '2026-07-01']),
  )
})

it('draws the canvas again when its screen comes back', async () => {
  const { rerender } = await render(<Harness />)
  mockFocused = false
  await rerender(<Harness />)
  expect(mockTurn.redraw.value).toBe(0)
  mockFocused = true
  await rerender(<Harness />)
  await waitFor(() => expect(mockTurn.redraw.value).toBe(1))
})

it('turns to a month set from outside', async () => {
  await render(<Harness />)
  await act(async () => setMonth('2026-05-01'))
  expect(await screen.findByLabelText(/31 May/)).toBeOnTheScreen()
  await act(async () => setMonth('2026-08-01'))
  expect(await screen.findByLabelText(/31 August/)).toBeOnTheScreen()
})

it('tells the year from the month in either order', () => {
  expect(titleParts('August 2026')).toEqual([
    { text: 'August', isYear: false },
    { text: '2026', isYear: true },
  ])
  expect(titleParts('2026年8月')).toEqual([
    { text: '2026年', isYear: true },
    { text: '8月', isYear: false },
  ])
})
