import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'

/**
 * `wait-for-backend.sh` against a made-up GitHub: a `gh` on the PATH that
 * answers from a file. The deadline is zero, so one look decides: exit 0 when
 * the backend is out, 1 when it would still be waiting.
 */

const script = resolve(import.meta.dirname, '../.github/scripts/wait-for-backend.sh')

// Applies the caller's own --jq with the real jq, so the filters are tested too.
const GH = `#!/usr/bin/env node
const { readFileSync } = require('node:fs')
const { spawnSync } = require('node:child_process')
const args = process.argv.slice(2)
const path = args.find((arg) => arg.startsWith('repos/'))
const answers = JSON.parse(readFileSync(process.env.GH_ANSWERS, 'utf8'))
const key = Object.keys(answers).find((part) => path.includes(part))
if (!key) { console.error('HTTP 404: ' + path); process.exit(1) }
const jq = spawnSync('jq', ['-r', args[args.indexOf('--jq') + 1]], { input: JSON.stringify(answers[key]) })
process.stdout.write(jq.stdout)
process.stderr.write(jq.stderr)
process.exit(jq.status)
`

const check = (status, conclusion = null) => ({ check_runs: [{ status, conclusion }] })
const newer = (...shas) => ({ status: 'ahead', commits: shas.map((sha) => ({ sha })) })

function look(answersFor) {
  const dir = mkdtempSync(join(tmpdir(), 'wait-for-backend-'))
  try {
    const git = (...args) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
        cwd: dir,
        encoding: 'utf8',
      }).trim()
    git('init', '-q')
    git('commit', '-q', '--allow-empty', '-m', 'one')
    const sha = git('rev-parse', 'HEAD')
    writeFileSync(join(dir, 'gh'), GH)
    chmodSync(join(dir, 'gh'), 0o755)
    writeFileSync(join(dir, 'answers.json'), JSON.stringify(answersFor(sha)))
    const { status, stdout } = spawnSync('bash', [script], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        GH_ANSWERS: join(dir, 'answers.json'),
        GITHUB_REPOSITORY: 'o/r',
        GITHUB_SHA: sha,
        WAIT_TIMEOUT_SECONDS: '0',
      },
    })
    return { status, stdout }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test("goes on once this commit's own check passed", () => {
  const { status, stdout } = look((sha) => ({
    [`commits/${sha}/`]: check('completed', 'success'),
  }))
  assert.equal(status, 0, stdout)
})

// A merge seconds later makes Supabase drop this commit's check, which then
// says in_progress for ever. The newer deploy carries this commit's backend.
test('goes on when a newer commit on main deployed instead', () => {
  const { status, stdout } = look((sha) => ({
    [`commits/${sha}/`]: check('in_progress'),
    [`compare/${sha}...main`]: newer('bbb', 'ccc'),
    'commits/bbb/': check('completed', 'success'),
    'commits/ccc/': check('in_progress'),
  }))
  assert.equal(status, 0, stdout)
  assert.match(stdout, /bbb/)
})

test('goes on when Supabase never posted a check on this commit but did on a newer one', () => {
  const { status, stdout } = look((sha) => ({
    [`commits/${sha}/`]: { check_runs: [] },
    [`compare/${sha}...main`]: newer('bbb'),
    'commits/bbb/': check('completed', 'success'),
  }))
  assert.equal(status, 0, stdout)
})

for (const conclusion of ['stale', 'cancelled', 'skipped']) {
  test(`treats a check that ended as ${conclusion} as dropped, not failed`, () => {
    const dropped = (sha) => ({ [`commits/${sha}/`]: check('completed', conclusion) })
    const rescued = look((sha) => ({
      ...dropped(sha),
      [`compare/${sha}...main`]: newer('bbb'),
      'commits/bbb/': check('completed', 'success'),
    }))
    assert.equal(rescued.status, 0, rescued.stdout)
    const alone = look((sha) => ({
      ...dropped(sha),
      [`compare/${sha}...main`]: { status: 'identical', commits: [] },
    }))
    assert.equal(alone.status, 1, alone.stdout)
    assert.match(alone.stdout, new RegExp(`Supabase Preview: ${conclusion}`))
  })
}

test('names the newer deploy that failed', () => {
  const { status, stdout } = look((sha) => ({
    [`commits/${sha}/`]: check('in_progress'),
    [`compare/${sha}...main`]: newer('bbb'),
    'commits/bbb/': check('completed', 'failure'),
  }))
  assert.equal(status, 1, stdout)
  assert.match(stdout, /in_progress, and on the newer bbb it ended as failure/)
})

for (const [name, answers] of [
  ['is the newest', (sha) => ({ [`compare/${sha}...main`]: { status: 'identical', commits: [] } })],
  [
    'has only newer ones still deploying or failed',
    (sha) => ({
      [`compare/${sha}...main`]: newer('bbb', 'ccc'),
      'commits/bbb/': check('completed', 'failure'),
      'commits/ccc/': check('in_progress'),
    }),
  ],
  [
    'is not on main',
    (sha) => ({
      [`compare/${sha}...main`]: { ...newer('bbb'), status: 'diverged' },
      'commits/bbb/': check('completed', 'success'),
    }),
  ],
  ['cannot be compared with main', () => ({})],
]) {
  test(`keeps waiting when a commit still deploying ${name}`, () => {
    const { status, stdout } = look((sha) => ({
      [`commits/${sha}/`]: check('in_progress'),
      ...answers(sha),
    }))
    assert.equal(status, 1, stdout)
    assert.match(stdout, /Still waiting/)
  })
}

test("stops when this commit's own check failed, whatever a newer one says", () => {
  const { status, stdout } = look((sha) => ({
    [`commits/${sha}/`]: check('completed', 'failure'),
    [`compare/${sha}...main`]: newer('bbb'),
    'commits/bbb/': check('completed', 'success'),
  }))
  assert.equal(status, 1, stdout)
  assert.match(stdout, /Supabase Preview: failure/)
})
