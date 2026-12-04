import { useEffect, useRef } from 'react'

import {
  fromDbActivity,
  useEntitlement,
  useIdentity,
  useMealTimes,
  useProfile,
  useScanExperiment,
} from '@/data'
import { setPersonProps, setSuperProps } from '@/lib/analytics'

/**
 * Keeps PostHog's picture of who this account is in step with the profile,
 * though `finish.tsx` writes all of these when onboarding lands.
 *
 * 1. A profile is edited afterwards, and a segment built on an answer from a
 *    year ago is a segment about somebody who no longer exists.
 * 2. An account that onboarded on another handset has never run that code:
 *    signing in on a new phone gives PostHog a fresh device with no profile
 *    properties, and there is no second onboarding. This runs on every launch.
 *
 * Mounted next to `useReminderSync` and `useHealthAutoSync` in the tabs layout,
 * because it is a background rule about the account. Renders nothing.
 *
 * `features/` rather than `lib/`, because it reads the data layer, where the
 * analytics module underneath imports nothing at all.
 */
export function useAnalyticsIdentity(): void {
  const { userId } = useIdentity()
  const { data: profile } = useProfile()
  const { data: mealTimes } = useMealTimes()
  const { entitled, loading, unknown } = useEntitlement()
  const { data: experiment } = useScanExperiment()

  /**
   * What was last sent, so an unchanged profile refetching does not resend it.
   *
   * A signature rather than a dependency list, because `profile` is a new
   * object on every refetch — a reference comparison would fire this on every
   * window focus for the life of the session, and PostHog's people API is a
   * network call apiece.
   */
  const lastPerson = useRef<string | undefined>(undefined)

  useEffect(() => {
    if (!userId || !profile) return

    const props = {
      onboarded: Boolean(profile.onboarded_at),
      // Undefined rather than null for an unfinished profile: `setPersonProps`
      // passes the object through, and null would overwrite a good answer with
      // "we do not know" the first time this ran before the write landed.
      onboarded_at: profile.onboarded_at ?? undefined,
      // Through `fromDbActivity`, because the column says `very_active` and
      // the draft `finish.tsx` sends says `veryActive`. Two writers, one
      // property: they have to agree on the vocabulary or the breakdown splits
      // in half. `PersonProps` types this so they cannot drift again.
      activity_level: profile.activity_level ? fromDbActivity(profile.activity_level) : undefined,
      // No `food_styles`. Onboarding stopped asking, so the column is empty on
      // every account made since — and a property that only some accounts can
      // ever carry is a breakdown that quietly means "signed up before August".
      referral_source: profile.referral_source ?? undefined,
    }
    // No `plan_direction` here. It needs the current weight beside the target,
    // and the current weight is the newest `weight_logs` row rather than a
    // column on the profile — a second query, refetched on every foreground by
    // the health sync, to keep a property that only moves when somebody changes
    // their goal. `finish.tsx` sets it, and the goals screen is where it would
    // be worth updating if it ever needs to be.

    const signature = JSON.stringify([userId, props])
    if (lastPerson.current === signature) return
    lastPerson.current = signature
    setPersonProps(props)
  }, [profile, userId])

  const lastReminders = useRef<string | undefined>(undefined)

  useEffect(() => {
    if (!userId || !mealTimes) return
    const count = mealTimes.filter((row) => row.reminder_enabled).length
    const signature = JSON.stringify([userId, count])
    if (lastReminders.current === signature) return
    lastReminders.current = signature
    setPersonProps({ meal_reminders: count })
  }, [mealTimes, userId])

  /**
   * The free-scan experiment's arm, the cut its report is read by. Nothing is
   * sent outside the experiment, so the property means "enrolled" wherever it
   * is set.
   */
  const lastArm = useRef<string | undefined>(undefined)
  const arm = experiment?.arm

  useEffect(() => {
    if (!userId || !arm) return
    const signature = JSON.stringify([userId, arm])
    if (lastArm.current === signature) return
    lastArm.current = signature
    setPersonProps({ scan_experiment: arm })
  }, [arm, userId])

  /**
   * The one super property, stamped on every event from here on.
   *
   * `unknown` is the case worth naming: offline with nothing cached, the
   * subscription query has no answer, and registering `entitled: false` there
   * would mark a paying user's whole offline session as free. So it waits, and
   * events fired before the answer arrives simply carry no `entitled` at all —
   * which reads honestly in PostHog as "not set" rather than as a lie.
   */
  useEffect(() => {
    if (!userId || loading || unknown) return
    setSuperProps({ entitled })
  }, [userId, entitled, loading, unknown])
}
