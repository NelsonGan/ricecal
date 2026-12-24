import { Skia } from '@shopify/react-native-skia'
import { useState } from 'react'

import '@/i18n'
import { act, fireEvent, render, screen, userEvent, waitFor } from '@/test-utils'
import { ToastProvider } from '@/ui'
import { titleParts } from '../calendar/CalendarPage'
import { asCalendarDesign, CALENDAR_DESIGNS, setCalendarDesign } from '../calendar/designs'
import { weekNumber } from '../calendar/KudaPage'
import { MonthCalendar } from '../MonthCalendar'

/**
 * The month as a pad of paper. The turn itself is drawn by Skia and is not
 * here; what is, is everything the pages say and lead to, on every design.
 */

const TODAY = '2026-08-19'

jest.mock('expo-router/react-navigation', () => ({ useIsFocused: () => true }))

// Reduced motion takes the path with no picture in it: the month just changes.
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('react-native-reanimated'),
  useReducedMotion: () => true,
}))

// Drawn by Skia, which Jest has none of.
jest.mock('../calendar/CurlCanvas', () => ({ CurlCanvas: () => null }))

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
  onSelect.mockClear()
  onMonth.mockClear()
  setCalendarDesign('someone', 'spiral')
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

it('turns to a month set from outside', async () => {
  await render(<Harness />)
  await act(async () => setMonth('2026-05-01'))
  expect(await screen.findByLabelText(/31 May/)).toBeOnTheScreen()
  await act(async () => setMonth('2026-08-01'))
  expect(await screen.findByLabelText(/31 August/)).toBeOnTheScreen()
})

it('changes design from the sheet under it', async () => {
  await render(<Harness />)
  await user.press(screen.getByLabelText('Calendar design'))
  // The button, then the group of choices, which is not itself focusable.
  const choices = screen.getAllByLabelText('Calendar design').at(-1) as ReturnType<
    typeof screen.getByLabelText
  >
  await fireEvent(choices, 'layout', { nativeEvent: { layout: { width: 350 } } })
  expect(screen.getByRole('radio', { name: 'Spiral' })).toBeChecked()
  await user.press(screen.getByRole('radio', { name: 'Kopitiam' }))
  expect(screen.getByRole('radio', { name: 'Kopitiam' })).toBeChecked()
  expect(screen.getByRole('radio', { name: 'Spiral' })).not.toBeChecked()
})

it.each(CALENDAR_DESIGNS)('says and does the same on %s', async (design) => {
  setCalendarDesign('someone', design)
  await render(<Harness />)
  await user.press(screen.getByLabelText(/3 August.*under.*workout logged/i))
  expect(onSelect).toHaveBeenCalledWith('2026-08-03')
  expect(
    screen.getAllByLabelText(/ August/).filter((node) => node.props.accessibilityState),
  ).toHaveLength(31)
  expect(screen.getByLabelText('The month before')).toBeEnabled()
})

it('falls back to the first design for one it does not know', () => {
  expect(asCalendarDesign('neon')).toBe(CALENDAR_DESIGNS[0])
  expect(asCalendarDesign(undefined)).toBe(CALENDAR_DESIGNS[0])
  expect(asCalendarDesign('night')).toBe('night')
})

it('numbers a column that holds only a Sunday by the week it opens', () => {
  // 27 December 2026 closes ISO week 52, and heads the column of week 53.
  expect(weekNumber('2026-12-27', 0)).toBe(53)
  expect(weekNumber('2026-12-21', 1)).toBe(52)
  expect(weekNumber('2026-12-01', 2)).toBe(49)
})

it('tells the year from the month in either order', () => {
  expect(titleParts('August 2026')).toEqual([
    { text: 'August ', isYear: false },
    { text: '2026', isYear: true },
  ])
  expect(titleParts('2026年8月')).toEqual([
    { text: '2026年', isYear: true },
    { text: '8月', isYear: false },
  ])
})
