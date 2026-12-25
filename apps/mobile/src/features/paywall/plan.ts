import type { Plan } from '@/data'
import { useEntitlement, useStoreEntitlement, useSubscription } from '@/data'
import type { StoreEntitlement } from '@/lib/revenuecat'

/**
 * What plan this account is on, and whether it is a trial.
 *
 * Two sources, for the reason `useEntitlement` reads two: our mirror is what
 * the server enforces against, and the store's copy is what knows about a
 * purchase that completed a moment ago. Reading only the mirror said "Free
 * plan" to somebody whose trial had just started.
 *
 * The plan line used to be the constant string "Yearly plan, active", shown to
 * monthly subscribers and promotional grants alike. It is derived here now, and
 * null rather than guessed when nothing names it, which is the ordinary state
 * of a promotional grant (`rc_promo_*` matches none of the three).
 */
export type PlanSummary = {
  /** What the plan line says. `none` covers never-paid and lapsed alike. */
  state: 'none' | 'trial' | 'active'
  /** Null when the plan cannot be named. Never guessed. */
  plan: Plan | null
  /** When the trial ends, if this is one and anybody said. */
  trialEndsAt: string | null
  /** The store's start of this trial, if its current receipt is available. */
  trialStartedAt: string | null
  /**
   * Whether the store may still take money, for the delete-account sheet and
   * nothing else: true in billing retry, when the account is not Pro.
   */
  mayCharge: boolean
}

/**
 * Which of the three plans a store product id is.
 *
 * A deliberate second copy of `planOf` in the `revenuecat` edge function: the
 * two are either side of the Deno / React Native line and must be changed
 * together. Matched on the word rather than the full identifier because the
 * stores spell the same plan differently
 * (`com.nelsongan.ricecal.pro.yearly` against `ricecal_pro_yearly:yearly`).
 *
 * Null when nothing matches, which includes every promotional grant.
 */
export function planOfProduct(productId: string | null | undefined): Plan | null {
  const id = (productId ?? '').toLowerCase()
  if (id.includes('lifetime')) return 'lifetime'
  if (id.includes('year') || id.includes('annual')) return 'yearly'
  if (id.includes('month')) return 'monthly'
  return null
}

/**
 * Whether the store itself says this subscription was cancelled. Only it knows:
 * our mirror keeps a cancelled plan at `active` until the period ends. Anything
 * short of a clear yes is false, so the billing warning stays.
 *
 * `willRenew` is also false while a payment is failing, and for a promotional
 * grant sitting over a paid plan. Neither is a cancellation.
 */
function cancelledInStore(store: StoreEntitlement | null | undefined): boolean {
  if (!store?.active || store.willRenew || store.billingIssue) return false
  return !store.productId?.startsWith('rc_promo_')
}

export function usePlanSummary(): PlanSummary {
  const { entitled } = useEntitlement()
  const { data: subscription } = useSubscription()
  const { data: store } = useStoreEntitlement()

  // The store keeps trying a card that failed after the plan itself has lapsed.
  const retrying = subscription?.status === 'billing_retry'

  if (!entitled) {
    return {
      state: 'none',
      plan: null,
      trialEndsAt: null,
      trialStartedAt: null,
      mayCharge: retrying,
    }
  }

  // The mirror first: it carries the plan as a column rather than a product id
  // to parse, and it is the one the server agrees with. The store fills in what
  // the mirror has not heard about yet, which on the day of a purchase is all
  // of it.
  const plan = subscription?.plan ?? planOfProduct(store?.productId)
  const trial = subscription?.status === 'trial' || store?.trial === true

  return {
    state: trial ? 'trial' : 'active',
    plan,
    // The same instant twice. The mirror's is the one a support conversation
    // can be had about, so it leads.
    trialEndsAt: trial ? (subscription?.trial_ends_at ?? store?.expiresAt ?? null) : null,
    trialStartedAt: trial ? (store?.trialStartedAt ?? null) : null,
    // An unnamed plan is a promotional grant, which charges nothing.
    mayCharge: retrying || ((plan === 'monthly' || plan === 'yearly') && !cancelledInStore(store)),
  }
}
