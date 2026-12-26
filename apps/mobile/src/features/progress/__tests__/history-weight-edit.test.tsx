import type { ReactNode } from 'react'
import { SafeAreaProvider } from 'react-native-safe-area-context'

import '@/i18n'
import { render, screen, userEvent } from '@/test-utils'
import { ToastProvider } from '@/ui'
import { HistoryScreen } from '../HistoryScreen'

/**
 * `useWeighIns` holds the newest 90 readings and the history holds every one, so
 * an older row opened on the latest weight and Save wrote that over it.
 */

const mockMutate = jest.fn()

/** 100 days back from 10 April, a tenth of a kilo apart: 80.0 today, 89.9 first. */
const mockReadings = Array.from({ length: 100 }, (_, index) => ({
  date: new Date(Date.UTC(2026, 3, 10 - index)).toISOString().slice(0, 10),
  kg: 80 + index / 10,
  change: null,
  provider: null,
}))

jest.mock('@/data', () => ({
  dateKey: () => '2026-04-09',
  today: () => '2026-04-10',
  useSelectedDate: () => ({ todayKey: '2026-04-10', setSelectedDate: jest.fn() }),
  useHistory: () => ({ items: mockReadings.slice(-3), isPending: false, hasNextPage: false }),
  useTrimHistoryOnLeave: () => {},
  useSettings: () => ({ data: { units: 'metric' } }),
  useUpdateSettings: () => ({ mutate: jest.fn() }),
  useWeighIns: () => ({
    data: mockReadings
      .slice(0, 90)
      .map(({ date, kg }) => ({ date, kg }))
      .reverse(),
  }),
  useLogWeight: () => ({ mutate: mockMutate, isPending: false }),
  useDeleteWeighIn: () => ({ mutate: jest.fn() }),
}))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('@/lib/navigation', () => ({ useBack: () => jest.fn() }))

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
}

const mount = (ui: ReactNode) =>
  render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ToastProvider>{ui}</ToastProvider>
    </SafeAreaProvider>,
  )

it('opens a reading older than the newest 90 on its own weight, with a way to remove it', async () => {
  const user = userEvent.setup()
  await mount(<HistoryScreen metric="weight" />)

  await user.press(screen.getByText('89.9 kg'))
  await user.press(screen.getByText('Save weigh in'))

  expect(mockMutate).toHaveBeenCalledWith({ kg: 89.9, date: '2026-01-01' }, expect.anything())
  expect(screen.getByText('Remove this reading')).toBeOnTheScreen()
})
