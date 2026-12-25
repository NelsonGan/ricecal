import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react-native'
import type { ReactNode } from 'react'

import { useActivityDay, useActivitySessions } from '../activity'
import { useSyncHealth } from '../health-sync'
import { keys } from '../keys'
import { useWorkoutsOn } from '../workouts'

/**
 * When Today hears about a sync, and what it asks for in between.
 *
 * The screens are told by the pass itself, so they can wait to be told rather
 * than asking on every return to the app; and a pass that stored new steps has
 * to tell them whatever happens to the connection row it writes last.
 */
const DATE = '2026-11-10'
let mockSteps = 4000
let mockNote: () => Promise<{ data: unknown; error: unknown }>
const mockReads: string[] = []

jest.mock('@/lib/supabase', () => {
  const table = (name: string) => {
    let writing = false
    const answer = async () => {
      if (writing) return name === 'health_connections' ? mockNote() : { data: null, error: null }
      mockReads.push(name)
      return { data: name === 'profiles' || name === 'activity_days' ? null : [], error: null }
    }
    const query: Record<string, unknown> = {
      upsert: () => {
        writing = true
        return query
      },
      // biome-ignore lint/suspicious/noThenProperty: a PostgREST builder is awaited as it is.
      then: (resolve: (value: unknown) => void, reject: (reason: unknown) => void) =>
        answer().then(resolve, reject),
    }
    for (const step of [
      'select',
      'eq',
      'is',
      'gte',
      'lte',
      'order',
      'limit',
      'maybeSingle',
      'single',
    ])
      query[step] = () => query
    return query
  }
  return { supabase: { from: table, rpc: async () => ({ data: 0, error: null }) } }
})
jest.mock('../session', () => ({ useUserId: () => 'eater' }))
jest.mock('@/lib/analytics', () => ({ track: jest.fn(), setPersonProps: jest.fn() }))
jest.mock('@/lib/health', () => ({
  ...jest.requireActual('@/lib/health'),
  providerFor: () => ({
    id: 'demo',
    readTypes: [],
    isAvailable: async () => ({ ok: true }),
    requestAccess: async () => ({ granted: true, permissions: [] }),
    read: async () => ({
      days: [{ date: '2026-11-10', activeKcal: 0, steps: mockSteps }],
      workouts: [],
      hours: [],
      weights: [],
      deviceName: null,
    }),
  }),
}))

const clients: QueryClient[] = []
function setup() {
  // The app's own default, which is what these reads used to have.
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 30_000 }, mutations: { gcTime: 0 } },
  })
  clients.push(client)
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return { client, wrapper }
}
const count = (name: string) => mockReads.filter((read) => read === name).length

beforeEach(() => {
  mockReads.length = 0
  mockSteps += 100
  mockNote = async () => ({
    data: { provider: 'demo', connected: true, permissions: [], device_name: null },
    error: null,
  })
})
afterEach(() => {
  jest.restoreAllMocks()
  for (const client of clients.splice(0)) client.clear()
})

/** Today's day on screen, on a phone that has synced before: a first pass also records its access. */
async function onToday() {
  const { wrapper } = setup()
  const view = await renderHook(() => ({ day: useActivityDay(DATE), sync: useSyncHealth() }), {
    wrapper,
  })
  await act(async () => {
    await view.result.current.sync.mutateAsync('demo')
  })
  await waitFor(() => expect(view.result.current.day.isSuccess).toBe(true))
  mockReads.length = 0
  mockSteps += 100
  return view
}

it('refetches the day before the connection row is written', async () => {
  const { result, unmount } = await onToday()

  let answer: () => void = () => {}
  const held = new Promise<void>((resolve) => {
    answer = resolve
  })
  const written = mockNote
  mockNote = () => held.then(written)

  // The pass itself says when it is over. The hook cannot: React Query tells it
  // on a later timer, so for a moment it still draws the pass before this one.
  let over = false
  let pass: Promise<void> = Promise.resolve()
  await act(async () => {
    pass = result.current.sync.mutateAsync('demo').then(() => {
      over = true
    })
  })
  await waitFor(() => expect(count('activity_days')).toBe(1))
  expect(over).toBe(false)

  await act(async () => {
    answer()
    await pass
  })
  // Once, not again when the pass is over: a second read would be out by now.
  await act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))
  expect(count('activity_days')).toBe(1)
  await unmount()
})

it('still refetches the day when the connection row could not be written', async () => {
  const { result, unmount } = await onToday()
  mockNote = async () => ({ data: null, error: new Error('gone') })

  await act(async () => result.current.sync.mutate('demo'))
  await waitFor(() => expect(result.current.sync.isError).toBe(true))
  expect(count('activity_days')).toBe(1)
  await unmount()
})

it("asks for a day's movement and workouts again after five minutes, not on every return", async () => {
  const { wrapper } = setup()
  const { result, unmount } = await renderHook(
    () => [useActivityDay(DATE), useActivitySessions(DATE), useWorkoutsOn(DATE)],
    { wrapper },
  )
  await waitFor(() => expect(result.current.every((query) => query.isSuccess)).toBe(true))
  const TABLES = ['activity_days', 'activity_sessions', 'workout_summaries']
  const comeBack = async (minutes: number) => {
    const at = Date.now() + minutes * 60_000
    jest.spyOn(Date, 'now').mockReturnValue(at)
    await act(async () => {
      focusManager.setFocused(false)
      focusManager.setFocused(true)
    })
    await act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))
    jest.restoreAllMocks()
  }

  const first = TABLES.map(count)
  await comeBack(2)
  expect(TABLES.map(count)).toEqual(first)
  await comeBack(6)
  for (const [index, table] of TABLES.entries()) expect(count(table)).toBeGreaterThan(first[index])
  focusManager.setFocused(undefined)
  await unmount()
})

it('does not put a connection back that a sign-out took away mid-sync', async () => {
  const { client, wrapper } = setup()
  const key = keys.healthConnection('eater')
  client.setQueryData(key, { provider: 'demo' })
  const answer = mockNote
  mockNote = async () => {
    client.clear()
    return answer()
  }
  const { result } = await renderHook(useSyncHealth, { wrapper })
  await act(async () => {
    await result.current.mutateAsync('demo')
  })
  expect(client.getQueryData(key)).toBeUndefined()
})
