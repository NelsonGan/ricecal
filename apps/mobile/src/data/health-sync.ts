import type { QueryClient } from '@tanstack/react-query'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { createMMKV } from 'react-native-mmkv'

import { setPersonProps, track } from '@/lib/analytics'
import type { TablesInsert } from '@/lib/database.types'
import { neverArrived, reportError } from '@/lib/errors'
import type {
  AccessResult,
  ActivityDayReading,
  HealthProvider,
  HealthReading,
  HourReading,
  ProviderId,
  WorkoutReading,
} from '@/lib/health'
import { endOf, providerFor, startOf } from '@/lib/health'
import { ageFrom, basalRate } from '@/lib/nutrition'
import { supabase } from '@/lib/supabase'
import { daysAgo, type HealthConnection, toConnection } from './activity'
import { dateKey, replaceCached } from './client'
import { invalidateGroupBoards, keys } from './keys'
import { fetchProfile } from './profile'
import { useUserId } from './session'
import { fetchWeighIns } from './weight'

/**
 * Reading the phone's health store into the database. The only place that writes
 * `activity_days`, `activity_sessions` and `activity_hours`.
 *
 * Three mechanisms: a week-deep backfill on connect, chunked so the UI keeps
 * painting; a rolling window on every foreground; and a refetch of the affected
 * queries when either lands.
 *
 * The incremental pass re-reads a window rather than tracking a cursor, and the
 * file is shaped around that. Health data arrives late and edited: a watch out of
 * range writes Tuesday on Wednesday, Strava back-dates an upload, Apple
 * recomputes a day when a second source appears. "Everything since the last
 * sync" misses all three permanently.
 *
 * Every key in the schema makes that repetition free: days by date, hours by date
 * and hour, sessions by the store's own id.
 *
 * No edge function, because the data is on the device behind a permission the
 * user granted to this app.
 */

/**
 * How far back a first connection reads. A week, so Today has
 * something in it on the day it is turned on and the ask inside onboarding costs
 * one query.
 *
 * It costs the 30-day range, which starts three quarters empty and fills in over
 * the following weeks. Deeper history is unread rather than lost, and
 * `backfilled_from` records how far this account has gone.
 */
const BACKFILL_DAYS = 7

/**
 * How far back every incremental pass re-reads. See the header: this is the
 * number that makes late-arriving watch data land.
 */
const WINDOW_DAYS = 7

/**
 * Hourly detail for older store binaries. The server prunes beyond this
 * window with an extra day for timezones; daily totals and workouts stay.
 */
const HOURLY_DAYS = 30

/**
 * The backfill's chunk size, in days. A long statistics query blocks the JS
 * thread long enough to drop frames; thirty days is about a tenth of a second on
 * an iPhone, so a week-deep backfill is one chunk. The chunking stays because
 * the depth is a constant somebody will raise again.
 */
const CHUNK_DAYS = 30

/**
 * The shortest gap between two automatic syncs.
 */
const MIN_INTERVAL_MS = 60_000

/**
 * How old a cached profile or weigh-in may be when a sync reads the person from
 * it. Both are invalidated by every write that changes them.
 */
const PERSON_STALE_MS = 5 * 60_000

export type SyncMode = 'backfill' | 'window'

export type SyncProgress = {
  /**
   * Days read so far, out of `total`. Only meaningful during a backfill.
   */
  done: number
  total: number
}

type SessionRow = TablesInsert<'activity_sessions'>
type DayRow = TablesInsert<'activity_days'>

/**
 * Whether a figure is one the table's own check would refuse.
 *
 * Every reading goes out in one upsert, so a single value outside a column's
 * range fails the whole request, and `persist` stops there. One Health Connect
 * day above 20,000 kcal kept an account from saving any day for three weeks; one
 * workout longer than a day kept an iPhone from saving any workout, hour or
 * weigh-in after it. A store can hold a figure no body produced (a duplicate
 * source summed, a session nobody stopped), so the bounds here are the ones in
 * `41_activity.sql` and must move with them.
 *
 * An impossible figure is treated like one that could not be read: its column
 * is left out of the row, so the upsert keeps whatever the last good read
 * stored (see `sessionBatches`). Null stays null, since that is a reading.
 */
function impossible(value: number | null, min: number, max: number): boolean {
  return value != null && !(Number.isFinite(value) && value >= min && value <= max)
}

/** `{ [column]: value }`, or nothing when the value is impossible. */
function fitted<K extends string>(column: K, value: number | null, min: number, max: number) {
  return impossible(value, min, max) ? {} : ({ [column]: value } as Record<K, number | null>)
}

// By character, as `char_length` counts. A cut by UTF-16 unit can split an emoji,
// and Postgres refuses the half surrogate that leaves, failing the whole batch.
const clip = (text: string | null) =>
  text == null ? null : Array.from(text).slice(0, 120).join('')

/** Rows grouped by the columns they name, since PostgREST refuses a mixed batch. */
function byShape<Row extends object>(rows: Row[]): Row[][] {
  const batches = new Map<string, Row[]>()
  for (const row of rows) {
    const shape = Object.keys(row).join(',')
    const batch = batches.get(shape)
    if (batch) batch.push(row)
    else batches.set(shape, [row])
  }
  return [...batches.values()]
}

/**
 * Days as rows, grouped into the batches PostgREST will accept. An impossible
 * figure is left out rather than clamped, because a clamped one would be written
 * as if the watch had measured it, and the rest of the day is kept. Steps cannot
 * be left out of a new row (it would default to a confident 0), so a day whose
 * steps are impossible is not sent at all.
 */
export function dayBatches(
  userId: string,
  provider: ProviderId,
  days: readonly ActivityDayReading[],
): DayRow[][] {
  const syncedAt = new Date().toISOString()
  const rows: DayRow[] = []
  for (const day of days) {
    if (day.steps == null || impossible(day.steps, 0, 200_000)) continue
    rows.push({
      user_id: userId,
      log_date: day.date,
      provider,
      ...fitted('active_kcal', day.activeKcal, 0, 20_000),
      ...fitted('resting_kcal', day.restingKcal, 0, 20_000),
      steps: day.steps,
      ...fitted('distance_m', day.distanceM, 0, 1_000_000),
      ...fitted('exercise_minutes', day.exerciseMinutes, 0, 1440),
      ...fitted('stand_hours', day.standHours, 0, 24),
      ...fitted('flights', day.flights, 0, 2000),
      ...fitted('move_goal_kcal', day.moveGoalKcal, 0, 20_000),
      ...fitted('exercise_goal_min', day.exerciseGoalMin, 0, 1440),
      ...fitted('stand_goal_hr', day.standGoalHr, 0, 24),
      synced_at: syncedAt,
    })
  }
  return byShape(rows)
}

/**
 * Sessions as rows, grouped into the batches PostgREST will accept.
 *
 * A heart rate we could not read leaves its columns out rather than writing
 * nulls. An upsert only touches the columns the payload names, so an omitted one
 * keeps whatever the last good read stored.
 *
 * An empty read is not a measurement of nothing, and this window is re-read on
 * every foreground: one release that could not associate heart-rate samples with
 * a workout erased a fortnight of averages a day at a time. What it costs is a
 * session whose heart rate somebody deletes in Health keeping the old figure.
 * Stale beats wrong.
 *
 * Hence the grouping: PostgREST builds its column list from the payload and
 * rejects a batch whose objects disagree about their keys, so rows go out one
 * request per shape, usually one.
 */
export function sessionBatches(
  userId: string,
  provider: ProviderId,
  workouts: readonly WorkoutReading[],
): Array<Array<SessionRow>> {
  const rows: SessionRow[] = []

  for (const workout of workouts) {
    // Duration and energy cannot be left out of a new row, so a session with an
    // impossible one is not sent (see `impossible`). A stored copy stays as it was.
    if (impossible(workout.durationS, 0, 86_400) || impossible(workout.activeKcal, 0, 20_000)) {
      continue
    }

    // Avg and max go together because they are one reading: all three ways
    // `apple.ts` asks return both or neither. Zones are their own question,
    // since a writer that sent a single average has nothing to band. A pulse
    // outside what the column holds counts as no reading.
    const pulse =
      workout.avgHr != null &&
      !impossible(workout.avgHr, 20, 260) &&
      !impossible(workout.maxHr, 20, 260)
    const heart = {
      ...(pulse ? { avg_hr: workout.avgHr, max_hr: workout.maxHr } : {}),
      ...(workout.hrZones == null ? {} : { hr_zones: workout.hrZones }),
    }

    rows.push({
      user_id: userId,
      provider,
      external_id: workout.externalId,
      log_date: workout.date,
      kind: workout.kind,
      kind_label: clip(workout.kindLabel),
      started_at: workout.startedAt,
      ended_at: workout.endedAt,
      duration_s: workout.durationS,
      active_kcal: workout.activeKcal,
      ...fitted('distance_m', workout.distanceM, 0, 1_000_000),
      ...fitted('elevation_m', workout.elevationM, -500, 20_000),
      source_name: clip(workout.sourceName),
      ...heart,
    })
  }

  return byShape(rows)
}

/** The instants a chunk's workouts were read between, as the providers ask. */
export function workoutWindow(from: string, to: string): { from: string; to: string } {
  return { from: startOf(from).toISOString(), to: endOf(to).toISOString() }
}

/**
 * Every workout the store returned, by its identity alone, for
 * `reconcile_activity_sessions`. Sessions `sessionBatches` leaves out as
 * impossible are in here too: they are still in the store, and a row stored
 * before they turned impossible must not be deleted for it.
 */
export function workoutIdentities(workouts: readonly WorkoutReading[]) {
  return workouts.map((workout) => ({
    external_id: workout.externalId,
    started_at: workout.startedAt,
    kind: workout.kind,
    // As `sessionBatches` stores it, since a removed workout is matched on it.
    source_name: clip(workout.sourceName),
  }))
}

/**
 * A request that failed on its way, before any answer: supabase-js turns
 * anything thrown on the client into status 0, and `neverArrived` reads the
 * fetch's own words. Both are needed: status 0 alone would also hide a
 * client-side bug.
 */
function lostOnTheWay(status: number, error: unknown): boolean {
  return status === 0 && neverArrived(error)
}

/**
 * A request sent with a token that expired before it arrived: 401, "JWT
 * expired" (`PGRST303` now, `PGRST301` on older PostgREST). A sync can start in
 * the moment before the session refreshes, and the next sync sends a fresh
 * one: the request is refused for when it was sent, not for what it says. The
 * message is checked, not only the code, because the same codes also cover a
 * token that is wrong for good (audience, not yet valid), and that is news.
 */
function tokenExpired(status: number, error: { message?: string }): boolean {
  return status === 401 && /\bJWT expired\b/i.test(error.message ?? '')
}

/**
 * A request that carried the anon key instead of a signed-in token: supabase-js
 * sends it when the session's refresh did not land, or the session is gone.
 * PostgREST answers a refused anon caller 401 and a refused signed-in one 403,
 * so only the 403 says anything about this function. Every other request from
 * that phone is refused the same way, so the state belongs to the sign-in (the
 * Supabase logs show it), not to the workout tidy-up.
 */
function sentWithoutToken(status: number, error: { code?: string }): boolean {
  return status === 401 && error.code === '42501'
}

/**
 * A sync that outlived a switch to another account: it read for one account,
 * and by the time it asked, the phone was signed in as someone else. The
 * function refuses to tidy one account's workouts under another's id
 * (`94_activity_sessions.sql`), which is the check doing its job. The session
 * upserts, the hourly replace and the weigh-ins after it are refused too (row
 * policies, and the same check), and the next sync runs as the new account.
 */
function accountChanged(error: { code?: string; message?: string }): boolean {
  return error.code === '42501' && error.message === 'Health account changed'
}

/**
 * Writes one reading. Every statement is an upsert onto a key the provider
 * cannot collide with, so calling this twice with the same reading is
 * indistinguishable from calling it once.
 */
async function persist(
  userId: string,
  provider: ProviderId,
  reading: HealthReading,
  window: { from: string; to: string; withHours: boolean },
): Promise<{ weighInsWritten: number; sessionsReconciled: number }> {
  const days = async () => {
    // One request per row shape, as for sessions below.
    for (const batch of dayBatches(userId, provider, reading.days)) {
      const { error } = await supabase
        .from('activity_days')
        .upsert(batch, { onConflict: 'user_id,log_date' })
      if (error) throw error
    }
  }

  const sessions = async (): Promise<number> => {
    // Before the upsert, so a workout an app re-saved under a new id (Garmin
    // Connect does, on later syncs) takes over its old row instead of adding a
    // copy, and leftover copies go. An upsert alone only ever adds: one run
    // showed four times on Today. A failure costs only that tidying, so it is
    // reported and the upsert still goes ahead, unless the request never
    // arrived, went without a valid token, or was sent for an account the
    // phone has since left: the client's fetch already reports a host that
    // stays unreachable (lib/network.ts), the next sync sends a fresh token and
    // the current account, and none of these is news.
    let reconciled = 0
    if (reading.workouts.length > 0) {
      const span = workoutWindow(window.from, window.to)
      const { data, error, status } = await supabase.rpc('reconcile_activity_sessions', {
        p_provider: provider,
        p_from: span.from,
        p_to: span.to,
        p_sessions: workoutIdentities(reading.workouts),
        p_user_id: userId,
      })
      if (error) {
        if (
          !lostOnTheWay(status, error) &&
          !tokenExpired(status, error) &&
          !sentWithoutToken(status, error) &&
          !accountChanged(error)
        )
          reportError(error, { scope: 'health_reconcile', provider })
      } else if (typeof data === 'number') reconciled = data
    }

    // One request per row shape. See `sessionBatches` for why there can be more
    // than one, and for the rule that makes the difference.
    for (const batch of sessionBatches(userId, provider, reading.workouts)) {
      const { error } = await supabase
        .from('activity_sessions')
        .upsert(batch, { onConflict: 'user_id,provider,external_id' })
      if (error) throw error
    }
    return reconciled
  }

  const hours = async () => {
    // A duplicate source removed in Health can make an hour disappear. Replace
    // atomically, keeping identical rows rather than rewriting them each time.
    // An unavailable store or revoked access returns no readings. That is not
    // a measured empty window and must not clear the last good hourly shape.
    if (!window.withHours || (reading.days.length === 0 && reading.hours.length === 0)) return
    const { error } = await supabase.rpc('replace_activity_hours', {
      p_user_id: userId,
      p_from: window.from,
      p_to: window.to,
      p_hours: hourRows(reading.hours, window),
    })
    if (error) throw error
  }

  /**
   * Weigh-ins go through a function rather than an upsert, the one asymmetry
   * here. The three tables above are the sync's own; `weight_logs` is shared with
   * the user, and one row per day means the two authors compete for the same key
   * on every foreground.
   *
   * A reading the user typed always wins, which is a WHERE on the DO UPDATE that
   * PostgREST's `.upsert()` cannot express.
   *
   * The function writes for whoever sent the token, so it is told which
   * account these readings were read for. A sync that outlived a switch to
   * another account wrote the old account's weigh-ins into the new one.
   */
  const weights = async (): Promise<number> => {
    if (reading.weights.length === 0) return 0
    const { data, error } = await supabase.rpc('sync_weight_readings', {
      p_provider: provider,
      p_readings: reading.weights.map((weigh) => ({
        measured_on: weigh.date,
        weight_kg: weigh.kg,
        body_fat_pct: weigh.bodyFatPct,
      })),
      p_user_id: userId,
    })
    if (error) throw error
    return typeof data === 'number' ? data : 0
  }

  // Together rather than in turn. The four touch different tables with nothing
  // between them, and in turn a pass was four round trips long before Today
  // heard about any of it. One that fails still fails the pass, so its
  // fingerprint is not stored and the next pass sends all four again; the
  // others land meanwhile, where they used to be skipped.
  //
  // All four are waited for, whichever fails first. A pass that reported
  // itself over with a write still on the wire let the next pass start, and
  // the straggler could then land on top of the newer reading.
  const [, reconciled, , weighIns] = await Promise.allSettled([
    days(),
    sessions(),
    hours(),
    weights(),
  ]).then((results) =>
    results.map((result) => {
      if (result.status === 'rejected') throw result.reason
      return result.value
    }),
  )
  return {
    weighInsWritten: typeof weighIns === 'number' ? weighIns : 0,
    sessionsReconciled: typeof reconciled === 'number' ? reconciled : 0,
  }
}

/**
 * The two facts about the person that a provider needs and cannot know.
 *
 * `age` bands a heart rate, since the zones are fractions of an estimated
 * maximum. Without it every session was banded against a 40-year-old. Not
 * `ageFrom` alone, which returns 0 for a missing birth date, and 0 through
 * Tanaka is a maximum of 208.
 *
 * `basalKcal` splits a store's total energy into the active half that may extend
 * a budget and the resting half that may not. Null unless all four inputs are on
 * the profile, because a fallback would be a number invented on the client and
 * written as if a watch had measured it.
 */
async function personOf(
  queryClient: QueryClient,
  userId: string,
): Promise<{ age: number | null; basalKcal: number | null }> {
  // Two rows, because a body is spread over two tables: the parts that do not
  // change live on the profile, and the weight is the latest weigh-in, which is
  // where `compute_targets()` reads it from too. Through the cache, because a
  // launch asks for both for Today and Me at the same moment this sync starts.
  // A read that fails leaves the figure unknown rather than failing the sync:
  // without them a provider still has everything but the split and the zones.
  const [body, weighIns] = await Promise.all([
    queryClient
      .fetchQuery({
        queryKey: keys.profile(userId),
        queryFn: () => fetchProfile(userId),
        staleTime: PERSON_STALE_MS,
      })
      .catch(() => null),
    queryClient
      .fetchQuery({
        queryKey: keys.weighIns(userId),
        queryFn: () => fetchWeighIns(userId),
        staleTime: PERSON_STALE_MS,
      })
      .catch(() => []),
  ])

  const age = body?.birth_date ? ageFrom(body.birth_date) : null
  const weightKg = weighIns.at(-1)?.kg ?? null
  const sex = body?.sex

  const known =
    age != null &&
    weightKg != null &&
    body?.height_cm != null &&
    (sex === 'female' || sex === 'male')

  return {
    age,
    basalKcal: known
      ? Math.round(
          basalRate({
            sex,
            weightKg,
            heightCm: body.height_cm as number,
            age,
            // Ignored by `basalRate`: the multiplier belongs to maintenance, and a basal
            // figure is what splits a store's total.
            activity: 'sedentary',
          }),
        )
      : null,
  }
}

/**
 * Fingerprints of what the last pass on this device read, per account and
 * provider, one for each part of a reading.
 *
 * Every pass still writes, because the database is the record and a late edit
 * has to land. But a pass that read exactly what the one before it read moved
 * nothing, and refetching the day, the goals, the weigh-ins and the charts on
 * every launch and foreground for it doubled the requests a launch made.
 *
 * In parts, because a phone in a pocket reads new steps on nearly every
 * foreground and a new weigh-in about once a day. One fingerprint for the lot
 * called both changed, so the steps refetched the weigh-ins, the targets and
 * the charts that only a weigh-in moves.
 *
 * A hash rather than the reading, so no health data is left on the device by it.
 */
const lastRead = createMMKV({ id: 'ricecal-health-read' })

/**
 * Which parts of a pass differ from the last one over the same range: the days
 * and their hours, the workouts, and the weigh-ins. Each moves different
 * screens; see `invalidateAfterSync`.
 */
export type SyncChange = { movement: boolean; workouts: boolean; weights: boolean }

const EVERYTHING: SyncChange = { movement: true, workouts: true, weights: true }
const SYNC_PARTS = ['movement', 'workouts', 'weights'] as const

/**
 * The fingerprint of each part of a pass.
 *
 * The range is in the movement's, so the window sliding forward a day reads as
 * a change even when the days in both are the same: a new day has begun. A
 * workout and a weigh-in carry their own date, so a range in theirs only made
 * the first pass of every day refetch the weigh-ins, the targets and the
 * charts with nothing new read. One that slides out of the window changes the
 * list, and costs that one refetch.
 */
export function readingFingerprints(
  from: string,
  to: string,
  readings: readonly HealthReading[],
): Record<keyof SyncChange, string> {
  const print = (part: unknown) => fingerprintOf(JSON.stringify(part))
  return {
    movement: print([from, to, readings.map((reading) => [reading.days, reading.hours])]),
    workouts: print(readings.flatMap((reading) => reading.workouts)),
    weights: print(readings.flatMap((reading) => reading.weights)),
  }
}

/** cyrb53: 53 bits, plenty to tell one week of readings from the next. */
function fingerprintOf(text: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/**
 * Read a range from a provider and write it, a chunk at a time.
 *
 * Returns the number of days written, which is how a caller knows whether a
 * granted-looking permission produced anything: on iOS that is the only way,
 * since HealthKit will not say whether a read was denied. It also returns
 * whatever hardware named itself, so every sync keeps the device name current,
 * and which parts of the reading differed from the last pass over the same
 * range.
 */
export async function syncRange(
  queryClient: QueryClient,
  userId: string,
  provider: HealthProvider,
  from: string,
  to: string,
  onProgress?: (progress: SyncProgress) => void,
): Promise<{ days: number; deviceName: string | null; changed: SyncChange }> {
  // Once for the whole range rather than once per chunk. Neither can change
  // between two chunks of the same sync, and it is a round trip either way.
  const person = await personOf(queryClient, userId)

  const hourlyFrom = daysAgo(HOURLY_DAYS)
  const chunks = healthSyncChunks(from, to, hourlyFrom)
  let written = 0
  let done = 0
  // The latest chunk names the watch the user is actually wearing.
  let deviceName: string | null = null
  const total = chunks.length

  const readings: HealthReading[] = []
  let weighInsWritten = 0
  let sessionsReconciled = 0

  for (const chunk of chunks) {
    const reading = await provider.read(chunk.from, chunk.to, {
      withHours: chunk.withHours,
      ...person,
    })
    const stored = await persist(userId, provider.id, reading, chunk)
    weighInsWritten += stored.weighInsWritten
    sessionsReconciled += stored.sessionsReconciled
    readings.push(reading)
    written += reading.days.length
    if (reading.deviceName) deviceName = reading.deviceName
    done += 1
    onProgress?.({ done, total })
  }

  // Stored only once every chunk is written, so a pass that failed halfway is
  // never mistaken for one that landed.
  const key = `${userId}.${provider.id}`
  const seen = readingFingerprints(from, to, readings)
  const changed = { ...EVERYTHING }
  for (const part of SYNC_PARTS) {
    changed[part] = lastRead.getString(`${key}.${part}`) !== seen[part]
    if (changed[part]) lastRead.set(`${key}.${part}`, seen[part])
  }
  // The one fingerprint an earlier version kept for the whole reading.
  if (lastRead.contains(key)) lastRead.remove(key)
  // The server is the other witness for weigh-ins: it says how many readings
  // changed a row. The same reading can do that when the row it was refused
  // for has gone, as when a typed weigh-in is deleted and the scale's is
  // written in its place, moving the budget with nothing new read.
  if (weighInsWritten > 0) changed.weights = true
  // Likewise a copy removed from the lists with the same workouts read.
  if (sessionsReconciled > 0) changed.workouts = true

  return { days: written, deviceName, changed }
}

/**
 * One row per local hour. The night clocks go back has two 1am hours, and
 * Health Connect returns a bucket for each; sent as two rows, the upsert would
 * touch one row twice and Postgres refuses the whole statement, every sync, for
 * as long as that day is in the window.
 */
function hourRows(hours: readonly HourReading[], window: { from: string; to: string }) {
  const rows = new Map<
    string,
    {
      log_date: string
      hour: number
      steps: number
      active_kcal: number
      distance_m: number | null
    }
  >()
  for (const hour of hours) {
    // The server refuses the whole window for one hour outside it, and the
    // weigh-ins after it with it. iOS had such an hour (#201); one Android 1.1.5
    // phone sends one too, so the guard sits here for every provider.
    if (hour.date < window.from || hour.date > window.to) continue
    const key = `${hour.date}T${hour.hour}`
    const row = rows.get(key)
    if (row) {
      row.steps += hour.steps
      row.active_kcal += hour.activeKcal
      if (hour.distanceM != null) row.distance_m = (row.distance_m ?? 0) + hour.distanceM
    } else {
      rows.set(key, {
        log_date: hour.date,
        hour: hour.hour,
        steps: hour.steps,
        active_kcal: hour.activeKcal,
        distance_m: hour.distanceM,
      })
    }
  }
  // The hour's own checks, after the sum, since summing is what can overshoot.
  // This is a replacement, so there is no column to leave out: an hour whose
  // steps or energy is impossible is not sent, and an impossible distance is
  // sent as unread. Otherwise `replace_activity_hours` refuses the whole window
  // and the weigh-ins after it are skipped (see `impossible`).
  return [...rows.values()].flatMap((row) =>
    impossible(row.steps, 0, 100_000) || impossible(row.active_kcal, 0, 5000)
      ? []
      : [{ ...row, distance_m: impossible(row.distance_m, 0, 200_000) ? null : row.distance_m }],
  )
}

/** Split at the hourly cutoff so a longer backfill never writes extra old hours. */
export function healthSyncChunks(from: string, to: string, hourlyFrom: string) {
  const chunks: Array<{ from: string; to: string; withHours: boolean }> = []
  const cursor = new Date(`${from}T00:00:00`)
  const last = new Date(`${to}T00:00:00`)
  const hourlyStart = new Date(`${hourlyFrom}T00:00:00`)

  while (cursor <= last) {
    const chunkStart = dateKey(cursor)
    const chunkEnd = new Date(cursor)
    chunkEnd.setDate(chunkEnd.getDate() + CHUNK_DAYS - 1)
    // A chunk crossing the cutoff used to read and store up to 29 extra days
    // of hours. Every day still gets its totals, workouts and weigh-ins.
    if (cursor < hourlyStart && chunkEnd >= hourlyStart) {
      chunkEnd.setTime(hourlyStart.getTime())
      chunkEnd.setDate(chunkEnd.getDate() - 1)
    }
    const end = chunkEnd > last ? last : chunkEnd
    chunks.push({ from: chunkStart, to: dateKey(end), withHours: chunkStart >= hourlyFrom })
    cursor.setTime(end.getTime())
    cursor.setDate(cursor.getDate() + 1)
  }
  return chunks
}

async function noteSync(
  userId: string,
  provider: ProviderId,
  patch: {
    permissions?: string[]
    deviceName?: string | null
    backfilledFrom?: string
  },
): Promise<HealthConnection> {
  // The row comes back with the write, so the pass that moved the last sync
  // time can put it in the cache rather than asking for it again.
  const { data, error } = await supabase
    .from('health_connections')
    .upsert(
      {
        user_id: userId,
        provider,
        connected: true,
        last_synced_at: new Date().toISOString(),
        ...(patch.permissions ? { permissions: patch.permissions } : {}),
        ...(patch.deviceName ? { device_name: patch.deviceName } : {}),
        ...(patch.backfilledFrom ? { backfilled_from: patch.backfilledFrom } : {}),
      },
      { onConflict: 'user_id,provider' },
    )
    .select()
    .single()
  if (error) throw error
  return toConnection(data)
}

/**
 * What a sync can have moved, by the part of the reading that changed. Shared
 * by the connect and the incremental pass, because a list that drifted between
 * the two would refresh a screen after one kind of sync and not the other.
 *
 * - Days and hours: the day's movement, and the week strip's dots, since
 *   movement extends the budget. The budget on Today is the target plus what
 *   was burned, and reads both from here.
 * - Workouts: the session lists, and the group boards that show them.
 * - Weigh-ins: easy to miss. A synced weigh-in fires
 *   `weight_logs_sync_daily_goals`, so a sync can change the calorie target
 *   without anything in the app asking it to. It is a new point on the chart, a
 *   new "current weight" on Me and the goals screen, and a recomputed target
 *   under the dots. It also prices a body weight set (README, "A body weight
 *   movement lifts the body"), so the workouts go with it as they do for a
 *   typed one.
 *
 * The diary is on neither list: a day's meals and water are not the health
 * store's, though every pass that read one more step used to refetch them.
 * Nor are the charts on the first two, which draw food, water and weight.
 */
export function invalidateAfterSync(
  queryClient: QueryClient,
  userId: string,
  changed: SyncChange = EVERYTHING,
): void {
  if (changed.movement) {
    queryClient.invalidateQueries({ queryKey: keys.activityDays(userId) })
  }
  if (changed.workouts) {
    queryClient.invalidateQueries({ queryKey: keys.activitySessionsAll(userId) })
    invalidateGroupBoards(queryClient, userId)
  }
  if (changed.weights) {
    queryClient.invalidateQueries({ queryKey: keys.weighIns(userId) })
    queryClient.invalidateQueries({ queryKey: keys.goals(userId) })
    queryClient.invalidateQueries({ queryKey: keys.trendsAll(userId) })
    queryClient.invalidateQueries({ queryKey: keys.workoutsAll(userId) })
  }
  if (changed.movement || changed.weights) {
    queryClient.invalidateQueries({ queryKey: keys.dayMarksAll(userId) })
  }
}

/**
 * What each provider was last asked to read, on this device.
 *
 * MMKV rather than `health_connections.permissions`: a permission is granted to
 * an install, and the same account on a new phone has been asked nothing.
 *
 * The incremental pass does not ask for access, since it runs on every
 * foreground. So a release that starts reading a new type would be silently dead
 * for every existing install while working perfectly on a fresh one.
 *
 * The stored value is the list itself rather than a version number somebody has
 * to remember to bump.
 */
const asked = createMMKV({ id: 'ricecal-health-permissions' })

const fingerprint = (types: readonly string[]): string => [...types].sort().join(',')

const askedKey = (provider: ProviderId) => `asked.${provider}`

/**
 * Ask for anything this device has not been asked for, once. Stamped whatever
 * the answer: a refusal is a decision, and re-opening the sheet on the next
 * foreground is what makes people uninstall an app. The next change to the read
 * list asks again, which is the only time there is a new question.
 */
async function ensureAccess(userId: string, provider: HealthProvider): Promise<void> {
  const want = fingerprint(provider.readTypes)
  if (asked.getString(askedKey(provider.id)) === want) return

  const access = await provider.requestAccess()
  asked.set(askedKey(provider.id), want)

  // Recorded so the screens that explain a gap are explaining the current grant
  // rather than the one from before the list grew.
  await noteSync(userId, provider.id, { permissions: access.permissions })
}

export type ConnectResult = {
  granted: boolean
  /**
   * Days written. Zero after a granted-looking connect means iOS said no.
   */
  days: number
}

/**
 * Ask for access, then read the recent past. One mutation, because nobody taps
 * "connect" and then separately asks for their history; splitting them would put
 * an empty Activity tab between the sheet and the backfill.
 *
 * `access` is the one way to split them, and one caller needs it. Every write
 * here is `networkMode: 'online'`, so react-query holds this mutation paused
 * with no connection and the permission sheet, a purely local thing, never
 * appears. Survivable on the Activity tab, which can be left; not survivable in
 * onboarding, where App Review requires the step to lead to the request. So that
 * screen puts the sheet up itself and hands the answer here.
 */
export function useConnectHealth() {
  const userId = useUserId()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      provider: id,
      access: answered,
      onProgress,
    }: {
      provider: ProviderId
      /** A permission answer the caller already has. See the note above. */
      access?: AccessResult
      onProgress?: (progress: SyncProgress) => void
    }): Promise<ConnectResult> => {
      const provider = providerFor(id)

      const access = answered ?? (await provider.requestAccess())
      // Stamped here too, so the sync that follows a connect does not turn straight
      // round and ask again for the list it was just granted.
      asked.set(askedKey(id), fingerprint(provider.readTypes))
      if (!access.granted) return { granted: false, days: 0 }

      const from = daysAgo(BACKFILL_DAYS)
      const to = dateKey(new Date())

      // Recorded before the read, not after. Even a week's backfill is long enough to
      // be interrupted, and a connection that only existed once the read finished
      // would leave the user on the connect screen with a full database behind it.
      await noteSync(userId, id, { permissions: access.permissions })

      // The device name comes out of the reading rather than the API, because neither
      // store has a "what watch is this" call. It is whatever named itself on a
      // sample, and the backfill has already seen every one of them.
      const { days, deviceName } = await syncRange(
        queryClient,
        userId,
        provider,
        from,
        to,
        onProgress,
      )
      // Before the note, as in `useSyncHealth`.
      invalidateAfterSync(queryClient, userId)
      await noteSync(userId, id, { deviceName, backfilledFrom: from })

      return { granted: true, days }
    },

    onSuccess: (result, { provider }) => {
      /**
       * `granted: false` and `days: 0` are two failures wearing one empty tab, so
       * both are on the event. A refused sheet is a copy problem; a granted store
       * that returned nothing is a device problem, most often a simulator.
       */
      track('Health Connected', {
        provider,
        granted: result.granted,
        days: result.days,
      })
      if (result.granted) setPersonProps({ health_provider: provider })
    },
    // Settled, not succeeded. The connection is written before the backfill
    // so an interrupted one still leaves the account connected, and the cache
    // has to hear that too: it holds its answer for minutes, and a failed
    // backfill left it saying "not connected" over a row that was.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: keys.healthConnection(userId) })
    },
  })
}

/**
 * The incremental pass: the last seven days, re-read and upserted. A mutation so
 * the pull-to-refresh on Activity and the automatic pass share one
 * implementation and one set of invalidations.
 */
export function useSyncHealth() {
  const userId = useUserId()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (
      id: ProviderId,
    ): Promise<{ days: number; connection?: HealthConnection }> => {
      const provider = providerFor(id)

      const availability = await provider.isAvailable()
      if (!availability.ok) return { days: 0 }

      // Before the read, because a type this device has never been asked about returns
      // nothing rather than failing. Almost always a no-op: it touches the platform
      // only on the first pass after the read list has changed.
      await ensureAccess(userId, provider)

      const from = daysAgo(WINDOW_DAYS - 1)
      const to = dateKey(new Date())

      // The device name is refreshed on every pass, not only on connect. An account
      // that connected before a watch was paired would otherwise never learn its name,
      // so the settings screen would say "Apple Health" and never "Apple Watch".
      const { days, deviceName, changed } = await syncRange(queryClient, userId, provider, from, to)
      // As soon as the readings are in, not after the note below: Today waited
      // a round trip longer for steps that were already stored. And `syncRange`
      // has remembered this reading by now, so if the note failed first nothing
      // would ever refetch for it; the next pass reads the same and calls it
      // unchanged.
      invalidateAfterSync(queryClient, userId, changed)
      const connection = await noteSync(userId, id, { deviceName })
      return { days, connection }
    },

    onSuccess: ({ connection }) => {
      // The row carries the last sync time, which moves on every pass. It came
      // back with the write, so it goes into the cache as it is: invalidating
      // it instead was a request per foreground for a timestamp one settings
      // screen shows.
      if (connection) replaceCached(queryClient, keys.healthConnection(userId), connection)
    },
  })
}

const wanted = new Set<() => void>()

/**
 * Something on this phone just wrote energy into the health store (a workout
 * saved to Apple Health), so the budget hears it now rather than at the next
 * foreground: a workout's burn on Today beside a ring that has not moved reads
 * as a bug. Does nothing while health is not connected.
 */
export function requestHealthSync(): void {
  for (const listener of wanted) listener()
}

/**
 * Keeps a connected account in step, without anybody asking. Mounted once, high
 * in the tree, because it is a background rule about the account rather than
 * anything a screen owns.
 *
 * Runs on mount and on every foreground, throttled so flicking between apps is
 * not a request per switch. The throttle is a ref, because it must not cause a
 * render and it is read inside an effect that would otherwise re-subscribe.
 */
export function useHealthAutoSync(provider: ProviderId | null): {
  syncNow: () => void
  /**
   * A sync the user asked for is in flight, and not the automatic ones. The only
   * consumer is a `RefreshControl`, which while `refreshing` holds the scroll
   * view pushed down under its spinner: the automatic pass runs on mount, so
   * opening the Activity tab parked the header below the notch for the length of
   * the sync. An automatic pass reports itself in the header badge.
   */
  isSyncing: boolean
  /**
   * Any pass at all, automatic or asked for. For the header badge.
   */
  isBusy: boolean
} {
  const sync = useSyncHealth()
  const lastRun = useRef(0)
  // `Mutation.isPending` updates on the next render. This ref closes the frame
  // where a foreground event and a pull-to-refresh can both start the same
  // delete-and-replace pass before React has rendered that pending state.
  const running = useRef(false)
  // A pass asked for by `requestHealthSync` while one was already reading: that
  // one may have read before the write it was asked about, so one more follows.
  const again = useRef(false)
  const runRef = useRef<(force: boolean, urgent?: boolean) => void>(() => {})

  // Whether the pass in flight was asked for. State rather than a ref: the refresh
  // control has to re-render when it changes.
  const [forced, setForced] = useState(false)

  // The mutation object is a new identity on every render, so the effect below
  // would re-subscribe to AppState constantly if it depended on it. A ref holding
  // the current one keeps the effect's dependency list to the provider.
  const syncRef = useRef(sync)
  syncRef.current = sync

  const run = useCallback(
    (force: boolean, urgent = false) => {
      if (!provider) return
      if (running.current) {
        if (urgent) again.current = true
        return
      }
      const now = Date.now()
      if (!force && !urgent && now - lastRun.current < MIN_INTERVAL_MS) return
      lastRun.current = now
      running.current = true
      // After the guards, so a pull that was thrown away for want of a provider does
      // not leave the control spinning over nothing.
      if (force) setForced(true)
      // Fire and forget: a failed sync leaves the numbers as fresh as the last
      // successful pass, and the screen says when that was.
      //
      // `onSettled` rather than `onSuccess`, or a pull that fails leaves the
      // spinner running for ever.
      syncRef.current.mutate(provider, {
        onSettled: () => {
          running.current = false
          if (force) setForced(false)
          if (again.current) {
            again.current = false
            runRef.current(false, true)
          }
        },
      })
    },
    [provider],
  )
  runRef.current = run

  useEffect(() => {
    if (!provider) return
    run(false)

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') run(false)
    })
    const urgent = () => run(false, true)
    wanted.add(urgent)
    return () => {
      subscription.remove()
      wanted.delete(urgent)
    }
  }, [provider, run])

  // `forced` alone, not `forced && sync.isPending`. Both are set in the same event
  // handler and therefore batched into one render, so there is no frame where the
  // control is told to stop while the user is still holding it down.
  return { syncNow: () => run(true), isSyncing: forced, isBusy: sync.isPending }
}
