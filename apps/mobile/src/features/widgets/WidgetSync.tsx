import {
  clearWidgetSnapshot,
  installedWidgets,
  setWidgetSample,
  setWidgetScheme,
  setWidgetSnapshot,
  takePendingWidgetActions,
  type WidgetKind,
} from '@modules/ricecal-widgets'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AppState, type AppStateStatus } from 'react-native'
import { useAddQueuedWater, useIdentity, useUserId } from '@/data'
import { track } from '@/lib/analytics'
import { appScheme } from '@/lib/scheme'
import { reportWidgets } from './adoption'
import { dropArtInFlight, publishArt } from './art'
import { useWidgetLooks } from './preference'
import { sampleSnapshot } from './sample'
import { useWidgetSnapshot } from './useWidgetSnapshot'

/**
 * Renderless. Keeps the home screen and the diary saying the same thing.
 *
 * A component rather than a call in the layout, for the reason `EntitlementSync`
 * is one: a hook in the root layout's body would sit above `SessionProvider`,
 * which this needs to read.
 *
 * Three jobs, together because all three are about the boundary between the app
 * and a process it does not control:
 *
 * 1. Publish today into the App Group whenever it changes.
 * 2. Send the drinks somebody logged on the water widget, which could not.
 * 3. Notice which widgets are on the home screen, since nothing announces it.
 */
export function WidgetSync() {
  const { userId, loading } = useIdentity()

  /**
   * How a widget tap addresses this build, told once. Signed out as well as in,
   * because a widget showing the placeholder is still tappable and the answer is
   * a property of the build. Only Android acts on it.
   */
  useEffect(() => {
    setWidgetScheme(appScheme())
  }, [])

  /**
   * Signed out clears the store, and it is not a tidy-up: a widget is a
   * screenshot of somebody's day pinned to a home screen, and it survives an
   * account being signed out of. The initial empty user is unresolved rather
   * than signed out; clearing then also deletes the action a widget cold launch
   * is trying to send.
   */
  const owner = useRef(userId)
  // Before any effect below runs, `useWidgetForeground`'s above all: a link can put
  // one account straight in place of another, and the drinks still queued would be
  // sent to the new one's diary.
  useLayoutEffect(() => {
    if (loading) return
    const switched = Boolean(userId && owner.current && owner.current !== userId)
    if (userId) owner.current = userId
    if (userId && !switched) return
    dropArtInFlight()
    clearWidgetSnapshot()
  }, [loading, userId])

  // Every hook below this line needs a session — `useUserId` throws without
  // one — so the signed-out case is an early return rather than a guard inside
  // each of them.
  // Keyed, so nothing the last account's was holding is taken for this one's.
  return userId ? <SignedInWidgetSync key={userId} /> : null
}

/** The widgets that draw the days behind today, and those that draw their plates. */
const DRAWS_MARKS: readonly WidgetKind[] = ['streak', 'rhythm', 'calendar']
const DRAWS_PLATES: readonly WidgetKind[] = ['plate', 'calendar']

function SignedInWidgetSync() {
  const installed = useWidgetForeground()
  const { snapshot, photoPath } = useWidgetSnapshot({
    marksOnScreen: installed.some((kind) => DRAWS_MARKS.includes(kind)),
    platesOnScreen: installed.some((kind) => DRAWS_PLATES.includes(kind)),
  })
  const looks = useWidgetLooks(useUserId())
  const { t } = useTranslation(['widgets', 'common'])

  /**
   * Published only when it actually changed. Every write crosses into another
   * process and asks WidgetKit to redraw, and this effect's inputs include the
   * whole day, which is a new array identity on every refetch.
   *
   * Compared as JSON rather than field by field, because `updatedAt` is the one
   * field that always differs and the one nothing draws.
   */
  const published = useRef<string | null>(null)
  useEffect(() => {
    if (!snapshot) return
    const { updatedAt, ...rest } = snapshot
    const signature = JSON.stringify([rest, photoPath])
    if (published.current === signature) return
    published.current = signature

    const { date, theme } = snapshot
    const sample = sampleSnapshot({ date, theme, now: updatedAt, t, looks })
    setWidgetSample(sample)
    setWidgetSnapshot(snapshot)
    // After the document, which is drawn without its pictures until they land.
    void publishArt([snapshot, sample], { photoPath, prune: true })
  }, [snapshot, photoPath, looks, t])

  return null
}

/**
 * What happens when the app comes forward: drain the queue, then look at the home
 * screen. Foreground rather than a timer, because both can only change while the
 * app is not running.
 *
 * Answers with the widgets last seen there.
 */
function useWidgetForeground(): readonly WidgetKind[] {
  const { userId } = useIdentity()
  const [seen, setSeen] = useState<readonly WidgetKind[]>([])
  const owner = useRef(userId)
  owner.current = userId
  // The mutation's own function rather than the object around it. React Query
  // returns a fresh result object on every render and a stable `mutateAsync`,
  // so depending on the object would rebuild the callback below on every render
  // and re-subscribe the AppState listener with it.
  const { mutateAsync: addWater } = useAddQueuedWater()

  useEffect(() => {
    let cancelled = false
    owner.current = userId
    const isCurrent = () => !cancelled && !!userId && owner.current === userId
    const sync = async () => {
      if (!isCurrent()) return
      /**
       * The drinks first. `takePendingWidgetActions` empties the queue as it reads
       * it, so a failure loses the drink. The alternative is a queue that has to be
       * acknowledged, and every version of that logs a drink twice on a phone
       * killed mid-sync.
       */
      for (const action of takePendingWidgetActions()) {
        if (!isCurrent()) return
        try {
          await addWater({ ml: action.ml, date: action.date })
          // Tracked on the SYNC rather than on the tap, because the tap happens
          // where there is no PostHog. So this is late by however long it took
          // somebody to open the app, and a drink that failed above is never
          // counted — which is the honest direction to be wrong in.
          if (isCurrent()) track('Widget Water Added', { preset: action.ml })
        } catch {
          // Nothing to say to the user: they pressed this on a home screen
          // possibly hours ago and are not looking at a water tank now. The
          // failure is the request's, and error tracking has the ones worth seeing.
        }
      }

      const installed = await installedWidgets()
      if (!isCurrent()) return
      setSeen((before) => (before.join() === installed.join() ? before : installed))
      reportWidgets(installed, userId ?? undefined)
    }
    // Once on mount as well as on every foreground. A cold launch IS the app
    // coming forward, and it is the launch a widget tap produces — which is
    // exactly when there is most likely to be something queued.
    void sync()

    const listener = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') void sync()
    })

    return () => {
      cancelled = true
      owner.current = null
      listener.remove()
    }
  }, [addWater, userId])

  return seen
}
