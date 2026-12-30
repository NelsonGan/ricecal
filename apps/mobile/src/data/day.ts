import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { addDays } from 'date-fns/addDays'
import { parseISO } from 'date-fns/parseISO'
import { useEffect, useMemo, useState } from 'react'

import { supabase } from '@/lib/supabase'
import { WATER_MAX_ML } from '@/lib/water'
import {
  dateKey,
  datesBetween,
  OWN_WRITES_STALE_MS,
  replaceCached,
  seedMissing,
  unwrap,
  unwrapMaybe,
} from './client'
import { keys } from './keys'
import { ENTRY_COLUMNS, type EntryRow, toEntry, toIcon } from './mappers'
import { pendingAsEntry, usePendingSnaps } from './pending-snaps'
import { useUserId } from './session'
import type {
  DayLog,
  DayMark,
  DayMarkRow,
  DayPlate,
  DayPlateRow,
  EntrySource,
  EntryStatus,
} from './types'

/**
 * One day: what was eaten, and how much water. Two tables in one request, because
 * every screen that wants one wants the other and a day that renders its meals
 * before its water flickers. `food_log_details` has done the arithmetic.
 */
async function fetchDay(userId: string, date: string): Promise<DayLog> {
  const [entries, water] = await Promise.all([
    supabase
      .from('food_log_details')
      .select(ENTRY_COLUMNS)
      .eq('user_id', userId)
      .eq('log_date', date)
      .order('logged_at')
      .overrideTypes<EntryRow[], { merge: false }>(),
    supabase
      .from('daily_logs')
      .select('water_ml')
      .eq('user_id', userId)
      .eq('log_date', date)
      .maybeSingle(),
  ])

  return {
    date,
    entries: unwrap(entries).map(toEntry),
    // No row means no water logged, not an error: `daily_logs` is written
    // the first time somebody records a drink.
    waterMl: unwrapMaybe(water)?.water_ml ?? 0,
  }
}

export function useDay(date: string) {
  const userId = useUserId()

  return useQuery({
    queryKey: keys.day(userId, date),
    queryFn: () => fetchDay(userId, date),
  })
}

/**
 * A day, plus whether it is the real one yet. The empty day this falls back to is
 * indistinguishable from a day nobody logged anything on, which is how switching
 * dates drew "nothing logged" for as long as the request was out. `isPending`
 * says which of the two it is.
 *
 * `isPaused` is the half that matters offline: a query with no cached day is held
 * rather than sent, so `isPending` stays true and a screen reading it as "an
 * answer is coming" draws a skeleton nothing will replace.
 *
 * `failed` is the third: the request went and did not come back, and there is no
 * day to show. `isPending` is false by then, so without it the fallback above
 * drew as a day nobody had logged anything on.
 */
export type DayView = DayLog & {
  /**
   * Whether the day's own rows have arrived. Unlike `isPending`, a queued snap
   * does not make this true: the snap is drawn, but the server's rows are not
   * in yet.
   */
  loaded: boolean
  /**
   * Whether the server has answered for this day since the screen mounted.
   * False while a launch is still showing the day persisted from last time.
   */
  fresh: boolean
  isPending: boolean
  isPaused: boolean
  failed: boolean
  refetch: () => unknown
}

/**
 * The pending rows whose meal has not turned up yet.
 *
 * The client removes its own pending row when the request resolves, but the day
 * can refetch first, and for a second the meal appeared twice. Recognition writes
 * an entry stamped after the shutter, so an unclaimed one of those is this snap
 * arriving by another route.
 *
 * Matched on the source the pending row would become rather than `camera` alone,
 * since a typed meal writes `text`.
 *
 * Every row about a scan gets to notice its arrival, not only the one still
 * holding a request: reconciling `analysing` alone is how a slow scan became an
 * error message beside the meal it produced.
 *
 * `nofood` is left out. It is a finished scan that wrote nothing, so it has no
 * entry to find, and letting it claim the next camera row would delete the
 * user's answer along with somebody else's meal. `queued` is left out for the
 * same reason from the other end: it has not been sent, so no entry can be its
 * yet, and the next meal photographed once the phone is online would otherwise
 * take the queued one off the day before it was ever sent.
 *
 * Exported for its own test: four lines, every one of which has been wrong in
 * ways that read as a caching bug.
 */
export function unclaimedSnaps<
  S extends { loggedAt: string; sentAt?: string; text?: string; status: EntryStatus },
>(snaps: S[], entries: Array<{ id: string; source: EntrySource; loggedAt: string }>): S[] {
  const claimed = new Set<string>()
  // A meal sent from the queue is written with its own shutter time as
  // `logged_at` (`readLoggedAt`), so its entry is the one stamped exactly then,
  // and nothing else is. Any later entry would do for the old rule, and a
  // snack photographed after a queued lunch took the lunch off the day, photo
  // and all, while it was still uploading. That exact entry is held back from
  // every other row for the same reason.
  const resent = new Set(
    snaps.filter((snap) => snap.sentAt).map((snap) => Date.parse(snap.loggedAt)),
  )
  const landed = (snap: S) => {
    // Parsed, not compared as text. Postgres stamps microseconds and an offset
    // ("...:00.123456+00:00") where `toISOString` writes milliseconds and a Z,
    // so the two strings sort against each other by punctuation once their
    // seconds agree.
    const shutter = Date.parse(snap.loggedAt)
    const wrote = snap.text ? 'text' : 'camera'
    return entries.some((entry) => {
      if (entry.source !== wrote || claimed.has(entry.id)) return false
      const at = Date.parse(entry.loggedAt)
      if (snap.sentAt ? at !== shutter : at < shutter || resent.has(at)) return false
      claimed.add(entry.id)
      return true
    })
  }
  return snaps.filter(
    (snap) => snap.status === 'nofood' || snap.status === 'queued' || !landed(snap),
  )
}

/**
 * The day currently on screen, never undefined. An unlogged day is empty.
 *
 * Snaps still being recognised are merged in rather than being a second list
 * every screen has to remember to render. They have no row yet, so sorting by
 * time puts each where it belongs rather than at the end.
 */
export function useDayLog(date: string): DayView {
  const { data, isPending, isPaused, isError, isFetchedAfterMount, refetch } = useDay(date)
  const { snaps, remove } = usePendingSnaps()
  const userId = useUserId()

  const view = useMemo((): DayView & { settled: string[] } => {
    const base = {
      ...(data ?? { date, entries: [], waterMl: 0 }),
      loaded: data !== undefined,
      fresh: isFetchedAfterMount,
      isPending,
      isPaused,
      failed: isError && data === undefined,
      refetch,
      settled: [],
    }
    // Another account's queued meal stays off this one's day: it is sent as
    // its owner or not at all (`SnapQueue`). A row from before snaps carried an
    // owner has none, and shows as it always did.
    const mine = snaps.filter(
      (snap) => snap.logDate === date && (!snap.userId || snap.userId === userId),
    )
    if (mine.length === 0) return base

    const unresolved = unclaimedSnaps(mine, base.entries)
    /**
     * A row whose meal turned up is done rather than merely hidden. Claiming it
     * only kept it out of this list, which is enough for a snap the client
     * resolved itself; a snap nobody was holding sat in storage until it aged
     * out, invisible and claiming an entry, and reappeared if that meal was
     * deleted.
     */
    const settled = mine.filter((snap) => !unresolved.includes(snap)).map((snap) => snap.id)

    if (unresolved.length === 0) return { ...base, settled }

    return {
      ...base,
      settled,
      /**
       * A snap is content, so a day carrying one is never "still loading". The
       * shutter writes its row into MMKV before there is anything to fetch, and a
       * skeleton would take the photograph off the day it was just added to.
       *
       * `isPaused` goes with it: a day with a snap has something to draw whether
       * or not the query behind it can run.
       */
      isPending: false,
      isPaused: false,
      failed: false,
      entries: [...base.entries, ...unresolved.map(pendingAsEntry)].sort((a, b) =>
        a.loggedAt.localeCompare(b.loggedAt),
      ),
    }
  }, [data, snaps, userId, date, isPending, isPaused, isError, isFetchedAfterMount, refetch])

  // Swept after render rather than during it: `remove` sets state on another
  // provider, and the list this hook returns is already correct without it.
  // Joined into one string so the effect fires on the CONTENTS changing rather
  // than on a fresh array every render.
  const settledIds = view.settled.join(',')
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!settledIds) return
    for (const id of settledIds.split(',')) remove(id)
    // The scan nobody was holding landed on the server while the app was away,
    // so nothing here has told the streak about its meal.
    queryClient.invalidateQueries({ queryKey: keys.streak(userId) })
  }, [settledIds, remove, queryClient, userId])

  return view
}

/**
 * Every day in a range, in one request per table: the same two selects `fetchDay`
 * makes with `gte`/`lte` where it has `eq`, so seven days cost what one costs.
 *
 * Days with nothing on them are in the result as empty days, because the point of
 * the warm-up is that the screen never has to wait to find out.
 */
async function fetchDays(userId: string, from: string, to: string): Promise<DayLog[]> {
  const [entries, water] = await Promise.all([
    supabase
      .from('food_log_details')
      .select(ENTRY_COLUMNS)
      .eq('user_id', userId)
      .gte('log_date', from)
      .lte('log_date', to)
      .order('logged_at')
      .overrideTypes<EntryRow[], { merge: false }>(),
    supabase
      .from('daily_logs')
      .select('log_date, water_ml')
      .eq('user_id', userId)
      .gte('log_date', from)
      .lte('log_date', to),
  ])

  const millilitres = new Map(
    (unwrap(water) as { log_date: string; water_ml: number }[]).map((row) => [
      row.log_date,
      row.water_ml,
    ]),
  )

  const days = new Map<string, DayLog>(
    datesBetween(from, to).map((date) => [
      date,
      { date, entries: [], waterMl: millilitres.get(date) ?? 0 },
    ]),
  )

  // Bucketed on the MAPPED entry rather than on the row. Every column of a view
  // is typed nullable — see the data README — so `row.log_date` is `string |
  // null` here, and `toEntry` is the one place allowed to coalesce it.
  for (const entry of unwrap(entries).map(toEntry)) {
    days.get(entry.logDate)?.entries.push(entry)
  }

  return [...days.values()]
}

/**
 * Warms a week of the strip, so picking a day in it draws that day at once.
 *
 * Today already refuses to draw a day it has not got, but a placeholder is still
 * a swap, and on a tap that resolves in a few hundred milliseconds the screen
 * changes twice. The only version with no swap is one where the day is already
 * cached, and a week is the set of days one screen can reach.
 *
 * Fetched imperatively rather than through `useQuery`, which would be a second
 * persisted copy of every entry in the week. A failure is silent: this is a
 * warm-up, and the day the user picks fetches itself.
 */
export function usePrefetchDays(from: string, to: string) {
  const userId = useUserId()
  const queryClient = useQueryClient()

  useEffect(() => {
    const dates = datesBetween(from, to)
    // Nothing missing, nothing to do. This is the common case after the first
    // visit, and it is what keeps a week the user pages back and forth over
    // from re-requesting itself on every render.
    if (dates.every((date) => queryClient.getQueryData(keys.day(userId, date)) !== undefined)) {
      return
    }

    let cancelled = false
    fetchDays(userId, from, to)
      .then((days) => {
        if (cancelled) return
        seedMissing(
          queryClient,
          days.map((day) => [keys.day(userId, day.date), day] as const),
        )
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [userId, from, to, queryClient])
}

/**
 * Records a drink: adds millilitres to a day, or takes them back.
 *
 * An RPC rather than an upsert. Glasses were set, because the tracker knew it
 * wanted four; millilitres are added, and a read plus a write here loses one of
 * two overlapping taps, which on a row of quick-add buttons is the ordinary case.
 *
 * A negative amount is an undo, and the server clamps at zero rather than
 * raising: somebody pressing undo has already made their only mistake.
 */
export function useAddWater(date: string) {
  const userId = useUserId()
  const queryClient = useQueryClient()

  const drink = useMutation({
    mutationFn: ({ ml, date: on }: Drink) => addWater(ml, on),
    // The tank has to move under the finger, so the day is patched before the
    // request leaves, clamped exactly where the server clamps. `add_water`
    // returns the new total, and writing each one back would be a race: two
    // taps in flight resolve in whatever order the network hands them back.
    // See `onSettled` for the one that is written.
    onMutate: async ({ ml, date: on }) => {
      const key = keys.day(userId, on)
      // Counted before anything is awaited, so two taps in one frame both see it.
      const taps = waterInFlight.get(key.join()) ?? { out: 0, unsure: false }
      taps.out += 1
      // Two at once, or a read of the day that the next line is about to
      // cancel: either way this tap's answer is not the whole day.
      if (taps.out > 1 || queryClient.isFetching({ queryKey: key }) > 0) taps.unsure = true
      waterInFlight.set(key.join(), taps)
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<DayLog>(key)
      if (previous) {
        queryClient.setQueryData(key, {
          ...previous,
          waterMl: Math.min(WATER_MAX_ML, Math.max(0, previous.waterMl + ml)),
        })
      }
      return { previous, queryKey: key }
    },
    onError: (_error, { date: on }, context) => {
      if (context?.previous) replaceCached(queryClient, keys.day(userId, on), context.previous)
    },
    onSettled: (total, error, { date: on }) => {
      const key = keys.day(userId, on)
      // Another tap is still out, and it settles the day when it lands.
      const taps = waterInFlight.get(key.join())
      if (taps && taps.out > 1) {
        taps.out -= 1
        return
      }
      waterInFlight.delete(key.join())
      const day = queryClient.getQueryData<DayLog>(key)
      // A read of the day that began after the tap left, when a meal finished
      // saving, say. It may have read the row before this drink was in it, and
      // landing after the total it would put the drink back out of the tank.
      const reading = queryClient.isFetching({ queryKey: key }) > 0
      if (!error && !taps?.unsure && !reading && typeof total === 'number' && day) {
        // One tap on its own, which is the ordinary case: its answer is the
        // day's total, so it is written back. The day was refetched here
        // instead, meals and all, to learn a number this answer carries.
        queryClient.setQueryData(key, { ...day, waterMl: total })
      } else {
        // Asked for instead. Taps that overlapped can be answered out of
        // order, so the last to arrive is not always the last the server
        // added; a read of the day that a tap cancelled is still owed, or a
        // meal that landed meanwhile would wait for the next foreground; and
        // one still out is replaced by a read that sees the drink. Replaced
        // even when the day is no longer on screen: left alone, that read
        // lands with the old total and is what the day shows when it is back.
        queryClient.invalidateQueries({ queryKey: key, refetchType: reading ? 'all' : 'active' })
      }
      // The water card counts this drink in its line, its average and its goal
      // days. Not optimistic, unlike the tank itself: nothing on Trends is
      // under the finger, so it can wait for the row.
      queryClient.invalidateQueries({ queryKey: keys.trendsAll(userId) })
    },
  })

  // The day goes in with the amount rather than being read when the answer
  // comes back. A mutation's callbacks are replaced on every render, so one
  // that closed over `date` settled against whichever day was selected by
  // then: a drink added on Monday and answered after a tap on Tuesday was
  // rolled back, or undone from its toast, on Tuesday.
  return useMemo(
    () => ({
      mutate: (ml: number) => drink.mutate({ ml, date }),
      mutateAsync: (ml: number) => drink.mutateAsync({ ml, date }),
    }),
    [drink.mutate, drink.mutateAsync, date],
  )
}

type Drink = { ml: number; date: string }

/**
 * Drinks in flight per day, and whether the last one's answer can be trusted
 * as the day's total. Counted here rather than asked of react-query, whose own
 * count still includes a tap whose answer has arrived but not yet been
 * recorded: two answers in one tick each saw the other as outstanding, and
 * neither settled the day. See `useAddWater`.
 */
const waterInFlight = new Map<string, { out: number; unsure: boolean }>()

/** The one call. Shared so the two hooks around it cannot pass different arguments. */
async function addWater(ml: number, date: string) {
  const { data, error } = await supabase.rpc('add_water', { p_ml: ml, p_date: date })
  if (error) throw error
  return data
}

/**
 * The same drink, from a widget, with the day travelling in the variables.
 *
 * A hook of its own rather than a parameter on `useAddWater`: that one is bound
 * to the day on screen and patches it optimistically, where this drains a queue
 * of taps from hours ago across several days with nothing on screen, so binding
 * it to a date would mean a hook per queued drink.
 *
 * See `features/widgets/WidgetSync.tsx` for who calls it and when.
 */
export function useAddQueuedWater() {
  const userId = useUserId()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ ml, date }: { ml: number; date: string }) => addWater(ml, date),
    onSuccess: (_data, { date }) => {
      queryClient.invalidateQueries({ queryKey: keys.day(userId, date) })
      queryClient.invalidateQueries({ queryKey: keys.trendsAll(userId) })
    },
  })
}

/**
 * How each day of a week went, for the dots under the strip on Today. Keyed by
 * date so the strip asks about a day rather than searching a list.
 *
 * The verdict is neither here nor in the database. `day_marks` returns what was
 * eaten, the goal in force and what movement added; whether that reads as under
 * or over is decided where the ring decides it, since the two are on the same
 * screen about the same day.
 */
async function fetchDayMarks(from: string, to: string): Promise<Record<string, DayMark>> {
  const rows = unwrap(await supabase.rpc('day_marks', { p_from: from, p_to: to })) as DayMarkRow[]

  return Object.fromEntries(
    rows.map((row) => [
      row.at,
      {
        date: row.at,
        entryCount: row.entry_count ?? 0,
        kcal: row.kcal ?? 0,
        // Null where the account had no budget yet — before onboarding ran,
        // or on a day earlier than its first `daily_goals` row. A day with
        // no goal cannot be over or under one, and the strip draws it as a
        // day with nothing logged rather than as a failure.
        goalKcal: row.goal_kcal,
        activeKcal: row.active_kcal ?? 0,
      },
    ]),
  )
}

/**
 * `onScreen: false` is for a page of the week strip that is rendered beside
 * the one showing. It draws what is cached and asks for the range once, if it
 * has never been fetched, so the dots are there on the swipe; after that it
 * only goes stale. It is not a subscriber, so the refetches every meal and
 * every return to the app set off are for the week on screen alone, and the
 * week beside it catches up when it is swiped to. Subscribed, the neighbour
 * doubled what was already the app's most frequent request.
 *
 * `enabled: false` asks for nothing at all: the widgets' months of history, on
 * a free account with no widget to draw them.
 */
export function useDayMarks(from: string, to: string, { onScreen = true, enabled = true } = {}) {
  const userId = useUserId()
  const queryClient = useQueryClient()
  // A page that is not subscribed is not told when its first answer lands, so
  // it is drawn again by hand.
  const [, redraw] = useState(0)

  useEffect(() => {
    const queryKey = keys.dayMarks(userId, from, to)
    if (!enabled || onScreen || queryClient.getQueryData(queryKey) !== undefined) return

    let cancelled = false
    // Silent, like the days warmed beside it: `prefetchQuery` never throws,
    // and the page asks for itself when it is swiped to.
    void queryClient
      .prefetchQuery({ queryKey, queryFn: () => fetchDayMarks(from, to) })
      .then(() => {
        if (!cancelled) redraw((count) => count + 1)
      })
    return () => {
      cancelled = true
    }
  }, [enabled, onScreen, queryClient, userId, from, to])

  return useQuery({
    queryKey: keys.dayMarks(userId, from, to),
    queryFn: () => fetchDayMarks(from, to),
    subscribed: enabled && onScreen,
    enabled,
  })
}

/**
 * The dish drawn in each day's cell on the month calendar. Keyed by date like
 * `useDayMarks`, so a cell asks about its own day.
 *
 * A day with nothing logged is absent rather than present and empty, which is
 * what `day_plates` returns: the dot already says a day was missed.
 */
export function useDayPlates(from: string, to: string, { onScreen = true, enabled = true } = {}) {
  const userId = useUserId()
  const queryClient = useQueryClient()
  const [, redraw] = useState(0)

  useEffect(() => {
    const queryKey = keys.dayPlates(userId, from, to)
    if (!enabled || onScreen || queryClient.getQueryData(queryKey) !== undefined) return

    let cancelled = false
    void queryClient
      .prefetchQuery({ queryKey, queryFn: () => fetchDayPlates(from, to) })
      .then(() => {
        if (!cancelled) redraw((count) => count + 1)
      })
    return () => {
      cancelled = true
    }
  }, [enabled, onScreen, queryClient, userId, from, to])

  return useQuery({
    queryKey: keys.dayPlates(userId, from, to),
    queryFn: () => fetchDayPlates(from, to),
    subscribed: enabled && onScreen,
    enabled,
  })
}

async function fetchDayPlates(from: string, to: string): Promise<Record<string, DayPlate>> {
  const rows = unwrap(await supabase.rpc('day_plates', { p_from: from, p_to: to })) as DayPlateRow[]

  return Object.fromEntries(
    rows.map((row) => [
      row.at,
      {
        date: row.at,
        name: row.food_name ?? '',
        icon: toIcon(row.icon_set, row.icon_name),
        photoPath: row.photo_path ?? undefined,
      },
    ]),
  )
}

/**
 * Consecutive days with at least one entry. The gaps-and-islands arithmetic is in
 * `logging_streak()`, so the badge on Today and the same number on Me cannot
 * drift apart and a reminder job can read it without a client.
 *
 * A run ending yesterday still counts as current, or a 30-day streak would read
 * as zero every morning until breakfast is logged.
 */
export function useStreak(): {
  current: number
  best: number
  isPending: boolean
  /**
   * Held for the network, with nothing cached: pending, and staying so until
   * the phone is back online, so a placeholder would wait for ever.
   */
  isPaused: boolean
  /** The read failed, so `current` is a zero that means nothing. */
  isError: boolean
} {
  const userId = useUserId()

  const { data, isPending, isPaused, isError } = useQuery({
    queryKey: keys.streak(userId),
    // Every meal logged, deleted or moved here invalidates it.
    staleTime: OWN_WRITES_STALE_MS,
    queryFn: async () => {
      const rows = unwrap(await supabase.rpc('logging_streak'))
      const row = Array.isArray(rows) ? rows[0] : rows
      return {
        current: row?.current_days ?? 0,
        best: row?.best_days ?? 0,
      }
    },
  })

  // Zero is a real answer here — a fresh account has no streak — so the callers
  // are told which zero this is rather than being left to draw "0 day streak"
  // for as long as the request is out.
  return {
    current: data?.current ?? 0,
    best: data?.best ?? 0,
    isPending,
    isPaused,
    isError: isError && !data,
  }
}

/** As long as an answer is kept on the phone. */
const LAST_HISTORY_DAYS = 7

/**
 * The days behind today as this phone last had them, for the widgets on a morning the
 * new answer has not come. Every day asks for a range of its own, so a new one starts
 * with nothing, and offline it stays that way.
 *
 * `streakOn` is the day the streak was last answered. The run it counts may be over.
 */
export function useLastHistory({
  marksFrom,
  platesFrom,
  today,
}: {
  marksFrom: string
  platesFrom: string
  today: string
}): {
  marks?: Record<string, DayMark>
  plates?: Record<string, DayPlate>
  streakOn?: string
} {
  const userId = useUserId()
  const queryClient = useQueryClient()
  const answered = queryClient.getQueryState(keys.streak(userId))?.dataUpdatedAt

  return {
    marks: newestRange(queryClient, keys.dayMarks(userId, marksFrom, today)),
    plates: newestRange(queryClient, keys.dayPlates(userId, platesFrom, today)),
    streakOn: answered ? dateKey(new Date(answered)) : undefined,
  }
}

/**
 * The newest cached answer to the question `key` asks, whose last two parts are the
 * range. The week strip and the calendar cache ranges under the same key: a week starts
 * too late to be one, and another month's page ends too early.
 */
function newestRange<T>(queryClient: QueryClient, key: readonly string[]): T | undefined {
  const [from, to] = key.slice(-2) as [string, string]
  const oldest = dateKey(addDays(parseISO(to), -LAST_HISTORY_DAYS))
  let end = ''
  let newest: T | undefined
  for (const [cached, data] of queryClient.getQueriesData<T>({ queryKey: key.slice(0, -2) })) {
    if (cached.length !== key.length || data === undefined) continue
    const [start, last] = cached.slice(-2) as [string, string]
    if (start > from || last > to || last < oldest || last <= end) continue
    end = last
    newest = data
  }
  return newest
}
