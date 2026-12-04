import {
  type Query,
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Database, Tables } from '@/lib/database.types'
import { onGroupChatPush } from '@/lib/groupChatPushes'
import { isPartUnit } from '@/lib/measures'
import { listen } from '@/lib/realtime'
import { supabase } from '@/lib/supabase'
import { type ActivitySession, toSession } from './activity'
import { keys } from './keys'
import type { EntryIngredient } from './scan'
import { useUserId } from './session'
import type { ReportReason } from './types'
import { type WorkoutDetail, workoutDetailFrom } from './workouts'

/**
 * Groups read members' diaries live on the server, so nothing here copies an
 * entry. Each screen is one RPC that answers jsonb, typed below by hand because
 * the generated types only know it as `Json`.
 *
 * Only the list of groups and the invite count are kept on disk (see
 * `lib/query.ts`). Boards and chats are other people's meals and words, which
 * leaving a group or a block must take away, so they live in memory and for a
 * few minutes at most.
 */

export type GroupMeal = Database['public']['Enums']['group_meal']
export const GROUP_MEALS: readonly GroupMeal[] = ['breakfast', 'lunch', 'dinner']
/** The most people a group holds, as the database enforces it. */
export const GROUP_CAPACITY = 20

export type GroupPerson = {
  id: string
  name: string
  handle: string
  avatar_path: string | null
  /** Drawn as a gold ring. Missing from an older server, which reads as not Pro. */
  is_pro?: boolean
}

export type GroupSummary = {
  id: string
  name: string
  icon_name: string
  /** A picture the leader uploaded, drawn instead of `icon_name`. Pro only. */
  icon_path?: string | null
  is_public: boolean
  is_leader: boolean
  member_count: number
  logged_today: number
  members: GroupPerson[]
}

export type GroupInvite = {
  group_id: string
  name: string
  icon_name: string
  member_count: number
  inviter: GroupPerson
}

type PublicGroup = { id: string; name: string; icon_name: string; member_count: number }

/**
 * The invites and public lists report a group of ten to nineteen as nine in
 * `member_count`, so an app from before twenty-member groups, which takes ten
 * as full, keeps its Join live. The true size is `member_total`; a server
 * from before it sends only the count, which was true then.
 */
function trueSize<T extends { member_count: number; member_total?: number }>(rows: T[]): T[] {
  return rows.map((row) =>
    row.member_total === undefined ? row : { ...row, member_count: row.member_total },
  )
}

export type BoardEntry = {
  id: string
  meal: GroupMeal
  name: string
  kcal: number
  carbs_g: number
  protein_g: number
  fat_g: number
  photo_path: string | null
  icon_set: string | null
  icon_name: string | null
  logged_at: string
  serving_label: string | null
  /**
   * How much of that portion was eaten, plate share folded in. Missing from an
   * older server, where the label is shown on its own as it always was.
   */
  quantity?: number
  likes: number
  dislikes: number
  /** The viewer's own reaction: 1, -1 or 0. */
  mine: -1 | 0 | 1
}

/** One of a member's workouts on a board day, enough to name it and open it. */
export type BoardWorkout = {
  id: string
  source: 'workout' | 'activity'
  name: string | null
  kind: string
  duration_s: number
}

export type BoardMember = {
  person: GroupPerson
  entries: BoardEntry[]
  nudges: Partial<Record<GroupMeal, { by: GroupPerson }>>
  nudgeable: GroupMeal[]
  workout: {
    /** A workout's own name, or a health store's label; null for a bare kind. */
    name: string | null
    kind: string
    duration_s: number
    count: number
    /** The day's workouts, first one first, to open. Missing from an older server. */
    all?: BoardWorkout[]
  } | null
}

export type GroupBoard = {
  group: {
    id: string
    name: string
    icon_name: string
    icon_path?: string | null
    is_public: boolean
    leader_id: string | null
    member_count: number
  }
  members: BoardMember[]
}

/** The board's chat bar. */
export type ChatSummary = {
  /** Messages from others since the viewer last read the chat, counted to 100. */
  unread: number
  last: { author: GroupPerson; body: string } | null
}

/** The emoji a message can be reacted with, as the database allows them. */
export const MESSAGE_REACTIONS = ['❤️', '😂', '😮', '😢', '🔥', '👍'] as const
export type MessageReaction = (typeof MESSAGE_REACTIONS)[number]

/** A food shared into the chat: the post's meal as it is now. */
export type ChatFood = {
  post_id: string
  name: string
  icon_set: string | null
  icon_name: string | null
  photo_path: string | null
  serving_label: string | null
  /** As on a board entry: missing from an older server. */
  quantity?: number
  logged_at: string
  kcal: number
  carbs_g: number
  protein_g: number
  fat_g: number
  /** The diary day, so your own card opens your entry on it. Missing from an older server. */
  log_date?: string
  /** The catalogue row it was logged from, null for an estimate. Missing from an older server. */
  food_id?: string | null
  /**
   * The diary entry its thumbs are cast on, with this group's likes and
   * dislikes and the viewer's own, as the board counts them. Missing from an
   * older server and from a card drawn before the server answered.
   */
  entry_id?: string
  likes?: number
  dislikes?: number
  mine?: -1 | 0 | 1
}

/**
 * A workout shared into the chat, read live: one from the app's own logger
 * (`source: 'workout'`, with its exercises and sets) or one a health store
 * recorded (`source: 'activity'`, a run or a game, with its distance).
 */
export type ChatWorkout = {
  source: 'workout' | 'activity'
  id: string
  /** Its own name, or a health store's label; null for a bare kind. */
  name: string | null
  kind: string
  started_at: string
  duration_s: number
  kcal: number | null
  distance_m: number | null
  sets: number | null
  exercises: number | null
}

/**
 * One of a member's own foods (a recipe, "My Food" on screen) shared into the
 * chat, read live. Its share slug opens it, as a link would, and keeps a copy.
 */
export type ChatRecipe = {
  id: string
  name: string
  photo_path: string | null
  icon_set: string | null
  icon_name: string | null
  servings: number
  share_slug: string
  /** One serving's figures. */
  kcal: number
  carbs_g: number
  protein_g: number
  fat_g: number
}

/**
 * Something that happened rather than something said, drawn as a quiet line:
 * the author joined, or liked or disliked a fellow member's food.
 */
export type ChatEvent =
  | { kind: 'joined'; food?: null }
  | {
      kind: 'liked' | 'disliked'
      /**
       * Null once the food is gone from under it. The picture fields are
       * missing from a server older than the line's photo, so read them as
       * optional.
       */
      food: {
        entry_id: string
        name: string
        owner: GroupPerson
        photo_path?: string | null
        icon_set?: string | null
        icon_name?: string | null
      } | null
    }

/** The message a reply answers, as the reply quotes it. */
export type ChatQuote = {
  id: string
  author: GroupPerson
  body: string
  is_food: boolean
  /** Missing from a server older than chat photos. */
  is_photo?: boolean
  /** Missing from a server older than chat avatars. */
  is_avatar?: boolean
}

/** A photo attached to a chat message, signed like any social photo. */
export type ChatPhoto = {
  path: string
  /** The picked file, drawn while the message is on its way. Never from the server. */
  local_uri?: string
}

/** The body the server stores for a photo is "📷", or "📷 " and the caption. */
const PHOTO_MARK = '📷'

/**
 * What a photo message says under its picture: the body without the camera
 * the server put in front of it for a push and an older app.
 */
export function photoCaption(body: string): string {
  if (!body.startsWith(PHOTO_MARK)) return body
  return body.slice(PHOTO_MARK.length).trimStart()
}

/**
 * The longest caption a photo takes: the 500 characters a message holds, less
 * the camera and the space the server puts in front of it.
 */
// Counted in code points, as Postgres' char_length counts them: the camera is
// one there and two UTF-16 units here.
export const PHOTO_CAPTION_MAX = 500 - [...PHOTO_MARK].length - 1

export type GroupMessage = {
  id: string
  author: GroupPerson
  /** Text, or for a food the name and calories, which is all an older app reads. */
  body: string
  created_at: string
  mine: boolean
  /**
   * The rest is missing from a server older than replies, food and reactions,
   * and from a message drawn before the server answered.
   */
  reply_to?: ChatQuote | null
  /** Null when the post was withdrawn; the body still says what it was. */
  food?: ChatFood | null
  workout?: ChatWorkout | null
  /** Null when the food was deleted; the body still says what it was. */
  recipe?: ChatRecipe | null
  /** An attached photo; the body is then "📷" and any caption (`photoCaption`). */
  photo?: ChatPhoto | null
  /**
   * The author's avatar, sent into the thread: their outfit as other people
   * are shown it, read with `parseOutfit`. The body is then "👋".
   */
  avatar?: unknown
  /** Set on a join or a like line, which takes no reply, reaction or menu. */
  event?: ChatEvent | null
  reactions?: { emoji: string; count: number }[]
  my_reaction?: string | null
}

/** One person's reaction to a message, for the sheet that lists who reacted. */
export type MessageReactor = { emoji: string; person: GroupPerson; mine: boolean }

/** The group's one thread as far back as it has been scrolled, oldest first. */
export type GroupThread = {
  messages: GroupMessage[]
  /** Whether older messages are left to load. */
  more: boolean
}

type GroupDetails = {
  id: string
  name: string
  icon_name: string
  icon_path?: string | null
  is_public: boolean
  leader_id: string | null
  /** Pushes for chat messages and nudges. */
  notify: boolean
  /**
   * Pushes for the foods and workouts members share. Absent from a server
   * older than the switch, which pushed none, so it reads as the chat switch.
   */
  notify_updates?: boolean
  /**
   * Whether the viewer's own foods and workouts are shared into this group's
   * chat on their own. Absent from a server older than the switch, which
   * always shared them.
   */
  share_updates?: boolean
  members: GroupPerson[]
  /** The invites the viewer sent that are still waiting. */
  invites: GroupPerson[]
}

type Functions = Database['public']['Functions']

async function rpc<N extends keyof Functions>(
  name: N,
  params?: Functions[N]['Args'],
  signal?: AbortSignal,
): Promise<Functions[N]['Returns']> {
  const request = supabase.rpc(name, params)
  const { data, error } = await (signal ? request.abortSignal(signal) : request)
  if (error) throw error
  return data as Functions[N]['Returns']
}

/** The reason a write was refused, as the database names it in the error's hint. */
export function groupError(error: unknown): string | null {
  const hint = (error as { hint?: unknown } | null)?.hint
  return typeof hint === 'string' && hint ? hint : null
}

/**
 * An argument the function takes as null for "leave it". Omitting it instead
 * drops it from the request, and PostgREST then finds no function by that
 * signature. The generated types do not know null is allowed.
 */
const unset = <T>(value: T | undefined | null) => (value ?? null) as T

const LIVE = { staleTime: 15_000, retry: 1 } as const
/** Someone else's meals and messages: gone from memory soon after leaving the screen. */
const SHORT = { ...LIVE, gcTime: 5 * 60_000 } as const

const boardKey = (userId: string, groupId: string, day: string) =>
  keys.groupsRead(userId, 'group_board', { groupId, day })
const messagesKey = (userId: string, groupId: string) =>
  keys.groupsRead(userId, 'group_messages', { groupId })
const summaryKey = (userId: string, groupId: string) =>
  keys.groupsRead(userId, 'group_chat_summary', { groupId })
const detailsKey = (userId: string, groupId: string) =>
  keys.groupsRead(userId, 'group_details', { groupId })
const suggestionsKey = (userId: string, groupId: string) =>
  keys.groupsRead(userId, 'group_invite_suggestions', { groupId })

/**
 * The viewer's groups. `shown: false` from a screen that is mounted but behind
 * another, as Social is behind Today: the list is then only marked stale by a
 * meal (`invalidateGroupBoards`) and by a return to the app, and the screen
 * asks again when it is next shown. Each meal logged, and each return to the
 * app, used to refetch it behind whichever tab was in front.
 */
export function useMyGroups({ shown = true }: { shown?: boolean } = {}) {
  const userId = useUserId()
  return useQuery({
    queryKey: keys.groupsRead(userId, 'my_groups'),
    queryFn: async ({ signal }) =>
      (await rpc('my_groups', undefined, signal)) as unknown as GroupSummary[],
    ...LIVE,
    meta: { shown },
    refetchOnWindowFocus: shown,
  })
}

export function useGroupInvites(enabled: boolean) {
  const userId = useUserId()
  return useQuery({
    queryKey: keys.groupsRead(userId, 'my_group_invites'),
    queryFn: async ({ signal }) =>
      trueSize((await rpc('my_group_invites', undefined, signal)) as unknown as GroupInvite[]),
    enabled,
    ...SHORT,
  })
}

/**
 * The red number on the tab. An invite also arrives as a push, which is what
 * makes it timely; this only has to catch up, so it asks every five minutes
 * while the app is in front.
 */
export function useGroupInviteCount() {
  const userId = useUserId()
  return useQuery({
    queryKey: keys.groupsRead(userId, 'group_invite_count'),
    queryFn: async ({ signal }) => await rpc('group_invite_count', undefined, signal),
    refetchInterval: 5 * 60_000,
    ...LIVE,
    // Stale on the same five minutes it polls at. With the fifteen seconds
    // every live group read uses, each return to the app and each group
    // invalidation asked again, about eight times a day per account, for a
    // number the push and the poll already keep current.
    staleTime: 5 * 60_000,
  })
}

export function usePublicGroups(query: string) {
  const userId = useUserId()
  const trimmed = query.trim()
  return useQuery({
    queryKey: keys.groupsRead(userId, 'public_groups', { query: trimmed }),
    queryFn: async ({ signal }) =>
      trueSize(
        (await rpc(
          'public_groups',
          { p_query: trimmed || undefined, p_limit: 20 },
          signal,
        )) as unknown as PublicGroup[],
      ),
    placeholderData: (previous) => previous,
    ...SHORT,
  })
}

/**
 * One day of a group. `live` polls every half minute, which is what makes a
 * friend's lunch appear without pulling; the pages either side are fetched
 * once so a swipe lands on a drawn board, and do not poll.
 */
export function useGroupBoard(groupId: string, day: string, enabled: boolean, live: boolean) {
  const userId = useUserId()
  return useQuery({
    queryKey: boardKey(userId, groupId, day),
    queryFn: async ({ signal }) =>
      (await rpc(
        'group_board',
        { p_group_id: groupId, p_day: day },
        signal,
      )) as unknown as GroupBoard,
    enabled,
    refetchInterval: live ? 30_000 : false,
    ...SHORT,
  })
}

/** The kind of line a vote writes in the chat, if any. */
const voteLine = (value: -1 | 0 | 1) => (value === 1 ? 'liked' : value === -1 ? 'disliked' : null)

/**
 * The viewer's own "liked" or "disliked" line for one food that a new vote of
 * `value` no longer stands behind.
 */
const staleVoteLine = (message: GroupMessage, entryId: string, value: -1 | 0 | 1) =>
  message.mine &&
  (message.event?.kind === 'liked' || message.event?.kind === 'disliked') &&
  message.event.kind !== voteLine(value) &&
  message.event.food?.entry_id === entryId

/**
 * Messages taken out of a thread here (deleted, reported, hidden, or a like or
 * dislike line whose vote was taken back), each with the number of the last thread read sent
 * before it went. Reads are numbered as they are sent, a counter so two in one
 * millisecond keep their order. A read sent before a removal may still hold the
 * message, and landing after it would lay it back (a poll, a catch-up or an
 * older page already on its way); one sent after has the server's answer. Only
 * the newest few hundred are kept: no read is on its way for that many.
 */
let threadReads = 0
const removedAt = new Map<string, number>()
const REMEMBERED = 500

function remember(ids: Iterable<string>) {
  for (const id of ids) {
    removedAt.delete(id)
    removedAt.set(id, threadReads)
  }
  for (const id of removedAt.keys()) {
    if (removedAt.size <= REMEMBERED) break
    removedAt.delete(id)
  }
}

/**
 * The thread with `page` laid in, less what was removed after the page's read
 * was sent. Dropped after the merge, not before: the page's length is what says
 * whether the thread goes further back.
 */
function withoutRemoved(thread: GroupThread, page: GroupMessage[], sentAt: number): GroupThread {
  if (!removedAt.size) return thread
  const stale = new Set(
    page
      .filter((message) => {
        const at = removedAt.get(message.id)
        return at !== undefined && sentAt <= at
      })
      .map((message) => message.id),
  )
  return stale.size
    ? { ...thread, messages: thread.messages.filter((message) => !stale.has(message.id)) }
    : thread
}

/** How many messages a page of the thread holds. */
export const THREAD_PAGE = 50

/**
 * A message's time in microseconds, as Postgres keeps it. `Date.parse` stops at
 * milliseconds, which would order two messages from the same millisecond by id
 * here and by time on the server.
 */
function micros(createdAt: string): number {
  const fraction = /\.(\d+)/.exec(createdAt)?.[1] ?? ''
  const whole = Date.parse(createdAt.replace(/\.\d+/, ''))
  return whole * 1000 + Number(fraction.padEnd(6, '0').slice(0, 6))
}
/** Whether `a` comes before `b` in the thread, as the server orders it. */
const before = (a: GroupMessage, b: GroupMessage) => {
  const x = micros(a.created_at)
  const y = micros(b.created_at)
  return x < y || (x === y && a.id < b.id)
}

/**
 * Lays the newest page over the thread as already scrolled, so a refetch reads
 * one page however far back the viewer has gone. What the newest page covers is
 * taken from it, which drops a message deleted or hidden since; what is older
 * is kept. A page that does not reach back to anything held leaves a gap the
 * client cannot see into, so the thread starts again from that page.
 */
export function mergeNewest(
  held: GroupThread | undefined,
  newest: GroupMessage[],
  size = THREAD_PAGE,
): GroupThread {
  if (newest.length < size) return { messages: newest, more: false }
  const oldest = newest[0]
  if (!held || !oldest || !held.messages.some((message) => !before(message, oldest))) {
    return { messages: newest, more: true }
  }
  // By id as well as by time: the viewer's own message is drawn with the
  // phone's clock until a refetch brings the server's, and a phone running
  // slow would otherwise keep both.
  const fresh = new Set(newest.map((message) => message.id))
  return {
    messages: [
      ...held.messages.filter((message) => !fresh.has(message.id) && before(message, oldest)),
      ...newest,
    ],
    more: held.more,
  }
}

/**
 * How many of the newest messages a catch-up reads when Realtime announces one.
 * Re-reading the whole 50-message page for every message heard was about a
 * quarter of the project's egress.
 */
export const CATCH_UP = 10

/**
 * The newest few messages laid over the thread, or null when they do not reach
 * back to anything held (more arrived than a catch-up reads), which needs the
 * whole page.
 */
export function mergeCatchUp(
  held: GroupThread | undefined,
  recent: GroupMessage[],
): GroupThread | null {
  if (!held) return null
  const oldest = recent[0]
  // Fewer than asked for is the whole thread; a full set must meet what is held.
  if (recent.length === CATCH_UP && oldest && !held.messages.some((m) => !before(m, oldest))) {
    return null
  }
  return mergeNewest(held, recent, CATCH_UP)
}

/**
 * The group's one thread, refetched when Realtime says something changed (see
 * `useGroupChatLive`). Without a channel it asks every five seconds. With one,
 * a slow minute's poll stays as a net for what no message write announces
 * (someone blocking the viewer, a renamed author) and for a socket that died
 * without saying so. Each refetch reads only the newest page; `loadOlder`
 * reads the page before the oldest held, as the viewer scrolls up.
 */
export function useGroupThread(groupId: string, live: boolean, shown = true) {
  const userId = useUserId()
  const client = useQueryClient()
  const key = messagesKey(userId, groupId)
  const thread = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const sentAt = ++threadReads
      const newest = (await rpc(
        'group_messages',
        { p_group_id: groupId, p_limit: THREAD_PAGE, p_events: true, p_dislikes: true },
        signal,
      )) as unknown as GroupMessage[]
      // The thread as it is now, not as it was when the read started: an older
      // page or a removal may have landed meanwhile.
      return withoutRemoved(
        mergeNewest(client.getQueryData<GroupThread>(key), newest),
        newest,
        sentAt,
      )
    },
    // Joined, the poll is only a net (see above): catch-ups and rejoins keep
    // the thread current, and a minute's whole page was most of what it cost.
    refetchInterval: live ? 180_000 : 5_000,
    // Coming back to the app rejoins the channel, and the join refetches;
    // refetching on focus as well read the thread twice.
    refetchOnWindowFocus: false,
    ...SHORT,
    // Behind another screen (the meal opened from a card), a write that
    // changes a card only marks the thread stale, and it reads again once,
    // here, when it is shown (`invalidateGroupBoards`).
    meta: { shown },
  })
  const { refetch } = thread
  useEffect(() => {
    // Joining a read already on its way (a mount refetches a stale thread
    // too) rather than cancelling it to start again.
    if (shown && client.getQueryState(messagesKey(userId, groupId))?.isInvalidated) {
      void refetch({ cancelRefetch: false })
    }
  }, [shown, client, userId, groupId, refetch])
  const [loadingOlder, setLoadingOlder] = useState(false)
  const loading = useRef(false)
  /**
   * Reads the page before the oldest message held. Says what happened, so a
   * caller walking back through the thread (a jump to a reply's original) can
   * tell a page read from one that failed or was already being read.
   */
  const loadOlder = useCallback(async (): Promise<'loaded' | 'busy' | 'failed' | 'none'> => {
    const held = client.getQueryData<GroupThread>(messagesKey(userId, groupId))
    const oldest = held?.messages[0]
    if (!held?.more || !oldest) return 'none'
    if (loading.current) return 'busy'
    loading.current = true
    setLoadingOlder(true)
    try {
      const sentAt = ++threadReads
      const page = (await rpc('group_messages', {
        p_group_id: groupId,
        p_before_at: oldest.created_at,
        p_before_id: oldest.id,
        p_limit: THREAD_PAGE,
        p_events: true,
        p_dislikes: true,
      })) as unknown as GroupMessage[]
      // Only onto the thread it was asked from: a refetch that started the
      // thread again meanwhile has its own oldest message.
      client.setQueryData<GroupThread>(messagesKey(userId, groupId), (current) =>
        current?.messages[0]?.id === oldest.id
          ? withoutRemoved(
              { messages: [...page, ...current.messages], more: page.length === THREAD_PAGE },
              page,
              sentAt,
            )
          : current,
      )
      return 'loaded'
    } catch {
      // Scrolling to the top again asks again.
      return 'failed'
    } finally {
      loading.current = false
      setLoadingOlder(false)
    }
  }, [client, userId, groupId])
  // The query result is passed through whole rather than spread, which would
  // read every field and rerender on each refetch's fetching flag.
  return { thread, loadOlder, loadingOlder }
}

/**
 * Reads the one message just before `after` again and lays it over the held
 * copy, for a change (a reaction) to a message older than the newest page.
 * Only if what comes back is the same message: one hidden in between would
 * make the page before `after` a different one.
 */
async function rereadMessage(
  client: QueryClient,
  userId: string,
  groupId: string,
  after: GroupMessage | undefined,
) {
  if (!after) return
  try {
    const [fresh] = (await rpc('group_messages', {
      p_group_id: groupId,
      p_before_at: after.created_at,
      p_before_id: after.id,
      p_limit: 1,
      p_events: true,
      p_dislikes: true,
    })) as unknown as GroupMessage[]
    if (!fresh) return
    patchThread(client, userId, groupId, (messages) =>
      messages.some((message) => message.id === fresh.id)
        ? messages.map((message) => (message.id === fresh.id ? fresh : message))
        : messages,
    )
  } catch {
    // The next open reads it.
  }
}

/** Every message held for a group's thread, changed in place. */
function patchThread(
  client: QueryClient,
  userId: string,
  groupId: string,
  patch: (messages: GroupMessage[]) => GroupMessage[],
) {
  client.setQueryData<GroupThread>(messagesKey(userId, groupId), (thread) => {
    if (!thread) return thread
    const messages = patch(thread.messages)
    return messages === thread.messages ? thread : { ...thread, messages }
  })
}

/**
 * The viewer's own message as drawn before the server's list has it. Only the
 * author's id is read for a row of one's own, to run bubbles together.
 */
export function ownMessage(
  userId: string,
  id: string,
  body: string,
  createdAt: string,
  extra?: Pick<GroupMessage, 'reply_to' | 'food' | 'workout' | 'recipe' | 'photo' | 'avatar'>,
): GroupMessage {
  return {
    id,
    author: { id: userId, name: '', handle: '', avatar_path: null },
    body,
    created_at: createdAt,
    mine: true,
    reply_to: extra?.reply_to ?? null,
    food: extra?.food ?? null,
    workout: extra?.workout ?? null,
    recipe: extra?.recipe ?? null,
    photo: extra?.photo ?? null,
    avatar: extra?.avatar ?? null,
    reactions: [],
    my_reaction: null,
  }
}

/** The ids a chat broadcast names. The database sends nothing else. */
function broadcastIds(payload: Record<string, unknown>): string[] {
  const ids = payload.ids
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
}

/** The group's private Realtime topic, shared by its open chat and its board's chat bar. */
const chatTopic = (groupId: string) => `group-chat:${groupId}`

/**
 * The catch-up of each chat on screen. The viewer's own like or dislike runs
 * them when it lands, so its line does not wait on Realtime echoing it back:
 * on the hosted project that echo was not acted on, and the line waited for
 * the thread's three-minute poll.
 */
const openChats = new Set<() => void>()

/** Counts distinct people in the focused chat, including the viewer, only while connected. */
export function useGroupChatPresence(groupId: string, focused: boolean): number | null {
  const userId = useUserId()
  const [online, setOnline] = useState<number | null>(null)
  useEffect(() => {
    setOnline(null)
    if (!focused || !userId) return
    return listen(chatTopic(groupId), {
      onEvent: () => {},
      onLive: () => {},
      presence: { userId, onCount: setOnline },
    })
  }, [groupId, userId, focused])
  return focused ? online : null
}

/**
 * Keeps an open chat current over the group's private Realtime channel, and
 * answers whether it is joined, which is what slows the poll to a minute.
 *
 * A broadcast names message ids and nothing more, so a new one is drawn by
 * refetching the thread's newest page, where blocks and reports are applied.
 * Nothing is asked for an id already in the thread, nor while the viewer's own
 * send to it (or own vote, for an event) is on its way, since that send or vote
 * reads the thread when it lands. A removed one is taken out in place. Each
 * time the channel joins, first or after a drop, the thread is read once more,
 * since anything sent while it was not listening was never going to be heard.
 */
export function useGroupChatLive(groupId: string): boolean {
  const userId = useUserId()
  const client = useQueryClient()
  const [live, setLive] = useState(false)
  useEffect(() => {
    const key = messagesKey(userId, groupId)
    // A fetch already on its way may have read the thread before the news.
    // Restarting it would hold back the first paint, so it lands first and the
    // thread is read once more after it.
    const pendingRead = () => {
      const query = client.getQueryCache().find({ queryKey: key, exact: true })
      return query?.state.fetchStatus === 'fetching' ? query.promise : undefined
    }
    const refetch = () => {
      const pending = pendingRead()
      const again = () => void client.invalidateQueries({ queryKey: key })
      if (pending) void pending.then(again, again)
      else again()
    }
    // A new message or a reaction near the bottom reads only the newest few
    // and lays them in. One catch-up at a time; a burst ends with one more.
    // It waits for a whole-page read already on its way, which may predate the
    // news and would otherwise land after it and take the new message out
    // again. A whole page that starts later already holds the message.
    let catching: Promise<void> | null = null
    let queued = false
    const catchUp = () => {
      if (catching) {
        queued = true
        return
      }
      catching = (async () => {
        try {
          await pendingRead()?.catch(() => undefined)
          const sentAt = ++threadReads
          const recent = (await rpc('group_messages', {
            p_group_id: groupId,
            p_limit: CATCH_UP,
            p_events: true,
            p_dislikes: true,
          })) as unknown as GroupMessage[]
          // A rapid second vote started while this catch-up was in flight: drop
          // this answer so it cannot overwrite the newer optimistic state; the
          // second vote triggers a fresh catch-up once it settles.
          if (voting()) return
          // No thread yet (its first read failed or is still to come), or a
          // gap the newest few cannot bridge: read the whole page.
          let whole = false
          client.setQueryData<GroupThread>(key, (held) => {
            const merged = mergeCatchUp(held, recent)
            if (!merged) whole = true
            return merged ? withoutRemoved(merged, recent, sentAt) : held
          })
          if (whole) refetch()
        } catch {
          refetch()
        } finally {
          catching = null
          if (queued) {
            queued = false
            catchUp()
          }
        }
      })()
    }
    const pendingOf = (action: GroupAction['action']) =>
      client
        .getMutationCache()
        .findAll({ status: 'pending' })
        .some((mutation) => {
          const input = mutation.state.variables as GroupAction | undefined
          return input?.action === action && 'groupId' in input && input.groupId === groupId
        })
    const sending = () => pendingOf('message')
    // A vote names no group: its line may land in any chat. Ignore offline
    // paused mutations so queued votes do not suppress catch-ups indefinitely.
    const voting = () =>
      client
        .getMutationCache()
        .findAll({ status: 'pending' })
        .some(
          (mutation) =>
            !mutation.state.isPaused &&
            (mutation.state.variables as GroupAction | undefined)?.action === 'react',
        )
    openChats.add(catchUp)
    const stop = listen(chatTopic(groupId), {
      onLive: (next) => {
        setLive(next)
        if (next) refetch()
      },
      onEvent: (event, payload) => {
        const ids = broadcastIds(payload)
        if (!ids.length) return
        if (event === 'removed') {
          remember(ids)
          patchThread(client, userId, groupId, (messages) =>
            messages.some((message) => ids.includes(message.id))
              ? messages.filter((message) => !ids.includes(message.id))
              : messages,
          )
        } else if (event === 'message' || event === 'event') {
          // An event (a join or a like line) is drawn like a message; its own
          // name keeps an app from before events from reading for it.
          const held = client.getQueryData<GroupThread>(key)?.messages
          if (held && ids.every((id) => held.some((message) => message.id === id))) return
          if (sending() || (event === 'event' && voting())) return
          catchUp()
        } else if (event === 'reacted') {
          // Only messages held have counts to redraw, and the viewer's own
          // reaction is already drawn and refetches when it lands.
          const held = client.getQueryData<GroupThread>(key)?.messages
          if (!held || pendingOf('reactMessage')) return
          const at = ids
            .map((id) => held.findIndex((message) => message.id === id))
            .filter((index) => index >= 0)
          if (!at.length) return
          // A catch-up reads the newest few, which redraws what is in them.
          // One further back is read on its own, as the one message before
          // the message after it, and patched in place.
          const newest = held.length - CATCH_UP
          if (at.some((index) => index >= newest)) catchUp()
          for (const index of at.filter((index) => index < newest)) {
            void rereadMessage(client, userId, groupId, held[index + 1])
          }
        }
      },
    })
    return () => {
      openChats.delete(catchUp)
      stop()
      setLive(false)
    }
  }, [client, userId, groupId])
  return live
}

/**
 * The board's chat bar: the unread count and the thread's latest message.
 * Polled every half minute while the board has no channel; with one,
 * `useGroupBoardChatLive` rereads it as messages are written and a minute's
 * poll is the net.
 */
export function useGroupChatSummary(groupId: string, enabled: boolean, live: boolean) {
  const userId = useUserId()
  return useQuery({
    queryKey: summaryKey(userId, groupId),
    queryFn: async ({ signal }) =>
      (await rpc('group_chat_summary', { p_group_id: groupId }, signal)) as unknown as ChatSummary,
    enabled,
    // Joined, a slow poll stays as the net for a socket that died silently.
    refetchInterval: enabled ? (live ? 60_000 : 30_000) : false,
    ...SHORT,
  })
}

/**
 * Keeps the board's chat bar current while the board is on top, over the
 * group's private Realtime topic, and answers whether it is joined. A
 * broadcast names ids and nothing else, so the bar is reread with
 * `group_chat_summary`: one small read, not the board with every member's day
 * of food. One read in flight at a time; a burst ends with one more.
 *
 * Without a channel (joining, a refused join, the server gone), a chat push
 * that reaches the open app rereads the bar instead, and failing that its own
 * half-minute poll catches up.
 *
 * Only while the board is on top: under the chat the count is being read away,
 * and a reread then would draw it back. The chat holds the same channel, so
 * moving between the two does not leave and rejoin it.
 */
export function useGroupBoardChatLive(groupId: string, enabled: boolean): boolean {
  const userId = useUserId()
  const client = useQueryClient()
  const [joined, setJoined] = useState(false)
  useEffect(() => {
    if (!enabled) return
    const key = summaryKey(userId, groupId)
    let live = false
    let stopped = false
    let busy = false
    let again = false
    const reread = async () => {
      if (busy) {
        again = true
        return
      }
      busy = true
      try {
        const summary = (await rpc('group_chat_summary', {
          p_group_id: groupId,
        })) as unknown as ChatSummary
        if (stopped) return
        // A fetch of the bar still on its way read it before this message, and
        // would land over this answer.
        await client.cancelQueries({ queryKey: key })
        client.setQueryData(key, summary)
      } catch {
        // The bar's own poll is the net.
      } finally {
        busy = false
        if (again && !stopped) {
          again = false
          void reread()
        }
      }
    }
    const stopListening = listen(chatTopic(groupId), {
      onLive: (next) => {
        live = next
        setJoined(next)
        if (!next) return
        // Each join, first or after a drop, may have missed a message, unless
        // the bar itself was just read or is being read.
        const state = client.getQueryCache().find({ queryKey: key, exact: true })?.state
        const fresh =
          state?.fetchStatus === 'fetching' || Date.now() - (state?.dataUpdatedAt ?? 0) < 5_000
        if (!fresh) void reread()
      },
      onEvent: (event, payload) => {
        if ((event === 'message' || event === 'removed') && broadcastIds(payload).length) {
          void reread()
        }
      },
    })
    const stopPushes = onGroupChatPush((pushed) => {
      if (pushed === groupId && !live) void client.invalidateQueries({ queryKey: key })
    })
    return () => {
      stopped = true
      stopListening()
      stopPushes()
      setJoined(false)
    }
  }, [client, userId, groupId, enabled])
  return joined
}

/**
 * Marks an open chat read as a message from someone else lands in it, while
 * the viewer is looking (`watching`: the chat on top and the app in front).
 * The groups function sends a message's push a few seconds after it was written
 * and leaves out whoever has read the chat since, so this is what keeps a phone
 * from buzzing about a message its owner just watched arrive. The thread as it
 * first loaded (`opened`) was read on opening. One read in flight at a time; a
 * burst ends with one more.
 */
export function useReadAsItArrives(
  groupId: string,
  latestFromOthers: string | null,
  opened: string | null | undefined,
  watching: boolean,
) {
  const action = useGroupAction()
  const read = action.mutateAsync
  const state = useRef({ busy: false, again: false, through: null as string | null })
  useEffect(() => {
    const current = state.current
    if (!watching || !latestFromOthers || latestFromOthers === opened) return
    if (current.through === latestFromOthers) return
    current.through = latestFromOthers
    const go = () => {
      if (current.busy) {
        current.again = true
        return
      }
      current.busy = true
      void read({ action: 'read', groupId })
        .catch(() => {
          // Not read, so the next message, or coming back, tries again.
          current.through = null
        })
        .finally(() => {
          current.busy = false
          if (current.again) {
            current.again = false
            go()
          }
        })
    }
    go()
  }, [read, groupId, latestFromOthers, opened, watching])
}

/**
 * People to invite with one tap: the viewer's follows and followers who are
 * not in the group or invited yet, mutual follows first.
 */
export function useGroupInviteSuggestions(groupId: string, enabled: boolean) {
  const userId = useUserId()
  return useQuery({
    queryKey: suggestionsKey(userId, groupId),
    queryFn: async ({ signal }) =>
      (await rpc(
        'group_invite_suggestions',
        { p_group_id: groupId, p_limit: 5 },
        signal,
      )) as unknown as GroupPerson[],
    enabled,
    ...SHORT,
  })
}

/**
 * Who reacted to one message and with what, for the sheet a tap on its
 * reactions opens. Read when the sheet opens, and again whenever the
 * message's counts change while it is open.
 */
export function useMessageReactors(groupId: string, messageId: string | null, version: string) {
  const userId = useUserId()
  return useQuery({
    queryKey: keys.groupsRead(userId, 'group_message_reactors', {
      groupId,
      messageId: messageId ?? '',
      version,
    }),
    queryFn: async ({ signal }) =>
      (await rpc(
        'group_message_reactors',
        { p_message_id: messageId as string },
        signal,
      )) as unknown as MessageReactor[],
    enabled: Boolean(messageId),
    // A reaction changed under the open sheet keeps the list drawn while it
    // rereads; another message's list is never drawn for this one.
    placeholderData: (previous, query) =>
      (query?.queryKey[3] as { messageId?: string } | undefined)?.messageId === messageId
        ? previous
        : undefined,
    ...SHORT,
  })
}

/** A fellow member's workout, as its own page draws it. */
export type GroupWorkoutView = {
  owner: GroupPerson
} & (
  | { workout: WorkoutDetail; session?: undefined }
  | { session: ActivitySession; workout?: undefined }
)

/**
 * Someone's workout opened from the board or a chat card: the rows the
 * owner's own page reads, less their notes and records, through
 * `group_workout_detail`, which checks the two share the group.
 */
export function useGroupWorkout(groupId: string, source: 'workout' | 'activity', id: string) {
  const userId = useUserId()
  return useQuery({
    queryKey: keys.groupsRead(userId, 'group_workout_detail', { groupId, source, id }),
    queryFn: async ({ signal }): Promise<GroupWorkoutView> => {
      const answer = (await rpc(
        'group_workout_detail',
        { p_group_id: groupId, p_source: source, p_id: id },
        signal,
      )) as unknown as {
        owner: GroupPerson
        session?: Tables<'activity_sessions'>
        summary?: Parameters<typeof workoutDetailFrom>[0]['summary']
        exercises?: Tables<'workout_exercises'>[]
        sets?: Parameters<typeof workoutDetailFrom>[0]['sets']
        heart?: Parameters<typeof workoutDetailFrom>[0]['heart']
      }
      if (answer.session) return { owner: answer.owner, session: toSession(answer.session) }
      if (!answer.summary) throw new Error('Workout unavailable')
      return {
        owner: answer.owner,
        workout: workoutDetailFrom({
          summary: answer.summary,
          exercises: answer.exercises ?? [],
          sets: answer.sets ?? [],
          heart: answer.heart ?? null,
        }),
      }
    },
    ...SHORT,
  })
}

/** A fellow member's food, as its page draws it. */
export type GroupFoodView = {
  owner: GroupPerson
  entry: {
    id: string
    name: string
    brand: string | null
    photo_path: string | null
    icon_set: string | null
    icon_name: string | null
    logged_at: string
    log_date: string
    serving_label: string | null
    /** Servings of the label, before the plate's share. */
    quantity: number
    /** How much of the plate was eaten; 1 with no parts. */
    plate_quantity: number
    /** What the portion eaten weighs, when known. */
    grams: number | null
    kcal: number
    carbs_g: number
    protein_g: number
    fat_g: number
    fibre_g: number | null
    sugar_g: number | null
    sodium_mg: number | null
  }
  parts: EntryIngredient[]
}

/**
 * Someone's food opened from its card in the chat: the portion, every
 * nutrient and every part on the plate, through `group_entry_detail`, which
 * checks the two share the group. Never the owner's note or place. `null` when
 * it is gone or out of reach (`food_gone`): an answer, not a failure to retry.
 */
export function useGroupFood(groupId: string, entryId: string) {
  const userId = useUserId()
  return useQuery({
    queryKey: keys.groupsRead(userId, 'group_entry_detail', { groupId, entryId }),
    queryFn: async ({ signal }): Promise<GroupFoodView | null> => {
      const answer = (await rpc(
        'group_entry_detail',
        { p_group_id: groupId, p_entry_id: entryId },
        signal,
      ).catch((error: unknown) => {
        if (groupError(error) === 'food_gone') return null
        throw error
      })) as unknown as {
        owner: GroupPerson
        entry: Record<string, unknown> | null
        parts: Record<string, unknown>[]
      } | null
      if (!answer?.entry) return null
      const entry = answer.entry
      const num = (value: unknown) => Number(value ?? 0)
      const maybe = (value: unknown) =>
        value === null || value === undefined ? null : Number(value)
      return {
        owner: answer.owner,
        entry: {
          id: String(entry.id),
          name: String(entry.name ?? ''),
          brand: (entry.brand as string | null) ?? null,
          photo_path: (entry.photo_path as string | null) ?? null,
          icon_set: (entry.icon_set as string | null) ?? null,
          icon_name: (entry.icon_name as string | null) ?? null,
          logged_at: String(entry.logged_at),
          log_date: String(entry.log_date),
          serving_label: (entry.serving_label as string | null) ?? null,
          quantity: num(entry.quantity ?? 1),
          plate_quantity: num(entry.plate_quantity ?? 1),
          grams: maybe(entry.grams),
          kcal: num(entry.kcal),
          carbs_g: num(entry.carbs_g),
          protein_g: num(entry.protein_g),
          fat_g: num(entry.fat_g),
          fibre_g: maybe(entry.fibre_g),
          sugar_g: maybe(entry.sugar_g),
          sodium_mg: maybe(entry.sodium_mg),
        },
        // The owner's own ingredient rows, in the shape their page reads.
        parts: (answer.parts ?? []).map((row) => ({
          id: String(row.id ?? ''),
          name: String(row.name ?? ''),
          quantity: Number(row.quantity ?? 1),
          servingLabel: String(row.serving_label ?? ''),
          kcal: num(row.kcal),
          grams: maybe(row.grams),
          carbs: num(row.carbs_g),
          protein: num(row.protein_g),
          fat: num(row.fat_g),
          position: num(row.position),
          displayUnit: isPartUnit(row.display_unit) ? row.display_unit : null,
        })),
      }
    },
    // A route restored without its params asks for nothing.
    enabled: Boolean(groupId && entryId),
    ...SHORT,
  })
}

/** A food post of the viewer's own, as the chat's food picker lists it. */
export type RecentFoodPost = {
  id: string
  food_name: string | null
  icon_set: string | null
  icon_name: string | null
  photo_path: string | null
  kcal: number | null
  carbs_g: number | null
  protein_g: number | null
  fat_g: number | null
  created_at: string
  review_status: string
  quarantined: boolean
}

/**
 * The viewer's last five food posts that can still be shared, which the chat's
 * + sends as food cards. One withdrawn by moderation is left out: the server
 * refuses to share it, and the send would sit there failed.
 */
export function useRecentFoodPosts(enabled: boolean) {
  const userId = useUserId()
  return useQuery({
    queryKey: keys.groupsRead(userId, 'recent_food_posts'),
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('social_profile_posts', { p_user_id: userId, p_limit: 10, p_kinds: ['food'] })
        .abortSignal(signal)
      if (error) throw error
      return ((data ?? []) as RecentFoodPost[])
        .filter(
          (post) =>
            post.food_name !== null && post.review_status === 'approved' && !post.quarantined,
        )
        .slice(0, 5)
    },
    enabled,
    ...SHORT,
  })
}

/**
 * The viewer's last five workouts to share from the chat's +: the logger's and
 * a health store's together, newest first. A logger workout saved to Apple
 * Health comes back as a session too, and is listed once, as the logger's.
 * Demo data is left out, as it is from sharing on its own.
 */
export function useRecentWorkouts(enabled: boolean) {
  const userId = useUserId()
  return useQuery({
    queryKey: keys.groupsRead(userId, 'recent_workouts'),
    queryFn: async ({ signal }): Promise<ChatWorkout[]> => {
      const [logged, recorded] = await Promise.all([
        supabase
          .from('workouts')
          .select('id, name, started_at, duration_s, kcal, health_workout_id')
          .eq('user_id', userId)
          .order('started_at', { ascending: false })
          .limit(5)
          .abortSignal(signal),
        supabase
          .from('activity_sessions')
          .select(
            'id, kind, kind_label, started_at, duration_s, active_kcal, distance_m, external_id',
          )
          .eq('user_id', userId)
          .neq('provider', 'demo')
          .order('started_at', { ascending: false })
          .limit(10)
          .abortSignal(signal),
      ])
      if (logged.error) throw logged.error
      if (recorded.error) throw recorded.error
      const copies = new Set(
        (logged.data ?? []).map((row) => row.health_workout_id).filter((id) => id !== null),
      )
      return [
        ...(logged.data ?? []).map(
          (row): ChatWorkout => ({
            source: 'workout',
            id: row.id,
            name: row.name,
            kind: 'strength',
            started_at: row.started_at,
            duration_s: row.duration_s ?? 0,
            kcal: row.kcal,
            distance_m: null,
            sets: null,
            exercises: null,
          }),
        ),
        ...(recorded.data ?? [])
          .filter((row) => !copies.has(row.external_id))
          .map(
            (row): ChatWorkout => ({
              source: 'activity',
              id: row.id,
              name: row.kind_label?.trim() || null,
              kind: row.kind,
              started_at: row.started_at,
              duration_s: row.duration_s,
              kcal: row.active_kcal,
              distance_m: row.distance_m,
              sets: null,
              exercises: null,
            }),
          ),
      ]
        .sort((a, b) => b.started_at.localeCompare(a.started_at))
        .slice(0, 5)
    },
    enabled,
    ...SHORT,
  })
}

export function useGroupDetails(groupId: string) {
  const userId = useUserId()
  return useQuery({
    queryKey: detailsKey(userId, groupId),
    queryFn: async ({ signal }) =>
      (await rpc('group_details', { p_group_id: groupId }, signal)) as unknown as GroupDetails,
    ...SHORT,
  })
}

type GroupAction =
  | { action: 'create'; name: string; iconName: string; iconPath?: string; isPublic: boolean }
  | {
      action: 'update'
      groupId: string
      name?: string
      isPublic?: boolean
      /** A drawing, which also takes an uploaded picture away. */
      iconName?: string
      /** An uploaded picture, or '' to take it away. */
      iconPath?: string
    }
  | { action: 'invite'; groupId: string; target: string }
  | { action: 'respond'; groupId: string; accept: boolean }
  | { action: 'join'; groupId: string }
  | { action: 'leave'; groupId: string; newLeader?: string }
  | { action: 'remove'; groupId: string; userId: string }
  /**
   * Both switches, always: a call naming only `notify` moves both on the
   * server. `shareUpdates` is left alone when not given.
   */
  | {
      action: 'preferences'
      groupId: string
      notify: boolean
      notifyUpdates: boolean
      shareUpdates?: boolean
    }
  | { action: 'react'; entryId: string; value: -1 | 0 | 1 }
  | { action: 'move'; entryId: string; meal: GroupMeal }
  | { action: 'nudge'; groupId: string; day: string; targetId: string; meal: GroupMeal }
  | {
      action: 'message'
      groupId: string
      body: string
      requestId: string
      /** The message this answers. */
      replyTo?: string
      /** One of the viewer's own food posts to share; the body may then be empty. */
      postId?: string
      /** One of the viewer's own workouts to share, from the logger or a health store. */
      workout?: Pick<ChatWorkout, 'source' | 'id'>
      /** One of the viewer's own foods (recipes) to share. */
      recipeId?: string
      /** A photo already uploaded to the viewer's `chats/` folder; the body is its caption. */
      photoPath?: string
      /** The viewer's own avatar; the server reads the outfit itself. */
      avatar?: boolean
      /** The quote and the card as drawn while sending, kept on the row until a refetch. */
      sent?: Pick<GroupMessage, 'reply_to' | 'food' | 'workout' | 'recipe' | 'photo' | 'avatar'>
    }
  | {
      action: 'reactMessage'
      groupId: string
      messageId: string
      /** Null takes the viewer's reaction back. */
      emoji: MessageReaction | null
    }
  | { action: 'deleteMessage'; groupId: string; messageId: string }
  | { action: 'reportMessage'; groupId: string; messageId: string; reason: ReportReason }
  | { action: 'reportGroup'; groupId: string }
  /** `refresh` rereads the chat bar once the read lands: the chat was just open. */
  | { action: 'read'; groupId: string; refresh?: boolean }

/**
 * Asks the groups function to push a nudge, an invite or a chat message. Fire
 * and forget: the write has landed, and a missing push is not worth an error on
 * screen. The server marks each one pushed, so a resent message rings nobody twice.
 */
function notify(kind: 'nudge' | 'invite' | 'message', id: unknown) {
  if (typeof id !== 'string') return
  void supabase.functions.invoke('groups', { body: { kind, id } }).catch(() => undefined)
}

/** An invite answered after its group filled. The invite is withdrawn. */
class GroupFullError extends Error {
  hint = 'group_full'
}

async function perform(input: GroupAction): Promise<unknown> {
  switch (input.action) {
    case 'create':
      return await rpc('create_group', {
        p_name: input.name,
        p_icon_name: input.iconName,
        p_is_public: input.isPublic,
        ...(input.iconPath ? { p_icon_path: input.iconPath } : {}),
      })
    case 'update':
      return await rpc('update_group', {
        p_group_id: input.groupId,
        p_name: unset(input.name),
        p_icon_name: unset(input.iconName),
        p_is_public: unset(input.isPublic),
        ...(input.iconPath !== undefined ? { p_icon_path: input.iconPath } : {}),
      })
    case 'invite': {
      const id = await rpc('invite_to_group', { p_group_id: input.groupId, p_target: input.target })
      notify('invite', id)
      return id
    }
    case 'respond': {
      const answer = await rpc('respond_to_group_invite', {
        p_group_id: input.groupId,
        p_accept: input.accept,
      })
      if (answer === 'full') throw new GroupFullError('group full')
      return answer
    }
    case 'join':
      return await rpc('join_group', { p_group_id: input.groupId })
    case 'leave':
      return await rpc('leave_group', {
        p_group_id: input.groupId,
        p_new_leader: unset(input.newLeader),
      })
    case 'remove':
      return await rpc('remove_group_member', {
        p_group_id: input.groupId,
        p_user_id: input.userId,
      })
    case 'preferences':
      return await rpc('set_group_preferences', {
        p_group_id: input.groupId,
        // The board orders itself by who was active last; the stored order is unused.
        p_board_order: unset<string[]>(null),
        p_notify: input.notify,
        p_notify_updates: input.notifyUpdates,
        p_share_updates: unset(input.shareUpdates),
      })
    case 'react':
      return await rpc('set_group_reaction', { p_entry_id: input.entryId, p_value: input.value })
    case 'move':
      return await rpc('set_entry_board_meal', { p_entry_id: input.entryId, p_meal: input.meal })
    case 'nudge': {
      const id = await rpc('nudge_group_member', {
        p_group_id: input.groupId,
        p_target_id: input.targetId,
        p_day: input.day,
        p_meal: input.meal,
      })
      notify('nudge', id)
      return id
    }
    case 'message': {
      const id = await rpc('send_group_message', {
        p_group_id: input.groupId,
        p_body: input.body,
        p_request_id: input.requestId,
        p_reply_to: unset(input.replyTo),
        p_post_id: unset(input.postId),
        p_workout_id: unset(input.workout?.source === 'workout' ? input.workout.id : null),
        p_activity_id: unset(input.workout?.source === 'activity' ? input.workout.id : null),
        p_recipe_id: unset(input.recipeId),
        // Only sent with a photo, so a text message still reaches a server
        // from before photos, whose function has no such argument.
        ...(input.photoPath ? { p_photo_path: input.photoPath } : {}),
        // The same for an avatar: only a server that draws them is asked to.
        ...(input.avatar ? { p_avatar: true } : {}),
      })
      notify('message', id)
      return id
    }
    case 'reactMessage':
      return await rpc('set_group_message_reaction', {
        p_message_id: input.messageId,
        p_emoji: unset<string>(input.emoji),
      })
    case 'deleteMessage':
      return await rpc('delete_group_message', { p_message_id: input.messageId })
    case 'reportMessage':
      return await rpc('report_group_message', {
        p_message_id: input.messageId,
        p_reason: input.reason,
      })
    case 'reportGroup':
      return await rpc('report_group', { p_group_id: input.groupId })
    case 'read':
      return await rpc('mark_group_chat_read', { p_group_id: input.groupId })
  }
}

const named = (name: string) => (query: { queryKey: readonly unknown[] }) =>
  query.queryKey[2] === name
const ofGroup = (groupId: string) => (query: { queryKey: readonly unknown[] }) =>
  (query.queryKey[3] as { groupId?: string } | undefined)?.groupId === groupId

/** Every cached board, patched in place: a reaction or a move shows in every group at once. */
function patchEntry(
  client: QueryClient,
  userId: string,
  entryId: string,
  patch: (entry: BoardEntry) => BoardEntry,
) {
  client.setQueriesData<GroupBoard>(
    { queryKey: keys.groups(userId), predicate: named('group_board') },
    (board) =>
      board && {
        ...board,
        members: board.members.map((member) =>
          member.entries.some((entry) => entry.id === entryId)
            ? {
                ...member,
                entries: member.entries.map((entry) =>
                  entry.id === entryId ? patch(entry) : entry,
                ),
              }
            : member,
        ),
      },
  )
}

/**
 * Every cached thread's cards of one food, patched in place, as `patchEntry`
 * does the boards: a thumb given in the chat shows on the board and back.
 */
function patchFoodCards(
  client: QueryClient,
  userId: string,
  entryId: string,
  patch: (food: ChatFood) => ChatFood,
) {
  client.setQueriesData<GroupThread>(
    { queryKey: keys.groups(userId), predicate: named('group_messages') },
    (thread) =>
      thread?.messages.some((message) => message.food?.entry_id === entryId)
        ? {
            ...thread,
            messages: thread.messages.map((message) =>
              message.food?.entry_id === entryId
                ? { ...message, food: patch(message.food) }
                : message,
            ),
          }
        : thread,
  )
}

function findFoodCard(client: QueryClient, userId: string, entryId: string): ChatFood | undefined {
  for (const [, thread] of client.getQueriesData<GroupThread>({
    queryKey: keys.groups(userId),
    predicate: named('group_messages'),
  })) {
    const food = thread?.messages.find((message) => message.food?.entry_id === entryId)?.food
    if (food) return food
  }
  return undefined
}

/**
 * The viewer's own vote moved from one answer to another. Each board and each
 * chat counts only its own group's members, so the counts differ by group and
 * are shifted, never copied from one to the rest.
 */
function shiftVote<T extends { likes?: number; dislikes?: number; mine?: -1 | 0 | 1 }>(
  votes: T,
  to: -1 | 0 | 1,
): T {
  const from = votes.mine ?? 0
  return {
    ...votes,
    likes: (votes.likes ?? 0) - (from === 1 ? 1 : 0) + (to === 1 ? 1 : 0),
    dislikes: (votes.dislikes ?? 0) - (from === -1 ? 1 : 0) + (to === -1 ? 1 : 0),
    mine: to,
  }
}

function findEntry(client: QueryClient, userId: string, entryId: string): BoardEntry | undefined {
  for (const [, board] of client.getQueriesData<GroupBoard>({
    queryKey: keys.groups(userId),
    predicate: named('group_board'),
  })) {
    for (const member of board?.members ?? []) {
      const entry = member.entries.find((candidate) => candidate.id === entryId)
      if (entry) return entry
    }
  }
  return undefined
}

/** A message with the viewer's reaction moved to `emoji`, its counts shifted to match. */
export function reacted(message: GroupMessage, emoji: string | null): GroupMessage {
  const from = message.my_reaction ?? null
  if (from === emoji) return message
  const counts = new Map((message.reactions ?? []).map((r) => [r.emoji, r.count]))
  if (from) counts.set(from, (counts.get(from) ?? 1) - 1)
  if (emoji) counts.set(emoji, (counts.get(emoji) ?? 0) + 1)
  return {
    ...message,
    my_reaction: emoji,
    reactions: [...counts]
      .filter(([, count]) => count > 0)
      .map(([key, count]) => ({ emoji: key, count })),
  }
}

/** Puts back exactly what an optimistic write changed. */
type Rollback = () => void

export function useGroupAction() {
  const userId = useUserId()
  const client = useQueryClient()
  const root = keys.groups(userId)
  /** Refetches the named reads, of one group when `groupId` is given. */
  const refresh = (groupId: string | null, ...names: string[]) => {
    void client.invalidateQueries({
      queryKey: root,
      predicate: (query) =>
        names.includes(String(query.queryKey[2])) && (!groupId || ofGroup(groupId)(query)),
    })
  }
  return useMutation<unknown, unknown, GroupAction, Rollback | undefined>({
    mutationFn: perform,
    onMutate: async (input) => {
      switch (input.action) {
        case 'react': {
          // Drawn at once on every board and chat card of this food, and
          // reconciled by the board's own poll and the thread's next read, so
          // a quick like then unlike never redraws the first tap's answer over
          // the second. A read already on its way saw the entry before this
          // write, and would draw the old answer over it; only the threads
          // holding this food are stopped, so a thread fetching a message
          // that just arrived keeps it. A refusal puts each cache's own vote
          // back, not whole boards.
          const holds = (query: Query) =>
            named('group_board')(query) ||
            (named('group_messages')(query) &&
              Boolean(
                (query.state.data as GroupThread | undefined)?.messages.some(
                  (message) => message.food?.entry_id === input.entryId,
                ),
              ))
          await client.cancelQueries({ queryKey: root, predicate: holds })
          const onBoard = findEntry(client, userId, input.entryId)?.mine
          const onCard = findFoodCard(client, userId, input.entryId)?.mine
          if (onBoard === undefined && onCard === undefined) return undefined
          patchEntry(client, userId, input.entryId, (entry) => shiftVote(entry, input.value))
          patchFoodCards(client, userId, input.entryId, (food) => shiftVote(food, input.value))
          return () => {
            if (onBoard !== undefined) {
              patchEntry(client, userId, input.entryId, (entry) => shiftVote(entry, onBoard))
            }
            if (onCard !== undefined) {
              patchFoodCards(client, userId, input.entryId, (food) => shiftVote(food, onCard))
            }
          }
        }
        case 'move': {
          // Drawn at once and reconciled by the board's own poll. A refusal
          // restores this one entry, not whole boards.
          await client.cancelQueries({ queryKey: root, predicate: named('group_board') })
          const before = findEntry(client, userId, input.entryId)
          if (!before) return undefined
          patchEntry(client, userId, input.entryId, (entry) => ({ ...entry, meal: input.meal }))
          return () =>
            patchEntry(client, userId, input.entryId, (entry) => ({ ...entry, meal: before.meal }))
        }
        case 'reactMessage': {
          // Drawn at once, as a heart is on Instagram; a refusal puts the
          // message back as it was.
          const key = messagesKey(userId, input.groupId)
          await client.cancelQueries({ queryKey: key })
          const before = client
            .getQueryData<GroupThread>(key)
            ?.messages.find((message) => message.id === input.messageId)
          if (!before) return undefined
          const swap = (message: GroupMessage) =>
            message.id === input.messageId ? reacted(before, input.emoji) : message
          patchThread(client, userId, input.groupId, (messages) => messages.map(swap))
          return () =>
            patchThread(client, userId, input.groupId, (messages) =>
              messages.map((message) => (message.id === input.messageId ? before : message)),
            )
        }
        case 'read':
          // Reading clears the bar's count; nothing to refetch.
          client.setQueryData<ChatSummary>(
            summaryKey(userId, input.groupId),
            (summary) => summary && { ...summary, unread: 0 },
          )
          return undefined
        case 'preferences':
        case 'update': {
          // A switch that snapped back until the refetch landed read as a tap
          // that did not take.
          const key = detailsKey(userId, input.groupId)
          const before = client.getQueryData<GroupDetails>(key)
          if (!before) return undefined
          client.setQueryData<GroupDetails>(key, {
            ...before,
            ...(input.action === 'preferences'
              ? {
                  notify: input.notify,
                  notify_updates: input.notifyUpdates,
                  ...(input.shareUpdates !== undefined
                    ? { share_updates: input.shareUpdates }
                    : {}),
                }
              : {}),
            ...(input.action === 'update' && input.isPublic !== undefined
              ? { is_public: input.isPublic }
              : {}),
            ...(input.action === 'update' && input.name !== undefined ? { name: input.name } : {}),
          })
          return () => client.setQueryData(key, before)
        }
        default:
          return undefined
      }
    },
    onError: (_error, _input, rollback) => rollback?.(),
    // Not awaited, so a sheet or a toast does not wait on the refetch.
    onSettled: (data, error, input) => {
      switch (input.action) {
        case 'react':
          // A like or a dislike writes a line in each chat the two share, and
          // changing or taking it back takes that line away. Taken away here at
          // once; written, it is read by the chat on screen now, and by any
          // other when it next opens. A line not held yet is announced as
          // removed to an open chat.
          if (!error) {
            for (const [, thread] of client.getQueriesData<GroupThread>({
              queryKey: root,
              predicate: named('group_messages'),
            })) {
              remember(
                (thread?.messages ?? [])
                  .filter((message) => staleVoteLine(message, input.entryId, input.value))
                  .map((message) => message.id),
              )
            }
            client.setQueriesData<GroupThread>(
              { queryKey: root, predicate: named('group_messages') },
              (thread) => {
                const kept = thread?.messages.filter(
                  (message) => !staleVoteLine(message, input.entryId, input.value),
                )
                return thread && kept && kept.length < thread.messages.length
                  ? { ...thread, messages: kept }
                  : thread
              },
            )
          }
          void client.invalidateQueries({
            queryKey: root,
            predicate: named('group_messages'),
            refetchType: 'none',
          })
          // Only catch up open chats once no other rapid vote is still in flight
          // (TanStack Query keeps the settling mutation itself `pending` until
          // `onSettled` returns, so > 1 means another vote is still running).
          if (
            client
              .getMutationCache()
              .findAll({ status: 'pending' })
              .filter(
                (mutation) =>
                  !mutation.state.isPaused &&
                  (mutation.state.variables as GroupAction | undefined)?.action === 'react',
              ).length <= 1
          ) {
            for (const catchUp of openChats) catchUp()
          }
          return
        case 'move':
          return
        case 'reactMessage':
          // The counts others added meanwhile come with the refetch, and an
          // open list of who reacted may have been read before this landed.
          void client.invalidateQueries({ queryKey: messagesKey(userId, input.groupId) })
          refresh(input.groupId, 'group_message_reactors')
          return
        case 'read':
          if (input.refresh) {
            void client.invalidateQueries({ queryKey: summaryKey(userId, input.groupId) })
          }
          return
        case 'nudge':
          void client.invalidateQueries({ queryKey: boardKey(userId, input.groupId, input.day) })
          return
        case 'message':
        case 'deleteMessage':
        case 'reportMessage': {
          const key = messagesKey(userId, input.groupId)
          // The sent message joins the thread the moment the server answers,
          // rather than after the refetch, so its "Sending" clears at once and
          // its own broadcast finds it already there. The refetch puts the
          // server's time on it.
          if (input.action === 'message' && !error && typeof data === 'string') {
            patchThread(client, userId, input.groupId, (messages) =>
              messages.some((message) => message.id === data)
                ? messages
                : [
                    ...messages,
                    ownMessage(userId, data, input.body, new Date().toISOString(), input.sent),
                  ],
            )
          }
          if (input.action === 'message') {
            void client.invalidateQueries({ queryKey: key })
            return
          }
          // Deleted or reported, it leaves the thread here and needs no reread;
          // only the chat bar's preview may have been that message.
          if (!error) {
            remember([input.messageId])
            patchThread(client, userId, input.groupId, (messages) =>
              messages.filter((message) => message.id !== input.messageId),
            )
          }
          void client.invalidateQueries({ queryKey: summaryKey(userId, input.groupId) })
          return
        }
        case 'invite':
          refresh(input.groupId, 'group_details', 'group_invite_suggestions')
          return
        case 'preferences':
          refresh(input.groupId, 'group_details')
          return
        case 'update':
          refresh(input.groupId, 'group_details', 'group_board')
          refresh(null, 'my_groups')
          return
        case 'reportGroup':
          refresh(null, 'public_groups')
          return
        case 'leave':
          // Its boards and chats are no longer this person's to read.
          if (!error) {
            client.removeQueries({ queryKey: root, predicate: ofGroup(input.groupId) })
            // Out of the list now, not when the refetch lands: Social falls
            // back to the first group listed, and until then that could be
            // this one, its card re-fetching a board it can no longer read.
            client.setQueryData<GroupSummary[]>(keys.groupsRead(userId, 'my_groups'), (list) =>
              list?.filter((group) => group.id !== input.groupId),
            )
          }
          refresh(null, 'my_groups')
          return
        default:
          // Membership changed: lists, boards and the invite count may all differ.
          void client.invalidateQueries({ queryKey: root })
      }
    },
  })
}
