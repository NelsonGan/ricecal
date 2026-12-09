import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { SafeAreaProvider } from 'react-native-safe-area-context'

import { fireEvent, render, screen } from '@/test-utils'
import { FoodMapScreen } from '../FoodMapScreen'

type Located = {
  data: unknown[] | undefined
  isPending: boolean
  isPaused: boolean
  isError: boolean
  refetch: jest.Mock
}

const mockRefetch = jest.fn()
let mockLocated: Located
jest.mock('@/data', () => ({
  ENTRY_FOOD_ID: 'entry',
  today: () => '2026-12-10',
  useUserId: () => 'user-1',
  useLocatedEntries: () => mockLocated,
}))
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
}))
jest.mock('@/lib/navigation', () => ({ useBack: () => jest.fn() }))
jest.mock('@/lib/places', () => ({
  ...jest.requireActual('@/lib/places'),
  useLocationsPreference: () => ({ enabled: true }),
}))
jest.mock('../services/useCurrentPlace', () => ({
  useCurrentPlace: () => ({
    status: 'idle',
    coordinate: null,
    request: jest.fn(),
    locate: jest.fn(),
  }),
}))

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
}

function Wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return (
    <SafeAreaProvider initialMetrics={METRICS}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </SafeAreaProvider>
  )
}

function located(state: Partial<Located>): Located {
  return {
    data: undefined,
    isPending: false,
    isPaused: false,
    isError: false,
    refetch: mockRefetch,
    ...state,
  }
}

async function openMap() {
  await render(
    <Wrapper>
      <FoodMapScreen />
    </Wrapper>,
  )
}

beforeEach(() => {
  mockRefetch.mockReset()
})

// A failed read has no places to show, which is not the same as having none:
// "No places yet" told somebody with tagged meals they had never tagged one.
it('says the places could not load, with a retry, when the read failed', async () => {
  mockLocated = located({ isError: true })
  await openMap()

  expect(screen.queryByText('No places yet')).toBeNull()
  expect(screen.getByText('Could not reach RiceCal')).toBeTruthy()
  fireEvent.press(screen.getByRole('button', { name: 'Try again' }))
  expect(mockRefetch).toHaveBeenCalledTimes(1)
})

// Offline with nothing fetched, the query is held: pending for good, so the
// skeleton waited for an answer that was never asked for.
it('says it is waiting for a connection when the read is held offline', async () => {
  mockLocated = located({ isPending: true, isPaused: true })
  await openMap()

  expect(screen.getByText('Waiting for a connection')).toBeTruthy()
  expect(screen.queryByText('No places yet')).toBeNull()
})

it('still says there are no places when the read found none', async () => {
  mockLocated = located({ data: [] })
  await openMap()

  expect(screen.getByText('No places yet')).toBeTruthy()
  expect(screen.queryByText('Could not reach RiceCal')).toBeNull()
})

// A refetch that fails keeps the places already read on screen.
it('keeps the places it has when a later read fails', async () => {
  mockLocated = located({ data: [], isError: true })
  await openMap()

  expect(screen.getByText('No places yet')).toBeTruthy()
  expect(screen.queryByText('Could not reach RiceCal')).toBeNull()
})
