jest.mock('@modules/meta-app-events', () => ({ getMetaAppEventsModule: jest.fn(() => null) }))

import { AD_CONSENT_REGIONS, decideAdMeasurement, isConsentTimeZone } from '../ad-measurement'

/** The ad-conversions Worker's copy, which it checks a purchase's store country against. */
const { CONSENT_REGIONS: WORKER_CONSENT_REGIONS } =
  require('../../../../cloudflare/workers/ad-conversions/src/consent-regions.ts') as {
    CONSENT_REGIONS: ReadonlySet<string>
  }

const base = {
  platform: 'ios',
  isDevelopment: false,
  devOverride: false,
  appVariant: 'production',
  runningInTestLab: false,
  regionCodes: ['MY'] as (string | null)[],
  timeZone: 'Asia/Kuala_Lumpur' as string | null,
}

describe('decideAdMeasurement', () => {
  it('starts a store build in the campaign markets, without debug logging', () => {
    expect(decideAdMeasurement(base)).toEqual({ start: true, debug: false })
    expect(decideAdMeasurement({ ...base, platform: 'android', regionCodes: ['SG'] })).toEqual({
      start: true,
      debug: false,
    })
  })

  it('starts when the region is unknown', () => {
    expect(decideAdMeasurement({ ...base, regionCodes: [null] })).toEqual({
      start: true,
      debug: false,
    })
  })

  it('never starts on web', () => {
    expect(decideAdMeasurement({ ...base, platform: 'web' })).toEqual({
      start: false,
      reason: 'platform',
    })
  })

  it('keeps development bundles quiet unless asked, then logs', () => {
    expect(
      decideAdMeasurement({ ...base, isDevelopment: true, appVariant: 'development' }),
    ).toEqual({ start: false, reason: 'development' })
    expect(
      decideAdMeasurement({
        ...base,
        isDevelopment: true,
        devOverride: true,
        appVariant: 'development',
      }),
    ).toEqual({ start: true, debug: true })
  })

  it('skips every release build that is not the store build', () => {
    for (const appVariant of ['preview', 'simulator']) {
      expect(decideAdMeasurement({ ...base, appVariant })).toEqual({
        start: false,
        reason: 'preview',
      })
    }
  })

  it("skips Google Play's pre-launch test devices", () => {
    expect(decideAdMeasurement({ ...base, platform: 'android', runningInTestLab: true })).toEqual({
      start: false,
      reason: 'test_lab',
    })
  })

  it('skips regions where ad measurement needs consent, in any case', () => {
    for (const region of ['DE', 'fr', 'GB', 'CH', 'NO', 'IE', 'RE', 'AX', 'IC', 'JE', 'GI']) {
      expect(decideAdMeasurement({ ...base, regionCodes: [region] })).toEqual({
        start: false,
        reason: 'consent_region',
      })
    }
  })

  it('skips when any one country signal is a consent region', () => {
    expect(decideAdMeasurement({ ...base, regionCodes: ['US', 'DE'] })).toEqual({
      start: false,
      reason: 'consent_region',
    })
    expect(decideAdMeasurement({ ...base, regionCodes: ['MY', 'SG', null] })).toEqual({
      start: true,
      debug: false,
    })
  })

  it('skips a device whose time zone is in a consent region', () => {
    for (const timeZone of [
      'Europe/Berlin',
      'Europe/London',
      'Atlantic/Canary',
      'Indian/Reunion',
    ]) {
      expect(decideAdMeasurement({ ...base, regionCodes: ['US'], timeZone })).toEqual({
        start: false,
        reason: 'consent_region',
      })
    }
    for (const timeZone of ['Asia/Kuala_Lumpur', 'Asia/Singapore', 'America/New_York', null]) {
      expect(isConsentTimeZone(timeZone)).toBe(false)
    }
  })

  it('covers the EEA, the UK and Switzerland, and the territories with their own codes', () => {
    // 27 EU members, 3 other EEA states, the UK, Switzerland, 9 EU outermost
    // region and Åland codes, the 3 Crown Dependencies and Gibraltar.
    expect(AD_CONSENT_REGIONS.size).toBe(45)
    for (const market of ['MY', 'SG', 'US', 'ID', 'TW', 'HK', 'CN', 'TH', 'VN', 'PH']) {
      expect(AD_CONSENT_REGIONS.has(market)).toBe(false)
    }
  })
})

describe('the ad-conversions Worker', () => {
  it('refuses purchases from the same regions the app never measures', () => {
    expect([...WORKER_CONSENT_REGIONS].sort()).toEqual([...AD_CONSENT_REGIONS].sort())
  })
})
