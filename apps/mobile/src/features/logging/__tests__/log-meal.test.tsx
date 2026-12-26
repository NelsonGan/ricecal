import '@/i18n'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react-native'
import type { ReactNode } from 'react'

import type { LogInput } from '@/data'
import type { ToastOptions } from '@/ui'
import { useLogMeal } from '../useLogMeal'

/** A meal the server refuses is said, kept, and can be sent again. */

type Answer = { data: { id: string } | null; error: { code: string } | null }
const mockAnswers: Answer[] = []
const mockInserts: { id: string; log_date: string }[] = []
jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      insert: (row: { id: string; log_date: string }) => {
        mockInserts.push(row)
        return { select: () => ({ single: async () => mockAnswers.shift() }) }
      },
    }),
  },
}))
const mockShow = jest.fn<void, [ToastOptions]>()
jest.mock('@/ui', () => ({ useToast: () => ({ show: mockShow }) }))
jest.mock('@/data/session', () => ({ useUserId: () => 'cook' }))
jest.mock('@/data', () => ({ useLogFood: jest.requireActual('@/data/entries').useLogFood }))
const mockTrack = jest.fn()
jest.mock('@/lib/analytics', () => ({
  track: (...args: unknown[]) => mockTrack(...args),
  dateOffset: () => 0,
}))
jest.mock('@/lib/rating', () => ({ recordMealLogged: jest.fn() }))
jest.mock('@/lib/places', () => ({
  autoTagWanted: () => false,
  autoTagLocation: jest.fn(),
  recordMealForLocationsOffer: jest.fn(),
}))

const meal: LogInput = {
  snapshot: {
    name: 'Laksa',
    base: { kcal: 590, carbs: 60, protein: 20, fat: 30 },
    servingLabel: '1 bowl',
    servingFactor: 1,
  },
  logDate: '2026-12-01',
}
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
)
const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))))

beforeEach(() => {
  mockAnswers.length = 0
  mockInserts.length = 0
  mockShow.mockClear()
  mockTrack.mockClear()
})

async function logAndLeave(onSaved?: () => void) {
  const { result, unmount } = await renderHook(() => useLogMeal(), { wrapper })
  await act(async () => result.current(meal, onSaved))
  // The screen closes in the same tap.
  await unmount()
  await settle()
}

it('says nothing about a meal that was saved', async () => {
  mockAnswers.push({ data: { id: 'row' }, error: null })
  const onSaved = jest.fn()
  await logAndLeave(onSaved)
  expect(onSaved).toHaveBeenCalledTimes(1)
  expect(mockShow).not.toHaveBeenCalled()
})

it('says which meal was refused after its screen has closed, and sends the same one again', async () => {
  const onSaved = jest.fn()
  mockAnswers.push({ data: null, error: { code: '42501' } }, { data: { id: 'row' }, error: null })
  await logAndLeave(onSaved)
  expect(mockShow).toHaveBeenCalledTimes(1)
  const said = mockShow.mock.calls[0][0]
  expect(said).toMatchObject({ title: 'Could not add Laksa', tone: 'error' })
  expect(onSaved).not.toHaveBeenCalled()

  said.action?.onPress()
  await settle()
  expect(mockInserts).toHaveLength(2)
  expect(mockInserts[1]).toEqual(mockInserts[0])
  expect(onSaved).toHaveBeenCalledTimes(1)
  expect(mockShow).toHaveBeenCalledTimes(1)
})

it('says so again when it is refused again', async () => {
  const refused = { data: null, error: { code: '42501' } }
  mockAnswers.push(refused, refused)
  await logAndLeave()
  mockShow.mock.calls[0][0].action?.onPress()
  await settle()
  expect(mockShow).toHaveBeenCalledTimes(2)
})

it('counts a meal once when the first save landed and only its reply was lost', async () => {
  mockAnswers.push({ data: null, error: { code: '' } }, { data: null, error: { code: '23505' } })
  const onSaved = jest.fn()
  await logAndLeave(onSaved)
  mockShow.mock.calls[0][0].action?.onPress()
  await settle()
  expect(onSaved).toHaveBeenCalledTimes(1)
  expect(mockShow).toHaveBeenCalledTimes(1)
  expect(mockTrack.mock.calls.filter(([name]) => name === 'Meal Logged')).toHaveLength(1)
})
