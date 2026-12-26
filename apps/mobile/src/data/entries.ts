import { useMutation, useQueryClient } from '@tanstack/react-query'

import { dateOffset, type LogMethod, track } from '@/lib/analytics'
import { noteMealLoggedHere } from '@/lib/mealsLogged'
import { autoTagLocation, autoTagWanted, recordMealForLocationsOffer } from '@/lib/places'
import { recordMealLogged } from '@/lib/rating'
import { supabase } from '@/lib/supabase'
import { replaceCached, today, unwrap, unwrapOne } from './client'
import { invalidateEatenTotals, invalidateEntryPosts, keys } from './keys'
import { locationColumns } from './mappers'
import { removeMealPhoto } from './photos'
import { useUserId } from './session'
import { type LogSnapshot, snapshotColumns } from './snapshot'
import type { DayLog, EntryLocation, EntrySource, IconRef } from './types'
import { toDbSource } from './types'

/**
 * Writes to `food_logs`.
 */

export type LogInput = {
  /**
   * The row's id, minted once by a caller that may send the meal again, so a
   * save whose reply was lost lands on the same row rather than add a second.
   */
  id?: string
  /**
   * What this entry is: the name, the numbers and the portion, taken at the moment
   * of logging. Built by one of the three builders in `snapshot.ts`, never
   * assembled at a call site, because the portion is easy to count twice.
   */
  snapshot: LogSnapshot
  quantity?: number
  note?: string
  source?: EntrySource
  photoPath?: string
  /**
   * An illustration for this row, when the user picked one before adding. Most of
   * the catalogue has no drawing, so a dish added from the list arrives blank.
   * Mutually exclusive with `photoPath`; a check constraint refuses both.
   */
  icon?: IconRef
  /** The day it counts towards. Defaults to the day being viewed. */
  logDate: string
  /**
   * Where it was eaten (README: Meal locations). A location is written with
   * the row. `null` is "no location", which the composing screen sends when
   * the user removed the automatic one. Absent is the automatic tag, when the
   * user has it on: applied after the insert (`tagAfterInsert`), so saving a
   * meal never waits on the GPS.
   */
  location?: EntryLocation | null
  /**
   * How the user got here, for analytics and nothing else. Separate from
   * `source`, which is a column about how the numbers were obtained, where this
   * is about which door the user came through. Widening the enum would be a
   * migration, four views and a generated type for a report.
   */
  method?: LogMethod
}

/** What each database source means when nothing more specific was passed. */
const METHOD_FOR_SOURCE: Record<EntrySource, LogMethod> = {
  search: 'search',
  quickAdd: 'quick_add',
  camera: 'camera',
  text: 'describe',
  voice: 'describe',
  import: 'quick_add',
}

export function useLogFood() {
  const userId = useUserId()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: LogInput) => {
      const result = await supabase
        .from('food_logs')
        .insert({
          ...(input.id ? { id: input.id } : {}),
          user_id: userId,
          ...snapshotColumns(input.snapshot),
          quantity: input.quantity ?? 1,
          note: input.note,
          source: toDbSource(input.source ?? 'search'),
          photo_path: input.photoPath,
          log_date: input.logDate,
          // Cast for the same reason as in `useUpdateEntry`:
          // `database.types.ts` is generated from a running local stack and
          // does not know these columns until `pnpm db:types` runs against the
          // migration that adds them.
          ...((input.icon
            ? { icon_set: input.icon.set, icon_name: input.icon.name }
            : {}) as object),
          ...(input.location ? locationColumns(input.location) : {}),
        })
        .select('id')
        .single()
      // Already there: an earlier try was saved and only its reply was lost.
      if (input.id && result.error?.code === '23505') return { id: input.id }
      return unwrapOne(result)
    },
    onSuccess: (row, input) => {
      const autoTag = input.location === undefined && autoTagWanted(userId, input.logDate)
      // On success rather than at the tap, unlike the scan paths: this write is
      // one statement and there is no optimistic row standing in for it, so a
      // failure here means no meal was logged at all.
      track('Meal Logged', {
        method: input.method ?? METHOD_FOR_SOURCE[input.source ?? 'search'],
        date_offset: dateOffset(input.logDate, today()),
        ...(input.location || autoTag ? { located: true } : {}),
      })
      if (autoTag) void tagAfterInsert(queryClient, userId, row.id, input.logDate)
      // Beside the event and for the same reason: this is the moment a meal
      // exists. It counts towards the rating prompt's milestone and may put the
      // sheet on screen a beat later. Synchronous and cannot throw, so nothing
      // below it is at risk. See `lib/rating`.
      recordMealLogged(userId)
      noteMealLoggedHere()
      recordMealForLocationsOffer(userId)
      queryClient.invalidateQueries({ queryKey: keys.day(userId, input.logDate) })
      // Auto post may have published this entry in the same transaction.
      invalidateEntryPosts(queryClient, userId)
      // And the search panel's "My foods" tab, whose whole content is the
      // newest of these. Invalidated on the write rather than left to go stale,
      // because the common way back into that list is straight after using it:
      // add a dish, notice the portion was wrong, come back.
      queryClient.invalidateQueries({ queryKey: keys.recentFoods(userId) })
      // A first entry can start a streak, and both feed the badges.
      queryClient.invalidateQueries({ queryKey: keys.streak(userId) })
      if (input.location) queryClient.invalidateQueries({ queryKey: keys.locatedAny(userId) })
      invalidateEatenTotals(queryClient, userId)
    },
  })
}

/**
 * Deletes the photo of a meal that was refused and not sent again: nothing else
 * points at it. Only once the row is known not to be there, since a save whose
 * reply was lost needs its photo.
 */
export async function forgetRefusedPhoto(id: string, photoPath: string): Promise<void> {
  const { data, error } = await supabase.from('food_logs').select('id').eq('id', id).maybeSingle()
  if (!error && !data) await removeMealPhoto(photoPath)
}

/**
 * The automatic tag, onto a meal that has just been saved: where the phone is,
 * named by its own geocoder (README: Meal locations). The fix is usually
 * cached from a moment ago and lands at once; a slow one lands seconds later
 * and the row picks it up on the refetch.
 *
 * Only onto a row still without a place, so a place the user picked in the
 * meantime is never overwritten. Never throws: the meal is saved either way,
 * and a meal outranks its address.
 */
async function tagAfterInsert(
  queryClient: ReturnType<typeof useQueryClient>,
  userId: string,
  id: string,
  logDate: string,
): Promise<void> {
  try {
    const location = await autoTagLocation(userId, logDate)
    if (!location) return
    const { error } = await supabase
      .from('food_logs')
      .update(locationColumns(location))
      .eq('id', id)
      .eq('user_id', userId)
      .is('latitude', null)
    if (error) return
    queryClient.invalidateQueries({ queryKey: keys.day(userId, logDate) })
    queryClient.invalidateQueries({ queryKey: keys.located(userId) })
  } catch {
    // Untagged, which is what Locations off would have been.
  }
}

/**
 * Which parts of an entry a patch actually moves, sent with `Entry Updated`
 * rather than the values. The report is about whether the catalogue offers the
 * right portions, which the field names answer; the numbers would only add a
 * calorie count to a table that has no business holding one.
 */
function changedFields(patch: EntryPatch): string[] {
  const changed: string[] = []
  if (patch.when !== undefined) changed.push('when')
  if (patch.quantity !== undefined) changed.push('quantity')
  if (patch.plateQuantity !== undefined) changed.push('plate')
  if (patch.servingId !== undefined || patch.servingFactor !== undefined) changed.push('serving')
  if (patch.name !== undefined) changed.push('name')
  if (patch.note !== undefined) changed.push('note')
  if (patch.icon !== undefined) changed.push('icon')
  if (patch.photoPath !== undefined) changed.push('photo')
  if (patch.overrides !== undefined) changed.push('overrides')
  if (patch.location !== undefined) changed.push('location')
  return changed
}

export type EntryPatch = {
  id: string
  /**
   * The day this entry is on NOW, which is what has to be invalidated. Not the
   * day it is being moved to — see `when`.
   */
  logDate: string
  /**
   * When this was eaten, and both columns of it. `log_date` is the day the entry
   * counts towards and `logged_at` is the instant; sent alone, the timestamp
   * moves the row inside a day it never left, and the date moves it to a day
   * whose ordering still reads off the old afternoon.
   *
   * Moving the date makes this more than an edit: the entry leaves one day's
   * totals and joins another's, so `onSuccess` invalidates both and the streak,
   * which an emptied day can break.
   */
  when?: { logDate: string; loggedAt: string }
  quantity?: number
  /**
   * How much of the plate was eaten, for an entry broken into ingredients. It
   * scales the sum of the parts in `food_log_details`, which reads no
   * `quantity` at all while there are parts.
   */
  plateQuantity?: number
  /**
   * A different portion, and all three columns of it. The id alone is a dangling
   * note, since `food_servings` is in D1 and no view joins to it. What the entry
   * counts is `base_* x serving_factor x quantity`, so sending the id and keeping
   * the factor changes the row's label and not its arithmetic.
   */
  servingId?: string
  servingLabel?: string
  servingFactor?: number
  /**
   * What one base serving weighs and holds, written when a portion change is
   * about to drop the label that said so. See `food_logs.serving_ml`.
   */
  servingGrams?: number
  servingMl?: number
  note?: string | null
  /**
   * What this entry is called. Written to `display_label`, which sits over the
   * catalogue row's own name, so renaming a plate never renames the dish for
   * anyone else who logged it.
   */
  name?: string
  /**
   * An illustration for this row, overriding whatever the food carries. `null`
   * clears it. On the entry rather than the food, because `foods` is shared and
   * read-only to users.
   */
  icon?: IconRef | null
  /**
   * A photo for this row, already uploaded: the key `uploadMealPhoto` returned. A
   * row carries a photo or an icon and never both, and a check constraint refuses
   * both, so this clears the icon columns in the same statement and `icon` clears
   * this one.
   */
  photoPath?: string
  /**
   * What is on the row NOW, so that whichever of the two above replaces it can
   * delete the object it leaves behind. Nothing else reads it.
   */
  currentPhotoPath?: string
  /**
   * Figures the user typed for this entry, each overriding what the catalogue
   * computes. `null` clears one and goes back to the computed number; omitting a
   * field leaves whatever is stored alone.
   */
  overrides?: {
    kcal?: number | null
    carbs?: number | null
    protein?: number | null
    fat?: number | null
  }
  /**
   * Where it was eaten. `null` removes it; omitted leaves it alone. Always all
   * six columns, since a check constraint refuses part of a location.
   */
  location?: EntryLocation | null
}

export function useUpdateEntry() {
  const userId = useUserId()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      id,
      when,
      quantity,
      plateQuantity,
      servingId,
      servingLabel,
      servingFactor,
      servingGrams,
      servingMl,
      note,
      name,
      icon,
      photoPath,
      currentPhotoPath,
      overrides,
      location,
    }: EntryPatch) => {
      /**
       * The old object is orphaned when either kind of picture takes its place.
       * `photoPath !== currentPhotoPath`, because a patch carrying the key it
       * already has is not a replacement and deleting that object blanks the row.
       */
      const replacesPhoto =
        Boolean(currentPhotoPath) &&
        (Boolean(icon) || (Boolean(photoPath) && photoPath !== currentPhotoPath))

      const row = unwrapOne(
        await supabase
          .from('food_logs')
          .update({
            // Both or neither, for the reason on `when`.
            ...(when === undefined ? {} : { log_date: when.logDate, logged_at: when.loggedAt }),
            ...(quantity === undefined ? {} : { quantity }),
            ...(plateQuantity === undefined ? {} : { plate_quantity: plateQuantity }),
            ...(servingId === undefined ? {} : { serving_id: servingId }),
            // The two that make a portion change count for anything. Sent
            // separately from the id rather than folded into it, because
            // `serving_id` is nullable and soft while these two are what the
            // day's arithmetic reads.
            ...(servingLabel === undefined ? {} : { serving_label: servingLabel }),
            ...(servingFactor === undefined ? {} : { serving_factor: servingFactor }),
            ...(servingGrams === undefined ? {} : { serving_grams: servingGrams }),
            ...(servingMl === undefined ? {} : { serving_ml: servingMl }),
            ...(note === undefined ? {} : { note }),
            ...(name === undefined ? {} : { display_label: name }),
            // Both columns together: a check constraint refuses half an icon, and
            // `null` is how the row goes back to the food's own.
            //
            // Cast because `database.types.ts` is generated from a running local
            // stack and does not know these columns until `pnpm db:reset &&
            // pnpm db:types` runs against the migration that adds them.
            ...((icon === undefined
              ? {}
              : {
                  icon_set: icon?.set ?? null,
                  icon_name: icon?.name ?? null,
                  ...(replacesPhoto ? { photo_path: null } : {}),
                }) as object),
            // A photo and an icon cannot be on the row together, so this nulls the icon
            // columns in the same statement rather than trusting the caller to have sent
            // `icon: null` alongside. Written after the block above, so a patch carrying both
            // resolves to the photo rather than to a constraint violation.
            ...((photoPath === undefined
              ? {}
              : { photo_path: photoPath, icon_set: null, icon_name: null }) as object),
            // Typed figures, same cast and same reason as the icon columns
            // above: generated types do not know a column until the migration
            // that adds it has been reset into the local stack.
            ...((overrides === undefined
              ? {}
              : {
                  ...(overrides.kcal === undefined ? {} : { override_kcal: overrides.kcal }),
                  ...(overrides.carbs === undefined ? {} : { override_carbs_g: overrides.carbs }),
                  ...(overrides.protein === undefined
                    ? {}
                    : { override_protein_g: overrides.protein }),
                  ...(overrides.fat === undefined ? {} : { override_fat_g: overrides.fat }),
                }) as object),
            ...(location === undefined ? {} : locationColumns(location)),
          })
          .eq('id', id)
          .eq('user_id', userId)
          .select('id')
          .single(),
      )

      // After the row, not before: an object deleted for a row that then failed
      // to update leaves an entry pointing at nothing. Same order as
      // `useRemoveEntry`, for the same reason.
      if (replacesPhoto && currentPhotoPath) await removeMealPhoto(currentPhotoPath)

      return row
    },
    onSuccess: (_row, patch) => {
      // Feed cards read this entry's current figures and drawing. A removed
      // photo needs the old card discarded at once; other edits can refetch.
      if (patch.photoPath !== undefined || (patch.icon !== undefined && patch.currentPhotoPath)) {
        void queryClient
          .cancelQueries({ queryKey: keys.social(userId) })
          .then(() => queryClient.resetQueries({ queryKey: keys.social(userId) }))
      } else {
        invalidateEntryPosts(queryClient, userId, { edited: true })
      }
      if (patch.location !== undefined)
        queryClient.invalidateQueries({ queryKey: keys.locatedAny(userId) })
      track('Entry Updated', { changed: changedFields(patch) })
      queryClient.invalidateQueries({ queryKey: keys.day(userId, patch.logDate) })
      // The day it moved TO, when it moved. Without this the meal arrives on a
      // day whose cached answer was worked out before it got there — and if that
      // day happens to be the one on screen, it simply does not appear.
      if (patch.when && patch.when.logDate !== patch.logDate) {
        queryClient.invalidateQueries({ queryKey: keys.day(userId, patch.when.logDate) })
        // A day emptied by the move can break a streak, and a day filled by it
        // can start one. No other kind of patch can change which days have
        // entries on them, which is why this is not unconditional.
        queryClient.invalidateQueries({ queryKey: keys.streak(userId) })
      }
      invalidateEatenTotals(queryClient, userId)
      // The search panel's "Past" tab, which draws each dish's name, picture
      // and calories, and logs it again at the portion it was last eaten at.
      // A rename or a new picture is read now. Any other edit (a portion, typed
      // figures) only marks it stale for the next time the panel opens: the
      // stepper is debounced to one write and is still the most frequent patch
      // there is, and re-reading two hundred rows on each would be a refetch
      // per tap. Left fresh, the tab offered the meal at its old calories.
      queryClient.invalidateQueries({
        queryKey: keys.recentFoods(userId),
        refetchType:
          patch.name !== undefined || patch.icon !== undefined || patch.photoPath !== undefined
            ? 'active'
            : 'none',
      })
      // A photo taken off or replaced is no longer one the sweep is about to take.
      if (patch.photoPath !== undefined) {
        queryClient.invalidateQueries({ queryKey: keys.photoRemovals(userId) })
      }
    },
  })
}

export function useRemoveEntry() {
  const userId = useUserId()
  const queryClient = useQueryClient()

  return useMutation({
    // `logDate` is not read here: it is what `onMutate` and `onSettled` need to find
    // the day this row belongs to. `source` is read by neither, and is carried so the
    // analytics event can say which kind of entry was thrown away, which is the
    // closest thing the app has to a quality signal on the scan cascade that does not
    // involve reading anybody's diary. `shared` is false only when the caller has
    // checked that the meal has no feed post.
    mutationFn: async ({
      id,
      photoPath,
    }: {
      id: string
      logDate: string
      photoPath?: string
      source?: EntrySource
      shared?: boolean
    }) => {
      unwrap(
        await supabase.from('food_logs').delete().eq('id', id).eq('user_id', userId).select('id'),
      )
      // After the row, not before: an object deleted for a row that then fails
      // to delete leaves an entry pointing at nothing.
      if (photoPath) await removeMealPhoto(photoPath)
    },
    // Undo has to look instant — it is offered in a toast that is already
    // fading, and a row that lingers reads as the undo not having worked.
    onMutate: async ({ id, logDate }) => {
      await queryClient.cancelQueries({ queryKey: keys.day(userId, logDate) })
      const previous = queryClient.getQueryData<DayLog>(keys.day(userId, logDate))
      if (previous) {
        queryClient.setQueryData(keys.day(userId, logDate), {
          ...previous,
          entries: previous.entries.filter((entry) => entry.id !== id),
        })
      }
      return { previous, queryKey: keys.day(userId, logDate) }
    },
    onError: (_error, variables, context) => {
      if (context?.previous) {
        replaceCached(queryClient, keys.day(userId, variables.logDate), context.previous)
      }
    },
    // On success rather than on settled: an optimistic removal that the server
    // refused puts the row back, and counting that as a deletion would report
    // a failed request as a user throwing their meal away.
    onSuccess: (_data, { source, shared }) => {
      track('Entry Deleted', { source: source ?? 'unknown' })
      // Its feed post left with it. Not awaited, so the delete never waits on a
      // feed refetch, and skipped for a meal known to have no post.
      if (shared !== false) {
        void queryClient
          .cancelQueries({ queryKey: keys.social(userId) })
          .then(() => queryClient.resetQueries({ queryKey: keys.social(userId) }))
      }
    },
    onSettled: (_data, _error, { logDate }) => {
      queryClient.invalidateQueries({ queryKey: keys.day(userId, logDate) })
      // A deleted meal leaves the "My foods" list too. It is the one write that
      // can take a row OUT of it, and a list still offering a meal the user has
      // just thrown away is the app arguing with them.
      queryClient.invalidateQueries({ queryKey: keys.recentFoods(userId) })
      queryClient.invalidateQueries({ queryKey: keys.streak(userId) })
      // It may have been the only one with a place.
      queryClient.invalidateQueries({ queryKey: keys.locatedAny(userId) })
      invalidateEatenTotals(queryClient, userId)
    },
  })
}
