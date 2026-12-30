import type { ComponentProps } from 'react'
import { Platform } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { track } from '@/lib/analytics'
import { reportError } from '@/lib/errors'
import { act, fireEvent, render, screen } from '@/test-utils'
import { AnnouncementCard as Card } from '../AnnouncementCard'
import { ANNOUNCEMENTS } from '../announcements'

const mockPush = jest.fn()
const mockSee = jest.fn()
const mockProfile: { seen_announcements: string[] } = { seen_announcements: [] }
const mockLocations = { enabled: false }
const mockSetLocations = jest.fn()
const mockAskLocation = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('@/lib/analytics', () => ({ track: jest.fn() }))
jest.mock('@/lib/errors', () => ({
  ...jest.requireActual('@/lib/errors'),
  reportError: jest.fn(),
}))
jest.mock('@/data', () => ({
  useProfile: () => ({ data: mockProfile }),
  useSeeAnnouncement: () => ({ mutate: mockSee }),
  useSession: () => ({ userId: 'me' }),
  useIdentity: () => ({ userId: 'me' }),
}))
jest.mock('@/lib/places', () => ({
  useLocationsPreference: () => mockLocations,
  setLocationsEnabled: (...args: unknown[]) => mockSetLocations(...args),
  requestLocationPermission: () => mockAskLocation(),
}))
jest.mock('../FeedAutoSharePreview', () => ({ FeedAutoSharePreview: () => null }))
jest.mock('../WorkoutsPreview', () => ({ WorkoutsPreview: () => null }))
jest.mock('../PhotoNotePreview', () => ({ PhotoNotePreview: () => null }))
jest.mock('../GroupsPreview', () => ({
  GroupsBoardPreview: () => null,
  GroupsChatPreview: () => null,
}))
jest.mock('../Update130Preview', () => ({
  RecipeImportPreview: () => null,
  SocialTabPreview: () => null,
  MealPlacesPreview: () => null,
  KitchenUnitsPreview: () => null,
}))
jest.mock('../WidgetsPreview', () => ({
  WidgetsHomePreview: () => null,
  WidgetsLooksPreview: () => null,
  WidgetsFreePreview: () => null,
}))
jest.mock('../Update140Preview', () => ({
  AvatarPreview: () => null,
  ChatPhotosPreview: () => null,
  PastActivityPreview: () => null,
}))

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
}
const byId = (id: string) => {
  const found = ANNOUNCEMENTS.find((announcement) => announcement.id === id)
  if (!found) throw new Error(id)
  return found
}
const feed = byId('feed_auto_share_2026_10')
const groups = byId('groups_2026_10')
const update = byId('update_1_3_0_2026_11')

function AnnouncementCard(props: ComponentProps<typeof Card>) {
  return (
    <SafeAreaProvider initialMetrics={METRICS}>
      <Card {...props} />
    </SafeAreaProvider>
  )
}

/** The native modal reporting that it is on screen, which the test renderer never does. */
async function presented() {
  await act(async () => screen.getByTestId('announcement-card').props.onShow())
}

/** On to the page numbered from 1, by Next, as the reader would, then a moment later. */
async function toPage(page: number) {
  for (let at = 1; at < page; at++) await fireEvent.press(screen.getByText('news:next'))
  const later = Date.now() + 1000
  jest.spyOn(Date, 'now').mockReturnValue(later)
}

function withPlatform(os: 'ios' | 'android', run: () => Promise<void>) {
  const original = Platform.OS
  Object.defineProperty(Platform, 'OS', { configurable: true, value: os })
  return run().finally(() =>
    Object.defineProperty(Platform, 'OS', { configurable: true, value: original }),
  )
}

beforeEach(() => {
  jest.restoreAllMocks()
  jest.clearAllMocks()
  mockProfile.seen_announcements = []
  mockLocations.enabled = false
})

it('counts and marks nothing until the card is actually on screen', async () => {
  await render(<AnnouncementCard announcement={feed} source="launch" onClose={jest.fn()} />)
  expect(track).not.toHaveBeenCalled()
  expect(mockSee).not.toHaveBeenCalled()
  await presented()
  expect(track).toHaveBeenCalledWith('Announcement Shown', {
    announcement: feed.id,
    source: 'launch',
  })
  expect(mockSee).toHaveBeenCalledWith(
    [{ id: feed.id, enables: { autoPostFoods: true } }],
    expect.anything(),
  )
})

it('marks it seen from the list too, the first time, and never again', async () => {
  await render(<AnnouncementCard announcement={feed} source="settings" onClose={jest.fn()} />)
  await presented()
  expect(mockSee).toHaveBeenCalledTimes(1)

  jest.clearAllMocks()
  mockProfile.seen_announcements = [feed.id]
  await presented()
  expect(track).toHaveBeenCalledWith('Announcement Shown', expect.anything())
  expect(mockSee).not.toHaveBeenCalled()
})

/** What supabase-js hands back for a request that never arrived: the fetch's own error, caught. */
const lost = {
  message: 'Error: fetch failed: The network connection was lost.',
  details: '',
  hint: '',
  code: '',
}

it('reports a seen-mark the server refused, but not one that never arrived', async () => {
  await render(<AnnouncementCard announcement={feed} source="launch" onClose={jest.fn()} />)
  await presented()
  const { onError } = mockSee.mock.calls[0][1]

  // Unclaimed either way, so the card comes back and tries again; a dropped
  // connection is the phone's network, which lib/network.ts already reports
  // when the host stays out of reach.
  onError(lost)
  expect(reportError).not.toHaveBeenCalled()

  const refused = { message: 'permission denied for function see_announcements', code: '42501' }
  onError(refused)
  expect(reportError).toHaveBeenCalledWith(refused, {
    scope: 'announcement_seen',
    id: feed.id,
  })
})

it('counts the button, closes, and opens Edit profile once the card has gone', async () => {
  const onClose = jest.fn()
  const view = await render(
    <AnnouncementCard announcement={feed} source="settings" onClose={onClose} />,
  )
  await presented()
  await toPage(2)
  await fireEvent.press(screen.getByText('social:editProfile'))
  expect(track).toHaveBeenCalledWith('Announcement CTA Tapped', {
    announcement: feed.id,
    source: 'settings',
    cta: 'edit_profile',
    page: 2,
  })
  expect(onClose).toHaveBeenCalled()
  expect(mockPush).not.toHaveBeenCalled()
  // Android has no modal `onDismiss`: the route goes once the card is hidden.
  const originalPlatform = Platform.OS
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' })
  try {
    await view.rerender(
      <AnnouncementCard announcement={null} source="settings" onClose={onClose} />,
    )
    expect(mockPush).toHaveBeenCalledTimes(1)
    expect(mockPush).toHaveBeenCalledWith('/settings/account')
  } finally {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform })
  }
})

it('steps through the pages with Next, offering a page\'s button where it has one, and ends on "Got it"', async () => {
  await render(<AnnouncementCard announcement={feed} source="launch" onClose={jest.fn()} />)
  await presented()
  // The workouts page has no button of its own: Next and the cross only.
  expect(screen.queryByText('social:editProfile')).toBeNull()
  expect(screen.queryByText('profile:personalisation.title')).toBeNull()
  expect(screen.queryByText('news:done')).toBeNull()
  await toPage(2)
  expect(screen.getByText('social:editProfile')).toBeTruthy()
  await toPage(2)
  expect(screen.getByText('profile:personalisation.title')).toBeTruthy()
  expect(screen.queryByText('news:next')).toBeNull()
  expect(screen.getByText('news:done')).toBeTruthy()
})

it('starts every showing on the first page', async () => {
  const view = await render(
    <AnnouncementCard announcement={feed} source="settings" onClose={jest.fn()} />,
  )
  await presented()
  await toPage(3)
  await view.rerender(
    <AnnouncementCard announcement={null} source="settings" onClose={jest.fn()} />,
  )
  await view.rerender(
    <AnnouncementCard announcement={feed} source="settings" onClose={jest.fn()} />,
  )
  expect(screen.getByText('news:next')).toBeTruthy()
  expect(screen.queryByText('news:done')).toBeNull()
})

it('names the Apple Watch on iOS only', async () => {
  await withPlatform('ios', async () => {
    await render(<AnnouncementCard announcement={feed} source="launch" onClose={jest.fn()} />)
    expect(screen.getByText('news:workouts.bodyIos')).toBeTruthy()
    expect(screen.queryByText('news:workouts.body')).toBeNull()
  })
  await withPlatform('android', async () => {
    await render(<AnnouncementCard announcement={feed} source="launch" onClose={jest.fn()} />)
    expect(screen.getByText('news:workouts.body')).toBeTruthy()
    expect(screen.queryByText('news:workouts.bodyIos')).toBeNull()
  })
})

it('counts "Got it" as a dismissal on the last page', async () => {
  await render(<AnnouncementCard announcement={feed} source="launch" onClose={jest.fn()} />)
  await presented()
  await toPage(3)
  await fireEvent.press(screen.getByText('news:done'))
  expect(track).toHaveBeenCalledWith('Announcement Dismissed', {
    announcement: feed.id,
    source: 'launch',
    via: 'done',
    page: 3,
  })
})

it('ignores a double tap on Next landing on "Got it" before the last page is in', async () => {
  const onClose = jest.fn()
  await render(<AnnouncementCard announcement={feed} source="launch" onClose={onClose} />)
  await presented()
  await toPage(2)
  jest.restoreAllMocks()
  await fireEvent.press(screen.getByText('news:next'))
  await fireEvent.press(screen.getByText('news:done'))
  expect(onClose).not.toHaveBeenCalled()
  expect(track).not.toHaveBeenCalledWith('Announcement Dismissed', expect.anything())
})

it('counts one answer per showing, however fast the taps', async () => {
  const onClose = jest.fn()
  await render(<AnnouncementCard announcement={feed} source="launch" onClose={onClose} />)
  await presented()
  await toPage(2)
  await fireEvent.press(screen.getByText('social:editProfile'))
  await fireEvent.press(screen.getAllByLabelText('common:a11y.close')[0])
  expect(track).toHaveBeenCalledTimes(2)
  expect(track).toHaveBeenLastCalledWith('Announcement CTA Tapped', expect.anything())
  expect(onClose).toHaveBeenCalledTimes(1)
})

it('counts the cross as a close', async () => {
  await render(<AnnouncementCard announcement={feed} source="launch" onClose={jest.fn()} />)
  await presented()
  await fireEvent.press(screen.getAllByLabelText('common:a11y.close')[0])
  expect(track).toHaveBeenCalledWith('Announcement Dismissed', {
    announcement: feed.id,
    source: 'launch',
    via: 'close',
    page: 1,
  })
})

it('folds the 1.1.0 pages and their switch into the Groups card for an account that missed them', async () => {
  await render(<AnnouncementCard announcement={groups} source="launch" onClose={jest.fn()} />)
  await presented()
  // Groups first, with its own button, then the three pages it folds.
  expect(screen.getByText('news:groupsBoard.title')).toBeTruthy()
  expect(screen.getByText('groups:title')).toBeTruthy()
  expect(screen.getByText('news:workouts.title', { includeHiddenElements: true })).toBeTruthy()
  expect(screen.getByText('news:photoNote.title', { includeHiddenElements: true })).toBeTruthy()
  // One claim each, so the server switches auto post on only if 1.1.0 is new.
  expect(mockSee).toHaveBeenCalledWith(
    [{ id: groups.id }, { id: feed.id, enables: { autoPostFoods: true } }],
    expect.anything(),
  )
})

it('shows only the Groups pages, and switches nothing, for an account that saw 1.1.0', async () => {
  mockProfile.seen_announcements = [feed.id]
  await render(<AnnouncementCard announcement={groups} source="launch" onClose={jest.fn()} />)
  await presented()
  expect(screen.getByText('news:groupsChat.title', { includeHiddenElements: true })).toBeTruthy()
  expect(screen.queryByText('news:workouts.title', { includeHiddenElements: true })).toBeNull()
  expect(mockSee).toHaveBeenCalledWith([{ id: groups.id }], expect.anything())
})

it('opens the Groups tab from the board page', async () => {
  mockProfile.seen_announcements = [feed.id]
  const onClose = jest.fn()
  await render(<AnnouncementCard announcement={groups} source="launch" onClose={onClose} />)
  await presented()
  await fireEvent.press(screen.getByText('groups:title'))
  expect(track).toHaveBeenCalledWith('Announcement CTA Tapped', {
    announcement: groups.id,
    source: 'launch',
    cta: 'groups',
    page: 1,
  })
  expect(onClose).toHaveBeenCalled()
})

it('turns Locations on from the places page, and asks for location once the card has gone', async () => {
  mockProfile.seen_announcements = [feed.id, groups.id]
  const onClose = jest.fn()
  const view = await render(
    <AnnouncementCard announcement={update} source="launch" onClose={onClose} />,
  )
  await presented()
  await toPage(3)
  await fireEvent.press(screen.getByText('places:offerAccept'))
  expect(mockSetLocations).toHaveBeenCalledWith('me', true)
  expect(track).toHaveBeenCalledWith('Locations Toggled', { enabled: true, source: 'announcement' })
  expect(track).toHaveBeenCalledWith('Announcement CTA Tapped', {
    announcement: update.id,
    source: 'launch',
    cta: 'locations',
    page: 3,
  })
  expect(onClose).toHaveBeenCalled()
  // The system prompt waits for the modal to go, as a pushed screen does.
  expect(mockAskLocation).not.toHaveBeenCalled()
  await withPlatform('android', async () => {
    await view.rerender(<AnnouncementCard announcement={null} source="launch" onClose={onClose} />)
  })
  expect(mockAskLocation).toHaveBeenCalledTimes(1)
  expect(mockPush).not.toHaveBeenCalled()
})

it('offers no Locations button to somebody who already has Locations on', async () => {
  mockProfile.seen_announcements = [feed.id, groups.id]
  mockLocations.enabled = true
  await render(<AnnouncementCard announcement={update} source="settings" onClose={jest.fn()} />)
  await presented()
  await toPage(3)
  expect(screen.getByText('news:mealPlaces.title')).toBeTruthy()
  expect(screen.queryByText('places:offerAccept')).toBeNull()
})

it('opens Recipes from the video page', async () => {
  mockProfile.seen_announcements = [feed.id, groups.id]
  const onClose = jest.fn()
  const view = await render(
    <AnnouncementCard announcement={update} source="launch" onClose={onClose} />,
  )
  await presented()
  await fireEvent.press(screen.getByText('recipes:title'))
  await withPlatform('android', async () => {
    await view.rerender(<AnnouncementCard announcement={null} source="launch" onClose={onClose} />)
  })
  expect(mockPush).toHaveBeenCalledWith('/recipes')
})

it('opens Personalisation from the avatar page and Add activity from the last page', async () => {
  const latest = byId('update_1_4_0_2026_12')
  mockProfile.seen_announcements = [feed.id, groups.id, update.id]
  const onClose = jest.fn()
  const view = await render(
    <AnnouncementCard announcement={latest} source="launch" onClose={onClose} />,
  )
  await presented()
  expect(screen.getByText('profile:personalisation.title')).toBeTruthy()
  await toPage(3)
  await fireEvent.press(screen.getByText('activity:manual.add'))
  await withPlatform('android', async () => {
    await view.rerender(<AnnouncementCard announcement={null} source="launch" onClose={onClose} />)
  })
  expect(mockPush).toHaveBeenCalledWith('/activity/add')
  expect(track).toHaveBeenCalledWith(
    'Announcement CTA Tapped',
    expect.objectContaining({ announcement: latest.id, cta: 'add_activity', page: 3 }),
  )
})
