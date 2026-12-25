import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { onlineManager, useIsRestoring } from '@tanstack/react-query'
import type { PersistedClient } from '@tanstack/react-query-persist-client'
import { act, render, screen } from '@testing-library/react-native'
import { Text } from 'react-native'
import { PersistedQueryProvider } from '../PersistedQueryProvider'
import { persister, persistOptions, queryClient } from '../query'

/**
 * When the query cache is written to disk, and what that costs. What goes in
 * it is `query-persist.test.ts`.
 */

const DAY = 24 * 60 * 60_000

function Restored() {
  return <Text>{useIsRestoring() ? 'restoring' : 'restored'}</Text>
}

async function launch() {
  await render(
    <PersistedQueryProvider>
      <Restored />
    </PersistedQueryProvider>,
  )
  await act(async () => {})
  expect(screen.getByText('restored')).toBeTruthy()
}

const onDisk = () =>
  ((persister.restoreClient() as PersistedClient | undefined)?.clientState.queries ?? []).map(
    (query) => query.queryKey.join('/'),
  )

const aSecond = () => act(async () => jest.advanceTimersByTime(1000))

beforeEach(() => {
  jest.useFakeTimers()
  persister.removeClient()
})

afterEach(() => {
  jest.runOnlyPendingTimers()
  queryClient.clear()
  onlineManager.setOnline(true)
  jest.restoreAllMocks()
  jest.useRealTimers()
})

it('goes over the cache once for a burst of changes, not once for each', async () => {
  for (let i = 0; i < 50; i++) queryClient.setQueryData(['day', 'user', i], { i })
  await launch()
  const judged = jest.spyOn(persistOptions.dehydrateOptions, 'shouldDehydrateQuery')

  for (let i = 0; i < 30; i++) queryClient.setQueryData(['photo', i], 'file:///x')
  expect(judged).not.toHaveBeenCalled()
  await aSecond()

  expect(judged).toHaveBeenCalledTimes(80)
  expect(onDisk()).toHaveLength(50)
})

it('is what the app is wrapped in', () => {
  // The library's provider takes the same options and does the same job, only
  // copying the whole cache for every change to it.
  const layout = readFileSync(join(__dirname, '../../../app/_layout.tsx'), 'utf8')
  expect(layout).toContain('<PersistedQueryProvider>')
  expect(layout).not.toContain('PersistQueryClientProvider')
})

it('writes a second after the first change, however many follow', async () => {
  await launch()
  queryClient.setQueryData(['day', 'user', 1], {})
  await act(async () => jest.advanceTimersByTime(900))
  expect(onDisk()).toEqual([])
  queryClient.setQueryData(['day', 'user', 2], {})
  await act(async () => jest.advanceTimersByTime(100))
  expect(onDisk()).toEqual(['day/user/1', 'day/user/2'])
})

it('opens on what the last launch saved', async () => {
  await launch()
  queryClient.setQueryData(['day', 'user', 1], { kcal: 640 })
  await aSecond()
  await screen.unmount()
  queryClient.clear()

  await launch()
  expect(queryClient.getQueryData(['day', 'user', 1])).toEqual({ kcal: 640 })
})

it('leaves nothing of an account that signed out before the save', async () => {
  queryClient.setQueryData(['day', 'first', 1], {})
  await launch()
  queryClient.setQueryData(['day', 'first', 2], {})
  await aSecond()
  expect(onDisk()).toEqual(['day/first/1', 'day/first/2'])

  queryClient.setQueryData(['day', 'first', 3], {})
  queryClient.clear()
  queryClient.setQueryData(['day', 'second', 1], {})
  await aSecond()
  expect(onDisk()).toEqual(['day/second/1'])
})

it('counts an answer that came just before the connection went', async () => {
  // Well past the other tests, whose answers would otherwise be the newest.
  jest.setSystemTime(Date.now() + 30 * DAY)
  await launch()
  queryClient.setQueryData(['day', 'user', 'old'], {}, { updatedAt: Date.now() - 9 * DAY })
  queryClient.setQueryData(['day', 'user', 'new'], {})
  onlineManager.setOnline(false)
  await aSecond()
  expect(onDisk()).toEqual(['day/user/new'])
})

it('saves again after a save that threw', async () => {
  // A full disk makes the write throw. What cannot be serialised throws from
  // the same place.
  await launch()
  queryClient.setQueryData(['day', 'user', 1], { kcal: BigInt(1) })
  await aSecond()
  expect(onDisk()).toEqual([])
  queryClient.setQueryData(['day', 'user', 1], { kcal: 1 })
  await aSecond()
  expect(onDisk()).toEqual(['day/user/1'])
})

it('writes nothing while it restores, nor for what it restored', async () => {
  await launch()
  queryClient.setQueryData(['day', 'user', 1], {})
  await aSecond()
  await screen.unmount()
  queryClient.clear()

  const save = jest.spyOn(persister, 'persistClient')
  await launch()
  expect(queryClient.getQueryData(['day', 'user', 1])).toEqual({})
  expect(save).not.toHaveBeenCalled()
})

it('saves for a change to a mutation, judging every age in that one save', async () => {
  jest.setSystemTime(Date.now() + 60 * DAY)
  // In the cache before anything listened, and the old one is judged first.
  queryClient.setQueryData(['day', 'user', 'old'], {}, { updatedAt: Date.now() - 9 * DAY })
  queryClient.setQueryData(['day', 'user', 'new'], {})
  await launch()
  queryClient.getMutationCache().build(queryClient, { mutationKey: ['log'] })
  await aSecond()
  expect(onDisk()).toEqual(['day/user/new'])
})
