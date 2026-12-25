import { onlineManager, QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react-native'
import type { ReactNode } from 'react'

import { useSaveManualActivity } from '../activity'
import { useAddWater } from '../day'
import { useRemoveEntry } from '../entries'
import { keys } from '../keys'
import { useSeeAnnouncement, useUpdateProfile } from '../profile'
import { useUpdateIngredient } from '../scan'
import { useUpdateMealTime, useUpdateSettings } from '../settings'
import { useDeleteRoutine } from '../workouts'

/**
 * A write that is still out when somebody signs out. The cache was emptied for
 * the next person, and its answer must not put the last one's row back.
 */

let mockSettle: { resolve: (row: unknown) => void; reject: (error: Error) => void }
jest.mock('@/lib/supabase', () => {
  const chain = (): object => {
    const answer = new Promise((resolve, reject) => {
      mockSettle = { resolve: (data) => resolve({ data, error: null }), reject }
    })
    const builder: object = new Proxy(answer, {
      get: (target, name) =>
        name === 'then' || name === 'catch' || name === 'finally'
          ? (target[name] as (...args: unknown[]) => unknown).bind(target)
          : () => builder,
    })
    return builder
  }
  return { supabase: { from: chain, rpc: chain } }
})
jest.mock('../session', () => ({ useUserId: () => 'cook' }))
jest.mock('@/lib/analytics', () => ({ track: jest.fn(), setPersonProps: jest.fn() }))
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }))

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false, gcTime: 0 } },
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return { client, wrapper }
}

beforeEach(() => onlineManager.setOnline(true))

const profile = { key: keys.profile('cook'), hook: useUpdateProfile, patch: { displayName: 'New' } }
const settings = { key: keys.settings('cook'), hook: useUpdateSettings, patch: { units: 'metric' } }
const cases = [
  ['profile', profile],
  ['settings', settings],
] as const

describe.each(cases)('the %s', (_name, { key, hook, patch }) => {
  const start = async (loaded: boolean) => {
    const { client, wrapper } = setup()
    if (loaded) client.setQueryData(key, { id: 'old' })
    const { result, unmount } = await renderHook(() => hook(), { wrapper })
    let write: Promise<unknown> = Promise.resolve()
    await act(async () => {
      write = (result.current.mutateAsync as (input: unknown) => Promise<unknown>)(patch).catch(
        () => {},
      )
    })
    const finish = async (how: () => void) => {
      await act(async () => {
        how()
        await write
      })
      return client.getQueryData(key)
    }
    const done = async () => {
      await unmount()
      client.clear()
    }
    return { client, wrapper, finish, done }
  }

  it.each([
    ['lands', () => mockSettle.resolve({ id: 'saved' })],
    ['fails', () => mockSettle.reject(new Error('lost'))],
  ])('stays gone when a write %s after the sign-out', async (_how, settle) => {
    const { client, finish, done } = await start(true)
    client.clear()
    expect(await finish(settle)).toBeUndefined()
    expect(client.getQueryCache().find({ queryKey: key })).toBeUndefined()
    await done()
  })

  it('takes the saved row when it is still there', async () => {
    const { finish, done } = await start(true)
    expect(await finish(() => mockSettle.resolve({ id: 'saved' }))).toEqual({ id: 'saved' })
    await done()
  })

  // The write cancels a read in flight, so nothing else would bring the row.
  it('reads the row when a write beat its first load', async () => {
    const { client, wrapper } = setup()
    const read = jest
      .fn()
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValue({ id: 'read' })
    const view = await renderHook(
      () => ({ row: useQuery({ queryKey: key, queryFn: read }), write: hook() }),
      {
        wrapper,
      },
    )
    await act(async () => {
      ;(view.result.current.write.mutate as (input: unknown) => void)(patch)
    })
    await act(async () => mockSettle.resolve({ id: 'saved' }))
    await waitFor(() => expect(view.result.current.row.data).toBeTruthy())
    await view.unmount()
    client.clear()
  })
})

it('leaves the meal times gone too', async () => {
  const { client, wrapper } = setup()
  client.setQueryData(keys.mealTimes('cook'), [{ meal: 'lunch' }])
  const { result, unmount } = await renderHook(useUpdateMealTime, { wrapper })
  await act(async () => result.current.mutate({ meal: 'lunch', reminder_enabled: true }))
  client.clear()
  await act(async () => mockSettle.reject(new Error('lost')))
  expect(client.getQueryData(keys.mealTimes('cook'))).toBeUndefined()
  await unmount()
  client.clear()
})

const DAY = '2026-12-01'
const part = { id: 'p1', quantity: 1, kcal: 200, carbs: 45, protein: 4, fat: 0 }

it.each([
  [
    'day after a drink',
    () => useAddWater(DAY),
    250,
    keys.day('cook', DAY),
    { entries: [], waterMl: 0 },
  ],
  [
    'day after a meal delete',
    useRemoveEntry,
    { id: 'e1', logDate: DAY },
    keys.day('cook', DAY),
    { entries: [{ id: 'e1' }], waterMl: 0 },
  ],
  [
    "meal's parts",
    useUpdateIngredient,
    { entryId: 'e1', logDate: DAY, ingredientId: 'p1', quantity: 2 },
    keys.entryIngredients('e1'),
    [part],
  ],
  ['routines', useDeleteRoutine, 'r1', keys.routines('cook'), [{ id: 'r1' }]],
] as const)('leaves the %s gone when the write fails', async (_name, hook, input, key, before) => {
  const { client, wrapper } = setup()
  client.setQueryData(key, before)
  const { result, unmount } = await renderHook(() => hook(), { wrapper })
  await act(async () => (result.current.mutate as (input: unknown) => void)(input))
  expect(client.getQueryData(key)).not.toEqual(before)
  client.clear()
  await act(async () => mockSettle.reject(new Error('lost')))
  expect(client.getQueryData(key)).toBeUndefined()
  await unmount()
  client.clear()
})

it('leaves the profile gone when an announcement is marked seen late', async () => {
  const { client, wrapper } = setup()
  client.setQueryData(keys.profile('cook'), { id: 'old' })
  const { result, unmount } = await renderHook(useSeeAnnouncement, { wrapper })
  await act(async () => result.current.mutate([{ id: 'news' }]))
  client.clear()
  await act(async () => mockSettle.resolve({ id: 'saved' }))
  expect(client.getQueryData(keys.profile('cook'))).toBeUndefined()
  await unmount()
  client.clear()
})

it('leaves an activity gone when it is saved late', async () => {
  const { client, wrapper } = setup()
  client.setQueryData(keys.activitySession('a1'), { id: 'a1' })
  const { result, unmount } = await renderHook(useSaveManualActivity, { wrapper })
  const input = { id: 'a1', kind: 'run', startedAt: `${DAY}T10:00:00Z`, durationS: 60, kcal: 9 }
  await act(async () =>
    (result.current.mutate as (input: unknown) => void)({ ...input, date: DAY }),
  )
  client.clear()
  await act(async () => mockSettle.resolve({ id: 'a1' }))
  expect(client.getQueryData(keys.activitySession('a1'))).toBeUndefined()
  await unmount()
  client.clear()
})

// The second change starts from the first, so it puts the first one back.
it.each(cases)('reads the %s again when two changes both fail', async (_name, row) => {
  const { client, wrapper } = setup()
  const read = jest.fn(async () => ({ id: 'server' }))
  const view = await renderHook(
    () => ({
      row: useQuery({ queryKey: row.key, queryFn: read, staleTime: 300_000 }),
      write: row.hook(),
    }),
    { wrapper },
  )
  await waitFor(() => expect(view.result.current.row.data).toBeTruthy())
  const change = view.result.current.write.mutate as (input: unknown) => void
  await act(async () => change(row.patch))
  const first = mockSettle
  await act(async () => change(row.patch))
  await act(async () => first.reject(new Error('lost')))
  await act(async () => mockSettle.reject(new Error('lost')))
  await waitFor(() => expect(client.isMutating() + client.isFetching()).toBe(0))
  expect(client.getQueryData(row.key)).toEqual({ id: 'server' })
  await view.unmount()
  client.clear()
})
