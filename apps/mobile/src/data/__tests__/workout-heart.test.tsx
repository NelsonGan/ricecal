import { onlineManager, QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react-native'
import type { ReactNode } from 'react'

import { keys } from '../keys'
import { forgetHeartOutbox, queueHeartTrace, useHeartRateOutbox } from '../workout-heart'

/**
 * The watch's trace fills in its workout's calories and its Health copy, and
 * usually lands after Today has read the workout without them.
 */

let mockAnswer: { data: unknown; error: { code?: string } | null }
jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn(async () => mockAnswer) } }))
jest.mock('../session', () => ({ useIdentity: () => ({ userId: 'runner' }) }))

const DAY = '2026-12-01'
const trace = {
  workoutId: 'w1',
  startedAt: Date.parse('2026-12-01T10:00:00Z'),
  intervalS: 5,
  bpm: [100, 120],
  activeKcal: 240,
  healthWorkoutId: 'hk1',
}

async function sendTrace() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const today = jest.fn(async () => [{ id: 'w1' }])
  const page = jest.fn(async () => ({ id: 'w1' }))
  const { unmount } = await renderHook(
    () => {
      useHeartRateOutbox()
      const staleTime = 300_000
      useQuery({ queryKey: keys.workoutsOn('runner', DAY), queryFn: today, staleTime })
      useQuery({ queryKey: keys.workout('runner', 'w1'), queryFn: page, staleTime })
    },
    { wrapper },
  )
  await waitFor(() => expect(client.isFetching()).toBe(0))
  await act(async () => queueHeartTrace('runner', trace))
  await waitFor(() => expect(client.isFetching()).toBe(0))
  await unmount()
  client.clear()
  return { today, page }
}

beforeEach(() => onlineManager.setOnline(true))
afterEach(() => forgetHeartOutbox('runner'))

it("reads the day's workouts and the workout again once a trace is saved", async () => {
  mockAnswer = { data: 'saved', error: null }
  const { today, page } = await sendTrace()
  expect(page).toHaveBeenCalledTimes(2)
  expect(today).toHaveBeenCalledTimes(2)
})

it('reads nothing again while the workout is not on the server', async () => {
  mockAnswer = { data: 'missing', error: null }
  const { today, page } = await sendTrace()
  expect(page).toHaveBeenCalledTimes(1)
  expect(today).toHaveBeenCalledTimes(1)
})
