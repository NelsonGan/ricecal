import { render, screen } from '@testing-library/react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import type { Recipe } from '@/data'
import { ThemeProvider } from '@/theme/ThemeProvider'
import { ShareSheet } from '../ShareSheet'

const mockPublish = { mutateAsync: jest.fn(), isPending: false, variables: { isPublic: false } }
jest.mock('@/data', () => ({ usePublishRecipe: () => mockPublish }))
jest.mock('@/features/shared', () => ({ ToggleRow: () => null }))
jest.mock('@/ui', () => ({ ...jest.requireActual('@/ui'), useToast: () => ({ show: jest.fn() }) }))
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

const show = (shareSlug: string) =>
  render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 402, height: 874 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <ShareSheet
          visible
          onClose={() => {}}
          recipe={
            { id: 'r', name: 'Kari ayam', isMine: true, isPublic: false, shareSlug } as Recipe
          }
        />
      </ThemeProvider>
    </SafeAreaProvider>,
  )
const shareButton = () => screen.getByRole('button', { name: 'recipes:share.action' })

beforeEach(() => {
  mockPublish.isPending = false
})

it('shares the link it shows', async () => {
  await show('abc')
  expect(screen.getByText('https://ricecal.app/r/abc')).toBeTruthy()
  expect(shareButton()).toBeEnabled()
})

it('offers nothing to share while the recipe has no link', async () => {
  await show('')
  expect(screen.queryByText(/ricecal\.app/)).toBeNull()
  expect(shareButton()).toBeDisabled()
})

it('offers nothing to share while the recipe is being taken back', async () => {
  mockPublish.isPending = true
  mockPublish.variables = { isPublic: false }
  await show('abc')
  expect(shareButton()).toBeDisabled()
})

it('still shares while the recipe is being published, which keeps its link', async () => {
  mockPublish.isPending = true
  mockPublish.variables = { isPublic: true }
  await show('abc')
  expect(shareButton()).toBeEnabled()
})
