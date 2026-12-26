import { onlineManager, QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react-native'
import type { ReactNode } from 'react'

import { keys } from '../keys'
import {
  forgetHeartOutbox,
  getHeartOutbox,
  queueHeartTrace,
  useHeartRateOutbox,
} from '../workout-heart'

/**
 * The watch's trace fills in its workout's calories and its Health copy, and
 * usually lands after Today has read the workout without them.
 */

const mockRpc = jest.fn()
jest.mock('@/lib/supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => mockRpc(...args) },
}))
jest.mock('../session', () => ({ useIdentity: () => ({ userId: 'runner' }) }))

const DAY = '2026-12-01'
const trace = (workoutId: string) => ({
  workoutId,
  startedAt: Date.parse('2026-12-01T10:00:00Z'),
  intervalS: 5,
  bpm: [100, 120],
  activeKcal: 240,
  healthWorkoutId: `hk-${workoutId}`,
})
const saved = { data: 'saved', error: null }

let finish: () => Promise<void> = async () => {}
/** The outbox beside three screens that read the workout. */
async function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const today = jest.fn(async () => [{ id: 'w1' }])
  const page = jest.fn(async () => ({ id: 'w1' }))
  const board = jest.fn(async () => ({ entries: [] }))
  const { unmount } = await renderHook(
    () => {
      useHeartRateOutbox()
      const staleTime = 300_000
      useQuery({ queryKey: keys.workoutsOn('runner', DAY), queryFn: today, staleTime })
      useQuery({ queryKey: keys.workout('runner', 'w1'), queryFn: page, staleTime })
      useQuery({
        queryKey: [...keys.groups('runner'), 'group_board', { p_group_id: 'g1' }],
        queryFn: board,
        staleTime,
      })
    },
    { wrapper },
  )
  finish = async () => {
    await unmount()
    client.clear()
  }
  await pass(0)
  return { today, page, board }
}
const pass = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)))

beforeEach(() => {
  jest.useFakeTimers()
  mockRpc.mockReset()
  onlineManager.setOnline(true)
})
afterEach(async () => {
  await finish()
  forgetHeartOutbox('runner')
  jest.useRealTimers()
})

it('reads every view of the workouts again, once for all the traces sent', async () => {
  mockRpc.mockResolvedValue(saved)
  const reads = await open()
  onlineManager.setOnline(false)
  queueHeartTrace('runner', trace('w1'))
  queueHeartTrace('runner', trace('w2'))
  await pass(0)
  expect(mockRpc).not.toHaveBeenCalled()
  onlineManager.setOnline(true)
  await pass(0)
  expect(mockRpc).toHaveBeenCalledTimes(2)
  expect(reads.today).toHaveBeenCalledTimes(2)
  expect(reads.page).toHaveBeenCalledTimes(2)
  expect(reads.board).toHaveBeenCalledTimes(2)
  expect(getHeartOutbox('runner')).toEqual([])
})

it('keeps the trace and reads nothing again while the workout is not on the server', async () => {
  mockRpc.mockResolvedValue({ data: 'missing', error: null })
  const reads = await open()
  await act(async () => queueHeartTrace('runner', trace('w1')))
  await pass(0)
  expect(mockRpc).toHaveBeenCalledWith('save_workout_heart_rate', expect.anything())
  expect(getHeartOutbox('runner')).toHaveLength(1)
  for (const read of Object.values(reads)) expect(read).toHaveBeenCalledTimes(1)
})

it.each([
  ['got no answer in time', () => new Promise(() => {}), 15_000],
  ['failed on the way', async () => ({ data: null, error: { code: '' } }), 0],
])('sends a trace again when it %s', async (_how, answer, wait) => {
  mockRpc.mockImplementationOnce(answer).mockResolvedValue(saved)
  const reads = await open()
  await act(async () => queueHeartTrace('runner', trace('w1')))
  await pass(wait)
  expect(mockRpc).toHaveBeenCalledTimes(1)
  expect(reads.today).toHaveBeenCalledTimes(1)
  await pass(30_000)
  expect(mockRpc).toHaveBeenCalledTimes(2)
  expect(reads.today).toHaveBeenCalledTimes(2)
  expect(getHeartOutbox('runner')).toEqual([])
})
