/**
 * The store version (README: Over-the-air updates). It is not in app.json, a
 * fingerprint input: the weekly store build bumps it, and a bump there would
 * leave every older version without updates.
 */

const original = process.env.APP_VERSION

afterEach(() => {
  if (original === undefined) delete process.env.APP_VERSION
  else process.env.APP_VERSION = original
  jest.resetModules()
})

function version(appVersion?: string): string | undefined {
  if (appVersion === undefined) delete process.env.APP_VERSION
  else process.env.APP_VERSION = appVersion
  jest.resetModules()
  return require('../app.config').default({ config: {} }).version
}

it('is not in app.json, and so not in the fingerprint', () => {
  expect(require('../app.json').expo.version).toBeUndefined()
  const fingerprint = require('../fingerprint.json')
  for (const platform of ['ios', 'android']) {
    const files = fingerprint[platform].sources.map(
      (source: { filePath?: string }) => source.filePath,
    )
    expect(files).toContain('app.json')
    expect(files).not.toContain('version.json')
  }
})

it('comes from version.json in a local build', () => {
  expect(version()).toBe(require('../version.json').version)
})

it('comes from APP_VERSION in a store build', () => {
  expect(version('2.3.4')).toBe('2.3.4')
})

it('refuses a version a store would not take', () => {
  expect(() => version('2.3')).toThrow(/MAJOR\.MINOR\.PATCH/)
})
