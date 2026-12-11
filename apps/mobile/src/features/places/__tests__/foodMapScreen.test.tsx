import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { SafeAreaProvider } from 'react-native-safe-area-context'

import type { LocatedEntry } from '@/data'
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
let mockOnline = true
let mockLocationsOn = true
const mockButtons: Array<{ children?: unknown; className?: string }> = []
jest.mock('@/ui', () => {
  const actual = jest.requireActual('@/ui')
  const { createElement } = jest.requireActual('react')
  return {
    ...actual,
    Button: (props: { children?: unknown; className?: string }) => {
      mockButtons.push(props)
      return createElement(actual.Button, props)
    },
  }
})
jest.mock('@/lib/online', () => ({ useOnline: () => mockOnline }))
jest.mock('@/data', () => ({
  ENTRY_FOOD_ID: 'entry',
  today: () => '2026-12-10',
  useUserId: () => 'user-1',
  useMealPhotoUrl: () => ({ data: undefined }),
  storedImageSource: () => undefined,
  useLocatedEntries: () => mockLocated,
}))
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
}))
jest.mock('@/lib/navigation', () => ({ useBack: () => jest.fn() }))
jest.mock('@/lib/places', () => ({
  ...jest.requireActual('@/lib/places'),
  useLocationsPreference: () => ({ enabled: mockLocationsOn }),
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

/** One meal tagged at a stall, inside the month the map opens on. */
function taggedMeal(): LocatedEntry {
  return {
    id: 'e1',
    quantity: 1,
    loggedAt: '2026-12-09T04:00:00.000Z',
    logDate: '2026-12-09',
    source: 'search',
    foodName: 'Nasi lemak',
    place: 'hawker',
    servingLabel: 'plate',
    servingFactor: 1,
    macros: { kcal: 500, carbs: 0, protein: 0, fat: 0 },
    base: { kcal: 500, carbs: 0, protein: 0, fat: 0 },
    location: { latitude: 3.1306, longitude: 101.6711, name: 'Ali Mamak' },
  }
}

beforeEach(() => {
  mockRefetch.mockReset()
  mockOnline = true
  mockLocationsOn = true
  mockButtons.length = 0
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
  mockLocated = located({ data: [taggedMeal()], isError: true })
  await openMap()

  expect(screen.getByText('Ali Mamak')).toBeTruthy()
  expect(screen.queryByText('Could not reach RiceCal')).toBeNull()
  expect(screen.queryByText('No places yet')).toBeNull()
})

// A read that failed and then lost the connection is not paused, but it is
// offline: "You are online" would send somebody to retry with no signal.
it('says it is waiting for a connection when a failed read is now offline', async () => {
  mockOnline = false
  mockLocated = located({ isError: true })
  await openMap()

  expect(screen.getByText('Waiting for a connection')).toBeTruthy()
  expect(screen.queryByText('Could not reach RiceCal')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
})

// `Button` sits at the start of its column by default, so the offer sat to the
// left under a centred icon and title.
it('centres the offer to turn on Locations when there are no places', async () => {
  mockLocationsOn = false
  mockLocated = located({ data: [] })
  await openMap()

  // Jest has no stylesheet and the button's own box keeps no class, so this
  // reads what the screen asks for. That `Button` lets a caller's class win
  // over its `self-start` is `cn`'s merge, the same as the Try again button.
  expect(screen.getByRole('button', { name: 'Turn on Locations' })).toBeTruthy()
  const offer = mockButtons.find((props) => props.children === 'Turn on Locations')
  expect(offer?.className?.split(' ')).toContain('self-center')
  // The title wraps in some languages; its lines stay centred too.
  expect(screen.getByText('No places yet').props.className.split(' ')).toContain('text-center')
})
