import { onlineManager, QueryClientProvider } from '@tanstack/react-query'
import type { PersistedClient } from '@tanstack/react-query-persist-client'
import { act, renderHook } from '@testing-library/react-native'
import type { ReactNode } from 'react'

import { persister, queryClient, saveOnChange } from '@/lib/query'
import { useAddWater } from '../day'
import { useRemoveEntry } from '../entries'
import { keys } from '../keys'
import { useUpdateProfile } from '../profile'
import { useUpdateIngredient } from '../scan'
import { useUpdateMealTime, useUpdateSettings } from '../settings'
import { useDeleteRoutine } from '../workouts'

/**
 * A change made with no connection waits in memory. Saved to disk it came back
 * as a write with no function to run, so it never reached the server, while the
 * value it had drawn was saved as if it had.
 */

jest.mock('@/lib/supabase', () => ({ supabase: {} }))
jest.mock('../session', () => ({ useUserId: () => 'cook' }))
jest.mock('@/lib/analytics', () => ({ track: jest.fn(), setPersonProps: jest.fn() }))
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }))

const DAY = '2026-12-01'
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
)
const saved = () => (persister.restoreClient() as PersistedClient).clientState
const savedQuery = (key: readonly unknown[]) =>
  saved().queries.find((query) => query.queryKey.join() === key.join())?.state

let stop: () => void
beforeEach(() => {
  jest.useFakeTimers()
  persister.removeClient()
  queryClient.setQueryData(keys.settings('cook'), { units: 'metric', notify_water: false })
  queryClient.setQueryData(keys.mealTimes('cook'), [{ meal: 'lunch', at: '13:00' }])
  queryClient.setQueryData(keys.day('cook', DAY), { entries: [], waterMl: 500 })
  onlineManager.setOnline(false)
  stop = saveOnChange()
})
afterEach(() => {
  stop()
  jest.runOnlyPendingTimers()
  queryClient.clear()
  onlineManager.setOnline(true)
  jest.useRealTimers()
})

it('draws an offline change now, and saves what the server last said', async () => {
  const { result, unmount } = await renderHook(
    () => ({ settings: useUpdateSettings(), meal: useUpdateMealTime(), water: useAddWater(DAY) }),
    { wrapper },
  )
  await act(async () => result.current.settings.mutate({ units: 'imperial' }))
  await act(async () => result.current.settings.mutate({ notify_water: true }))
  await act(async () => result.current.meal.mutate({ meal: 'lunch', at: '12:30' }))
  await act(async () => result.current.water.mutate(250))
  await act(async () => result.current.water.mutate(250))
  await act(async () => jest.advanceTimersByTime(1000))

  expect(queryClient.getQueryData(keys.settings('cook'))).toEqual({
    units: 'imperial',
    notify_water: true,
  })
  expect(queryClient.getQueryData(keys.day('cook', DAY))).toMatchObject({ waterMl: 1000 })

  expect(saved().mutations).toEqual([])
  expect(savedQuery(keys.settings('cook'))?.data).toEqual({ units: 'metric', notify_water: false })
  expect(savedQuery(keys.mealTimes('cook'))?.data).toEqual([{ meal: 'lunch', at: '13:00' }])
  expect(savedQuery(keys.day('cook', DAY))?.data).toMatchObject({ waterMl: 500 })
  // So a launch with a connection asks again.
  expect(savedQuery(keys.settings('cook'))?.isInvalidated).toBe(true)
  await unmount()
})

const part = { id: 'p1', name: 'Rice', quantity: 1, kcal: 200, carbs: 45, protein: 4, fat: 0 }
const target = { entryId: 'e1', logDate: DAY }

it.each([
  [
    'a profile change',
    useUpdateProfile,
    { displayName: 'New' },
    keys.profile('cook'),
    { display_name: 'Old' },
  ],
  [
    'a meal delete',
    useRemoveEntry,
    { id: 'e1', logDate: DAY },
    keys.day('cook', DAY),
    { entries: [{ id: 'e1' }], waterMl: 500 },
  ],
  [
    "a part's amount",
    useUpdateIngredient,
    { ...target, ingredientId: 'p1', quantity: 2 },
    keys.entryIngredients('e1'),
    [part],
  ],
  ['a routine delete', useDeleteRoutine, 'r1', keys.routines('cook'), [{ id: 'r1' }]],
] as const)('keeps %s off the disk until it is sent', async (_name, hook, input, key, before) => {
  queryClient.setQueryData(key, before)
  const { result, unmount } = await renderHook(() => hook(), { wrapper })
  await act(async () => (result.current.mutate as (input: unknown) => void)(input))
  await act(async () => jest.advanceTimersByTime(1000))

  expect(queryClient.getQueryData(key)).not.toEqual(before)
  expect(savedQuery(key)?.data).toEqual(before)
  expect(savedQuery(key)?.isInvalidated).toBe(true)
  await unmount()
})
