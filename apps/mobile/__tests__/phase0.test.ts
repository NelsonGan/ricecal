import { isConfigured, PLACEHOLDER } from '@/lib/env'

describe('env placeholder handling', () => {
  it('treats the sentinel as not-yet-provisioned', () => {
    expect(isConfigured(PLACEHOLDER)).toBe(false)
  })

  it('treats a real value as configured', () => {
    expect(isConfigured('sb_publishable_realvalue')).toBe(true)
  })
})
