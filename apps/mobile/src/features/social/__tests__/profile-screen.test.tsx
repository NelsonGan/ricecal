import { render, screen } from '@/test-utils'
import '@/i18n'
import ProfileScreen from '../../../../app/social/profile/[id]'

let mockProfileId = 'viewer'
let mockOthersProfile: object | null = null
let mockTheirAvatar: unknown = null
let mockOwnAvatar = { chosen: false, loading: false }

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: mockProfileId }),
  useRouter: () => ({ push: jest.fn(), dismissTo: jest.fn() }),
  useIsFocused: () => true,
}))
jest.mock('@/features/avatar', () => {
  const { parseOutfit, defaultOutfit } = jest.requireActual('@/features/avatar/wardrobe')
  return {
    parseOutfit,
    useAvatar: () => ({ ...mockOwnAvatar, outfit: defaultOutfit('girl') }),
    AvatarStage: ({
      outfit,
      accessibilityLabel,
    }: {
      outfit: { hair: string }
      accessibilityLabel: string
    }) =>
      require('react').createElement(
        require('react-native').Text,
        {},
        `${accessibilityLabel} in ${outfit.hair}`,
      ),
  }
})
jest.mock('@/data', () => ({
  useUserId: () => 'viewer',
  useEntitlement: () => ({ entitled: false, loading: false, unknown: false }),
  useProfile: () => ({
    data: {
      id: 'viewer',
      display_name: 'Alex',
      handle: null,
      bio: '',
      avatar_path: null,
    },
    isPending: false,
    isError: false,
    fetchStatus: 'idle',
  }),
  useAvatarUrl: () => ({ data: undefined }),
}))
jest.mock('@/data/social', () => ({
  useSocialAvatar: () => ({ data: mockTheirAvatar }),
  useSocialProfile: () => ({
    data: mockOthersProfile,
    isPending: false,
    isError: false,
    fetchStatus: 'idle',
  }),
  useSocialPosts: () => ({ data: { pages: [{ rows: [] }] } }),
  useSocialWorkoutCount: () => ({ data: undefined }),
}))
jest.mock('@/features/social/components', () => ({
  SocialBar: ({ title }: { title: string }) =>
    require('react').createElement(require('react-native').Text, {}, title),
  SocialPhoto: () => null,
  SocialList: ({ header, empty }: { header: React.ReactNode; empty: string }) =>
    require('react').createElement(
      require('react-native').View,
      {},
      header,
      require('react').createElement(require('react-native').Text, {}, empty),
    ),
  QueryNotice: () =>
    require('react').createElement(require('react-native').Text, {}, 'Unavailable'),
  ReviewNotice: () => null,
  FollowButton: () => null,
  ContentSafety: () => null,
  PostTile: () => null,
}))
jest.mock('@/ui', () => ({
  ...jest.requireActual('@/ui'),
  Screen: ({ children, header }: { children: React.ReactNode; header: React.ReactNode }) =>
    require('react').createElement(require('react-native').View, {}, header, children),
}))

it('shows the existing account as an empty profile before a handle is chosen', async () => {
  mockProfileId = 'viewer'
  await render(<ProfileScreen />)

  expect(screen.getByText('Alex')).toBeOnTheScreen()
  expect(screen.queryByText('Handle')).toBeNull()
  expect(screen.queryByText('Bio')).toBeNull()
  expect(screen.getByText('0 posts')).toBeOnTheScreen()
  expect(screen.getByText('No posts yet')).toBeOnTheScreen()
  expect(screen.getByRole('button', { name: 'Edit profile' })).toBeOnTheScreen()
  expect(screen.queryByText('Unavailable')).toBeNull()
})

it('does not reveal the viewer account on someone else’s unavailable profile', async () => {
  mockProfileId = 'another-user'
  await render(<ProfileScreen />)

  expect(screen.getByText('Unavailable')).toBeOnTheScreen()
  expect(screen.queryByText('Alex')).toBeNull()
})

it('draws a friend’s avatar as the server sends it', async () => {
  mockProfileId = 'friend'
  mockOthersProfile = {
    user_id: 'friend',
    display_name: 'Mina',
    handle: 'mina',
    post_count: 0,
    follower_count: 0,
    following_count: 0,
  }
  mockTheirAvatar = { base: 'girl', hair: 'bob' }
  await render(<ProfileScreen />)

  expect(screen.getByText('Mina’s avatar in bob')).toBeOnTheScreen()
})

it('draws nothing for somebody who never saved an avatar', async () => {
  mockProfileId = 'friend'
  mockOthersProfile = {
    user_id: 'friend',
    display_name: 'Mina',
    handle: 'mina',
    post_count: 0,
    follower_count: 0,
    following_count: 0,
  }
  mockTheirAvatar = null
  await render(<ProfileScreen />)

  expect(screen.getByText('Mina')).toBeOnTheScreen()
  expect(screen.queryByText(/avatar in/)).toBeNull()
})

it('draws your own only once you have saved one', async () => {
  mockProfileId = 'viewer'
  mockOthersProfile = null
  mockOwnAvatar = { chosen: false, loading: false }
  const { unmount } = await render(<ProfileScreen />)
  expect(screen.queryByText(/avatar in/)).toBeNull()
  unmount()

  mockOwnAvatar = { chosen: true, loading: false }
  await render(<ProfileScreen />)
  expect(screen.getByText('Alex’s avatar in chopstick-bun')).toBeOnTheScreen()
})
