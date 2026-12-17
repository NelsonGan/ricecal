#!/usr/bin/env node
/**
 * `pnpm check` step: fails when `fingerprint.json` no longer matches the
 * native interface this checkout builds (README: Over-the-air updates).
 *
 * The file is what a merge's fingerprint is compared with, and what every
 * store build embeds. A native change committed without it would still go to
 * the store, since CI computes the fingerprint itself, but a stale file makes
 * HotUpdater's deploy refuse with "Fingerprint mismatch" and leaves the
 * repo saying something the binaries do not. Rewriting it is the fix, so this
 * rewrites it and says to commit it.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const file = join(app, 'fingerprint.json')
const hashes = () => {
  const { ios, android } = JSON.parse(readFileSync(file, 'utf8'))
  return `${ios.hash} ${android.hash}`
}

const before = hashes()
execFileSync('npx', ['--no-install', 'hot-updater', 'fingerprint', 'create'], {
  cwd: app,
  stdio: ['ignore', 'ignore', 'inherit'],
})
if (hashes() !== before) {
  console.error(
    'apps/mobile/fingerprint.json was stale: a native input changed. It has been rewritten; commit it.\n' +
      'A new fingerprint means this change ships as a store build, not an update (README: Over-the-air updates).',
  )
  process.exit(1)
}
console.log('fingerprint.json is current.')
