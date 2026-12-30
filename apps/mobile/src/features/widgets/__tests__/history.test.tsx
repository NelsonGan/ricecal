import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react-native'
import type { ReactNode } from 'react'

import { keys } from '@/data/keys'
import { useWidgetSnapshot } from '../useWidgetSnapshot'

/**
 * The days behind today on a morning they cannot be asked for. Each day has a range of
 * its own in the cache, so a new day starts with none, and a document published
 * without it blanks four widgets that were right a moment before.
 */

const USER = 'eater'
const YESTERDAY = '2026-09-15'
const TODAY = '2026-09-16'

const mockRpc = jest.fn()
jest.mock('@/lib/supabase', () => ({
  supabase: { rpc: (name: string, args: unknown) => mockRpc(name, args) },
}))
jest.mock('@/data/session', () => ({ useUserId: () => 'eater' }))
jest.mock('@/lib/analytics', () => ({ track: jest.fn(), setPersonProps: jest.fn() }))
jest.mock('@/theme/useTheme', () => ({ useTheme: () => ({ preference: 'system' }) }))
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }))

let mockEntries: unknown[] = []
jest.mock('@/data', () => {
  const day = jest.requireActual('@/data/day')
  const settled = { isPending: false, isPaused: false }
  return {
    ...day,
    burnedKcal: () => 0,
    useUserId: () => 'eater',
    useEntitlement: () => ({ entitled: true, loading: false, unknown: false }),
    useSelectedDate: () => ({ todayKey: '2026-09-16' }),
    useDay: () => settled,
    useDayLog: () => ({ entries: mockEntries, waterMl: 0 }),
    useActivityDay: () => ({ ...settled, data: null }),
    useSettings: () => ({ ...settled, data: null }),
    useTargets: () => ({ ...settled, data: null }),
    useWeighIns: () => ({ ...settled, data: [] }),
  }
})

const mark = (date: string, entryCount = 1) => ({
  date,
  entryCount,
  kcal: 1500,
  goalKcal: 2000,
  activeKcal: 0,
})
const plate = (date: string) => ({ date, name: 'Laksa', icon: { set: 'food', name: 'laksa' } })

const clients: QueryClient[] = []

/** The cache as yesterday left it. */
function morning(yesterday = mark(YESTERDAY)) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  clients.push(client)
  const at = { updatedAt: new Date(`${YESTERDAY}T20:00:00`).getTime() }
  client.setQueryData(
    keys.dayMarks(USER, '2026-03-23', YESTERDAY),
    { '2026-09-14': mark('2026-09-14'), [YESTERDAY]: yesterday },
    at,
  )
  client.setQueryData(
    keys.dayPlates(USER, '2026-08-04', YESTERDAY),
    { [YESTERDAY]: plate(YESTERDAY) },
    at,
  )
  client.setQueryData(keys.streak(USER), { current: 5, best: 9 }, at)
  return client
}

const open = (client: QueryClient) =>
  renderHook(() => useWidgetSnapshot({ marksOnScreen: true, platesOnScreen: true }), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })

beforeEach(() => {
  mockEntries = []
  mockRpc.mockReset()
  onlineManager.setOnline(false)
})

afterEach(() => {
  for (const client of clients.splice(0)) client.clear()
  onlineManager.setOnline(true)
})

it('draws the days it last had when a new day opens offline', async () => {
  const { result } = await open(morning())
  const { snapshot } = result.current

  expect(snapshot?.streak?.days).toBe('5')
  expect(snapshot?.streak?.week.slice(0, 3).map((day) => day.state)).toEqual([
    'hit',
    'hit',
    'today',
  ])
  expect(snapshot?.rhythm?.weeks.at(-1)?.slice(0, 3)).toEqual([2, 2, 0])
  expect(snapshot?.calendar?.cells.find((cell) => cell.day === '15')?.art).toBe('food__laksa')
  expect(snapshot?.plate?.name).toBe('Laksa')
})

it('draws them too when the read fails', async () => {
  onlineManager.setOnline(true)
  mockRpc.mockResolvedValue({ data: null, error: { message: 'timeout', code: '57014' } })
  const client = morning()
  const { result } = await open(client)
  await waitFor(() =>
    expect(client.getQueryState(keys.dayMarks(USER, '2026-03-23', TODAY))?.status).toBe('error'),
  )

  expect(result.current.snapshot?.rhythm).not.toBeNull()
  expect(result.current.snapshot?.plate?.name).toBe('Laksa')
})

it('gives way to the answer for today once it comes', async () => {
  const { result } = await open(morning())
  expect(result.current.snapshot?.plate?.name).toBe('Laksa')

  mockRpc.mockImplementation(async (name: string) => ({
    error: null,
    data:
      name === 'day_plates'
        ? [
            {
              at: YESTERDAY,
              food_name: 'Rojak',
              icon_set: 'food',
              icon_name: 'rojak',
              photo_path: null,
            },
          ]
        : name === 'day_marks'
          ? [{ at: YESTERDAY, entry_count: 1, kcal: 2400, goal_kcal: 2000, active_kcal: 0 }]
          : [{ current_days: 6, best_days: 9 }],
  }))
  await act(async () => onlineManager.setOnline(true))

  await waitFor(() => expect(result.current.snapshot?.plate?.name).toBe('Rojak'))
  // Monday is not in the new answer, and Tuesday went over.
  expect(result.current.snapshot?.rhythm?.weeks.at(-1)?.slice(0, 3)).toEqual([0, 4, 0])
})

it('ends a run that yesterday did not carry on, which the last answer still counted', async () => {
  const { result } = await open(morning(mark(YESTERDAY, 0)))
  expect(result.current.snapshot?.streak?.days).toBe('0')
})

it('starts a run again with a meal today', async () => {
  mockEntries = [{ foodName: 'Kaya toast', macros: { kcal: 300, carbs: 0, protein: 0, fat: 0 } }]
  const { result } = await open(morning(mark(YESTERDAY, 0)))
  expect(result.current.snapshot?.streak?.days).toBe('1')
})

it('takes no page of the calendar for the days behind today', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  clients.push(client)
  // Half a year back, so it starts before the widgets' own range does.
  client.setQueryData(keys.dayMarks(USER, '2026-03-01', '2026-03-31'), {
    '2026-03-30': mark('2026-03-30'),
  })
  client.setQueryData(keys.dayPlates(USER, '2026-07-01', '2026-07-31'), {
    '2026-07-30': plate('2026-07-30'),
  })
  client.setQueryData(keys.streak(USER), { current: 5, best: 9 })
  const { result } = await open(client)

  expect(result.current.snapshot?.streak).toBeUndefined()
  expect(result.current.snapshot?.rhythm).toBeNull()
})
