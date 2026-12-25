import * as Notifications from 'expo-notifications'
import { AppState, Platform } from 'react-native'

import type { MealTime, Settings } from '@/data/types'
import {
  bookTrialReminder,
  dismissAccountNotifications,
  dismissGroupChatNotifications,
  type ReminderCopy,
  rescheduleReminders,
  scheduleNoticeAt,
  showingGroupChat,
  whenWorkoutPromptShown,
} from '@/lib/notifications'

jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: {
    CALENDAR: 'calendar',
    DAILY: 'daily',
    WEEKLY: 'weekly',
    MONTHLY: 'monthly',
    TIME_INTERVAL: 'timeInterval',
    DATE: 'date',
  },
  AndroidImportance: { DEFAULT: 3, HIGH: 4 },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  cancelAllScheduledNotificationsAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  getPresentedNotificationsAsync: jest.fn(),
  dismissNotificationAsync: jest.fn(),
}))

// Taken at import, before any test clears the mocks.
const handler = (Notifications.setNotificationHandler as jest.Mock).mock.calls[0]?.[0] as {
  handleNotification: (n: unknown) => Promise<{ shouldShowBanner: boolean }>
}

const copy: ReminderCopy = {
  mealTitle: (meal) => meal,
  mealBody: (meal) => meal,
  waterTitle: 'Water',
  waterBody: 'Water',
  weighInTitle: 'Weight',
  weighInBody: 'Weight',
  weeklyTitle: 'Week',
  weeklyBody: 'Week',
  monthlyTitle: 'Month',
  monthlyBody: 'Month',
  workoutTitle: 'Train',
  workoutBody: 'Train',
}
const settings = {
  notify_water: true,
  notify_weigh_in: true,
  notify_weekly_report: true,
  notify_monthly_report: true,
} as Settings
const meals = [
  { meal: 'breakfast', at: '08:15:00', reminder_enabled: true },
  { meal: 'lunch', at: '12:00:00', reminder_enabled: false },
  { meal: 'dinner', at: '22:30:00', reminder_enabled: true },
] as MealTime[]

const originalOS = Platform.OS
afterEach(() => {
  Platform.OS = originalOS
})

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: true } as never)
  jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockResolvedValue([])
  jest.mocked(Notifications.scheduleNotificationAsync).mockImplementation(async ({ trigger }) => {
    // Model the native rejection that stopped every later reminder on Android.
    if (
      Platform.OS === 'android' &&
      trigger !== null &&
      typeof trigger === 'object' &&
      'type' in trigger &&
      trigger.type === 'calendar'
    ) {
      throw new Error('Trigger of type: calendar is not supported on Android.')
    }
    return 'scheduled'
  })
})

it.each(['android', 'ios'] as const)('schedules the full reminder set on %s', async (platform) => {
  Platform.OS = platform
  await rescheduleReminders(settings, meals, copy)

  const requests = jest.mocked(Notifications.scheduleNotificationAsync).mock.calls.map(([r]) => r)
  expect(requests.map((r) => r.content.data?.kind)).toEqual([
    'meal',
    'meal',
    'water',
    'weigh-in',
    'weekly',
    'monthly',
  ])
  expect(requests.map((r) => r.trigger)).toEqual([
    { type: 'daily', hour: 8, minute: 15, channelId: 'reminders' },
    { type: 'daily', hour: 22, minute: 30, channelId: 'reminders' },
    { type: 'daily', hour: 15, minute: 0, channelId: 'reminders' },
    { type: 'daily', hour: 7, minute: 30, channelId: 'reminders' },
    { type: 'weekly', weekday: 2, hour: 9, minute: 0, channelId: 'reminders' },
    { type: 'monthly', day: 1, hour: 9, minute: 0, channelId: 'reminders' },
  ])
})

it('schedules nothing without notification permission', async () => {
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: false } as never)
  await rescheduleReminders(settings, meals, copy)
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled()
})

it('books a workout reminder on each training day, as this API numbers weekdays', async () => {
  await rescheduleReminders(
    { ...settings, workout_reminder_days: [1, 3, 0], workout_reminder_at: '18:30:00' } as Settings,
    [],
    copy,
  )
  const workouts = jest
    .mocked(Notifications.scheduleNotificationAsync)
    .mock.calls.map(([request]) => request)
    .filter((request) => request.content.data?.kind === 'workout-reminder')
  expect(workouts.map((request) => request.trigger)).toEqual([
    { type: 'weekly', weekday: 2, hour: 18, minute: 30, channelId: 'reminders' },
    { type: 'weekly', weekday: 4, hour: 18, minute: 30, channelId: 'reminders' },
    { type: 'weekly', weekday: 1, hour: 18, minute: 30, channelId: 'reminders' },
  ])
})

it('rewrites only the reminders, never a running workout or scan notice', async () => {
  jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockResolvedValue([
    { identifier: 'meal', content: { data: { kind: 'meal' } } },
    { identifier: 'old', content: { data: {} } },
    { identifier: 'rest', content: { data: { kind: 'rest' } } },
    { identifier: 'stale', content: { data: { kind: 'workout' } } },
    { identifier: 'scan', content: { data: { kind: 'scan' } } },
  ] as never)
  await rescheduleReminders(settings, meals, copy)
  const cancelled = jest
    .mocked(Notifications.cancelScheduledNotificationAsync)
    .mock.calls.map(([id]) => id)
  expect(cancelled.sort()).toEqual(['meal', 'old'])
  expect(Notifications.cancelAllScheduledNotificationsAsync).not.toHaveBeenCalled()
})

it('books "rest is over" on a channel that can be heard, and "still training?" on the quiet one', async () => {
  Platform.OS = 'android'
  const at = Date.now() + 90_000
  await scheduleNoticeAt(at, 'rest', { title: 'Rest', body: 'Rest' })
  await scheduleNoticeAt(at, 'workout', { title: 'Still', body: 'Still' })

  const requests = jest.mocked(Notifications.scheduleNotificationAsync).mock.calls.map(([r]) => r)
  expect(requests.map((r) => [r.identifier, r.content.sound, r.trigger])).toEqual([
    ['workout-rest', 'default', { type: 'timeInterval', seconds: 90, channelId: 'workout-rest' }],
    ['workout-stale', undefined, { type: 'timeInterval', seconds: 90, channelId: 'reminders' }],
  ])
  expect(jest.mocked(Notifications.setNotificationChannelAsync).mock.calls).toContainEqual([
    'workout-rest',
    { name: 'Rest timer', importance: 4 },
  ])
})

describe('with the app open', () => {
  // The jest preset makes it a mock function rather than a state, so it is
  // set to one for these and put back after.
  const original = Object.getOwnPropertyDescriptor(AppState, 'currentState')
  beforeEach(() => {
    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true })
  })
  afterEach(() => {
    if (original) Object.defineProperty(AppState, 'currentState', original)
  })

  const shown = async (kind: string) =>
    (await handler.handleNotification({ request: { content: { data: { kind } } } }))
      .shouldShowBanner

  it('keeps the rest banner away, its countdown being on every screen', async () => {
    expect(await shown('rest')).toBe(false)
  })

  it("keeps a chat push quiet while that group's chat is on screen, and only there", async () => {
    const chat = (groupId: string) =>
      handler.handleNotification({
        request: { content: { data: { kind: 'group', groupId, chat: true } } },
      })
    const release = showingGroupChat('g1')
    expect((await chat('g1')).shouldShowBanner).toBe(false)
    expect((await chat('g2')).shouldShowBanner).toBe(true)
    // Another group took over before the first let go: the late release
    // leaves the new one alone.
    const next = showingGroupChat('g2')
    release()
    expect((await chat('g2')).shouldShowBanner).toBe(false)
    next()
    expect((await chat('g2')).shouldShowBanner).toBe(true)
  })

  it('keeps a chat push quiet while the board and its chat both show the thread', async () => {
    const chat = () =>
      handler.handleNotification({
        request: { content: { data: { kind: 'group', groupId: 'g1', chat: true } } },
      })
    const board = showingGroupChat('g1')
    const thread = showingGroupChat('g1')
    // The board's blur lands after the chat's focus, and a second release is a no-op.
    board()
    board()
    expect((await chat()).shouldShowBanner).toBe(false)
    thread()
    expect((await chat()).shouldShowBanner).toBe(true)
  })

  it('shows "still training?" unless a logger is open to ask it', async () => {
    whenWorkoutPromptShown(() => false)
    expect(await shown('workout')).toBe(true)
    whenWorkoutPromptShown(() => true)
    expect(await shown('workout')).toBe(false)
  })

  it('shows reminders', async () => {
    expect(await shown('meal')).toBe(true)
  })
})

describe("clearing a group's chat notifications", () => {
  const presented = (identifier: string, data: Record<string, unknown>) => ({
    request: { identifier, content: { data } },
  })

  it("takes away only that group's chat messages", async () => {
    ;(Notifications.getPresentedNotificationsAsync as jest.Mock).mockResolvedValue([
      presented('a', { kind: 'group', groupId: 'g1', day: '2026-10-21', chat: true }),
      presented('b', { kind: 'group', groupId: 'g1', day: '2026-10-20', chat: true }),
      presented('c', { kind: 'group', groupId: 'g1' }),
      presented('d', { kind: 'group', groupId: 'g2', chat: true }),
      presented('e', { kind: 'meal' }),
    ])
    await dismissGroupChatNotifications('g1')
    expect(
      (Notifications.dismissNotificationAsync as jest.Mock).mock.calls.map(([id]) => id),
    ).toEqual(['a', 'b'])
  })

  it("clears an account's when it leaves, and keeps the trial's end", async () => {
    ;(Notifications.getPresentedNotificationsAsync as jest.Mock).mockResolvedValue([
      presented('a', { kind: 'group', groupId: 'g1', chat: true }),
      presented('b', { kind: 'scan' }),
      presented('c', { kind: 'trial', owner: 'user-1' }),
    ])
    await dismissAccountNotifications()
    expect(
      (Notifications.dismissNotificationAsync as jest.Mock).mock.calls.map(([id]) => id),
    ).toEqual(['a', 'b'])
  })

  it('says nothing when the list cannot be read', async () => {
    await expect(dismissAccountNotifications()).resolves.toBeUndefined()
    ;(Notifications.getPresentedNotificationsAsync as jest.Mock).mockRejectedValue(new Error('no'))
    await expect(dismissGroupChatNotifications('g1')).resolves.toBeUndefined()
  })
})

describe('the trial reminder', () => {
  const at = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
  const booked = (owner: string) => [
    { identifier: 'trial-reminder', content: { data: { kind: 'trial', owner } } },
  ]

  beforeEach(() => {
    jest.clearAllMocks()
    ;(Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({ granted: true })
    ;(Notifications.getAllScheduledNotificationsAsync as jest.Mock).mockResolvedValue([])
  })

  it('books one notification under a fixed id, replacing any earlier one', async () => {
    await bookTrialReminder('a', { at, title: 'Ends in 3 days', body: 'Renews on 4 December' })
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith('trial-reminder')
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: 'trial-reminder',
      content: {
        title: 'Ends in 3 days',
        body: 'Renews on 4 December',
        data: { kind: 'trial', owner: 'a' },
      },
      trigger: expect.objectContaining({ type: 'date', date: at }),
    })
  })

  it("takes back the account's own reminder when its trial is over or cancelled", async () => {
    ;(Notifications.getAllScheduledNotificationsAsync as jest.Mock).mockResolvedValue(booked('a'))
    await bookTrialReminder('a', null)
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith('trial-reminder')
  })

  it("leaves another account's reminder: the charge is on the phone's store account", async () => {
    ;(Notifications.getAllScheduledNotificationsAsync as jest.Mock).mockResolvedValue(booked('a'))
    await bookTrialReminder('b', null)
    expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalled()
  })

  it('books nothing for a moment already past, or without permission', async () => {
    await bookTrialReminder('a', { at: new Date(Date.now() - 1000), title: 'x', body: 'x' })
    ;(Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({ granted: false })
    await bookTrialReminder('a', { at, title: 'x', body: 'x' })
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled()
  })

  it('runs one booking after another, so a later cancel always wins', async () => {
    ;(Notifications.getAllScheduledNotificationsAsync as jest.Mock).mockResolvedValue(booked('a'))
    const order: string[] = []
    ;(Notifications.scheduleNotificationAsync as jest.Mock).mockImplementation(async () => {
      order.push('schedule')
    })
    ;(Notifications.cancelScheduledNotificationAsync as jest.Mock).mockImplementation(async () => {
      order.push('cancel')
    })
    await Promise.all([
      bookTrialReminder('a', { at, title: 'x', body: 'x' }),
      bookTrialReminder('a', null),
    ])
    expect(order).toEqual(['cancel', 'schedule', 'cancel'])
  })

  it('is left booked when the meal reminders are rewritten', async () => {
    ;(Notifications.getAllScheduledNotificationsAsync as jest.Mock).mockResolvedValue(booked('a'))
    await rescheduleReminders(settings, [], copy)
    expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalledWith(
      'trial-reminder',
    )
  })
})
