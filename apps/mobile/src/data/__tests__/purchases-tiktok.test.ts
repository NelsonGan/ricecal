/**
 * A completed purchase reaches TikTok app events exactly once; a restore, a
 * cancelled sheet and an answer TikTok's mapping cannot read never do, and
 * none of them changes what the purchase itself answers.
 */

const mockPurchasePackage = jest.fn()
const mockRestorePurchases = jest.fn()
const mockGetOfferings = jest.fn()

jest.mock('@/lib/revenuecat', () => {
  class PurchasesUnavailable extends Error {}
  return {
    PRO_ENTITLEMENT: 'pro',
    PurchasesUnavailable,
    ensurePurchasesConfigured: jest.fn(async () => true),
    hasPurchasesConfiguration: jest.fn(() => true),
    withPurchaser: jest.fn((work: () => Promise<unknown>) => work()),
  }
})

jest.mock('@/lib/tiktok-app-events', () => ({
  reportTikTokPurchase: jest.fn(async () => []),
}))

import { reportTikTokPurchase } from '@/lib/tiktok-app-events'
import { purchasePlan, restorePurchases as restore, setPurchasesSdkForTest } from '../purchases'

afterAll(() => setPurchasesSdkForTest(null))

const report = reportTikTokPurchase as jest.MockedFunction<typeof reportTikTokPurchase>

const yearly = {
  identifier: '$rc_annual',
  packageType: 'ANNUAL',
  product: {
    identifier: 'ricecal_pro_yearly',
    price: 119.9,
    currencyCode: 'MYR',
    productCategory: 'SUBSCRIPTION',
    introPrice: { price: 0 },
  },
}

const customerInfo = (subscriptions: Record<string, unknown>) => ({
  entitlements: { active: { pro: { isActive: true } }, all: {} },
  subscriptionsByProductIdentifier: subscriptions,
})

beforeEach(() => {
  jest.clearAllMocks()
  setPurchasesSdkForTest({
    purchasePackage: mockPurchasePackage,
    restorePurchases: mockRestorePurchases,
    getOfferings: mockGetOfferings,
  } as never)
  mockGetOfferings.mockResolvedValue({ current: { annual: yearly, availablePackages: [yearly] } })
})

it('reports a completed purchase to TikTok once', async () => {
  mockPurchasePackage.mockResolvedValue({
    customerInfo: customerInfo({
      ricecal_pro_yearly: {
        periodType: 'TRIAL',
        purchaseDate: '2026-12-03T00:00:00Z',
        isSandbox: false,
      },
    }),
    transaction: { transactionIdentifier: '2000000999' },
  })
  await purchasePlan('yearly')
  expect(report).toHaveBeenCalledTimes(1)
  expect(report).toHaveBeenCalledWith({
    kind: 'trial',
    productId: 'ricecal_pro_yearly',
    price: 119.9,
    currency: 'MYR',
    transactionId: '2000000999',
    sandbox: false,
  })
})

it('never reports a restore or a cancelled sheet', async () => {
  mockRestorePurchases.mockResolvedValue({ entitlements: { active: { pro: { isActive: true } } } })
  await expect(restore()).resolves.toBe(true)
  mockPurchasePackage.mockRejectedValue(
    Object.assign(new Error('cancelled'), { userCancelled: true }),
  )
  await expect(purchasePlan('yearly')).rejects.toThrow('cancelled')
  expect(report).not.toHaveBeenCalled()
})

it('keeps a charged purchase a success when the answer cannot be mapped', async () => {
  // No record for the product: nothing reported.
  mockPurchasePackage.mockResolvedValue({ customerInfo: customerInfo({}), transaction: null })
  await expect(purchasePlan('yearly')).resolves.toBeUndefined()
  // An answer shaped unlike the SDK's types: the mapping throws, the purchase stands.
  mockPurchasePackage.mockResolvedValue({ customerInfo: { entitlements: null }, transaction: null })
  await expect(purchasePlan('yearly')).resolves.toBeUndefined()
  // TikTok itself failing changes nothing either.
  report.mockRejectedValueOnce(new Error('native'))
  mockPurchasePackage.mockResolvedValue({
    customerInfo: customerInfo({
      ricecal_pro_yearly: { periodType: 'NORMAL', purchaseDate: '2026-12-03', isSandbox: false },
    }),
    transaction: { transactionIdentifier: '1' },
  })
  await expect(purchasePlan('yearly')).resolves.toBeUndefined()
  expect(report).toHaveBeenCalledTimes(1)
})
