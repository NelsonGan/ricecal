import { renderHook } from '@testing-library/react-native'

import { usePlanSummary } from '../plan'

/**
 * `mayCharge` decides one line: the delete-account sheet's warning that the
 * store keeps billing. It may only go quiet when the store said so.
 */

let mockEntitled = true
let mockRow: object | null = null
let mockStore: object | null | undefined

jest.mock('@/data', () => ({
  useEntitlement: () => ({ entitled: mockEntitled }),
  useSubscription: () => ({ data: mockRow }),
  useStoreEntitlement: () => ({ data: mockStore }),
}))

const yearly = { status: 'active', plan: 'yearly' }
const store = (over: object = {}) => ({
  active: true,
  trial: false,
  expiresAt: '2027-01-01T00:00:00Z',
  trialStartedAt: null,
  productId: 'com.nelsongan.ricecal.pro.yearly',
  willRenew: true,
  billingIssue: false,
  sandbox: false,
  ...over,
})

const summary = async () => (await renderHook(() => usePlanSummary())).result.current

beforeEach(() => {
  mockEntitled = true
  mockRow = yearly
  mockStore = store()
})

it('warns about a plan that will renew', async () => {
  expect((await summary()).mayCharge).toBe(true)
})

it('is quiet once the store says it was cancelled, though the plan is still on', async () => {
  mockStore = store({ willRenew: false })
  expect(await summary()).toMatchObject({ state: 'active', plan: 'yearly', mayCharge: false })
})

it.each([
  ['has not answered', undefined],
  ['has no SDK', null],
  ['does not know this purchase', store({ active: false, willRenew: false, productId: null })],
  ['is failing to collect', store({ willRenew: false, billingIssue: true })],
  [
    'only shows a grant over the plan',
    store({ willRenew: false, productId: 'rc_promo_pro_monthly' }),
  ],
])('keeps warning when the store %s', async (_case, answer) => {
  mockStore = answer
  expect((await summary()).mayCharge).toBe(true)
})

it('warns in billing retry without calling the account Pro', async () => {
  mockEntitled = false
  mockRow = { status: 'billing_retry', plan: 'yearly' }
  mockStore = store({ active: false, willRenew: false, productId: null })
  expect(await summary()).toMatchObject({ state: 'none', plan: null, mayCharge: true })
})

it.each([
  ['lifetime', true, { status: 'active', plan: 'lifetime' }],
  ['a promotional grant', true, { status: 'active', plan: null }],
  ['an expired plan', false, { status: 'expired', plan: 'yearly' }],
  ['no plan', false, null],
])('says nothing for %s', async (_case, entitled, row) => {
  mockEntitled = entitled
  mockRow = row
  mockStore = null
  expect((await summary()).mayCharge).toBe(false)
})
