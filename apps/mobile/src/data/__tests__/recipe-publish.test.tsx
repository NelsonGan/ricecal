import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react-native'
import type { ReactNode } from 'react'
import { keys } from '../keys'
import { usePublishRecipe, useRecipe } from '../recipes'
import type { Recipe } from '../types'

let mockAnswer: { data: unknown; error: unknown }
let mockReads: unknown[] = []
jest.mock('@/lib/supabase', () => {
  const read = {
    select: () => read,
    eq: () => read,
    maybeSingle: () => Promise.resolve(mockReads.shift()),
  }
  return { supabase: { rpc: () => Promise.resolve(mockAnswer), from: () => read } }
})
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }))
jest.mock('../photos', () => ({ removeMealPhoto: jest.fn() }))
jest.mock('../session', () => ({ useUserId: () => 'cook' }))
jest.mock('@/lib/analytics', () => ({ track: jest.fn() }))

const recipe = (id: string, isPublic: boolean) =>
  ({ id, isPublic, shareSlug: `${id}-link` }) as Recipe

async function publish(isPublic: boolean) {
  const client = new QueryClient({ defaultOptions: { mutations: { gcTime: 0 } } })
  // No screen is mounted, so nothing is read again: what is held here is what a
  // sheet draws until the server's answer lands.
  client.setQueryData(keys.recipe('mine'), recipe('mine', !isPublic))
  client.setQueryData(keys.recipe('other'), recipe('other', true))
  const { result, unmount } = await renderHook(usePublishRecipe, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })
  await act(async () => {
    await result.current.mutateAsync({ id: 'mine', isPublic }).catch(() => {})
  })
  await unmount()
  const held = {
    mine: client.getQueryData(keys.recipe('mine')),
    other: client.getQueryData(keys.recipe('other')),
  }
  client.clear()
  return held
}

beforeEach(() => {
  mockAnswer = { data: 'approved', error: null }
  mockReads = []
})

it('has no link to share once a recipe is taken back, until it is read again', async () => {
  const { mine, other } = await publish(false)
  expect(mine).toMatchObject({ isPublic: false, shareSlug: '' })
  expect(other).toMatchObject({ isPublic: true, shareSlug: 'other-link' })
})

it('keeps the link when a recipe is published', async () => {
  expect((await publish(true)).mine).toMatchObject({ isPublic: true, shareSlug: 'mine-link' })
})

it('trusts no link when the answer to taking it back was lost', async () => {
  mockAnswer = { data: null, error: { message: 'Network request failed' } }
  expect((await publish(false)).mine).toMatchObject({ isPublic: true, shareSlug: '' })
})

it('asks again for the new link when reading it failed', async () => {
  jest.useFakeTimers()
  const id = 'c1230000-0000-4000-8000-000000000001'
  const row = { id, name: 'Kari ayam', servings: 1, is_mine: true, share_slug: 'new-link' }
  mockReads = [
    { data: null, error: { message: 'Network request failed' } },
    { data: row, error: null },
  ]
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(keys.recipe(id), { ...recipe(id, false), isMine: true, shareSlug: '' })
  const { result, unmount } = await renderHook(() => useRecipe(id), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })
  await act(async () => jest.advanceTimersByTimeAsync(1_000))
  expect(result.current.data?.shareSlug).toBe('')
  await act(async () => jest.advanceTimersByTimeAsync(5_000))
  expect(result.current.data?.shareSlug).toBe('new-link')
  await unmount()
  client.clear()
  jest.useRealTimers()
})
