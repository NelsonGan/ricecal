import { execFileSync } from 'node:child_process'

// Load the pinned CLI with both CI preloads, but replace argument parsing with
// exports for this process. No deploy, server, storage or credentials.
const fixture = `
  import assert from 'node:assert/strict'
  import { registerHooks } from 'node:module'
  const entry = import.meta.resolve('./node_modules/hot-updater/dist/index.mjs')
  registerHooks({
    load(url, context, nextLoad) {
      const result = nextLoad(url, context)
      if (url !== entry) return result
      const code = Buffer.from(result.source).toString()
      const end = code.indexOf('const program = new Command')
      assert.ok(end > 0)
      return { ...result, source: code.slice(0, end) + 'export { createAutoPatches, getBuiltInBase }' }
    },
  })
  const { createAutoPatches, getBuiltInBase } = await import(entry)
`

test('only the native patch lookup crosses from beta to production', () => {
  execFileSync(process.execPath, [
    '--import',
    '../../.github/scripts/ota-store-base.mjs',
    '--import',
    '../../.github/scripts/ota-compression.mjs',
    '--input-type=module',
    '-e',
    fixture +
      `
      const fingerprintHash = 'a'.repeat(64)
      for (const platform of ['ios', 'android']) {
        for (const channel of ['beta','production','ota-test']) {
          const lookups = []
          let releases
          const summary = await createAutoPatches({
            platform, channel, bundleId: 'new', maxBaseBundles: 3,
            target: { fingerprintHash, appVersion: null },
            core: {
              findBaseBundleIds(key) { releases = key; return [] },
              findNativeBuild(scope) { lookups.push(scope); return null },
            },
          })
          assert.deepEqual(summary.failures, [])
          assert.ok(releases.includes(Buffer.from(channel).toString('base64url')))
          const scope = {platform, channel:channel === 'beta' ? 'production' : channel, fingerprintHash, appVersion:null}
          assert.deepEqual(lookups, [scope, scope])
          assert.equal(summary.candidateCount, 0)

          // A submitted build may be newer than the one live in the store.
          const store = { min_bundle_id: '001' }
          const newest = { min_bundle_id: '002' }
          const select = (marked, latest) => getBuiltInBase({
            platform, channel: scope.channel, bundleId: '003',
            target: { fingerprintHash, appVersion: null },
            core: {
              findNativeBuild(key, filter) {
                assert.deepEqual(key, scope)
                if (filter.storeBuild) return marked
                assert.equal(filter.builtInOlderThan, '003')
                return latest
              },
            },
          })
          assert.deepEqual(await select(store, newest), { build: store, marked: true })
          assert.deepEqual(await select(null, newest), { build: newest, marked: false })
          assert.equal(await select({ ...store, is_sandbox: true }, { min_bundle_id: '004' }), null)
        }
      }
    `,
  ])
})
