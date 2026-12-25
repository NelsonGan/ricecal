import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { TablesUpdate } from '@/lib/database.types'
import type { BodyInput } from '@/lib/nutrition'
import { ageFrom } from '@/lib/nutrition'
import { supabase } from '@/lib/supabase'
import { OWN_WRITES_STALE_MS, replaceCached, today, unwrapMaybe, unwrapOne } from './client'
import { keys } from './keys'
import { useIdentity, useUserId } from './session'
import type { ActivityLevel, Profile, Sex, Units } from './types'
import { fromDbActivity, toDbActivity } from './types'

/**
 * The signed-in user's profile row.
 *
 * Created by the `on_auth_user_created` trigger, so it exists from the instant
 * the account does — this never has to handle "no row yet", only "not loaded
 * yet". `maybeSingle` rather than `single` all the same: a profile deleted out
 * from under the app is a null to route on, not an exception to crash on.
 */
export async function fetchProfile(userId: string) {
  return unwrapMaybe(await supabase.from('profiles').select('*').eq('id', userId).maybeSingle())
}

export function useProfile() {
  const { userId } = useIdentity()

  return useQuery({
    queryKey: keys.profile(userId ?? 'anonymous'),
    enabled: Boolean(userId),
    queryFn: () => fetchProfile(userId as string),
    staleTime: OWN_WRITES_STALE_MS,
  })
}

/**
 * Records announcements as seen, and switches on what the first one shown
 * enables, in one statement (`see_announcements`, 98_announcements.sql).
 *
 * Null when every id was already seen, by this phone or another, in which case
 * nothing was switched. The list is the server's to append to: the client has
 * no grant on the column, so two phones claiming different ids cannot drop
 * each other's.
 */
export async function seeAnnouncements(
  ids: string[],
  enables: { autoPostFoods?: boolean } = {},
): Promise<Profile | null> {
  return unwrapMaybe(
    await supabase
      .rpc('see_announcements', { p_ids: ids, p_auto_post_foods: enables.autoPostFoods })
      .maybeSingle(),
  )
}

/**
 * Marks a card's announcements seen the moment it is on screen, applying what
 * each enables, and puts the row the server returns into the cache. One call
 * per announcement, in order: the server applies a switch only when the call's
 * id is new to the account, so a card that folds an older one (see
 * `withMissed`) never turns the older one's switch back on for somebody who
 * already saw it.
 *
 * In-flight profile reads are cancelled first, as `useUpdateProfile` does: one
 * that read the row before this write and landed after it would put the old
 * row back, and Edit profile would show the switch off while the server has it
 * on. With nothing claimed (seen elsewhere already) the cache is out of date,
 * so it is refetched instead.
 */
export function useSeeAnnouncement() {
  const userId = useUserId()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (claims: { id: string; enables?: { autoPostFoods?: boolean } }[]) => {
      // The last answer holds every earlier one, since they run in turn. When
      // the last claimed nothing, an earlier row may be missing its id, so the
      // profile is refetched instead.
      let profile: Profile | null = null
      for (const claim of claims) profile = await seeAnnouncements([claim.id], claim.enables)
      return profile
    },
    onSuccess: async (profile) => {
      const key = keys.profile(userId)
      if (!profile) {
        await queryClient.invalidateQueries({ queryKey: key })
        return
      }
      await queryClient.cancelQueries({ queryKey: key })
      replaceCached(queryClient, key, profile)
    },
  })
}

/** The fields onboarding and the settings screens can write. */
export type ProfilePatch = {
  displayName?: string
  /**
   * A key in R2, never a URL — the key `uploadAvatar` returned. `null` clears
   * the picture and goes back to the stock figure.
   *
   * Storing the key is what makes the storage provider a detail: it changed
   * once already, and a column full of URLs would have been a migration over
   * every row rather than a different base to sign against.
   */
  avatarPath?: string | null
  isPrivate?: boolean
  autoPostFoods?: boolean
  autoPostWorkouts?: boolean
  sex?: Sex
  birthDate?: string
  heightCm?: number
  targetWeightKg?: number
  activity?: ActivityLevel
  foodStyles?: string[]
  referralSource?: string
  timezone?: string
}

function toRow(patch: ProfilePatch): TablesUpdate<'profiles'> {
  // Undefined keys are dropped rather than sent as null: a partial update must
  // not blank a column the caller never mentioned.
  const row: TablesUpdate<'profiles'> = {}
  if (patch.displayName !== undefined) row.display_name = patch.displayName
  if (patch.avatarPath !== undefined) row.avatar_path = patch.avatarPath
  if (patch.isPrivate !== undefined) row.is_private = patch.isPrivate
  if (patch.autoPostFoods !== undefined) row.auto_post_foods = patch.autoPostFoods
  if (patch.autoPostWorkouts !== undefined) row.auto_post_workouts = patch.autoPostWorkouts
  if (patch.sex !== undefined) row.sex = patch.sex
  if (patch.birthDate !== undefined) row.birth_date = patch.birthDate
  if (patch.heightCm !== undefined) row.height_cm = patch.heightCm
  if (patch.targetWeightKg !== undefined) row.target_weight_kg = patch.targetWeightKg
  if (patch.activity !== undefined) row.activity_level = toDbActivity(patch.activity)
  if (patch.foodStyles !== undefined) row.food_styles = patch.foodStyles
  if (patch.referralSource !== undefined) row.referral_source = patch.referralSource
  if (patch.timezone !== undefined) row.timezone = patch.timezone
  return row
}

/**
 * Writes the profile, and refreshes the budget with it.
 *
 * A body change recomputes `daily_goals` inside the database (the trigger in
 * `80_goals_sync.sql`), so the targets in the cache are stale the moment this
 * returns. Invalidating them here rather than at each call site is what keeps
 * the ring on Today honest after an edit three screens away.
 */
export function useUpdateProfile() {
  const userId = useUserId()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (patch: ProfilePatch) =>
      unwrapOne(
        await supabase.from('profiles').update(toRow(patch)).eq('id', userId).select('*').single(),
      ),
    /**
     * The patch lands in the cache before the request leaves.
     *
     * Two things need it. The onboarding steps read their own selected state
     * back out of the profile, so without this a tap on a choice card shows
     * nothing at all until the round trip finishes. And a patch computed from
     * the current value — the food style chips, which toggle against
     * `food_styles` — reads the previous answer from exactly this cache: two
     * quick taps that both start from the server's copy means the second
     * silently drops the first.
     */
    onMutate: async (patch: ProfilePatch) => {
      const key = keys.profile(userId)
      // A fetch already in flight would resolve after this and put the old row
      // back, which looks like the tap undoing itself.
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<Profile>(key)
      if (previous) queryClient.setQueryData<Profile>(key, { ...previous, ...toRow(patch) })
      return { previous, queryKey: key }
    },
    onError: (_error, _patch, context) => {
      // Back to what the server last said, so a screen never goes on claiming
      // an answer that was never stored.
      if (context?.previous) replaceCached(queryClient, keys.profile(userId), context.previous)
      // And read again: a second change made while this one was out starts from
      // it, so what that one puts back may be a change that failed too.
      queryClient.invalidateQueries({ queryKey: keys.profile(userId) })
    },
    onSuccess: (profile: Profile) => {
      replaceCached(queryClient, keys.profile(userId), profile)
      queryClient.invalidateQueries({ queryKey: keys.goals(userId) })
    },
  })
}

/**
 * A stored profile as the nutrition maths wants it.
 *
 * Three screens need this and each was building it inline, complete with its own
 * copy of the activity spelling ternary. Null when the profile is not complete
 * enough to compute anything: a budget derived from a missing height is a number
 * with no meaning, and `null` makes the caller say what to show instead.
 *
 * `overrides` is for the goals screen, which shows what a plan WOULD cost before
 * the profile carrying it has been saved. Everywhere else the stored row is the
 * answer and the argument is left out.
 */
export function bodyFrom(
  profile: Profile | null | undefined,
  weightKg: number | undefined,
  overrides?: { targetWeightKg?: number | null },
): BodyInput | null {
  if (!profile || !weightKg || !profile.sex || !profile.height_cm || !profile.birth_date)
    return null

  // Null and undefined part company here. A profile with no target weight has
  // never had one and the budget reads that as maintenance; an override the
  // caller did not mention is one they have no opinion about, and the stored
  // value stands.
  const stored = profile.target_weight_kg == null ? null : Number(profile.target_weight_kg)
  const target = overrides?.targetWeightKg !== undefined ? overrides.targetWeightKg : stored

  return {
    sex: profile.sex,
    weightKg,
    heightCm: Number(profile.height_cm),
    age: ageFrom(profile.birth_date),
    activity: profile.activity_level ? fromDbActivity(profile.activity_level) : 'sedentary',
    targetWeightKg: target,
  }
}

/** Everything onboarding collected, in the client's own spelling. */
export type OnboardingAnswers = ProfilePatch & {
  /** Becomes the first weigh-in. There is no `weight_kg` on `profiles`. */
  weightKg: number
  /**
   * Asked on the first screen and written to `user_settings`, not `profiles`.
   *
   * It is a display preference rather than a fact about the body: the database
   * stores kilograms and centimetres whatever this says, and every screen
   * converts on the way out. See `features/progress/units.ts`.
   */
  units: Units
  /**
   * The budget, and only when the user changed it on the target step.
   *
   * Absent leaves it to the recompute trigger, which is what fires off the
   * weigh-in below. Present is written after everything else, flagged
   * `is_custom` so the trigger reads the flag and stops.
   */
  targets?: { kcal: number; carbs: number; protein: number; fat: number }
  /**
   * Every announcement this build carries, marked seen before the account is
   * finished: news about a change is for people who used the app before it.
   */
  seenAnnouncements?: string[]
}

/**
 * Writes the whole of onboarding, and marks it done. The questions come before
 * the account, so this is the one write the flow makes.
 *
 * Ordered rather than parallel, and the order is the point:
 *
 * 1. The profile. `compute_targets()` reads sex, birth date, height, activity and
 *    goal, so all of them have to be in place first. The units ride along with
 *    it: a different table, no bearing on the budget, and always an update, since
 *    the signup trigger seeds the row.
 * 2. The weigh-in, which is what asks: the trigger recomputes `daily_goals` from
 *    the newest reading, so a budget exists from here on.
 * 3. A hand-set budget, if the target step produced one. It has to come after
 *    the weigh-in: that write is what fires the recompute, and a custom row
 *    written before it would be overwritten by the trigger's own INSERT ... ON
 *    CONFLICT, which only skips rows already flagged.
 * 4. `onboarded_at`, last, because it is what the router reads. Set first, a
 *    failure strands the user in the app with no budget and no way back.
 */
export function useFinishOnboarding() {
  const userId = useUserId()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      weightKg,
      units,
      targets,
      seenAnnouncements: seen,
      ...patch
    }: OnboardingAnswers) => {
      unwrapOne(
        await supabase.from('profiles').update(toRow(patch)).eq('id', userId).select('id').single(),
      )

      // Before `onboarded_at`, so no launch can find the account finished and
      // its announcements still due. A retry finds them seen, which is fine.
      if (seen?.length) await seeAnnouncements(seen)

      unwrapOne(
        await supabase
          .from('user_settings')
          .update({ units })
          .eq('user_id', userId)
          .select('user_id')
          .single(),
      )

      unwrapOne(
        await supabase
          .from('weight_logs')
          .upsert(
            { user_id: userId, measured_on: today(), weight_kg: weightKg },
            { onConflict: 'user_id,measured_on' },
          )
          .select('measured_on')
          .single(),
      )

      if (targets) {
        unwrapOne(
          await supabase
            .from('daily_goals')
            .upsert(
              {
                user_id: userId,
                effective_from: today(),
                kcal: targets.kcal,
                carbs_g: targets.carbs,
                protein_g: targets.protein,
                fat_g: targets.fat,
                is_custom: true,
              },
              { onConflict: 'user_id,effective_from' },
            )
            .select('user_id')
            .single(),
        )
      }

      return unwrapOne(
        await supabase
          .from('profiles')
          .update({ onboarded_at: new Date().toISOString() })
          .eq('id', userId)
          .select('*')
          .single(),
      )
    },
    onSuccess: (profile: Profile) => {
      replaceCached(queryClient, keys.profile(userId), profile)
      // Both were computed server-side during the writes above, so neither
      // cache has ever seen them.
      queryClient.invalidateQueries({ queryKey: keys.goals(userId) })
      queryClient.invalidateQueries({ queryKey: keys.weighIns(userId) })
      // And the units, written above. The settings were read at sign-in, some
      // steps before this, and stay fresh for minutes: without this, somebody
      // who chose pounds opened Today in kilograms.
      queryClient.invalidateQueries({ queryKey: keys.settings(userId) })
    },
  })
}
