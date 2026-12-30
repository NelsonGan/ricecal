import '@/i18n'
import { SafeAreaProvider } from 'react-native-safe-area-context'

import { setOtaStatus } from '@/lib/ota-status'
import { render, screen } from '@/test-utils'
import { ToastProvider } from '@/ui'
import VersionScreen from '../version'

jest.mock('expo-router', () => ({}))
jest.mock('@/lib/navigation', () => ({ useBack: () => jest.fn() }))
jest.mock('@/lib/ota', () => ({ checkForUpdate: jest.fn(), restartToApplyUpdate: jest.fn() }))

// The button beside it leaves about half the row, and at one line Tamil,
// Japanese and Vietnamese lost the end of the status.
it.each([
  ['failed', 'Update failed', 'Try again'],
  ['ready', 'Update ready', 'Restart'],
] as const)('gives the %s status a second line beside its button', async (phase, title, action) => {
  setOtaStatus({ phase })
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 393, height: 852 },
        insets: { top: 59, left: 0, right: 0, bottom: 34 },
      }}
    >
      <ToastProvider>
        <VersionScreen />
      </ToastProvider>
    </SafeAreaProvider>,
  )
  expect(screen.getByText(action)).toBeOnTheScreen()
  expect(screen.getByText(title).props.numberOfLines).toBe(2)
})
