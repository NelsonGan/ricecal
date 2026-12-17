import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

/**
 * The D1 migrations `cloudflare.yml` applies are copies of the ones the
 * pinned `@hot-updater/cloudflare` ships for its Worker. An upgrade that adds
 * a migration, with nobody copying it, would deploy a server whose schema
 * fence answers every update check with 503.
 */

const here = dirname(fileURLToPath(import.meta.url))
const committed = join(here, '../../../d1/ota/migrations')
const require = createRequire(import.meta.url)
const shipped = join(
  dirname(require.resolve('@hot-updater/cloudflare/package.json')),
  'worker/migrations',
)

test('the committed D1 migrations are the pinned package’s, byte for byte', () => {
  const ours = readdirSync(committed)
    .filter((name) => name.endsWith('.sql'))
    .sort()
  const theirs = readdirSync(shipped)
    .filter((name) => name.endsWith('.sql'))
    .sort()
  assert.deepEqual(
    ours,
    theirs,
    `Copy node_modules/@hot-updater/cloudflare/worker/migrations/*.sql into apps/cloudflare/d1/ota/migrations`,
  )
  for (const name of ours) {
    assert.equal(
      readFileSync(join(committed, name), 'utf8'),
      readFileSync(join(shipped, name), 'utf8'),
      `${name} differs from the package's`,
    )
  }
})

test('every HotUpdater package is on one version', () => {
  const versions = new Map()
  const manifests = [join(here, '../package.json'), join(here, '../../../../mobile/package.json')]
  for (const path of manifests) {
    const manifest = JSON.parse(readFileSync(path, 'utf8'))
    for (const [name, version] of Object.entries({
      ...manifest.dependencies,
      ...manifest.devDependencies,
    })) {
      if (name === 'hot-updater' || name.startsWith('@hot-updater/'))
        versions.set(`${path}:${name}`, version)
    }
  }
  const distinct = new Set(versions.values())
  assert.equal(
    distinct.size,
    1,
    `HotUpdater versions differ: ${JSON.stringify(Object.fromEntries(versions))}`,
  )
  assert.match([...distinct][0], /^\d+\.\d+\.\d+$/, 'pin an exact version, not a range')
})
