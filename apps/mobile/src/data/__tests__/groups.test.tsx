import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react-native'
import type { ReactNode } from 'react'
import { announceGroupChatPush } from '@/lib/groupChatPushes'
import type { Listener } from '@/lib/realtime'
import {
  type BoardEntry,
  CATCH_UP,
  type ChatSummary,
  type GroupBoard,
  type GroupMessage,
  type GroupThread,
  groupError,
  mergeCatchUp,
  mergeNewest,
  reacted,
  THREAD_PAGE,
  useGroupAction,
  useGroupBoardChatLive,
  useGroupChatLive,
  useGroupChatPresence,
  useGroupThread,
  useReadAsItArrives,
} from '../groups'
import { invalidateGroupBoards, keys } from '../keys'

const mockRpc = jest.fn()
const mockInvoke = jest.fn()
jest.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
    functions: { invoke: (...args: unknown[]) => mockInvoke(...args) },
  },
}))
jest.mock('../session', () => ({ useUserId: () => 'viewer' }))
const mockListeners = new Map<string, Listener>()
const mockStops: string[] = []
jest.mock('@/lib/realtime', () => ({
  listen: (topic: string, listener: Listener) => {
    mockListeners.set(topic, listener)
    return () => {
      mockStops.push(topic)
      mockListeners.delete(topic)
    }
  },
}))

function response(data: unknown, error: unknown = null) {
  const promise = Promise.resolve({ data, error })
  return Object.assign(promise, { abortSignal: () => promise })
}
const clients: QueryClient[] = []
afterEach(() => {
  // Query timers would otherwise keep jest alive after the last test.
  for (const client of clients.splice(0)) client.clear()
})

function pending() {
  let settle!: (value: unknown) => void
  const promise = new Promise((resolve) => {
    settle = resolve
  })
  return { request: Object.assign(promise, { abortSignal: () => promise }), settle }
}

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false, gcTime: 0 } },
  })
  clients.push(client)
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return { client, wrapper }
}

const entry = (patch: Partial<BoardEntry> = {}): BoardEntry => ({
  id: 'e1',
  meal: 'lunch',
  name: 'Chicken rice',
  kcal: 610,
  carbs_g: 78,
  protein_g: 32,
  fat_g: 16,
  photo_path: null,
  icon_set: 'dishes',
  icon_name: 'chicken-rice',
  logged_at: '2026-10-21T04:45:00Z',
  serving_label: '1 plate',
  likes: 2,
  dislikes: 0,
  mine: 0,
  ...patch,
})
const board = (entries: BoardEntry[]): GroupBoard => ({
  group: {
    id: 'g1',
    name: 'Makan',
    icon_name: 'rice-bowl',
    is_public: false,
    leader_id: 'a',
    member_count: 2,
  },
  members: [
    {
      person: { id: 'friend', name: 'Aisha', handle: 'aisha', avatar_path: null },
      entries,
      nudges: {},
      nudgeable: [],
      workout: null,
    },
  ],
})
const boardKey = (groupId: string) =>
  keys.groupsRead('viewer', 'group_board', { groupId, day: '2026-10-21' })

beforeEach(() => {
  jest.clearAllMocks()
  mockListeners.clear()
  mockStops.length = 0
  mockInvoke.mockResolvedValue({ data: { ok: true }, error: null })
})

it('reads the refusal the database names in its hint', () => {
  expect(groupError({ hint: 'group_full' })).toBe('group_full')
  expect(groupError({ message: 'boom' })).toBeNull()
  expect(groupError(null)).toBeNull()
})

it('sends an unchanged field as null, so the function is still found by its signature', async () => {
  const { wrapper } = setup()
  mockRpc.mockReturnValue(response(null))
  const { result } = await renderHook(() => useGroupAction(), { wrapper })
  await act(async () => {
    await result.current.mutateAsync({ action: 'update', groupId: 'g1', isPublic: true })
  })
  expect(mockRpc).toHaveBeenCalledWith('update_group', {
    p_group_id: 'g1',
    p_name: null,
    p_icon_name: null,
    p_is_public: true,
  })
})

it('sends both notification switches, so muting chat does not mute updates too', async () => {
  const { wrapper } = setup()
  mockRpc.mockReturnValue(response(null))
  const { result } = await renderHook(() => useGroupAction(), { wrapper })
  await act(async () => {
    await result.current.mutateAsync({
      action: 'preferences',
      groupId: 'g1',
      notify: false,
      notifyUpdates: true,
    })
  })
  expect(mockRpc).toHaveBeenCalledWith('set_group_preferences', {
    p_group_id: 'g1',
    p_board_order: null,
    p_notify: false,
    p_notify_updates: true,
    // The bell leaves the sharing switch alone.
    p_share_updates: null,
  })
})

it('reports a chat message with the reason given', async () => {
  const { wrapper } = setup()
  mockRpc.mockReturnValue(response(null))
  const { result } = await renderHook(() => useGroupAction(), { wrapper })
  await act(async () => {
    await result.current.mutateAsync({
      action: 'reportMessage',
      groupId: 'g1',
      messageId: 'm1',
      reason: 'spam',
    })
  })
  expect(mockRpc).toHaveBeenCalledWith('report_group_message', {
    p_message_id: 'm1',
    p_reason: 'spam',
  })
})

it('asks the groups function to push a nudge once the nudge is written', async () => {
  const { wrapper } = setup()
  mockRpc.mockReturnValue(response('nudge-id'))
  const { result } = await renderHook(() => useGroupAction(), { wrapper })
  await act(async () => {
    await result.current.mutateAsync({
      action: 'nudge',
      groupId: 'g1',
      day: '2026-10-21',
      targetId: 'friend',
      meal: 'lunch',
    })
  })
  expect(mockInvoke).toHaveBeenCalledWith('groups', { body: { kind: 'nudge', id: 'nudge-id' } })
})

it('asks the groups function to push a chat message once it is written', async () => {
  const { wrapper } = setup()
  mockRpc.mockReturnValue(response('message-id'))
  const { result } = await renderHook(() => useGroupAction(), { wrapper })
  await act(async () => {
    await result.current.mutateAsync({
      action: 'message',
      groupId: 'g1',
      body: 'Laksa tonight?',
      requestId: 'r1',
    })
  })
  expect(mockInvoke).toHaveBeenCalledWith('groups', {
    body: { kind: 'message', id: 'message-id' },
  })
})

it('does not push when the database refused the nudge', async () => {
  const { wrapper } = setup()
  mockRpc.mockReturnValue(response(null, { message: 'Nudged recently', hint: 'nudge_closed' }))
  const { result } = await renderHook(() => useGroupAction(), { wrapper })
  await act(async () => {
    await expect(
      result.current.mutateAsync({
        action: 'nudge',
        groupId: 'g1',
        day: '2026-10-21',
        targetId: 'friend',
        meal: 'lunch',
      }),
    ).rejects.toMatchObject({ hint: 'nudge_closed' })
  })
  expect(mockInvoke).not.toHaveBeenCalled()
})

it('draws a reaction on every cached board at once, and puts it back when refused', async () => {
  const { client, wrapper } = setup()
  // The same plate, counted by each group's own members.
  client.setQueryData(boardKey('g1'), board([entry()]))
  client.setQueryData(boardKey('g2'), board([entry({ likes: 0 })]))
  let refuse!: (value: unknown) => void
  mockRpc.mockReturnValueOnce(
    Object.assign(
      new Promise((resolve) => {
        refuse = resolve
      }),
      { abortSignal: () => undefined },
    ),
  )
  const { result } = await renderHook(() => useGroupAction(), { wrapper })
  await act(async () => {
    result.current.mutate({
      action: 'react',
      entryId: 'e1',
      value: 1,
    })
  })
  await waitFor(() =>
    expect(client.getQueryData<GroupBoard>(boardKey('g2'))?.members[0].entries[0]).toMatchObject({
      likes: 1,
      mine: 1,
    }),
  )
  expect(client.getQueryData<GroupBoard>(boardKey('g1'))?.members[0].entries[0].likes).toBe(3)
  await act(async () => refuse({ data: null, error: { message: 'no' } }))
  // Each board gets its own count back, not the first one's.
  await waitFor(() =>
    expect(client.getQueryData<GroupBoard>(boardKey('g1'))?.members[0].entries[0]).toMatchObject({
      likes: 2,
      mine: 0,
    }),
  )
  expect(client.getQueryData<GroupBoard>(boardKey('g2'))?.members[0].entries[0]).toMatchObject({
    likes: 0,
    mine: 0,
  })
})

it('swaps a like for a dislike without double counting', async () => {
  const { client, wrapper } = setup()
  client.setQueryData(boardKey('g1'), board([entry({ likes: 2, mine: 1 })]))
  const write = pending()
  mockRpc.mockReturnValueOnce(write.request).mockReturnValue(response(null))
  const { result } = await renderHook(() => useGroupAction(), { wrapper })
  await act(async () => {
    result.current.mutate({
      action: 'react',
      entryId: 'e1',
      value: -1,
    })
  })
  await waitFor(() =>
    expect(client.getQueryData<GroupBoard>(boardKey('g1'))?.members[0].entries[0]).toMatchObject({
      likes: 1,
      dislikes: 1,
      mine: -1,
    }),
  )
  await act(async () => write.settle({ data: null, error: null }))
})

it('moves an entry to another column on the board straight away', async () => {
  const { client, wrapper } = setup()
  client.setQueryData(boardKey('g1'), board([entry()]))
  const write = pending()
  mockRpc.mockReturnValueOnce(write.request).mockReturnValue(response(null))
  const { result } = await renderHook(() => useGroupAction(), { wrapper })
  await act(async () => {
    result.current.mutate({ action: 'move', entryId: 'e1', meal: 'dinner' })
  })
  await waitFor(() =>
    expect(client.getQueryData<GroupBoard>(boardKey('g1'))?.members[0].entries[0]).toMatchObject({
      meal: 'dinner',
    }),
  )
  await act(async () => write.settle({ data: null, error: null }))
})

const TOPIC = 'group-chat:g1'
const messagesKey = keys.groupsRead('viewer', 'group_messages', { groupId: 'g1' })
const summaryKey = keys.groupsRead('viewer', 'group_chat_summary', { groupId: 'g1' })
const message = (id: string, mine = false, minute = 0): GroupMessage => ({
  id,
  author: { id: mine ? 'viewer' : 'friend', name: 'Aisha', handle: 'aisha', avatar_path: null },
  body: `message ${id}`,
  created_at: new Date(Date.UTC(2026, 9, 21, 4, minute)).toISOString(),
  mine,
})
const thread = (...messages: GroupMessage[]): GroupThread => ({ messages, more: false })
const ids = (client: QueryClient) =>
  client.getQueryData<GroupThread>(messagesKey)?.messages.map((row) => row.id)

/** A thread query with an observer, so an invalidation refetches it. */
function watchMessages(client: QueryClient) {
  return new QueryObserver(client, {
    queryKey: messagesKey,
    queryFn: () =>
      mockRpc('group_messages').then((answer: { data: GroupMessage[] }) => thread(...answer.data)),
    staleTime: Number.POSITIVE_INFINITY,
  })
}

describe('one thread, a page at a time', () => {
  /** `count` messages a minute apart, oldest first, named by their minute. */
  const run = (from: number, count: number) =>
    Array.from({ length: count }, (_, index) => message(`m${from + index}`, false, from + index))

  it('lays a catch-up over the thread when it reaches back to something held', () => {
    const held = { messages: run(0, 20), more: true }
    const merged = mergeCatchUp(held, run(11, CATCH_UP))
    expect(merged?.messages.map((row) => row.id)).toEqual(run(0, 21).map((row) => row.id))
    expect(merged?.more).toBe(true)
  })

  it('asks for the whole page when a catch-up does not reach what is held', () => {
    expect(mergeCatchUp({ messages: run(0, 20), more: true }, run(40, CATCH_UP))).toBeNull()
    expect(mergeCatchUp(undefined, run(0, CATCH_UP))).toBeNull()
  })

  it('takes a short catch-up as the whole thread', () => {
    expect(mergeCatchUp({ messages: run(0, 3), more: false }, run(0, 4))).toEqual({
      messages: run(0, 4),
      more: false,
    })
  })

  it('takes a short newest page as the whole thread', () => {
    expect(mergeNewest(undefined, run(0, 3))).toEqual({ messages: run(0, 3), more: false })
  })

  it('lays the newest page over older pages already scrolled through', () => {
    const held = { messages: run(0, THREAD_PAGE + 10), more: true }
    const newest = run(12, THREAD_PAGE)
    const merged = mergeNewest(held, newest)
    expect(merged.more).toBe(true)
    expect(merged.messages.map((row) => row.id)).toEqual(
      run(0, THREAD_PAGE + 12).map((row) => row.id),
    )
  })

  it('drops what the newest page no longer has, and starts again after a gap', () => {
    const held = { messages: run(0, THREAD_PAGE), more: false }
    const newest = run(5, THREAD_PAGE).filter((row) => row.id !== 'm20')
    newest.push(message('m55', false, 55))
    const merged = mergeNewest(held, newest)
    expect(merged.messages.map((row) => row.id)).not.toContain('m20')
    expect(merged.messages[0]?.id).toBe('m0')

    const far = run(200, THREAD_PAGE)
    expect(mergeNewest(held, far)).toEqual({ messages: far, more: true })
  })

  it("keeps one copy of the viewer's own message drawn with a slow clock", () => {
    const newest = run(100, THREAD_PAGE)
    // Drawn at send with a clock an hour behind, then fetched with the server's time.
    const mine = { ...message('m149', true, 40), id: 'mine' }
    const held = { messages: [...run(90, 10), ...newest.slice(0, -1), mine], more: true }
    const merged = mergeNewest(held, [
      ...newest.slice(1),
      { ...mine, created_at: newest[49]?.created_at },
    ])
    expect(merged.messages.filter((row) => row.id === 'mine')).toHaveLength(1)
  })

  it('orders messages from the same millisecond by the microseconds the server keeps', () => {
    const at = (id: string, createdAt: string) => ({ ...message(id), created_at: createdAt })
    const newest = [at('b', '2026-10-21T04:00:00.000900+00:00'), ...run(1, THREAD_PAGE - 1)]
    // Same millisecond, earlier microsecond, and an id that sorts after: older.
    const held = { messages: [at('z', '2026-10-21T04:00:00.000100+00:00'), ...newest], more: true }
    expect(
      mergeNewest(held, newest)
        .messages.map((row) => row.id)
        .slice(0, 2),
    ).toEqual(['z', 'b'])
  })

  it('keeps a page that loaded while a refetch was on its way', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, { messages: run(100, THREAD_PAGE), more: true })
    const { result } = await renderHook(() => useGroupThread('g1', true), { wrapper })
    const newest = pending()
    mockRpc.mockReturnValueOnce(newest.request)
    await act(async () => {
      void client.refetchQueries({ queryKey: messagesKey })
    })
    mockRpc.mockReturnValueOnce(response(run(50, THREAD_PAGE)))
    await act(async () => {
      await result.current.loadOlder()
    })
    expect(ids(client)?.[0]).toBe('m50')
    await act(async () => newest.settle({ data: run(101, THREAD_PAGE), error: null }))
    await waitFor(() => expect(ids(client)?.at(-1)).toBe('m150'))
    expect(ids(client)?.[0]).toBe('m50')
  })

  it('reads the page before the oldest message held, once, as the viewer scrolls up', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, { messages: run(100, THREAD_PAGE), more: true })
    const { result } = await renderHook(() => useGroupThread('g1', true), { wrapper })
    const older = pending()
    mockRpc.mockReturnValueOnce(older.request)
    await act(async () => {
      void result.current.loadOlder()
      void result.current.loadOlder()
    })
    expect(mockRpc).toHaveBeenCalledTimes(1)
    expect(mockRpc).toHaveBeenCalledWith('group_messages', {
      p_group_id: 'g1',
      p_before_at: message('m100', false, 100).created_at,
      p_before_id: 'm100',
      p_limit: THREAD_PAGE,
      p_events: true,
      p_dislikes: true,
    })
    await act(async () => older.settle({ data: run(90, 10), error: null }))
    await waitFor(() => expect(ids(client)?.[0]).toBe('m90'))
    expect(client.getQueryData<GroupThread>(messagesKey)?.more).toBe(false)
    expect(ids(client)).toHaveLength(THREAD_PAGE + 10)
  })

  it('says whether the page before was read, so a jump can tell a failure from the start', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, { messages: run(100, THREAD_PAGE), more: true })
    const { result } = await renderHook(() => useGroupThread('g1', true), { wrapper })
    mockRpc.mockReturnValueOnce(response(null, { message: 'offline' }))
    let outcome: unknown
    await act(async () => {
      outcome = await result.current.loadOlder()
    })
    expect(outcome).toBe('failed')
    mockRpc.mockReturnValueOnce(response(run(90, 10)))
    await act(async () => {
      outcome = await result.current.loadOlder()
    })
    expect(outcome).toBe('loaded')
    await act(async () => {
      outcome = await result.current.loadOlder()
    })
    expect(outcome).toBe('none')
  })

  it('reads once on coming back to a chat a meal edit marked stale while it was behind', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, { messages: run(100, 3), more: false })
    const { rerender } = await renderHook(
      ({ shown }: { shown: boolean }) => useGroupThread('g1', true, shown),
      { wrapper, initialProps: { shown: false } },
    )
    // Two portion taps on the meal opened from its card.
    invalidateGroupBoards(client, 'viewer')
    invalidateGroupBoards(client, 'viewer')
    await act(async () => {})
    expect(mockRpc).not.toHaveBeenCalled()

    mockRpc.mockReturnValueOnce(response(run(100, 3)))
    await rerender({ shown: true })
    await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(1))
    expect(client.getQueryState(messagesKey)?.isInvalidated).toBe(false)
  })
})

describe("the board's chat bar", () => {
  const summary = (count: number, body: string | null): ChatSummary => ({
    unread: count,
    last: body
      ? { author: { id: 'friend', name: 'Aisha', handle: 'aisha', avatar_path: null }, body }
      : null,
  })
  const push = (data: Record<string, unknown>) =>
    act(async () => {
      if (data.kind === 'group' && data.chat === true) announceGroupChatPush(String(data.groupId))
    })
  const hear = (event: string, messageIds: string[] = ['m9']) =>
    act(async () => mockListeners.get(TOPIC)?.onEvent(event, { ids: messageIds }))
  function watchSummary(client: QueryClient) {
    return new QueryObserver(client, {
      queryKey: summaryKey,
      queryFn: () => mockRpc('group_chat_summary').then((answer: { data: unknown }) => answer.data),
      staleTime: Number.POSITIVE_INFINITY,
    })
  }

  it("listens on the group's topic and rereads the bar alone when a message is written", async () => {
    const { client, wrapper } = setup()
    client.setQueryData(summaryKey, summary(0, null))
    await renderHook(() => useGroupBoardChatLive('g1', true), { wrapper })
    expect(mockListeners.has(TOPIC)).toBe(true)

    mockRpc.mockReturnValue(response(summary(1, 'makan?')))
    await hear('message')
    await waitFor(() => expect(client.getQueryData(summaryKey)).toEqual(summary(1, 'makan?')))
    expect(mockRpc).toHaveBeenCalledTimes(1)
    expect(mockRpc).toHaveBeenCalledWith('group_chat_summary', { p_group_id: 'g1' })
  })

  it('rereads once more after a burst, not once per message', async () => {
    const { client, wrapper } = setup()
    await renderHook(() => useGroupBoardChatLive('g1', true), { wrapper })
    const first = pending()
    mockRpc.mockReturnValueOnce(first.request).mockReturnValue(response(summary(3, 'three')))
    await hear('message', ['m1'])
    await hear('message', ['m2'])
    await hear('removed', ['m1'])
    expect(mockRpc).toHaveBeenCalledTimes(1)
    await act(async () => first.settle({ data: summary(2, 'two'), error: null }))
    await waitFor(() =>
      expect(client.getQueryData<ChatSummary>(summaryKey)?.last?.body).toBe('three'),
    )
    expect(mockRpc).toHaveBeenCalledTimes(2)
  })

  it('catches up on joining unless the bar was just read, and says it is live', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(summaryKey, summary(0, null))
    const { result } = await renderHook(() => useGroupBoardChatLive('g1', true), { wrapper })
    expect(result.current).toBe(false)
    await act(async () => mockListeners.get(TOPIC)?.onLive(true))
    expect(result.current).toBe(true)
    expect(mockRpc).not.toHaveBeenCalled()

    client.setQueryData(summaryKey, summary(0, null), { updatedAt: Date.now() - 60_000 })
    mockRpc.mockReturnValue(response(summary(4, 'missed')))
    await act(async () => mockListeners.get(TOPIC)?.onLive(false))
    await act(async () => mockListeners.get(TOPIC)?.onLive(true))
    await waitFor(() => expect(client.getQueryData<ChatSummary>(summaryKey)?.unread).toBe(4))
  })

  it("falls back to that group's chat push while the channel is not joined", async () => {
    const { client, wrapper } = setup()
    client.setQueryData(summaryKey, summary(0, null))
    const unsubscribe = watchSummary(client).subscribe(() => undefined)
    await renderHook(() => useGroupBoardChatLive('g1', true), { wrapper })

    // A nudge, or another group's message, is not this chat's news.
    await push({ kind: 'group', groupId: 'g1' })
    await push({ kind: 'group', groupId: 'g2', chat: true })
    expect(mockRpc).not.toHaveBeenCalled()

    mockRpc.mockReturnValue(response(summary(1, 'hi')))
    await push({ kind: 'group', groupId: 'g1', chat: true })
    await waitFor(() => expect(client.getQueryData<ChatSummary>(summaryKey)?.unread).toBe(1))

    // Joined, the channel already said so; the push rereads nothing.
    client.setQueryData(summaryKey, summary(1, 'hi'), { updatedAt: Date.now() })
    await act(async () => mockListeners.get(TOPIC)?.onLive(true))
    mockRpc.mockClear()
    await push({ kind: 'group', groupId: 'g1', chat: true })
    expect(mockRpc).not.toHaveBeenCalled()
    unsubscribe()
  })

  it('does not listen while the board is covered', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(summaryKey, summary(0, null))
    const unsubscribe = watchSummary(client).subscribe(() => undefined)
    const { rerender } = await renderHook(
      ({ on }: { on: boolean }) => useGroupBoardChatLive('g1', on),
      { wrapper, initialProps: { on: true } },
    )
    await rerender({ on: false })
    expect(mockStops).toEqual([TOPIC])
    await push({ kind: 'group', groupId: 'g1', chat: true })
    expect(mockRpc).not.toHaveBeenCalled()
    unsubscribe()
  })

  it('clears the count the moment the chat is read', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(summaryKey, summary(5, 'hi'))
    mockRpc.mockReturnValue(response(null))
    const { result } = await renderHook(() => useGroupAction(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ action: 'read', groupId: 'g1' })
    })
    expect(client.getQueryData<ChatSummary>(summaryKey)).toEqual(summary(0, 'hi'))
  })
})

describe('live chat', () => {
  it("listens on the group's topic while mounted, and says when it is live", async () => {
    const { wrapper } = setup()
    const { result, unmount } = await renderHook(() => useGroupChatLive('g1'), { wrapper })
    expect(result.current).toBe(false)
    expect(mockListeners.has(TOPIC)).toBe(true)

    mockRpc.mockReturnValue(response([]))
    await act(async () => mockListeners.get(TOPIC)?.onLive(true))
    expect(result.current).toBe(true)
    await act(async () => mockListeners.get(TOPIC)?.onLive(false))
    expect(result.current).toBe(false)

    await unmount()
    expect(mockStops).toEqual([TOPIC])
  })

  it('catches up once each time the channel joins', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, thread(message('m1')))
    const query = watchMessages(client)
    const unsubscribe = query.subscribe(() => undefined)
    mockRpc.mockReturnValue(response([message('m1'), message('m2')]))
    await renderHook(() => useGroupChatLive('g1'), { wrapper })

    await act(async () => mockListeners.get(TOPIC)?.onLive(true))
    await waitFor(() => expect(ids(client)).toHaveLength(2))
    unsubscribe()
  })

  it('refetches for a message it has not got, and not for one it has', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, thread(message('m1', true)))
    const query = watchMessages(client)
    const unsubscribe = query.subscribe(() => undefined)
    await renderHook(() => useGroupChatLive('g1'), { wrapper })

    await act(async () => mockListeners.get(TOPIC)?.onEvent('message', { ids: ['m1'] }))
    expect(mockRpc).not.toHaveBeenCalled()

    mockRpc.mockReturnValue(response([message('m1', true), message('m2')]))
    await act(async () => mockListeners.get(TOPIC)?.onEvent('message', { ids: ['m2'] }))
    await waitFor(() => expect(ids(client)).toHaveLength(2))
    expect(mockRpc).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('takes a removed message out in place, without asking the server', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, thread(message('m1'), message('m2')))
    await renderHook(() => useGroupChatLive('g1'), { wrapper })

    await act(async () => mockListeners.get(TOPIC)?.onEvent('removed', { ids: ['m1'] }))
    expect(ids(client)).toEqual(['m2'])
    expect(mockRpc).not.toHaveBeenCalled()

    await act(async () => mockListeners.get(TOPIC)?.onEvent('removed', { nonsense: true }))
    expect(ids(client)).toEqual(['m2'])
  })

  it('puts a sent message in the thread as soon as the server answers', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, thread(message('m1')))
    const { result } = await renderHook(() => useGroupAction(), { wrapper })
    const sent = pending()
    mockRpc.mockReturnValueOnce(sent.request)
    let done!: Promise<unknown>
    await act(async () => {
      done = result.current.mutateAsync({
        action: 'message',
        groupId: 'g1',
        body: 'on my way',
        requestId: 'r1',
      })
    })
    expect(ids(client)).toHaveLength(1)
    expect(mockRpc).toHaveBeenCalledWith('send_group_message', {
      p_group_id: 'g1',
      p_body: 'on my way',
      p_request_id: 'r1',
      // Sent as null rather than left out: PostgREST finds a function by the
      // names it is given, and the server's defaults then do the rest.
      p_reply_to: null,
      p_post_id: null,
      p_workout_id: null,
      p_activity_id: null,
      p_recipe_id: null,
    })
    await act(async () => {
      sent.settle({ data: 'm2', error: null })
      await done
    })
    const rows = client.getQueryData<GroupThread>(messagesKey)?.messages
    expect(rows?.map((row) => [row.id, row.body, row.mine])).toEqual([
      ['m1', 'message m1', false],
      ['m2', 'on my way', true],
    ])
  })

  it('takes a deleted message out once the delete lands', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, thread(message('m1', true), message('m2')))
    mockRpc.mockReturnValue(response(null))
    const { result } = await renderHook(() => useGroupAction(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ action: 'deleteMessage', groupId: 'g1', messageId: 'm1' })
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(ids(client)).toEqual(['m2'])
  })

  it('keeps a deleted message out when a read sent before the delete lands after it', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, thread(message('m1', true), message('m2')))
    const page = pending()
    mockRpc.mockImplementation((name: string) =>
      name === 'delete_group_message' ? response(null) : page.request,
    )
    const { result } = await renderHook(
      () => ({ action: useGroupAction(), thread: useGroupThread('g1', true) }),
      { wrapper },
    )
    await act(async () => {
      void client.refetchQueries({ queryKey: messagesKey })
    })
    await act(async () => {
      await result.current.action.mutateAsync({
        action: 'deleteMessage',
        groupId: 'g1',
        messageId: 'm1',
      })
    })
    await act(async () => page.settle({ data: [message('m1', true), message('m2')], error: null }))
    expect(ids(client)).toEqual(['m2'])
  })

  it('keeps a message announced as removed out of a catch-up sent before', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, thread(message('m1'), message('m2')))
    const recent = pending()
    mockRpc.mockReturnValueOnce(recent.request).mockReturnValue(response([message('m2')]))
    await renderHook(() => useGroupChatLive('g1'), { wrapper })
    await act(async () => mockListeners.get(TOPIC)?.onEvent('message', { ids: ['m3'] }))
    // Another member deletes m1 while the catch-up is on its way.
    await act(async () => mockListeners.get(TOPIC)?.onEvent('removed', { ids: ['m1'] }))
    expect(ids(client)).toEqual(['m2'])
    await act(async () =>
      recent.settle({ data: [message('m1'), message('m2'), message('m3', false, 3)], error: null }),
    )
    expect(ids(client)).toEqual(['m2', 'm3'])
  })
})

it("leaves a broadcast to the viewer's own send while it is on its way", async () => {
  const { client, wrapper } = setup()
  client.setQueryData(messagesKey, thread(message('m1')))
  const query = watchMessages(client)
  const unsubscribe = query.subscribe(() => undefined)
  const { result } = await renderHook(
    () => ({ action: useGroupAction(), live: useGroupChatLive('g1') }),
    { wrapper },
  )
  const sent = pending()
  mockRpc.mockReturnValueOnce(sent.request)
  let done!: Promise<unknown>
  await act(async () => {
    done = result.current.action.mutateAsync({
      action: 'message',
      groupId: 'g1',
      body: 'on my way',
      requestId: 'r1',
    })
    // react-query tells the hook on a timer; let that land inside act.
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  // Its own broadcast, ahead of the answer.
  await act(async () => mockListeners.get(TOPIC)?.onEvent('message', { ids: ['m2'] }))
  expect(mockRpc).toHaveBeenCalledTimes(1)

  mockRpc.mockReturnValue(response([message('m1'), message('m2', true)]))
  await act(async () => {
    sent.settle({ data: 'm2', error: null })
    await done
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(2))
  expect(mockRpc).toHaveBeenLastCalledWith('group_messages')
  unsubscribe()
})

describe("the viewer's own like line", () => {
  const liked = (
    id: string,
    entryId = 'e1',
    kind: 'liked' | 'disliked' = 'liked',
  ): GroupMessage => ({
    ...message(id, true, 5),
    body: 'Chicken rice',
    event: {
      kind,
      food: {
        entry_id: entryId,
        name: 'Chicken rice',
        owner: { id: 'friend', name: 'Aisha', handle: 'aisha', avatar_path: null },
      },
    },
  })

  it('is read into an open chat as soon as the like lands, with no broadcast', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, thread(message('m1')))
    const { result } = await renderHook(
      () => ({ action: useGroupAction(), live: useGroupChatLive('g1') }),
      { wrapper },
    )
    await act(async () => mockListeners.get(TOPIC)?.onLive(true))
    mockRpc.mockReset()
    mockRpc
      .mockReturnValueOnce(response(null))
      .mockReturnValue(response([message('m1'), liked('l1')]))
    await act(async () => {
      await result.current.action.mutateAsync({ action: 'react', entryId: 'e1', value: 1 })
    })
    // The echo is never heard: the like's own answer is what reads the line.
    await waitFor(() => expect(ids(client)).toEqual(['m1', 'l1']))
    expect(mockRpc).toHaveBeenLastCalledWith('group_messages', {
      p_group_id: 'g1',
      p_limit: CATCH_UP,
      p_events: true,
      p_dislikes: true,
    })
  })

  it('leaves the echo of a like on its way, which reads the line when it lands', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, thread(message('m1')))
    const { result } = await renderHook(
      () => ({ action: useGroupAction(), live: useGroupChatLive('g1') }),
      { wrapper },
    )
    const write = pending()
    mockRpc.mockReturnValueOnce(write.request)
    let done!: Promise<unknown>
    await act(async () => {
      done = result.current.action.mutateAsync({ action: 'react', entryId: 'e1', value: 1 })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    // The echo, ahead of the answer.
    await act(async () => mockListeners.get(TOPIC)?.onEvent('event', { ids: ['l1'] }))
    expect(mockRpc).toHaveBeenCalledTimes(1)

    mockRpc.mockReturnValue(response([message('m1'), liked('l1')]))
    await act(async () => {
      write.settle({ data: null, error: null })
      await done
    })
    await waitFor(() => expect(ids(client)).toEqual(['m1', 'l1']))
    expect(mockRpc).toHaveBeenCalledTimes(2)
  })

  it('takes the line out as soon as the like is taken back', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, thread(message('m1'), liked('l1'), liked('l2', 'e2')))
    mockRpc.mockReturnValue(response(null))
    const { result } = await renderHook(() => useGroupAction(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ action: 'react', entryId: 'e1', value: 0 })
    })
    await waitFor(() => expect(ids(client)).toEqual(['m1', 'l2']))
  })

  it('swaps a like line for a dislike line, and keeps a dislike line through a dislike', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(
      messagesKey,
      thread(message('m1'), liked('l1'), liked('d2', 'e2', 'disliked')),
    )
    mockRpc.mockReturnValue(response(null))
    const { result } = await renderHook(() => useGroupAction(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ action: 'react', entryId: 'e1', value: -1 })
    })
    await waitFor(() => expect(ids(client)).toEqual(['m1', 'd2']))
    await act(async () => {
      await result.current.mutateAsync({ action: 'react', entryId: 'e2', value: -1 })
    })
    expect(ids(client)).toEqual(['m1', 'd2'])
  })

  it('takes a dislike line out when the dislike is taken back or turned into a like', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(
      messagesKey,
      thread(message('m1'), liked('d1', 'e1', 'disliked'), liked('d2', 'e2', 'disliked')),
    )
    mockRpc.mockReturnValue(response(null))
    const { result } = await renderHook(() => useGroupAction(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ action: 'react', entryId: 'e1', value: 0 })
    })
    await waitFor(() => expect(ids(client)).toEqual(['m1', 'd2']))
    await act(async () => {
      await result.current.mutateAsync({ action: 'react', entryId: 'e2', value: 1 })
    })
    await waitFor(() => expect(ids(client)).toEqual(['m1']))
  })

  /**
   * The thread's own reads, by kind: the write answers at once unless held, and
   * each read waits for `settle` when one is given.
   */
  function server(
    reads: {
      page?: ReturnType<typeof pending>
      recent?: ReturnType<typeof pending>
      older?: ReturnType<typeof pending>
    },
    write?: ReturnType<typeof pending>,
  ) {
    mockRpc.mockImplementation((name: string, args: { p_limit?: number; p_before_id?: string }) => {
      if (name === 'set_group_reaction') return write?.request ?? response(null)
      if (args?.p_before_id) return reads.older?.request ?? response([])
      if (args?.p_limit === CATCH_UP) return reads.recent?.request ?? response([])
      return reads.page?.request ?? response([message('m1')])
    })
  }
  const unlike = (action: ReturnType<typeof useGroupAction>) =>
    action.mutateAsync({ action: 'react', entryId: 'e1', value: 0 })

  it('keeps the line out when a whole page read before the unlike lands after it', async () => {
    const { client, wrapper } = setup()
    // The food's card is older than the page held: only the like line names it.
    client.setQueryData(messagesKey, thread(message('m1'), liked('l1')))
    const page = pending()
    server({ page })
    const { result } = await renderHook(
      () => ({ action: useGroupAction(), thread: useGroupThread('g1', true) }),
      { wrapper },
    )
    await act(async () => {
      void client.refetchQueries({ queryKey: messagesKey })
    })
    await act(async () => {
      await unlike(result.current.action)
    })
    expect(ids(client)).toEqual(['m1'])
    // Read before the unlike was written, so it still has the line.
    await act(async () => page.settle({ data: [message('m1'), liked('l1')], error: null }))
    expect(ids(client)).toEqual(['m1'])
  })

  it('keeps the line out when a whole page is read while the unlike is being written', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, thread(message('m1'), liked('l1')))
    const write = pending()
    const page = pending()
    server({ page }, write)
    const { result } = await renderHook(
      () => ({ action: useGroupAction(), thread: useGroupThread('g1', true) }),
      { wrapper },
    )
    let done!: Promise<unknown>
    await act(async () => {
      done = unlike(result.current.action)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await act(async () => {
      void client.refetchQueries({ queryKey: messagesKey })
    })
    await act(async () => {
      write.settle({ data: null, error: null })
      await done
    })
    await act(async () => page.settle({ data: [message('m1'), liked('l1')], error: null }))
    expect(ids(client)).toEqual(['m1'])
  })

  it('keeps the line out when a catch-up read before the unlike lands after it', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, thread(message('m1'), liked('l1')))
    const recent = pending()
    server({ recent })
    const { result } = await renderHook(
      () => ({ action: useGroupAction(), live: useGroupChatLive('g1') }),
      { wrapper },
    )
    await act(async () => mockListeners.get(TOPIC)?.onEvent('message', { ids: ['m2'] }))
    await act(async () => {
      await unlike(result.current.action)
    })
    // The catch-up the unlike queues, read after the write; held open, so
    // what the first one laid in can be seen on its own.
    const after = pending()
    server({ recent: after })
    await act(async () =>
      recent.settle({ data: [message('m1'), liked('l1'), message('m2', false, 6)], error: null }),
    )
    // The new message comes in; the old line does not.
    expect(ids(client)).toEqual(['m1', 'm2'])
    await act(async () =>
      after.settle({ data: [message('m1'), message('m2', false, 6)], error: null }),
    )
    await waitFor(() => expect(ids(client)).toEqual(['m1', 'm2']))
  })

  it('keeps a line not held yet out of an older page read before the unlike', async () => {
    const { client, wrapper } = setup()
    const newest = Array.from({ length: THREAD_PAGE }, (_, index) =>
      message(`m${index + 10}`, false, index + 10),
    )
    client.setQueryData(messagesKey, { messages: newest, more: true })
    const older = pending()
    // The catch-up the unlike sends reads the newest few, as they are.
    const latest = { data: newest.slice(-CATCH_UP), error: null }
    server({
      older,
      recent: {
        request: Object.assign(Promise.resolve(latest), {
          abortSignal: () => Promise.resolve(latest),
        }),
        settle: () => undefined,
      },
    })
    const { result } = await renderHook(
      () => ({
        action: useGroupAction(),
        thread: useGroupThread('g1', true),
        live: useGroupChatLive('g1'),
      }),
      { wrapper },
    )
    let loading!: Promise<unknown>
    await act(async () => {
      loading = result.current.thread.loadOlder()
    })
    await act(async () => {
      await unlike(result.current.action)
    })
    // The unlike deletes the line, and the server announces it.
    await act(async () => mockListeners.get(TOPIC)?.onEvent('removed', { ids: ['l1'] }))
    await act(async () => {
      older.settle({ data: [message('m1'), liked('l1')], error: null })
      await loading
    })
    expect(ids(client)?.slice(0, 2)).toEqual(['m1', 'm10'])
  })

  it('keeps a like line read after the unlike, as from a like again elsewhere', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, thread(message('m1'), liked('l1')))
    server({})
    const { result } = await renderHook(
      () => ({ action: useGroupAction(), thread: useGroupThread('g1', true) }),
      { wrapper },
    )
    await act(async () => {
      await unlike(result.current.action)
    })
    // A like given again on another phone: a new line, read after the unlike.
    mockRpc.mockImplementation(() => response([message('m1'), liked('l2')]))
    await act(async () => {
      await client.refetchQueries({ queryKey: messagesKey })
    })
    expect(ids(client)).toEqual(['m1', 'l2'])
  })
})

it('lets a fetch already on its way land before catching up, rather than restarting it', async () => {
  const { client, wrapper } = setup()
  const first = pending()
  mockRpc.mockReturnValueOnce(first.request)
  const query = watchMessages(client)
  const unsubscribe = query.subscribe(() => undefined)
  await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(1))
  await renderHook(() => useGroupChatLive('g1'), { wrapper })

  mockRpc.mockReturnValue(response([message('m1'), message('m2')]))
  await act(async () => mockListeners.get(TOPIC)?.onLive(true))
  expect(mockRpc).toHaveBeenCalledTimes(1)

  await act(async () => first.settle({ data: [message('m1')], error: null }))
  await waitFor(() => expect(ids(client)).toHaveLength(2))
  expect(mockRpc).toHaveBeenCalledTimes(2)
  unsubscribe()
})

describe('replies, food and reactions', () => {
  it("moves the viewer's reaction and shifts the counts to match", () => {
    const base = { ...message('m1'), reactions: [{ emoji: '❤️', count: 2 }], my_reaction: null }
    const hearted = reacted(base, '❤️')
    expect(hearted.reactions).toEqual([{ emoji: '❤️', count: 3 }])
    expect(hearted.my_reaction).toBe('❤️')
    const laughed = reacted(hearted, '😂')
    expect(laughed.reactions).toEqual([
      { emoji: '❤️', count: 2 },
      { emoji: '😂', count: 1 },
    ])
    const none = reacted(laughed, null)
    expect(none.reactions).toEqual([{ emoji: '❤️', count: 2 }])
    expect(none.my_reaction).toBeNull()
    // A message from a server older than reactions has none to shift.
    expect(reacted(message('m2'), '🔥').reactions).toEqual([{ emoji: '🔥', count: 1 }])
  })

  it('draws a reaction at once and puts it back when refused', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, thread(message('m1')))
    const { result } = await renderHook(() => useGroupAction(), { wrapper })
    const sent = pending()
    mockRpc.mockReturnValueOnce(sent.request)
    let done!: Promise<unknown>
    await act(async () => {
      done = result.current
        .mutateAsync({ action: 'reactMessage', groupId: 'g1', messageId: 'm1', emoji: '❤️' })
        .catch(() => undefined)
    })
    expect(mockRpc).toHaveBeenCalledWith('set_group_message_reaction', {
      p_message_id: 'm1',
      p_emoji: '❤️',
    })
    const drawn = client.getQueryData<GroupThread>(messagesKey)?.messages[0]
    expect(drawn?.my_reaction).toBe('❤️')
    expect(drawn?.reactions).toEqual([{ emoji: '❤️', count: 1 }])
    mockRpc.mockReturnValue(response([message('m1')]))
    await act(async () => {
      sent.settle({ data: null, error: { message: 'no' } })
      await done
    })
    expect(client.getQueryData<GroupThread>(messagesKey)?.messages[0]?.my_reaction).toBeUndefined()
  })

  it('draws a thumb on a chat food card and the board together, and takes both back when refused', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(boardKey('g1'), board([entry({ likes: 2, mine: 0 })]))
    const food = {
      post_id: 'p1',
      name: 'Chicken rice',
      icon_set: null,
      icon_name: null,
      photo_path: null,
      serving_label: null,
      logged_at: '2026-10-21T04:00:00Z',
      kcal: 610,
      carbs_g: 78,
      protein_g: 32,
      fat_g: 16,
      entry_id: 'e1',
      likes: 1,
      dislikes: 0,
      mine: 0 as const,
    }
    client.setQueryData(messagesKey, thread({ ...message('m1'), food }))
    const write = pending()
    mockRpc.mockReturnValueOnce(write.request)
    const { result } = await renderHook(() => useGroupAction(), { wrapper })
    let done!: Promise<unknown>
    await act(async () => {
      done = result.current
        .mutateAsync({ action: 'react', entryId: 'e1', value: 1 })
        .catch(() => undefined)
    })
    // Each counts its own group: shifted by one, never copied across.
    await waitFor(() =>
      expect(client.getQueryData<GroupThread>(messagesKey)?.messages[0].food).toMatchObject({
        likes: 2,
        mine: 1,
      }),
    )
    expect(client.getQueryData<GroupBoard>(boardKey('g1'))?.members[0].entries[0]).toMatchObject({
      likes: 3,
      mine: 1,
    })
    await act(async () => {
      write.settle({ data: null, error: { message: 'no' } })
      await done
    })
    expect(client.getQueryData<GroupThread>(messagesKey)?.messages[0].food).toMatchObject({
      likes: 1,
      mine: 0,
    })
    expect(client.getQueryData<GroupBoard>(boardKey('g1'))?.members[0].entries[0]).toMatchObject({
      likes: 2,
      mine: 0,
    })
  })

  it('takes a reaction back with null', async () => {
    const { wrapper } = setup()
    const { result } = await renderHook(() => useGroupAction(), { wrapper })
    mockRpc.mockReturnValue(response(null))
    await act(async () => {
      await result.current.mutateAsync({
        action: 'reactMessage',
        groupId: 'g1',
        messageId: 'm1',
        emoji: null,
      })
    })
    expect(mockRpc).toHaveBeenCalledWith('set_group_message_reaction', {
      p_message_id: 'm1',
      p_emoji: null,
    })
  })

  it('refetches for a reaction on a message it holds, and ignores the rest', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, thread(message('m1')))
    const query = watchMessages(client)
    const unsubscribe = query.subscribe(() => undefined)
    await renderHook(() => useGroupChatLive('g1'), { wrapper })

    await act(async () => mockListeners.get(TOPIC)?.onEvent('reacted', { ids: ['elsewhere'] }))
    expect(mockRpc).not.toHaveBeenCalled()

    mockRpc.mockReturnValue(
      response([{ ...message('m1'), reactions: [{ emoji: '😂', count: 1 }] }]),
    )
    await act(async () => mockListeners.get(TOPIC)?.onEvent('reacted', { ids: ['m1'] }))
    await waitFor(() =>
      expect(client.getQueryData<GroupThread>(messagesKey)?.messages[0]?.reactions).toEqual([
        { emoji: '😂', count: 1 },
      ]),
    )
    unsubscribe()
  })

  it('reads a join or like line in as it is announced, under its own event name', async () => {
    const { client, wrapper } = setup()
    const held = Array.from({ length: 20 }, (_, index) => message(`m${index}`, false, index))
    client.setQueryData(messagesKey, { messages: held, more: true })
    const query = watchMessages(client)
    const unsubscribe = query.subscribe(() => undefined)
    await renderHook(() => useGroupChatLive('g1'), { wrapper })
    const joined = { ...message('m20', false, 20), event: { kind: 'joined' as const } }
    mockRpc.mockReturnValueOnce(response([...held.slice(11), joined]))
    await act(async () => mockListeners.get(TOPIC)?.onEvent('event', { ids: ['m20'] }))
    await waitFor(() => expect(ids(client)).toHaveLength(21))
    expect(client.getQueryData<GroupThread>(messagesKey)?.messages.at(-1)?.event?.kind).toBe(
      'joined',
    )
    unsubscribe()
  })

  it('reads only the newest few for a new message, and the whole page for a gap', async () => {
    const { client, wrapper } = setup()
    const held = Array.from({ length: 20 }, (_, index) => message(`m${index}`, false, index))
    client.setQueryData(messagesKey, { messages: held, more: true })
    const query = watchMessages(client)
    const unsubscribe = query.subscribe(() => undefined)
    await renderHook(() => useGroupChatLive('g1'), { wrapper })
    const recent = Array.from({ length: CATCH_UP }, (_, index) =>
      message(`m${index + 11}`, false, index + 11),
    )
    mockRpc.mockReturnValueOnce(response(recent))
    await act(async () => mockListeners.get(TOPIC)?.onEvent('message', { ids: ['m20'] }))
    await waitFor(() => expect(ids(client)).toHaveLength(21))
    expect(mockRpc).toHaveBeenCalledWith('group_messages', {
      p_group_id: 'g1',
      p_limit: CATCH_UP,
      p_events: true,
      p_dislikes: true,
    })
    expect(mockRpc).toHaveBeenCalledTimes(1)

    // Too many arrived for a catch-up to meet what is held: the whole page.
    const far = Array.from({ length: CATCH_UP }, (_, index) =>
      message(`n${index}`, false, index + 100),
    )
    mockRpc.mockReturnValueOnce(response(far)).mockReturnValueOnce(response(far))
    await act(async () => mockListeners.get(TOPIC)?.onEvent('message', { ids: ['n9'] }))
    await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(3))
    unsubscribe()
  })

  it('rereads one older message for a reaction past the newest page', async () => {
    const { client, wrapper } = setup()
    const held = Array.from({ length: THREAD_PAGE + 2 }, (_, index) =>
      message(`m${index}`, false, index),
    )
    client.setQueryData(messagesKey, { messages: held, more: true })
    await renderHook(() => useGroupChatLive('g1'), { wrapper })
    mockRpc.mockReturnValue(
      response([{ ...message('m0', false, 0), reactions: [{ emoji: '❤️', count: 1 }] }]),
    )
    await act(async () => mockListeners.get(TOPIC)?.onEvent('reacted', { ids: ['m0'] }))
    await waitFor(() =>
      expect(client.getQueryData<GroupThread>(messagesKey)?.messages[0]?.reactions).toEqual([
        { emoji: '❤️', count: 1 },
      ]),
    )
    // Asked as the one message before the one after it, not as a new newest page.
    expect(mockRpc).toHaveBeenCalledWith('group_messages', {
      p_group_id: 'g1',
      p_before_at: held[1]?.created_at,
      p_before_id: 'm1',
      p_limit: 1,
      p_events: true,
      p_dislikes: true,
    })
    expect(ids(client)).toHaveLength(THREAD_PAGE + 2)
  })

  it("sends a health store's run as an activity and a logger workout as a workout", async () => {
    const { wrapper } = setup()
    const { result } = await renderHook(() => useGroupAction(), { wrapper })
    mockRpc.mockReturnValue(response('m9'))
    await act(async () => {
      await result.current.mutateAsync({
        action: 'message',
        groupId: 'g1',
        body: '',
        requestId: 'r9',
        workout: { source: 'activity', id: 'a1' },
      })
      await result.current.mutateAsync({
        action: 'message',
        groupId: 'g1',
        body: '',
        requestId: 'r10',
        workout: { source: 'workout', id: 'w1' },
      })
    })
    expect(mockRpc).toHaveBeenCalledWith(
      'send_group_message',
      expect.objectContaining({ p_activity_id: 'a1', p_workout_id: null, p_post_id: null }),
    )
    expect(mockRpc).toHaveBeenCalledWith(
      'send_group_message',
      expect.objectContaining({ p_workout_id: 'w1', p_activity_id: null }),
    )
  })

  it('sends a reply and a shared food, and keeps both drawn once sent', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(messagesKey, thread(message('m1')))
    const { result } = await renderHook(() => useGroupAction(), { wrapper })
    const food = {
      post_id: 'p1',
      name: 'Nasi lemak',
      icon_set: null,
      icon_name: null,
      photo_path: null,
      serving_label: null,
      logged_at: '2026-10-21T04:00:00Z',
      kcal: 640,
      carbs_g: 70,
      protein_g: 20,
      fat_g: 30,
    }
    const quote = { id: 'm1', author: message('m1').author, body: 'message m1', is_food: false }
    mockRpc.mockReturnValueOnce(response('m2')).mockReturnValue(response([]))
    await act(async () => {
      await result.current.mutateAsync({
        action: 'message',
        groupId: 'g1',
        body: '',
        requestId: 'r1',
        replyTo: 'm1',
        postId: 'p1',
        sent: { reply_to: quote, food },
      })
    })
    expect(mockRpc).toHaveBeenCalledWith('send_group_message', {
      p_group_id: 'g1',
      p_body: '',
      p_request_id: 'r1',
      p_reply_to: 'm1',
      p_post_id: 'p1',
      p_workout_id: null,
      p_activity_id: null,
      p_recipe_id: null,
    })
    const sent = client.getQueryData<GroupThread>(messagesKey)?.messages.at(-1)
    expect(sent?.food?.name).toBe('Nasi lemak')
    expect(sent?.reply_to?.id).toBe('m1')
  })
})

describe('reading an open chat as messages arrive', () => {
  const reads = () => mockRpc.mock.calls.filter(([name]) => name === 'mark_group_chat_read').length
  type Props = { latest: string | null; watching: boolean }
  async function open(initialProps: Props) {
    const { wrapper } = setup()
    mockRpc.mockReturnValue(response(null))
    return renderHook(
      ({ latest, watching }: Props) => useReadAsItArrives('g1', latest, 'm1', watching),
      { wrapper, initialProps },
    )
  }

  it("reads a friend's new message as it lands, once", async () => {
    const { rerender } = await open({ latest: 'm1', watching: true })
    // The thread it opened on was read by opening it.
    expect(reads()).toBe(0)
    await rerender({ latest: 'm2', watching: true })
    await waitFor(() => expect(reads()).toBe(1))
    expect(mockRpc).toHaveBeenCalledWith('mark_group_chat_read', { p_group_id: 'g1' })
    await rerender({ latest: 'm2', watching: true })
    await rerender({ latest: null, watching: true })
    expect(reads()).toBe(1)
  })

  it('waits until the viewer is looking again', async () => {
    const { rerender } = await open({ latest: 'm1', watching: false })
    await rerender({ latest: 'm2', watching: false })
    expect(reads()).toBe(0)
    await rerender({ latest: 'm2', watching: true })
    await waitFor(() => expect(reads()).toBe(1))
  })

  it('sends one more read after a burst rather than one per message', async () => {
    const first = pending()
    const { rerender } = await open({ latest: 'm1', watching: true })
    mockRpc.mockReturnValueOnce(first.request).mockReturnValue(response(null))
    await rerender({ latest: 'm2', watching: true })
    await rerender({ latest: 'm3', watching: true })
    await rerender({ latest: 'm4', watching: true })
    expect(reads()).toBe(1)
    await act(async () => first.settle({ data: null, error: null }))
    await waitFor(() => expect(reads()).toBe(2))
  })
})

describe('chat presence', () => {
  it('publishes only while focused and hides counts when covered or disconnected', async () => {
    const { result, rerender, unmount } = await renderHook(
      ({ focused }: { focused: boolean }) => useGroupChatPresence('g1', focused),
      { initialProps: { focused: false } },
    )
    expect(result.current).toBeNull()
    expect(mockListeners.has(TOPIC)).toBe(false)
    await rerender({ focused: true })
    expect(mockListeners.get(TOPIC)?.presence?.userId).toBe('viewer')
    await act(async () => mockListeners.get(TOPIC)?.presence?.onCount(2))
    expect(result.current).toBe(2)
    await act(async () => mockListeners.get(TOPIC)?.presence?.onCount(null))
    expect(result.current).toBeNull()
    await act(async () => mockListeners.get(TOPIC)?.presence?.onCount(1))
    await rerender({ focused: false })
    expect(result.current).toBeNull()
    expect(mockListeners.has(TOPIC)).toBe(false)
    await rerender({ focused: true })
    expect(result.current).toBeNull()
    await unmount()
    expect(mockListeners.has(TOPIC)).toBe(false)
  })
})
