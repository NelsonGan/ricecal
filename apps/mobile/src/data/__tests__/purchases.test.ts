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
  const entry = (productIdentifier: string, periodType: string, isSandbox = false) => ({
    productIdentifier,
    periodType,
    isSandbox,
  })
  const info = (...entries: ReturnType<typeof entry>[]) => ({
    entitlements: {
      active: entries[0] ? { pro: entries[0] } : {},
      all: Object.fromEntries(entries.map((e, i) => [`e${i}`, e])),
    },
  })

  it("reads a started trial as a trial, from this product's own entry", () => {
    expect(toTikTokPurchase(yearly, info(entry('ricecal_pro_yearly', 'TRIAL')), 'GPA.1')).toEqual({
      kind: 'trial',
      productId: 'ricecal_pro_yearly',
      price: 119.9,
      currency: 'MYR',
      transactionId: 'GPA.1',
      sandbox: false,
    })
  })

  it('matches a Play subscription to its entitlement without the base plan', () => {
    const play = { ...yearly, product: { ...yearly.product, identifier: 'ricecal_pro:yearly' } }
    expect(toTikTokPurchase(play, info(entry('ricecal_pro', 'TRIAL')), 'GPA.1').kind).toBe('trial')
  })

  it('does not read a yearly bought mid-trial as a second trial', () => {
    // `pro` still shows the monthly trial; the yearly entry is paid.
    const midTrial = info(
      entry('ricecal_pro_monthly', 'TRIAL'),
      entry('ricecal_pro_yearly', 'NORMAL'),
    )
    expect(toTikTokPurchase(yearly, midTrial, '2000003').kind).toBe('subscription')
    // And an entry for some other product never makes this one a trial.
    expect(toTikTokPurchase(yearly, info(entry('ricecal_pro_monthly', 'TRIAL')), 'x').kind).toBe(
      'subscription',
    )
  })

  it('reads a paid plan as a subscription, at the price charged', () => {
    expect(
      toTikTokPurchase(yearly, info(entry('ricecal_pro_yearly', 'NORMAL')), '2000001'),
    ).toMatchObject({
      kind: 'subscription',
      price: 119.9,
    })
    const intro = { ...yearly, product: { ...yearly.product, introPrice: { price: 59.9 } } }
    expect(
      toTikTokPurchase(intro, info(entry('ricecal_pro_yearly', 'INTRO')), '2000002'),
    ).toMatchObject({
      kind: 'subscription',
      price: 59.9,
    })
  })

  it('reads lifetime Pro by its package or its product', () => {
    const lifetime = {
      packageType: 'LIFETIME',
      product: { identifier: 'ricecal_pro_lifetime', price: 299, currencyCode: 'MYR' },
    }
    expect(toTikTokPurchase(lifetime, info(), undefined)).toMatchObject({
      kind: 'lifetime',
      transactionId: null,
    })
    const custom = {
      packageType: 'CUSTOM',
      product: { ...lifetime.product, productCategory: 'NON_SUBSCRIPTION' },
    }
    expect(toTikTokPurchase(custom, info(entry('ricecal_pro_lifetime', 'NORMAL')), 'x').kind).toBe(
      'lifetime',
    )
  })

  it('marks a sandbox purchase, from this entry or any other', () => {
    expect(
      toTikTokPurchase(yearly, info(entry('ricecal_pro_yearly', 'TRIAL', true)), 'x').sandbox,
    ).toBe(true)
    expect(
      toTikTokPurchase(yearly, info(entry('ricecal_pro_monthly', 'NORMAL', true)), 'x').sandbox,
    ).toBe(true)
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
