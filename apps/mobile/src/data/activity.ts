import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { setPersonProps, track } from '@/lib/analytics'
import type { Tables } from '@/lib/database.types'
import {
  type ProviderId,
  parseHrZones,
  providerFor,
  type SessionProvider,
  sourceLabel,
} from '@/lib/health'
import { supabase } from '@/lib/supabase'
import {
  dateKey,
  datesBetween,
  OWN_WRITES_STALE_MS,
  replaceCached,
  seedMissing,
  unwrap,
  unwrapMaybe,
} from './client'
import { invalidateGroupBoards, keys } from './keys'
import { useUserId } from './session'

/**
 * Movement on the read side: individual days, sessions and the connection.
 * The retired Activity tab's aggregates remain in Postgres for old binaries.
 *
 * The write side is `data/health-sync.ts`, a separate file because nothing on a
 * screen calls it directly and it is the only place that writes these tables.
 */

export type ActivityDay = {
  date: string
  /** `manual` for a day the store never reported that has an activity typed in. */
  provider: SessionProvider
  /**
   * Energy spent moving. The figure that extends the budget.
   *
   * Null where the store has no opinion, which is an ordinary Android state rather
   * than an error: Health Connect reports what its writers wrote, and a phone whose
   * only tracker writes total energy has no active figure at all. The Move tile
   * draws a dash for it.
   */
  activeKcal: number | null
  /**
   * What the activities typed in by hand that day say they burned. Added to
   * `activeKcal` for the budget (`burnedKcal`); kept apart so the store's own
   * figure still reads as the store's. Missing on a day cached before it existed.
   */
  manualKcal?: number
  restingKcal: number | null
  /** Null on a day only an activity typed in by hand put here. */
  steps: number | null
  distanceM: number | null
  exerciseMinutes: number | null
  standHours: number | null
  flights: number | null
  moveGoalKcal: number | null
  exerciseGoalMin: number | null
  standGoalHr: number | null
  syncedAt: string
}

export type ActivitySession = {
  id: string
  /** `manual` for one typed in by hand: see `useSaveManualActivity`. */
  provider: SessionProvider
  /** The store's own id: a HealthKit uuid, which `workouts.health_workout_id` also holds. */
  externalId: string
  date: string
  kind: string
  kindLabel: string | null
  startedAt: string
  endedAt: string
  durationS: number
  activeKcal: number
  distanceM: number | null
  avgHr: number | null
  maxHr: number | null
  elevationM: number | null
  hrZones: { easy: number; steady: number; hard: number; peak: number } | null
  sourceName: string | null
}

export type HealthConnection = {
  provider: ProviderId
  connected: boolean
  permissions: string[]
  deviceName: string | null
  backfilledFrom: string | null
  lastSyncedAt: string | null
}

/**
 * What the day's movement adds to its budget: the store's active energy and
 * every activity typed in by hand. Zero for a day with neither.
 */
export const burnedKcal = (day: ActivityDay | null | undefined): number =>
  (day?.activeKcal ?? 0) + (day?.manualKcal ?? 0)

/**
 * The store's day with what was typed in by hand beside it, or null when there
 * is neither. A day with only a typed-in activity has no store figures at all:
 * its steps are not zero, they were never measured.
 */
function withManual(date: string, row: ActivityDay | null, manualKcal: number): ActivityDay | null {
  if (row) return { ...row, manualKcal }
  if (manualKcal <= 0) return null
  return {
    date,
    provider: 'manual',
    activeKcal: null,
    manualKcal,
    restingKcal: null,
    steps: null,
    distanceM: null,
    exerciseMinutes: null,
    standHours: null,
    flights: null,
    moveGoalKcal: null,
    exerciseGoalMin: null,
    standGoalHr: null,
    syncedAt: '',
  }
}

/** What each day's activities typed in by hand add up to. */
async function manualKcalByDay(userId: string, from: string, to: string) {
  const rows = unwrap(
    await supabase
      .from('activity_sessions')
      .select('log_date, active_kcal')
      .eq('user_id', userId)
      .eq('provider', 'manual')
      .gte('log_date', from)
      .lte('log_date', to),
  )
  const sums = new Map<string, number>()
  for (const row of rows) sums.set(row.log_date, (sums.get(row.log_date) ?? 0) + row.active_kcal)
  return sums
}

function toDay(row: Tables<'activity_days'>): ActivityDay {
  return {
    date: row.log_date,
    provider: row.provider,
    activeKcal: row.active_kcal,
    restingKcal: row.resting_kcal,
    steps: row.steps,
    distanceM: row.distance_m,
    exerciseMinutes: row.exercise_minutes,
    standHours: row.stand_hours,
    flights: row.flights,
    moveGoalKcal: row.move_goal_kcal,
    exerciseGoalMin: row.exercise_goal_min,
    standGoalHr: row.stand_goal_hr,
    syncedAt: row.synced_at,
  }
}

/**
 * What wrote a row, as something a person would recognise.
 *
 * Health Connect identifies a writer by its PACKAGE, so `source_name` and
 * `device_name` hold `com.sec.android.app.shealth` on Android and an app's own
 * name on iOS. `sourceLabel` knows the difference; nothing was calling it, so a
 * Samsung user's workout screen read "From com.sec.android.app.shealth".
 *
 * Done here rather than in the provider because the rows already written hold
 * the package either way, and the rolling window only ever rewrites a week of
 * them.
 */
const writer = (provider: SessionProvider, name: string | null): string | null =>
  provider === 'health_connect' ? sourceLabel(name) : name

export function toSession(row: Tables<'activity_sessions'>): ActivitySession {
  return {
    id: row.id,
    provider: row.provider,
    externalId: row.external_id,
    date: row.log_date,
    kind: row.kind,
    kindLabel: row.kind_label,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    durationS: row.duration_s,
    activeKcal: row.active_kcal,
    distanceM: row.distance_m,
    avgHr: row.avg_hr,
    maxHr: row.max_hr,
    elevationM: row.elevation_m,
    hrZones: parseHrZones(row.hr_zones),
    sourceName: writer(row.provider, row.source_name),
  }
}

export function toConnection(row: Tables<'health_connections'>): HealthConnection {
  return {
    // No connection is ever `manual`: that provider is only a session's.
    provider: row.provider as ProviderId,
    connected: row.connected,
    permissions: row.permissions,
    deviceName: writer(row.provider, row.device_name),
    backfilledFrom: row.backfilled_from,
    lastSyncedAt: row.last_synced_at,
  }
}

/**
 * One day's movement, or null.
 *
 * Null is the ordinary answer for most dates: the watch was on the charger, the
 * account predates the connection, the day has not happened. Every caller treats
 * it as "nothing to show" rather than as zero, which is why this returns the row
 * and not a zero-filled shape.
 */
export function useActivityDay(date: string) {
  const userId = useUserId()
  const queryClient = useQueryClient()

  return useQuery({
    queryKey: keys.activityDay(userId, date),
    // Written by the health sync and by an activity typed in, both of which
    // invalidate it, and the sync runs on every return to the app.
    staleTime: OWN_WRITES_STALE_MS,
    queryFn: async (): Promise<ActivityDay | null> => {
      // The day's sessions through their own query rather than a read of the
      // manual ones beside it: Today shows that list under the ring, so the
      // two used to fetch the same rows twice on every refresh. `staleTime: 0`
      // so a cached list is never summed in place of a fresh one; a fetch the
      // list has in flight is shared instead of repeated. `retry: false`
      // because the client default (2) would otherwise apply here too, and
      // this query's own retries would repeat that whole loop: nine reads of a
      // failing table before Today gave up.
      const [result, sessions] = await Promise.all([
        supabase
          .from('activity_days')
          .select('*')
          .eq('user_id', userId)
          .eq('log_date', date)
          .maybeSingle(),
        queryClient.fetchQuery({ ...sessionsQuery(userId, date), staleTime: 0, retry: false }),
      ])
      const row = unwrapMaybe(result)
      const manual = sessions
        .filter((session) => session.provider === 'manual')
        .reduce((sum, session) => sum + session.activeKcal, 0)
      return withManual(date, row ? toDay(row) : null, manual)
    },
  })
}

/**
 * Warms a week of movement, alongside `usePrefetchDays`.
 *
 * The other query Today keys by the selected date, and therefore the other half
 * of the wait a tap on the strip used to cost: the ring's budget is
 * `goal + active - eaten`, so a day whose meals were ready and whose movement was
 * not would still have had to hold.
 *
 * A day with no row is seeded as `null`, which is what `useActivityDay` promises
 * and what most dates genuinely are.
 */
export function usePrefetchActivityDays(from: string, to: string) {
  const userId = useUserId()
  const queryClient = useQueryClient()

  useEffect(() => {
    const dates = datesBetween(from, to)
    if (
      dates.every((date) => queryClient.getQueryData(keys.activityDay(userId, date)) !== undefined)
    ) {
      return
    }

    let cancelled = false
    ;(async () => {
      const [result, manual] = await Promise.all([
        supabase
          .from('activity_days')
          .select('*')
          .eq('user_id', userId)
          .gte('log_date', from)
          .lte('log_date', to),
        manualKcalByDay(userId, from, to),
      ])
      const rows = new Map(unwrap(result).map((row) => [row.log_date, toDay(row)]))
      if (cancelled) return
      seedMissing(
        queryClient,
        dates.map(
          (date) =>
            [
              keys.activityDay(userId, date),
              withManual(date, rows.get(date) ?? null, manual.get(date) ?? 0),
            ] as const,
        ),
      )
      // Silent, like the meals it runs beside: a warm-up that fails costs
      // nothing, because the day the user picks fetches itself.
    })().catch(() => {})

    return () => {
      cancelled = true
    }
  }, [userId, from, to, queryClient])
}

/**
 * The workouts of one day, or of every day when `date` is null.
 *
 * Two callers, one query: the Activity tab wants today's, and History wants all
 * of them. Splitting these into two hooks would mean two cache keys holding the
 * same rows, and a session deleted from one list still showing in the other.
 */
export function useActivitySessions(date: string | null, limit = 100) {
  const userId = useUserId()
  return useQuery(sessionsQuery(userId, date, limit))
}

/** The query behind `useActivitySessions`, shared with `useActivityDay`. */
function sessionsQuery(userId: string, date: string | null, limit = 100) {
  return {
    queryKey: keys.activitySessions(userId, date),
    // One day's, as for `useActivityDay`. The whole history keeps the default.
    ...(date ? { staleTime: OWN_WRITES_STALE_MS } : {}),
    queryFn: async (): Promise<ActivitySession[]> => {
      const query = supabase
        .from('activity_sessions')
        .select('*')
        .eq('user_id', userId)
        .order('started_at', { ascending: false })
        .limit(limit)

      const rows = unwrap(await (date ? query.eq('log_date', date) : query))
      return rows.map(toSession)
    },
  }
}

export function useActivitySession(id: string | undefined) {
  const userId = useUserId()

  return useQuery({
    enabled: Boolean(id),
    queryKey: keys.activitySession(id ?? ''),
    queryFn: async (): Promise<ActivitySession | null> => {
      const row = unwrapMaybe(
        await supabase
          .from('activity_sessions')
          .select('*')
          .eq('user_id', userId)
          .eq('id', id ?? '')
          .maybeSingle(),
      )
      return row ? toSession(row) : null
    },
  })
}

/**
 * Remove one synced workout. Only from RiceCal: the store keeps it, so the
 * server remembers the removal and the sync skips it from then on, including
 * a copy an app such as Garmin Connect re-saves under a new id.
 */
export function useDeleteActivitySession() {
  const userId = useUserId()
  const queryClient = useQueryClient()

  return useMutation({
    // False when it was already gone, which is the outcome asked for.
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('delete_activity_session', { p_id: id })
      if (error) throw error
    },
    onSuccess: (_result, id) => {
      // Its own page's cache lives outside the `activity` prefix, and a stale
      // list or board opening it again would show it with a delete button.
      queryClient.removeQueries({ queryKey: keys.activitySession(id) })
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: keys.activitySessionsAll(userId) })
      // One typed in by hand was part of its day's budget.
      queryClient.invalidateQueries({ queryKey: keys.activityDays(userId) })
      queryClient.invalidateQueries({ queryKey: keys.dayMarksAll(userId) })
      invalidateGroupBoards(queryClient, userId)
      // A review counts the period's sessions. Stale, not refetched: none is
      // usually on screen.
      queryClient.invalidateQueries({ queryKey: keys.reviewsAll(userId), refetchType: 'none' })
    },
  })
}

export type ManualActivityInput = {
  /** Minted on the phone, so a retried save lands on the same row. */
  id: string
  kind: string
  /** ISO instant. */
  startedAt: string
  durationS: number
  kcal: number
  /** The local day it started. */
  date: string
  /** The day it was on before an edit moved it, whose budget it leaves. */
  previousDate?: string
}

/**
 * Add or edit an activity typed in by hand, after the fact, with the calories
 * the person says it burned. It is a workout row under the provider `manual`,
 * so it lists and opens like a synced one, and its calories extend the day's
 * budget as the store's active energy does. See `94_manual_activity.sql`.
 */
export function useSaveManualActivity() {
  const userId = useUserId()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: ManualActivityInput): Promise<ActivitySession> => {
      const { data, error } = await supabase.rpc('save_manual_activity', {
        p_id: input.id,
        p_kind: input.kind,
        p_started_at: input.startedAt,
        p_duration_s: input.durationS,
        p_kcal: input.kcal,
        p_log_date: input.date,
      })
      if (error) throw error
      return toSession(data)
    },
    onSuccess: (session) => {
      replaceCached(queryClient, keys.activitySession(session.id), session)
    },
    onSettled: (_session, _error, input) => {
      for (const date of new Set([input.date, input.previousDate ?? input.date])) {
        queryClient.invalidateQueries({ queryKey: keys.activityDay(userId, date) })
      }
      queryClient.invalidateQueries({ queryKey: keys.activitySessionsAll(userId) })
      queryClient.invalidateQueries({ queryKey: keys.dayMarksAll(userId) })
      invalidateGroupBoards(queryClient, userId)
      queryClient.invalidateQueries({ queryKey: keys.reviewsAll(userId), refetchType: 'none' })
    },
  })
}

/**
 * This account's health connection, or null when it has never had one.
 *
 * One row at most in practice. `maybeSingle` over a filter on `connected` would
 * be wrong: a disconnected row still holds `backfilled_from`, which is what stops
 * a reconnection re-reading a year it already has.
 */
export function useHealthConnection() {
  const userId = useUserId()

  return useQuery({
    queryKey: keys.healthConnection(userId),
    queryFn: async (): Promise<HealthConnection | null> => {
      const rows = unwrap(
        await supabase
          .from('health_connections')
          .select('*')
          .eq('user_id', userId)
          .order('updated_at', { ascending: false })
          .limit(1),
      )
      const row = rows[0]
      return row ? toConnection(row) : null
    },
    staleTime: OWN_WRITES_STALE_MS,
  })
}

/**
 * Stop syncing, and forget the permission, but keep the history.
 *
 * The rows stay. They are history the same way a weigh-in is, and a user who
 * disconnects to stop the battery drain has not asked for their last six months
 * of runs to be deleted. What changes is that nothing writes any more and the
 * Activity tab goes back to its connect screen.
 *
 * `backfilled_from` deliberately survives, so reconnecting picks up where this
 * left off instead of re-reading a year the tables already hold.
 */
export function useDisconnectHealth() {
  const userId = useUserId()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (provider: ProviderId) => {
      unwrap(
        await supabase
          .from('health_connections')
          .update({ connected: false })
          .eq('user_id', userId)
          .eq('provider', provider)
          .select(),
      )
    },
    onSuccess: (_result, provider) => {
      track('Health Disconnected', { provider })
      // Null rather than left alone: a segment built on "reads Apple Health"
      // must not go on containing somebody who turned it off six months ago.
      setPersonProps({ health_provider: null })
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: keys.healthConnection(userId) })
    },
  })
}

/**
 * Wipe the generated data.
 *
 * Only ever offered for the `demo` provider, and it is a real delete rather than
 * a disconnect: made-up rows are not history, and leaving them in place would put
 * invented runs on a chart beside real ones the moment a developer tested on a
 * physical phone with the same account.
 */
export function useClearDemoActivity() {
  const userId = useUserId()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async () => {
      /**
       * Hours first, scoped by the days they belong to. `activity_hours` has no
       * `provider` column, so the demo rows are identified by the demo days they
       * were written with, which means reading those dates before deleting the
       * days and keeps this out of the parallel batch below.
       *
       * Deleting every hour the account had was disproved on the first device it
       * ran on: connecting Apple Health, finding the store empty and then loading
       * demo data leaves both.
       */
      const demoDays = unwrap(
        await supabase
          .from('activity_days')
          .select('log_date')
          .eq('user_id', userId)
          .eq('provider', 'demo'),
      ).map((row) => row.log_date)

      if (demoDays.length > 0) {
        await supabase
          .from('activity_hours')
          .delete()
          .eq('user_id', userId)
          .in('log_date', demoDays)
      }

      await Promise.all([
        supabase.from('activity_sessions').delete().eq('user_id', userId).eq('provider', 'demo'),
        supabase.from('activity_days').delete().eq('user_id', userId).eq('provider', 'demo'),
        supabase.from('health_connections').delete().eq('user_id', userId).eq('provider', 'demo'),
      ])
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: keys.activityAll(userId) })
      queryClient.invalidateQueries({ queryKey: keys.healthConnection(userId) })
      // Generated movement was extending the budget, and a fortnight of days
      // just lost it. The ring reads that from the day's movement, above; the
      // week strip's dots have their own read.
      queryClient.invalidateQueries({ queryKey: keys.dayMarksAll(userId) })
    },
  })
}

/** Yesterday, today, or any offset from today as `yyyy-MM-dd`. */
export function daysAgo(days: number): string {
  const at = new Date()
  at.setDate(at.getDate() - days)
  return dateKey(at)
}

/** Re-exported so a screen can ask a provider a question without reaching into lib. */
export { providerFor }
