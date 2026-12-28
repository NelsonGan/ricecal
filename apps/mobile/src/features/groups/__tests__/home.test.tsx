import '@/i18n'

import { render, screen } from '@/test-utils'
import { ToastProvider } from '@/ui'
import { GroupsHome } from '../Home'

const mockQuery = { isLoading: false, isError: false, fetchStatus: 'idle', refetch: jest.fn() }

jest.mock('expo-router', () => ({ useFocusEffect: () => {}, useRouter: () => ({}) }))
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => ({}),
}))
jest.mock('@/data', () => ({
  useEntitlement: () => ({ entitled: true, loading: false, unknown: false }),
  useUserId: () => 'me',
}))
jest.mock('@/data/groups', () => ({
  GROUP_CAPACITY: 20,
  useGroupInviteCount: () => ({ ...mockQuery, data: 0 }),
  useGroupInvites: () => ({ ...mockQuery, data: [] }),
  useMyGroups: () => ({ ...mockQuery, data: [] }),
  usePublicGroups: () => ({
    ...mockQuery,
    data: [{ id: 'g1', name: 'Kopi Club', icon_name: 'rice-bowl', member_count: 3 }],
  }),
}))
jest.mock('@/features/paywall', () => ({ useRequirePro: () => () => true }))
jest.mock('@/features/social/components', () => ({ QueryNotice: () => null }))
jest.mock('@/lib/notifications', () => ({ ensureNotificationPermission: jest.fn() }))
jest.mock('@/lib/push', () => ({ registerPushToken: jest.fn() }))
jest.mock('../IconPicker', () => ({ GroupIconPicker: () => null }))
jest.mock('../parts', () => ({
  GROUP_ICONS: ['rice-bowl'],
  GroupIcon: () => null,
  PersonAvatar: () => null,
  useGroupTask: () => ({ run: jest.fn(), press: jest.fn(), pending: false }),
}))

/**
 * With the keyboard up, a scroll view takes the first tap for itself unless told
 * otherwise. Jest has no keyboard, so what is pinned is the prop that says so.
 */
it('takes the first tap on Join while the search keyboard is up', async () => {
  await render(
    <ToastProvider>
      <GroupsHome onOpen={jest.fn()} onBack={jest.fn()} />
    </ToastProvider>,
  )

  let page = screen.getByText('Join').parent
  while (page && page.type !== 'RCTScrollView') page = page.parent
  expect(page?.props.keyboardShouldPersistTaps).toBe('handled')
})
