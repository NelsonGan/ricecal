import '@/i18n'

import { fireEvent, render, screen } from '@/test-utils'
import ExercisesScreen from '../exercises'

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
}))

// Registers a handler with the native module as it loads.
jest.mock('@/lib/notifications', () => ({ whenWorkoutPromptShown: jest.fn() }))

jest.mock('@/data', () => ({
  useCustomExercises: () => ({ data: undefined }),
  useExerciseBests: () => ({ data: [] }),
}))

/**
 * With the keyboard up, a scroll view takes the first tap for itself unless told
 * otherwise. Jest has no keyboard, so what is pinned is the prop that says so.
 */
it('takes the first tap on a category while the search keyboard is up', async () => {
  await render(<ExercisesScreen />)
  await fireEvent.changeText(screen.getByPlaceholderText('Search exercises'), 'press')

  let row = screen.getByText('Chest').parent
  while (row && row.type !== 'RCTScrollView') row = row.parent
  expect(row?.props.keyboardShouldPersistTaps).toBe('handled')
})
