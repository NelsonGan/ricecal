import { SafeAreaProvider } from 'react-native-safe-area-context'
import type { BoardEntry, BoardMember, GroupBoard } from '@/data/groups'
import { setEnergyUnit } from '@/i18n'
import { act, fireEvent, render, screen } from '@/test-utils'
import { ToastProvider } from '@/ui'
import { BoardPreview, ChatRow, GroupBoardScreen } from '../Board'

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
}

const mockPress = jest.fn()
const mockPush = jest.fn()
beforeEach(() => mockPush.mockClear())
const mockRun = jest.fn(() => Promise.resolve('nudge-id'))
let mockBoard: GroupBoard
let mockToday = '2026-10-21'
const mockBoardDays: string[] = []

jest.mock('@/data/groups', () => ({
  ...jest.requireActual('@/data/groups'),
  useGroupBoard: (_group: string, day: string, _enabled: boolean, live: boolean) => {
    // The screen's own query is the one that is not live; pages pass true.
    if (!live) mockBoardDays.push(day)
    return { data: mockBoard, isError: false, refetch: jest.fn() }
  },
  useGroupBoardChatLive: () => true,
  useGroupChatSummary: () => ({
    data: {
      unread: 1,
      last: {
        author: { id: 'hafiz', name: 'Hafiz Ismail', handle: 'hafiz', avatar_path: null },
        body: 'cheat day lah',
      },
    },
  }),
  useMyGroups: () => ({ data: undefined }),
  useGroupInviteSuggestions: () => ({ data: [] }),
  useGroupAction: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
}))
jest.mock('../parts', () => ({
  ...jest.requireActual('../parts'),
  useGroupTask: () => ({ press: mockPress, run: mockRun, isPending: false }),
  EntryPicture: () => null,
  PersonAvatar: () => null,
}))
jest.mock('@/data', () => ({
  useUserId: () => 'me',
  dateKey: () => mockToday,
  storedImageSource: () => undefined,
  useMealPhotoUrl: () => ({ data: undefined }),
}))
jest.mock('@/lib/notifications', () => ({ showingGroupChat: () => () => {} }))
jest.mock('@/data/moderation', () => ({ useBlockAuthor: () => ({ mutate: jest.fn() }) }))
jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
  useRouter: () => ({ push: mockPush }),
}))

const entry = (id: string, meal: BoardEntry['meal'], name: string): BoardEntry => ({
  id,
  meal,
  name,
  kcal: 500,
  carbs_g: 60,
  protein_g: 20,
  fat_g: 15,
  photo_path: null,
  icon_set: 'dishes',
  icon_name: 'nasi-lemak',
  logged_at: '2026-10-21T04:00:00Z',
  serving_label: '1 plate',
  likes: 0,
  dislikes: 0,
  mine: 0,
})
const member = (id: string, name: string, patch: Partial<BoardMember> = {}): BoardMember => ({
  person: { id, name, handle: id, avatar_path: null },
  entries: [],
  nudges: {},
  nudgeable: [],
  workout: null,
  ...patch,
})

beforeEach(() => {
  mockToday = '2026-10-21'
  mockBoardDays.length = 0
  mockPress.mockClear()
  mockRun.mockClear()
  mockBoard = {
    group: {
      id: 'g1',
      name: 'Makan Buddies',
      icon_name: 'rice-bowl',
      is_public: false,
      leader_id: 'me',
      member_count: 7,
    },
    members: [
      member('me', 'Pro Tester', { entries: [entry('e1', 'breakfast', 'Nasi lemak')] }),
      member('aisha', 'Aisha Rahman', {
        entries: [entry('e2', 'lunch', 'Yong tau foo'), entry('e3', 'lunch', 'Iced lime tea')],
        workout: { name: 'Yoga', kind: 'yoga', duration_s: 1800, count: 1 },
      }),
      member('weijie', 'Wei Jie Tan', { nudgeable: ['lunch'] }),
      member('hafiz', 'Hafiz Ismail', {
        nudges: {
          breakfast: {
            by: { id: 'aisha', name: 'Aisha Rahman', handle: 'aisha', avatar_path: null },
          },
        },
      }),
      member('priya', 'Priya Nair'),
      member('meiling', 'Mei Ling Wong'),
      member('daniel', 'Daniel Lim'),
    ],
  }
})

const board = (
  <SafeAreaProvider initialMetrics={METRICS}>
    <ToastProvider>
      <GroupBoardScreen groupId="g1" onBack={jest.fn()} />
    </ToastProvider>
  </SafeAreaProvider>
)

it('puts the viewer first and draws each meal in its column', async () => {
  await render(board)
  expect(screen.getByText('Makan Buddies')).toBeOnTheScreen()
  expect(screen.getByText('You')).toBeOnTheScreen()
  expect(screen.getByLabelText('Nasi lemak, 500 kcal')).toBeOnTheScreen()
  // Two foods in one meal share a tile; both are there to swipe through.
  expect(screen.getByLabelText('Yong tau foo, 500 kcal, 1 of 2')).toBeOnTheScreen()
  expect(screen.getByLabelText('Iced lime tea, 500 kcal, 2 of 2')).toBeOnTheScreen()
  expect(screen.getByLabelText('Yoga, 30m')).toBeOnTheScreen()
})

it('gives the viewer’s own empty meals nothing to press', async () => {
  // Only the viewer, with one meal logged: the other tiles are plain dashes,
  // because logging is the diary's job (Board.tsx).
  mockBoard = { ...mockBoard, members: mockBoard.members.slice(0, 1) }
  await render(board)
  const labels = screen.getAllByRole('button').map((node) => node.props.accessibilityLabel)
  const row = labels.slice(labels.indexOf("Open Pro Tester's profile") + 1)
  // The next button after the meal is the chat below the board.
  expect(row[0]).toBe('Nasi lemak, 500 kcal')
  expect(row[1]).toMatch(/^Chat/)
})

it('nudges an empty meal that is open, and says who nudged one that is not', async () => {
  await render(board)
  expect(screen.getByText('Aisha nudged')).toBeOnTheScreen()
  await fireEvent.press(screen.getByLabelText('Nudge Wei about lunch'))
  expect(mockRun).toHaveBeenCalledWith({
    action: 'nudge',
    groupId: 'g1',
    day: '2026-10-21',
    targetId: 'weijie',
    meal: 'lunch',
  })
})

it('gives two people with one first name their full names', async () => {
  mockBoard.members[4] = member('priya', 'Wei Ming Lee')
  await render(board)
  expect(screen.getByText('Wei Jie Tan')).toBeOnTheScreen()
  expect(screen.getByText('Wei Ming Lee')).toBeOnTheScreen()
})

it('draws every member, with no fold to open', async () => {
  await render(board)
  expect(screen.getByText('Daniel')).toBeOnTheScreen()
  expect(screen.queryByText(/^Show \d+ more$/)).toBeNull()
})

it('opens a member’s feed profile from their face', async () => {
  await render(board)
  await fireEvent.press(screen.getByLabelText("Open Daniel Lim's profile"))
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/social/profile/[id]',
    params: { id: 'daniel' },
  })
})

it('shows the group’s last message and its unread count in the chat bar', async () => {
  await render(board)
  expect(screen.getByText('Hafiz: cheat day lah')).toBeOnTheScreen()
})

it('moves to the new day at midnight when it was showing today', async () => {
  jest.useFakeTimers({ now: new Date(2026, 9, 21, 23, 59, 30) })
  try {
    await render(board)
    expect(mockBoardDays.at(-1)).toBe('2026-10-21')
    mockToday = '2026-10-22'
    await act(async () => {
      jest.advanceTimersByTime(61_000)
    })
    expect(mockBoardDays.at(-1)).toBe('2026-10-22')
  } finally {
    jest.useRealTimers()
  }
})

describe('the workout tile', () => {
  const yoga = {
    id: 'w-yoga',
    source: 'activity' as const,
    name: 'Yoga',
    kind: 'yoga',
    duration_s: 1800,
  }
  const lift = {
    id: 'w-lift',
    source: 'workout' as const,
    name: 'Push day',
    kind: 'strength',
    duration_s: 2700,
  }
  const withWorkouts = (id: string, all: (typeof yoga | typeof lift)[]) => {
    const target = mockBoard.members.find((m) => m.person.id === id)
    if (target) target.workout = { ...all[0], count: all.length, all }
  }

  it('opens a friend’s one workout as its own page draws it', async () => {
    withWorkouts('aisha', [yoga])
    await render(board)
    await fireEvent.press(screen.getByLabelText('Yoga, 30m'))
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/group/workout',
      params: { group: 'g1', source: 'activity', id: 'w-yoga' },
    })
  })

  it('opens the viewer’s own workout on their own page', async () => {
    withWorkouts('me', [lift])
    await render(board)
    await fireEvent.press(screen.getByLabelText('Push day, 45m'))
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/workout/[id]', params: { id: 'w-lift' } })
  })

  it('lists several workouts to pick one from', async () => {
    withWorkouts('aisha', [yoga, lift])
    await render(board)
    await fireEvent.press(screen.getByLabelText('Yoga, 30m'))
    expect(mockPush).not.toHaveBeenCalled()
    expect(screen.getByText('Push day · 45m')).toBeOnTheScreen()
  })
})

describe('the preview on Social', () => {
  const preview = (onSeeAll = jest.fn()) => (
    <SafeAreaProvider initialMetrics={METRICS}>
      <ToastProvider>
        <BoardPreview groupId="g1" live onSeeAll={onSeeAll} onInvite={jest.fn()} />
      </ToastProvider>
    </SafeAreaProvider>
  )

  it('shows the viewer and the next two, and the rest behind See all', async () => {
    const onSeeAll = jest.fn()
    await render(preview(onSeeAll))
    expect(screen.getByText('You')).toBeOnTheScreen()
    expect(screen.getByText('Aisha')).toBeOnTheScreen()
    expect(screen.getByText('Wei')).toBeOnTheScreen()
    expect(screen.queryByText('Hafiz')).toBeNull()
    // Today's board, nudges and all.
    expect(screen.getByLabelText('Nudge Wei about lunch')).toBeOnTheScreen()
    await fireEvent.press(screen.getByText('See all (7)'))
    expect(onSeeAll).toHaveBeenCalled()
  })

  it('has no See all when everyone fits', async () => {
    mockBoard.members = mockBoard.members.slice(0, 3)
    await render(preview())
    expect(screen.queryByText(/^See all/)).toBeNull()
  })

  it('asks a group of one to invite friends', async () => {
    mockBoard.group.member_count = 1
    mockBoard.members = mockBoard.members.slice(0, 1)
    await render(preview())
    expect(screen.getByText('Invite friends to fill the board.')).toBeOnTheScreen()
  })
})

describe('the chat bar', () => {
  afterEach(() => act(() => setEnergyUnit('kcal')))

  const shared = {
    unread: 0,
    last: {
      author: { id: 'u1', name: 'Aisha Rahman', handle: null, avatar_path: null },
      body: 'Ayam masak merah (299 kcal)',
    },
  }

  it('says a shared recipe in the unit the app shows', async () => {
    await render(<ChatRow summary={shared as never} onPress={jest.fn()} />)
    expect(screen.getByText('Aisha: Ayam masak merah (299 kcal)')).toBeOnTheScreen()
    await act(() => setEnergyUnit('kj'))
    expect(screen.getByText('Aisha: Ayam masak merah (1,251 kJ)')).toBeOnTheScreen()
  })
})
