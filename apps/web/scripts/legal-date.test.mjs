// A change to a legal page must move the date it says it was last updated.
//
// Compares this branch with the base it will merge into: LEGAL_BASE when set
// (web.yml sets HEAD^1, the base side of the pull request's merge commit),
// otherwise the merge base with origin/main. Skips when neither exists, as on
// a shallow checkout of main.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { test } from 'node:test'

// The paths below are relative to apps/web, wherever the test is run from.
const web = join(import.meta.dirname, '..')
const git = (...args) =>
  execFileSync('git', args, { cwd: web, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()

function base() {
  if (process.env.LEGAL_BASE) return git('rev-parse', '--verify', process.env.LEGAL_BASE)
  try {
    return git('merge-base', 'HEAD', 'origin/main')
  } catch {
    return null
  }
}

const LEGAL_PAGES = ['src/app/privacy', 'src/app/terms', 'src/app/data-deletion']

test('a legal page change bumps LEGAL_LAST_UPDATED', (t) => {
  const from = base()
  if (!from) return t.skip('no base to compare with')
  // Against the working tree, so an uncommitted edit counts too.
  const changed = git('diff', '--name-only', from, '--', ...LEGAL_PAGES)
  if (!changed) return
  const site = git('diff', '-U0', from, '--', 'src/lib/site.ts')
  assert.match(
    site,
    /^\+export const LEGAL_LAST_UPDATED/m,
    `${changed.split('\n').join(', ')} changed: bump LEGAL_LAST_UPDATED in src/lib/site.ts`,
  )
})
