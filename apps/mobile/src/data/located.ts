import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { supabase } from '@/lib/supabase'
import { everyRow, unwrap } from './client'
import { keys } from './keys'
import { ENTRY_COLUMNS, type EntryRow, toEntry } from './mappers'
import { useUserId } from './session'
import type { Entry, EntryLocation } from './types'

/** An entry known to carry a location. */
export type LocatedEntry = Entry & { location: EntryLocation }

/**
 * How far back the food map and the picker's recent places read. A few years
 * of a meal or two a day tagged; past this the map's "All time" shows the
 * newest of them, which is what anybody looking at it wants.
 */
const LOCATED_LIMIT = 2000

/**
 * Exported for its test. Asked a page at a time: PostgREST answers at most
 * `max_rows` (1,000) whatever `limit` says, so one `.limit(2000)` read only the
 * newest 1,000 and the map's "All time" lost every older place without a word.
 */
export async function fetchLocated(userId: string): Promise<LocatedEntry[]> {
  const rows = await everyRow(
    (from, to) =>
      supabase
        .from('food_log_details')
        .select(ENTRY_COLUMNS)
        .eq('user_id', userId)
        // The partial index `food_logs_user_located_idx` serves exactly this.
        .not('latitude', 'is', null)
        .order('log_date', { ascending: false })
        .order('logged_at', { ascending: false })
        // A tiebreak, so two meals logged in the same instant cannot swap
        // places between one page's request and the next's.
        .order('id', { ascending: false })
        .range(from, to)
        .overrideTypes<EntryRow[], { merge: false }>(),
    { limit: LOCATED_LIMIT },
  )
  // The pages are separate reads, so a meal tagged between two of them pushes
  // the list down by one and the next page starts with a row already read.
  // Counted twice, it would double that place's meals until the next fetch.
  const seen = new Set<string>()
  return rows
    .filter((row) => {
      if (!row.id) return true
      if (seen.has(row.id)) return false
      seen.add(row.id)
      return true
    })
    .map(toEntry)
    .filter((entry): entry is LocatedEntry => Boolean(entry.location))
}

/**
 * Every entry this account tagged with where it was eaten, newest first
 * (README: Meal locations). One read for the food map's every period and for
 * the picker's recent places, rather than one per month: a few hundred rows
 * at most for nearly everyone, and the periods are then a filter rather than
 * a request each.
 *
 * `enabled` so a screen that has nothing to show yet (Locations off and no
 * tagged entry known) does not ask.
 */
export function useLocatedEntries({ enabled = true }: { enabled?: boolean } = {}) {
  const userId = useUserId()
  return useQuery({
    queryKey: keys.located(userId),
    queryFn: () => fetchLocated(userId),
    // Every write that can move a meal's place invalidates `located`, so an
    // answer is good until then; it is not persisted, so a launch fetches once.
    staleTime: Number.POSITIVE_INFINITY,
    enabled,
  })
}

/**
 * Whether this account has tagged any meal, for Today's map button while
 * Locations is off: one row's id from the partial index, not the entries.
 *
 * Kept for a day, since only a write that touches a location can change it and
 * those invalidate it. While Locations is on nobody reads this and nearly every
 * tag is written, some by a scan that finished with the app away, so turning it
 * off again asks afresh.
 */
export function useHasLocatedEntries({ enabled = true }: { enabled?: boolean } = {}) {
  const userId = useUserId()
  const queryClient = useQueryClient()

  useEffect(() => {
    if (enabled) return
    // Stale rather than removed: turning Locations off keeps drawing the last
    // answer until the new one lands.
    queryClient.invalidateQueries({ queryKey: keys.locatedAny(userId), refetchType: 'none' })
  }, [enabled, userId, queryClient])

  return useQuery({
    queryKey: keys.locatedAny(userId),
    staleTime: 24 * 60 * 60_000,
    queryFn: async () => {
      const rows = unwrap(
        await supabase
          .from('food_logs')
          .select('id')
          .eq('user_id', userId)
          .not('latitude', 'is', null)
          .limit(1),
      )
      return rows.length > 0
    },
    enabled,
  })
}
