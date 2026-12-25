import { AuthRetryableFetchError, type Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { AppState } from 'react-native'
import { identifyUser, resetIdentity } from '@/lib/analytics'
import { forgetSavedQueries } from '@/lib/query'
import { forgetPurchaser, identifyPurchaser } from '@/lib/revenuecat'
import { storedSession, supabase, whenStoredSession } from '@/lib/supabase'
import { clearAccountTraces } from './account-traces'
import { forgetGoogleAccount } from './auth'
import { clearPendingSnaps } from './pending-snaps'
import { clearImageCache } from './photos'

/**
 * Who is signed in, for the whole app.
 *
 * A context rather than a query because the session is not fetched, it is pushed.
 * `onAuthStateChange` fires on sign-in, sign-out, token refresh and every launch
 * after the client has read the keychain, and a `useQuery` over something that
 * announces its own changes is a cache that is always one event behind.
 *
 * `loading` exists so the router can tell "no session" from "not looked yet".
 * Without it, every cold start flashes the sign-in screen for the frame or two
 * the keychain read takes.
 */

type SessionValue = {
  session: Session | null
  userId: string | null
  loading: boolean
}

const SessionContext = createContext<SessionValue>({
  session: null,
  userId: null,
  loading: true,
})

type Identity = Pick<SessionValue, 'userId' | 'loading'>

/**
 * Who is signed in, without the session itself. A token refresh hands the
 * provider a new session object every hour and on most returns to the app,
 * which re-rendered every screen and hook reading the context, about a hundred
 * of them, for a token none of them read. This value changes only when the
 * account does.
 */
const IdentityContext = createContext<Identity>({ userId: null, loading: true })

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const queryClient = useQueryClient()

  /**
   * Which account the query cache holds, as far as this provider has been told.
   * `undefined` until the first auth event — see the clearing rule below.
   */
  const cacheOwner = useRef<string | null | undefined>(undefined)

  /**
   * Who this process has told RevenueCat and product analytics about.
   *
   * Deliberately not `cacheOwner`. That one answers "has the person changed", which
   * is false on a cold start by design; this one answers "have we said anything
   * yet", which is false on exactly the launches where identifying matters most.
   *
   * The address is in the signature as well as the id, because it is the one fact
   * here that moves under a stable account: changing an email fires `USER_UPDATED`
   * with the same user id, and keyed on the id alone the dashboard would go on
   * showing the old address for as long as the process lived.
   */
  const identified = useRef<string | null>(null)

  useEffect(() => {
    let active = true
    // Whether supabase has spoken, by either of the two mouths it has: the call below
    // and the events after it. The storage answer is a stand-in until one of them
    // does and must never land on top of one, since only they have been to the
    // server. In practice the stand-in is always first, the keychain read being the
    // first thing supabase's own startup does.
    let answered = false

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return
      answered = true
      // An ERROR here is not an answer. A refresh that could not be sent leaves
      // the session on disk and reports null, which is the same shape as having
      // no account at all — see `storedSession`. Anything that is not a network
      // failure (a revoked token, a deleted user) really did answer, and the
      // null stands.
      setSession(
        data.session ?? (error instanceof AuthRetryableFetchError ? storedSession() : null),
      )
      setLoading(false)
    })

    /**
     * Where the launch belongs, without waiting for a network. The call above is
     * authoritative and not worth holding the whole app for: offline, supabase
     * takes at least thirty seconds to give up on the refresh it does first, and
     * every offline behaviour underneath sits below this flag.
     *
     * Storage has the same answer in every case but one, a session revoked while
     * the app was closed, which corrects itself from the call above and from the
     * `SIGNED_OUT` that follows. Nothing here is a credential.
     */
    void whenStoredSession().then((stored) => {
      if (!active || answered) return
      setSession(stored)
      setLoading(false)
    })

    const { data: subscription } = supabase.auth.onAuthStateChange((event, next) => {
      // Same fallback, because the initial event travels the same road: supabase
      // catches the failed load and announces `INITIAL_SESSION, null`, which
      // would otherwise undo the line above a tick later. Only that event — the
      // rest say what they mean, and a sign-out has already emptied the storage
      // this reads by the time it fires.
      const resolved = next ?? (event === 'INITIAL_SESSION' ? storedSession() : null)
      answered = true
      setSession(resolved)
      setLoading(false)

      /**
       * A cold start is not a change of person, and it used to be treated as one.
       *
       * `_recoverAndRefresh` announces `SIGNED_IN` on every launch that finds a
       * usable session, so clearing on the event raced MMKV's rehydration. The
       * restore usually wins, which is why nothing looked broken; when it loses,
       * that `SIGNED_IN` empties a fully restored cache and the persister writes
       * the empty result back over the disk copy. Online the refetch beats the
       * eye, and offline there is no refetch.
       *
       * So the trigger is the identity changing rather than the event. `undefined`
       * means no event has arrived and is deliberately not `null`: the restored
       * cache belongs to whoever was signed in when the app was killed.
       *
       * The leaving edge stays an event, because it carries the rule that one
       * account's diary must never appear under another's name.
       */
      const nextUserId = resolved?.user.id ?? null
      const changed = cacheOwner.current !== undefined && cacheOwner.current !== nextUserId
      // Signed out, or replaced by another account with no sign-out between,
      // which a password reset link for a second account does.
      const left = event === 'SIGNED_OUT' || (changed && Boolean(cacheOwner.current))
      cacheOwner.current = nextUserId
      if (changed || event === 'SIGNED_OUT') queryClient.clear()

      // Persisted, unencrypted, and outlives the process — so a departed
      // account's in-flight meals would otherwise rehydrate for whoever opens
      // the app next. See `clearPendingSnaps`. Not on a switch: each row is
      // only ever sent as the account that took it.
      if (event === 'SIGNED_OUT') clearPendingSnaps()

      if (left) {
        forgetSavedQueries()
        // The pictures are not in that cache. They are on disk, in expo-image's,
        // filed under a key that no longer rotates — so unlike every other trace
        // of an account they do not age out by themselves. See `clearImageCache`
        // for why this is the leaving edge only.
        void clearImageCache()
        void forgetGoogleAccount()
        // Required here for the reason `signOut` imports the push module there.
        const { dismissAccountNotifications } =
          require('@/lib/notifications') as typeof import('@/lib/notifications')
        void dismissAccountNotifications()
      }
      // After the rows are gone, so their photos go too.
      if (left || (event === 'INITIAL_SESSION' && !resolved)) clearAccountTraces()

      // RevenueCat has to be told who this is, or a purchase arrives at the
      // webhook under an anonymous id with no account to credit.
      //
      // Once per process, tracked separately from `cacheOwner`. It cannot key off
      // `changed`, which is false on the first event by construction and so only
      // ever ran on an account switch. `logIn` with an id the SDK already holds is
      // a no-op.
      //
      // PostHog and GA4 are told at the same moment and on the same terms, because
      // getting it wrong costs the same thing: events filed against an anonymous
      // device id that no funnel can join back to the account.
      //
      // All three key on the Supabase user id, so RevenueCat's forwarded purchases
      // and the two analytics streams describe one person. The address goes only
      // to RevenueCat and PostHog from this read. GA4 deliberately rejects it.
      if (nextUserId) {
        const email = resolved?.user.email ?? null
        const signature = `${nextUserId} ${email ?? ''}`
        if (identified.current !== signature) {
          identified.current = signature
          const posthogDistinctId = identifyUser(nextUserId, email)
          void identifyPurchaser(nextUserId, { email, posthogDistinctId })
        }
      } else if (event === 'SIGNED_OUT') {
        identified.current = null
        void forgetPurchaser()
        resetIdentity()
      }
    })

    return () => {
      active = false
      subscription.subscription.unsubscribe()
    }
  }, [queryClient])

  /**
   * Supabase's refresh timer is a `setInterval`, and iOS suspends those while the
   * app is backgrounded. Without this, a phone left overnight comes back with an
   * expired access token and every query 401s until something else triggers a
   * refresh.
   */
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') supabase.auth.startAutoRefresh()
      else supabase.auth.stopAutoRefresh()
    })

    supabase.auth.startAutoRefresh()
    return () => {
      listener.remove()
      supabase.auth.stopAutoRefresh()
    }
  }, [])

  const userId = session?.user.id ?? null
  const value = useMemo<SessionValue>(
    () => ({ session, userId, loading }),
    [session, userId, loading],
  )
  const identity = useMemo<Identity>(() => ({ userId, loading }), [userId, loading])

  return (
    <SessionContext.Provider value={value}>
      <IdentityContext.Provider value={identity}>{children}</IdentityContext.Provider>
    </SessionContext.Provider>
  )
}

export function useSession(): SessionValue {
  return useContext(SessionContext)
}

/** `userId` and `loading` from `useSession`, without re-rendering on a token refresh. */
export function useIdentity(): Identity {
  return useContext(IdentityContext)
}

/**
 * The signed-in user's id, for a hook that cannot run without one.
 *
 * Throws rather than returning null: every query below this line is enabled on
 * the session existing, so a null here means a screen rendered outside the guard,
 * which is a routing bug and should be loud.
 */
export function useUserId(): string {
  const { userId } = useContext(IdentityContext)
  if (!userId) throw new Error('useUserId called with no session')
  return userId
}
