/** A RevenueCat webhook body, as RevenueCat sends it, with overrides. */
export function webhook(overrides = {}, attributes = { tiktok_app_id: '7715056634166247476' }) {
  return {
    api_version: '1.0',
    event: {
      id: 'evt-1',
      type: 'RENEWAL',
      app_user_id: '0b9d6b1a-2f6c-4a8e-9c1d-1234567890ab',
      environment: 'PRODUCTION',
      store: 'PLAY_STORE',
      period_type: 'NORMAL',
      product_id: 'ricecal_pro_yearly',
      transaction_id: 'GPA.3300-0000-0000-00001',
      country_code: 'MY',
      price_in_purchased_currency: 119.9,
      currency: 'MYR',
      price: 25.43,
      is_trial_conversion: true,
      is_family_share: false,
      purchased_at_ms: 1_800_000_000_000,
      event_timestamp_ms: 1_800_000_000_500,
      subscriber_attributes: Object.fromEntries(
        Object.entries(attributes).map(([key, value]) => [
          key,
          { value, updated_at_ms: 1_799_000_000_000 },
        ]),
      ),
      ...overrides,
    },
  }
}

export const ENV = {
  REVENUECAT_WEBHOOK_AUTH: 'Bearer test-webhook-secret',
  TIKTOK_ACCESS_TOKEN: 'test-access-token',
  TIKTOK_IOS_APP_ID: '7715056534060859393',
  TIKTOK_ANDROID_APP_ID: '7715056634166247476',
  TIKTOK_TEST_EVENT_CODE: '',
}
