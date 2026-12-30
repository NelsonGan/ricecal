import '@/i18n'
import * as Linking from 'expo-linking'

import { fireEvent, render, screen } from '@/test-utils'
import { ToastProvider } from '@/ui'
import { MONEY2TIME_APP_STORE_URL } from '../money2time'
import { StudioCard } from '../StudioCard'

jest.mock('expo-linking', () => ({ openURL: jest.fn(() => Promise.resolve()) }))

it('names the studio aloud, and opens its site, Money2Time and Kete', async () => {
  await render(
    <ToastProvider>
      <StudioCard />
    </ToastProvider>,
  )
  await fireEvent.press(screen.getByLabelText(/^Made by Hello Tinkers\./))
  expect(Linking.openURL).toHaveBeenLastCalledWith('https://hellotinkers.com')
  await fireEvent.press(screen.getByText('Money2Time'))
  expect(Linking.openURL).toHaveBeenLastCalledWith(MONEY2TIME_APP_STORE_URL)
  await fireEvent.press(screen.getByText('Kete'))
  expect(Linking.openURL).toHaveBeenLastCalledWith('https://kete.my')
})
