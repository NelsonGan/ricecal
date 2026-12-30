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
const read = { isPending: false, isPaused: false, isError: false, data: {} as unknown }
let mockDay = read
let mockTargets: { data: unknown } = { data: null }
let mockActivity: { data: unknown } = { data: null }
jest.mock('@/data', () => {
  const day = jest.requireActual('@/data/day')
  const settled = { isPending: false, isPaused: false }
  return {
    ...day,
    burnedKcal: () => 0,
    useUserId: () => 'eater',
    useEntitlement: () => ({ entitled: true, loading: false, unknown: false }),
    useSelectedDate: () => ({ todayKey: '2026-09-16' }),
    useDay: () => mockDay,
    useDayLog: () => ({ entries: mockEntries, waterMl: 0 }),
    useActivityDay: () => ({ ...settled, ...mockActivity }),
    useSettings: () => ({ ...settled, data: null }),
    useTargets: () => ({ ...settled, ...mockTargets }),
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

const open = (client: QueryClient, onScreen = true) =>
  renderHook(() => useWidgetSnapshot({ marksOnScreen: onScreen, platesOnScreen: onScreen }), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })

beforeEach(() => {
  mockEntries = []
  mockDay = read
  mockTargets = { data: null }
  mockActivity = { data: null }
  mockRpc.mockReset()
  onlineManager.setOnline(false)
})

afterEach(() => {
  jest.restoreAllMocks()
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

const MEAL = {
  foodName: 'Kaya toast',
  icon: { set: 'food', name: 'kaya-toast' },
  macros: { kcal: 300, carbs: 0, protein: 0, fat: 0 },
}

it('adds a meal today to what the last answers had without it', async () => {
  mockEntries = [MEAL, { ...MEAL, foodName: 'Kopi', macros: { ...MEAL.macros, kcal: 90 } }]
  const { result } = await open(morning())
  const { snapshot } = result.current
  expect(snapshot?.streak?.days).toBe('6')
  expect(snapshot?.streak?.week[2]?.state).toBe('hit')
  // The bigger of the two, as the server picks it.
  expect(snapshot?.calendar?.cells.find((cell) => cell.day === '16')?.art).toBe('food__kaya-toast')
})

it('keeps the last plate alone when yesterday was empty as far as this phone knew', async () => {
  // Read before yesterday was over, so dinner may have come after it.
  const { result } = await open(morning(mark(YESTERDAY, 0)))
  const { snapshot } = result.current
  expect(snapshot?.plate?.name).toBe('Laksa')
  expect(snapshot?.streak).toBeUndefined()
  expect(snapshot?.rhythm).toBeNull()
  expect(snapshot?.calendar).toBeUndefined()
})

describe('with today read and the streak not', () => {
  const answerMarks = (yesterday: number) => {
    onlineManager.setOnline(true)
    mockRpc.mockImplementation(async (name: string) =>
      name === 'day_marks'
        ? {
            error: null,
            data: [
              { at: YESTERDAY, entry_count: yesterday, kcal: 0, goal_kcal: 2000, active_kcal: 0 },
            ],
          }
        : { data: null, error: { message: 'timeout', code: '57014' } },
    )
  }

  it('ends a run that yesterday did not carry on, which the last answer still counted', async () => {
    answerMarks(0)
    const { result } = await open(morning())
    await waitFor(() => expect(result.current.snapshot?.streak?.days).toBe('0'))
  })

  it('starts it again with a meal today', async () => {
    mockEntries = [MEAL]
    answerMarks(0)
    const { result } = await open(morning())
    await waitFor(() => expect(result.current.snapshot?.streak?.days).toBe('1'))
  })
})

it('takes the run as it is once it is answered today, though the number is the same', async () => {
  mockEntries = [MEAL]
  const { result } = await open(morning())
  expect(result.current.snapshot?.streak?.days).toBe('6')

  // The server had today's meal in it already. The marks still cannot be had.
  mockRpc.mockImplementation(async (name: string) =>
    name === 'logging_streak'
      ? { error: null, data: [{ current_days: 5, best_days: 9 }] }
      : { data: null, error: { message: 'timeout', code: '57014' } },
  )
  jest.spyOn(Date, 'now').mockReturnValue(new Date(`${TODAY}T08:00:00`).getTime())
  await act(async () => onlineManager.setOnline(true))
  await waitFor(() => expect(result.current.snapshot?.streak?.days).toBe('5'))
})

it('lends no answer older than yesterday, whose missing days would read as missed', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  clients.push(client)
  client.setQueryData(keys.dayMarks(USER, '2026-03-23', '2026-09-14'), {
    '2026-09-14': mark('2026-09-14'),
  })
  client.setQueryData(keys.dayPlates(USER, '2026-08-03', '2026-09-14'), {
    '2026-09-14': plate('2026-09-14'),
  })
  client.setQueryData(keys.streak(USER), { current: 5, best: 9 })
  const { result } = await open(client)

  expect(result.current.snapshot?.streak).toBeUndefined()
  expect(result.current.snapshot?.rhythm).toBeNull()
})

it('has a meal today in it before a widget that draws the history is placed', async () => {
  // With none on the home screen the history is read once a day and left to go stale, so
  // this is what a Pro widget placed after lunch draws until the app is next opened.
  const client = morning()
  client.setQueryData(keys.dayMarks(USER, '2026-03-23', TODAY), { [YESTERDAY]: mark(YESTERDAY) })
  client.setQueryData(keys.dayPlates(USER, '2026-08-05', TODAY), { [YESTERDAY]: plate(YESTERDAY) })
  mockEntries = [MEAL]
  const { result } = await open(client, false)
  const { snapshot } = result.current

  expect(snapshot?.streak?.week[2]?.state).toBe('hit')
  expect(snapshot?.calendar?.cells.find((cell) => cell.day === '16')?.art).toBe('food__kaya-toast')
})

it('drops a meal deleted since the history was read', async () => {
  const client = morning()
  client.setQueryData(keys.dayMarks(USER, '2026-03-23', TODAY), {
    [YESTERDAY]: mark(YESTERDAY),
    [TODAY]: mark(TODAY),
  })
  client.setQueryData(keys.dayPlates(USER, '2026-08-05', TODAY), { [TODAY]: plate(TODAY) })
  const { result } = await open(client, false)
  const { snapshot } = result.current

  expect(snapshot?.streak?.week[2]?.state).toBe('today')
  expect(snapshot?.calendar?.cells.find((cell) => cell.day === '16')?.art).toBe('')
})

describe('with today in the history', () => {
  const answered = (today: Partial<ReturnType<typeof mark>> = {}) => {
    const client = morning()
    client.setQueryData(keys.dayMarks(USER, '2026-03-23', TODAY), {
      [YESTERDAY]: mark(YESTERDAY),
      [TODAY]: { ...mark(TODAY), ...today },
    })
    client.setQueryData(keys.dayPlates(USER, '2026-08-05', TODAY), { [TODAY]: plate(TODAY) })
    return client
  }

  it('keeps it while the day has not been read, offline', async () => {
    mockDay = { isPending: true, isPaused: true, isError: false, data: undefined }
    const { result } = await open(answered(), false)
    const { snapshot } = result.current
    expect(snapshot?.streak?.week[2]?.state).toBe('hit')
    expect(snapshot?.calendar?.cells.find((cell) => cell.day === '16')?.art).toBe('food__laksa')
  })

  it('writes nothing over the widgets when the day could not be read', async () => {
    mockDay = { isPending: false, isPaused: false, isError: true, data: undefined }
    const { result } = await open(answered(), false)
    expect(result.current.snapshot).toBeNull()
  })

  it('judges today by the goal and activity it has when theirs are not read', async () => {
    mockTargets = { data: undefined }
    mockActivity = { data: undefined }
    mockEntries = [{ ...MEAL, macros: { ...MEAL.macros, kcal: 2200 } }]
    const { result } = await open(answered({ kcal: 2200, activeKcal: 400 }), false)
    // Inside 2,000 and the 400 moved. Without them it would be over, or not judged.
    expect(result.current.snapshot?.rhythm?.weeks.at(-1)?.[2]).toBe(3)
  })
})
