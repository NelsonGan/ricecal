import '@/i18n'

import { act, fireEvent, render, screen } from '@/test-utils'
import { ToastProvider } from '@/ui'
import { GroupsHome } from '../Home'

const mockRun = jest.fn()
const mockTrack = jest.fn()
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
jest.mock('@/lib/analytics', () => ({
  ...jest.requireActual('@/lib/analytics'),
  track: (...args: unknown[]) => mockTrack(...args),
}))
jest.mock('@/lib/push', () => ({ registerPushToken: jest.fn() }))
jest.mock('../IconPicker', () => ({ GroupIconPicker: () => null }))
jest.mock('../parts', () => ({
  GROUP_ICONS: ['rice-bowl'],
  GroupIcon: () => null,
  PersonAvatar: () => null,
  useGroupTask: () => ({ run: mockRun, press: jest.fn(), pending: false }),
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

/**
 * The second answer opened the group again, which closed whatever had been
 * opened since the first, such as its chat.
 */
it('joins once however often Join is tapped, and again after a refusal', async () => {
  const answers: { resolve: () => void; reject: (error: Error) => void }[] = []
  mockRun.mockImplementation(
    () => new Promise<void>((resolve, reject) => answers.push({ resolve, reject })),
  )
  const onOpen = jest.fn()
  await render(
    <ToastProvider>
      <GroupsHome onOpen={onOpen} onBack={jest.fn()} />
    </ToastProvider>,
  )

  await fireEvent.press(screen.getByText('Join'))
  await fireEvent.press(screen.getByText('Join'))
  expect(mockRun).toHaveBeenCalledTimes(1)

  await act(async () => answers[0]?.reject(new Error('refused')))
  expect(onOpen).not.toHaveBeenCalled()

  await fireEvent.press(screen.getByText('Join'))
  expect(mockRun).toHaveBeenCalledTimes(2)
  await act(async () => answers[1]?.resolve())
  expect(onOpen).toHaveBeenCalledTimes(1)
  expect(mockTrack.mock.calls.filter(([name]) => name === 'Group Joined')).toHaveLength(1)
})
