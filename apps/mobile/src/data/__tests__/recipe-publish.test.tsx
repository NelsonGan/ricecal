import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react-native'
import type { ReactNode } from 'react'
import { keys } from '../keys'
import { usePublishRecipe } from '../recipes'
import type { Recipe } from '../types'

jest.mock('@/lib/supabase', () => ({
  supabase: { rpc: () => Promise.resolve({ data: 'approved', error: null }) },
}))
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
    await result.current.mutateAsync({ id: 'mine', isPublic })
  })
  await unmount()
  const held = {
    mine: client.getQueryData(keys.recipe('mine')),
    other: client.getQueryData(keys.recipe('other')),
  }
  client.clear()
  return held
}

it('has no link to share once a recipe is taken back, until it is read again', async () => {
  const { mine, other } = await publish(false)
  expect(mine).toMatchObject({ isPublic: false, shareSlug: '' })
  expect(other).toMatchObject({ isPublic: true, shareSlug: 'other-link' })
})

it('keeps the link when a recipe is published', async () => {
  expect((await publish(true)).mine).toMatchObject({ isPublic: true, shareSlug: 'mine-link' })
})
