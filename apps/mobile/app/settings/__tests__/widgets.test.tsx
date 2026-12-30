import { fireEvent, screen } from '@testing-library/react-native'

import { track } from '@/lib/analytics'
import { render } from '@/test-utils'
import WidgetScreen from '../widgets/[kind]'

/**
 * A widget's page. The preview is the widget itself, drawn natively, so what is
 * left to check here is the look it is given and who is asked to pay for it.
 */

const mockParams: { kind: string } = { kind: 'bowl' }
const mockEntitlement = { current: { entitled: false, loading: false, unknown: false } }
const mockRequirePro = jest.fn()
const mockOwn: { current: { pro?: boolean } | null } = { current: null }

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: () => true, push: jest.fn() },
  useRouter: () => ({ back: jest.fn(), canGoBack: () => true, push: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  Redirect: ({ href }: { href: string }) => {
    const { Text } = require('react-native')
    return <Text>{`redirect:${href}`}</Text>
  },
}))
jest.mock('@modules/ricecal-widgets', () => ({
  ...jest.requireActual('@modules/ricecal-widgets/src/types'),
  setWidgetArt: () => Promise.resolve(),
  WidgetPreview: ({
    snapshot,
    kind,
  }: {
    snapshot: { styles: object; pro?: boolean }
    kind: string
  }) => {
    const { Text } = require('react-native')
    const style = (snapshot.styles as Record<string, { options: object }>)[kind]
    return (
      <>
        <Text>{`preview:${JSON.stringify(style?.options)}`}</Text>
        <Text>{`badge:${snapshot.pro === false}`}</Text>
      </>
    )
  },
}))
jest.mock('@/data', () => ({
  useEntitlement: () => mockEntitlement.current,
  useSelectedDate: () => ({ todayKey: '2026-09-16' }),
  useUserId: () => 'user-1',
}))
jest.mock('@/data/photos', () => ({ resolveStoredImage: jest.fn() }))
jest.mock('@/features/widgets/useWidgetSnapshot', () => ({
  useWidgetSnapshot: () => ({ snapshot: mockOwn.current, photoPath: undefined }),
}))
jest.mock('@/features/widgets/WidgetSync', () => ({ WidgetSync: () => null }))
jest.mock('@/features/paywall', () => ({ useRequirePro: () => mockRequirePro }))
jest.mock('@/lib/analytics', () => ({ track: jest.fn() }))

beforeEach(() => {
  jest.clearAllMocks()
  mockParams.kind = 'bowl'
  mockOwn.current = null
  mockEntitlement.current = { entitled: false, loading: false, unknown: false }
})

it('lets a free account try a Pro widget on, and asks for Pro only at the button', async () => {
  await render(<WidgetScreen />)
  expect(screen.getByText('preview:{"show":"left","face":"on"}')).toBeOnTheScreen()

  await fireEvent.press(screen.getByText('Eaten'))
  expect(screen.getByText('preview:{"show":"eaten","face":"on"}')).toBeOnTheScreen()
  expect(mockRequirePro).not.toHaveBeenCalled()

  await fireEvent.press(screen.getByText('Unlock with Pro'))
  expect(mockRequirePro).toHaveBeenCalledWith('widgets')
})

it.each([
  ['a free widget', 'water', { entitled: false, loading: false, unknown: false }],
  ['a Pro account', 'streak', { entitled: true, loading: false, unknown: false }],
  ['an account nobody can check', 'streak', { entitled: false, loading: false, unknown: true }],
])('asks nothing for %s', async (_who, kind, entitlement) => {
  mockParams.kind = kind
  mockEntitlement.current = entitlement
  await render(<WidgetScreen />)
  expect(screen.queryByText('Unlock with Pro')).toBeNull()
})

it('reports a look once, when the page is left with it', async () => {
  mockParams.kind = 'macros'
  const view = await render(<WidgetScreen />)
  await fireEvent.press(screen.getByText('Soft'))
  await fireEvent.press(screen.getByText('Bold'))
  await fireEvent.press(screen.getByLabelText('Blue'))
  expect(track).not.toHaveBeenCalled()

  await view.unmount()
  expect(track).toHaveBeenCalledTimes(1)
  expect(track).toHaveBeenCalledWith('Widget Customised', {
    widget: 'macros',
    finish: 'bold',
    accent: 'water',
  })
})

it('badges the preview for a free account, and for nobody who might have paid', async () => {
  mockOwn.current = { pro: false }
  const free = await render(<WidgetScreen />)
  expect(screen.getByText('badge:true')).toBeOnTheScreen()
  await free.unmount()

  // Offline: nobody can say.
  mockOwn.current = { pro: undefined }
  await render(<WidgetScreen />)
  expect(screen.getByText('badge:false')).toBeOnTheScreen()
})

it('sends a link to a widget that does not exist to the list', async () => {
  mockParams.kind = 'toaster'
  await render(<WidgetScreen />)
  expect(screen.getByText('redirect:/settings/widgets')).toBeOnTheScreen()
})
