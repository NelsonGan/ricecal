import { formatAppVersion } from '../app-version'

describe('formatAppVersion', () => {
  it('shows the store version and its build number', () => {
    expect(formatAppVersion({ version: '1.0.1', build: '42', release: null })).toBe('1.0.1 (42)')
  })

  it('adds the update running on top of the store build', () => {
    expect(formatAppVersion({ version: '1.0.1', build: '42', release: 12 })).toBe(
      '1.0.1 (42) · v12',
    )
  })

  it('leaves out a missing build number or one that repeats the version', () => {
    expect(formatAppVersion({ version: '1.0.1', build: null, release: null })).toBe('1.0.1')
    expect(formatAppVersion({ version: '1.0.1', build: '1.0.1', release: 3 })).toBe('1.0.1 · v3')
  })

  it('shows nothing without a version', () => {
    expect(formatAppVersion({ version: null, build: '42', release: 12 })).toBeNull()
  })
})
