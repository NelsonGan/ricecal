import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import worker from './index.ts'

test('the jobs Worker has no HTTP route', () => {
  // A scheduled job has no caller to authenticate, so it has no caller at all:
  // no fetch handler, and no hostname for one to answer on.
  assert.equal(typeof worker.scheduled, 'function')
  assert.equal(worker.fetch, undefined)
  const config = readFileSync(join(import.meta.dirname, '../wrangler.jsonc'), 'utf8')
  assert.match(config, /^\s*"workers_dev":\s*false/m)
  assert.match(config, /^\s*"preview_urls":\s*false/m)
  assert.doesNotMatch(config, /^\s*"routes?":/m)
})
