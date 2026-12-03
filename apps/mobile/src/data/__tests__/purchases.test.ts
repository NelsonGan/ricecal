import { env } from '@/lib/env'
import {
  freeTrialDuration,
  hasFreeTrial,
  isUserCancelled,
  purchasesAvailable,
  toTikTokPurchase,
  yearlySavingPercent,
} from '../purchases'

/**
 * The saving badge, and the two failures the purchase screens must tell apart.
 *
 * Both are small and both are things a user reads or feels. A wrong percentage
 * sits on screen beside the two prices it claims to compare, which is the one
 * number on a paywall anybody can check. And a cancellation dressed up as an
 * error apologises for something the user did on purpose.
 */

describe('yearlySavingPercent', () => {
  it('compares the year against twelve months', () => {
    // The shipped pair: 4.90 x 12 = 58.80 against 29.90.
    expect(yearlySavingPercent(4.9, 29.9)).toBe(49)
  })

  it('gave 50% for the old pair, which is why it cannot be hardcoded', () => {
    // The badge said "SAVE 50%" and was true of 4.99/29.99. Repricing to
    // 4.90/29.90 made it false, and nothing would have caught that.
    expect(yearlySavingPercent(4.99, 29.99)).toBe(50)
  })

  it('says nothing when either price is missing', () => {
    expect(yearlySavingPercent(undefined, 29.9)).toBeUndefined()
    expect(yearlySavingPercent(4.9, undefined)).toBeUndefined()
    expect(yearlySavingPercent(undefined, undefined)).toBeUndefined()
  })

  it('says nothing rather than zero when a year saves nothing', () => {
    // Pricing a year at or above twelve months is a mistake somewhere, but the
    // paywall should show no badge rather than "SAVE 0%".
    expect(yearlySavingPercent(4.9, 58.8)).toBeUndefined()
    expect(yearlySavingPercent(4.9, 70)).toBeUndefined()
  })

  it('does not divide by a zero monthly price', () => {
    expect(yearlySavingPercent(0, 29.9)).toBeUndefined()
  })
})

describe('toTikTokPurchase', () => {
  const yearly = {
    packageType: 'ANNUAL',
    product: {
      identifier: 'ricecal_pro_yearly',
      price: 119.9,
      currencyCode: 'MYR',
      productCategory: 'SUBSCRIPTION',
      introPrice: { price: 0 },
    },
  }
  const sub = (periodType: string, purchaseDate = '2026-12-03T10:00:00Z', isSandbox = false) => ({
    periodType,
    purchaseDate,
    isSandbox,
  })
  const info = (subscriptions: Record<string, ReturnType<typeof sub>>, all = {}) => ({
    entitlements: { all },
    subscriptionsByProductIdentifier: subscriptions,
  })

  it("reads a started trial from this product's own record", () => {
    expect(toTikTokPurchase(yearly, info({ ricecal_pro_yearly: sub('TRIAL') }), 'GPA.1')).toEqual({
      kind: 'trial',
      productId: 'ricecal_pro_yearly',
      price: 119.9,
      currency: 'MYR',
      transactionId: 'GPA.1',
      sandbox: false,
    })
  })

  it('matches a Play subscription with or without its base plan', () => {
    const play = { ...yearly, product: { ...yearly.product, identifier: 'ricecal_pro:yearly' } }
    expect(toTikTokPurchase(play, info({ 'ricecal_pro:yearly': sub('trial') }), 'x')?.kind).toBe(
      'trial',
    )
    expect(toTikTokPurchase(play, info({ ricecal_pro: sub('TRIAL') }), 'x')?.kind).toBe('trial')
  })

  it('does not read a yearly bought mid-trial as a second trial', () => {
    const midTrial = info({
      ricecal_pro_monthly: sub('TRIAL'),
      ricecal_pro_yearly: sub('NORMAL'),
    })
    expect(toTikTokPurchase(yearly, midTrial, '2000003')?.kind).toBe('subscription')
  })

  it("takes this product's latest record", () => {
    const play = { ...yearly, product: { ...yearly.product, identifier: 'ricecal_pro:yearly' } }
    const both = info({
      'ricecal_pro:yearly': sub('TRIAL', '2026-01-01T00:00:00Z'),
      ricecal_pro: sub('NORMAL', '2026-12-03T00:00:00Z'),
    })
    expect(toTikTokPurchase(play, both, 'x')?.kind).toBe('subscription')
  })

  it('reads a paid plan as a subscription, at the price charged', () => {
    expect(
      toTikTokPurchase(yearly, info({ ricecal_pro_yearly: sub('NORMAL') }), '1'),
    ).toMatchObject({ kind: 'subscription', price: 119.9 })
    const intro = { ...yearly, product: { ...yearly.product, introPrice: { price: 59.9 } } }
    expect(toTikTokPurchase(intro, info({ ricecal_pro_yearly: sub('INTRO') }), '2')).toMatchObject({
      kind: 'subscription',
      price: 59.9,
    })
  })

  it('reads lifetime Pro by its package or its product, from its entitlement', () => {
    const lifetime = {
      packageType: 'LIFETIME',
      product: { identifier: 'ricecal_pro_lifetime', price: 299, currencyCode: 'MYR' },
    }
    const owned = info({}, { pro: { productIdentifier: 'ricecal_pro_lifetime', isSandbox: false } })
    expect(toTikTokPurchase(lifetime, owned, undefined)).toMatchObject({
      kind: 'lifetime',
      transactionId: null,
    })
    const custom = {
      packageType: 'CUSTOM',
      product: { ...lifetime.product, productCategory: 'NON_SUBSCRIPTION' },
    }
    expect(toTikTokPurchase(custom, owned, 'x')?.kind).toBe('lifetime')
  })

  it("reports nothing when RevenueCat's answer does not describe the product", () => {
    expect(toTikTokPurchase(yearly, info({ ricecal_pro_monthly: sub('TRIAL') }), 'x')).toBeNull()
    const lifetime = {
      packageType: 'LIFETIME',
      product: { identifier: 'ricecal_pro_lifetime', price: 299, currencyCode: 'MYR' },
    }
    expect(toTikTokPurchase(lifetime, info({}), 'x')).toBeNull()
  })

  it("marks a sandbox purchase from the product's own record", () => {
    const sandbox = info({ ricecal_pro_yearly: sub('TRIAL', '2026-12-03T00:00:00Z', true) })
    expect(toTikTokPurchase(yearly, sandbox, 'x')?.sandbox).toBe(true)
  })
})

describe('isUserCancelled', () => {
  it('recognises the store sheet being closed', () => {
    expect(isUserCancelled({ userCancelled: true })).toBe(true)
  })

  it('leaves every other failure to be reported', () => {
    // A declined card, a dropped connection and a plain Error all deserve a
    // message; only a deliberate dismissal does not.
    expect(isUserCancelled({ userCancelled: false })).toBe(false)
    expect(isUserCancelled(new Error('payment declined'))).toBe(false)
    expect(isUserCancelled(undefined)).toBe(false)
    expect(isUserCancelled(null)).toBe(false)
  })
})

describe('hasFreeTrial', () => {
  it('requires a free introductory price and confirmed eligibility on iOS', () => {
    expect(hasFreeTrial('ios', { introPrice: { price: 0 } }, true)).toBe(true)
    expect(hasFreeTrial('ios', { introPrice: { price: 0 } }, false)).toBe(false)
    expect(hasFreeTrial('ios', { introPrice: { price: 1.99 } }, true)).toBe(false)
    expect(hasFreeTrial('ios', { introPrice: null }, true)).toBe(false)
  })

  it('uses the eligible default subscription option on Android', () => {
    expect(hasFreeTrial('android', { defaultOption: { freePhase: {} } })).toBe(true)
    expect(hasFreeTrial('android', { defaultOption: { freePhase: null } })).toBe(false)
    expect(hasFreeTrial('android', { defaultOption: null })).toBe(false)
  })

  it('does not advertise a trial on unsupported platforms', () => {
    expect(hasFreeTrial('web', { introPrice: { price: 0 } }, true)).toBe(false)
  })
})

describe('freeTrialDuration', () => {
  it('reads each Apple product independently and requires eligibility', () => {
    const annual = {
      introPrice: { price: 0, periodUnit: 'DAY', periodNumberOfUnits: 3, cycles: 1 },
    }
    expect(freeTrialDuration('ios', annual, true)).toEqual({ unit: 'day', count: 3 })
    expect(freeTrialDuration('ios', annual, false)).toBeUndefined()
    expect(freeTrialDuration('ios', { introPrice: null }, true)).toBeUndefined()
  })

  it('reads the eligible Play default option, including repeated free cycles', () => {
    expect(
      freeTrialDuration('android', {
        defaultOption: {
          freePhase: { billingPeriod: { unit: 'WEEK', value: 1 }, billingCycleCount: 2 },
        },
      }),
    ).toEqual({ unit: 'week', count: 2 })
    expect(freeTrialDuration('android', { defaultOption: { freePhase: null } })).toBeUndefined()
  })

  it('does not guess when the store returns an unreadable period', () => {
    expect(freeTrialDuration('ios', { introPrice: { price: 0 } }, true)).toBeUndefined()
    expect(
      freeTrialDuration('android', { defaultOption: { freePhase: { billingPeriod: null } } }),
    ).toBeUndefined()
  })
})

it('offers Test Store checkout in development without platform production keys', () => {
  const original = env.EXPO_PUBLIC_RC_TEST_STORE_KEY
  env.EXPO_PUBLIC_RC_TEST_STORE_KEY = 'test_qa_key'
  try {
    expect(purchasesAvailable()).toBe(true)
  } finally {
    env.EXPO_PUBLIC_RC_TEST_STORE_KEY = original
  }
})
