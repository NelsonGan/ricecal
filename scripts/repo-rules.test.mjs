// Rules about the repository itself that used to be prose in AGENTS.md. Each one
// is here because it was broken at least once; the message says what to do.
// Run by `pnpm check` (`pnpm test:repo`) and by repo-rules.yml on every pull
// request, including the website- and App Studio-only ones `pnpm check` skips.
// Node built-ins only: that workflow installs nothing.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

const root = join(import.meta.dirname, '..')
const read = (path) => readFileSync(join(root, path), 'utf8')
// Untracked files too, so a new file fails locally before it is added.
const tracked = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
  { cwd: root, encoding: 'utf8' },
)
  .split('\0')
  .filter(Boolean)

test('README.md is the only documentation file', () => {
  // Scattered docs are what the single README replaced. Skills are agent
  // procedures, not documentation, and live under .agents/skills.
  const allowed = new Set(['README.md', 'AGENTS.md', 'CLAUDE.md'])
  const docs = tracked.filter(
    (path) =>
      /\.(md|mdx|markdown)$/i.test(path) &&
      !allowed.has(path) &&
      !path.startsWith('.agents/skills/') &&
      !path.includes('node_modules/'),
  )
  assert.deepEqual(docs, [], 'Put this in README.md instead of a new documentation file')
})

test('.claude/skills is the .agents/skills directory, not a copy', () => {
  // Claude reads .claude/skills and Codex reads .agents/skills. Two copies
  // drifted; one directory and a link cannot.
  const link = join(root, '.claude/skills')
  assert.ok(
    lstatSync(link).isSymbolicLink(),
    '.claude/skills must be a symlink to ../.agents/skills',
  )
  assert.equal(readlinkSync(link), '../.agents/skills')
})

test('PR screenshots and recordings are never committed', () => {
  // Committed evidence once made every clone 101 MB bigger, and the history
  // was rewritten to take 159 MB of it back out. Attach them to the PR.
  assert.deepEqual(
    tracked.filter((path) => path.startsWith('.github/pr-assets/')),
    [],
  )
  assert.match(read('.gitignore'), /^\.github\/pr-assets\/$/m)
})

test('a bundled edge function imports nothing from jsr.io', () => {
  // jsr.io going down once failed every deploy. Tests may use jsr:@std/assert,
  // since the bundler never sees them. A dependency can come in through a
  // function's import map as well as through a specifier in the source.
  const dir = join(root, 'apps/supabase/functions')
  const offenders = []
  for (const entry of readdirSync(dir, { recursive: true })) {
    const path = String(entry)
    const source = path.endsWith('.ts') && !path.endsWith('.test.ts')
    if (!source && !path.endsWith('deno.json')) continue
    if (/['"]jsr:/.test(readFileSync(join(dir, path), 'utf8'))) offenders.push(path)
  }
  assert.deepEqual(offenders, [], 'import from npm: instead of jsr:')
})

test('the website Worker config keeps its tombstone and declares no catalogue token', () => {
  const config = read('apps/web/cloudflare.config.ts')
  // Deleting the tombstone makes the next deploy fail to delete the class.
  assert.match(config, /DOQueueHandler:\s*exports\.durableObject\(\{\s*state:\s*"deleted"\s*\}\)/)
  // WEB_CATALOGUE_TOKEN is a Worker secret. Declared as a var, a deploy would
  // overwrite the secret with the placeholder.
  assert.doesNotMatch(config, /^\s*WEB_CATALOGUE_TOKEN\s*:/m)
  for (const name of ['wrangler.json', 'wrangler.jsonc', 'wrangler.toml']) {
    assert.ok(
      !existsSync(join(root, 'apps/web', name)),
      `apps/web/${name}: cloudflare.config.ts is the config`,
    )
  }
})

test('the website never claims an aggregate rating in structured data', () => {
  // Self-served review markup is against Google's policy and can cost the
  // site its rich results.
  const dir = join(root, 'apps/web/src')
  const offenders = readdirSync(dir, { recursive: true })
    .map(String)
    .filter((path) => /\.(tsx?|json)$/.test(path))
    .filter((path) => readFileSync(join(dir, path), 'utf8').includes('aggregateRating'))
  assert.deepEqual(offenders, [])
})

test('the App Studio API only listens on this Mac', () => {
  // Its routes delete files and rewrite the store listings. Bound wider, any
  // LAN machine could call them.
  const studio = JSON.parse(read('apps/app-studio/package.json'))
  for (const script of ['dev', 'start']) {
    assert.match(
      studio.scripts[script] ?? '',
      /--hostname 127\.0\.0\.1\b/,
      `apps/app-studio ${script}`,
    )
  }
  assert.ok(existsSync(join(root, 'apps/app-studio/src/middleware.ts')))
})

test('a new migration does not drop or rename what a released app reads', () => {
  // Every released binary keeps calling the backend, and an OTA cannot reach
  // it. Add, default and keep answering; renaming is deleting. When a removal
  // really is safe (nothing released reads it any more), say so on the line:
  //   alter table t drop column c; -- allow-breaking: 1.0.x stopped reading c
  const cutoff = '20261204020751' // migrations up to here predate this check
  const dir = join(root, 'apps/supabase/migrations')
  const offenders = []
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql'))) {
    if (file.slice(0, 14) <= cutoff) continue
    readFileSync(join(dir, file), 'utf8')
      .split('\n')
      .forEach((line, index) => {
        const code = line.replace(/--.*$/, '')
        if (
          // Views and functions are dropped and recreated by every diff that
          // changes their shape, so they are not here.
          /\b(drop\s+(column|table|type)|rename\s+(column|to))\b/i.test(code) &&
          !/--\s*allow-breaking:\s*\S/.test(line)
        ) {
          offenders.push(`${file}:${index + 1}: ${line.trim()}`)
        }
      })
  }
  assert.deepEqual(
    offenders,
    [],
    'extend the backend instead, or mark the line -- allow-breaking: <why it is safe>',
  )
})

test('app.json keeps the settings each SDK upgrade tried to change', () => {
  const app = JSON.parse(read('apps/mobile/app.json')).expo
  // Without it, Expo reads the installed react-dom as a web build and `eas
  // update` fails exporting a platform the app does not have.
  assert.deepEqual(app.platforms, ['ios', 'android'])
  // "light" pins the whole app, and Appearance reports light in dark mode.
  assert.equal(app.userInterfaceStyle, 'automatic')
  // SDK 58 turned on R8, which strips classes Firebase, RevenueCat and Health
  // Connect reach by reflection.
  const props = app.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-build-properties')
  assert.equal(props?.[1]?.android?.enableMinifyInReleaseBuilds, false)
})

test('the store review dialog has exactly one call site', () => {
  // The OS shows about three a year and tells the app nothing when it shows
  // none, so a second caller can neither be tested nor noticed.
  const dirs = ['apps/mobile/src', 'apps/mobile/app']
  const users = dirs.flatMap((dir) =>
    readdirSync(join(root, dir), { recursive: true })
      .map((path) => `${dir}/${path}`)
      .filter((path) => /\.(ts|tsx)$/.test(path) && !path.includes('__tests__'))
      .filter((path) => /['"]expo-store-review['"]/.test(read(path))),
  )
  assert.deepEqual(users, ['apps/mobile/src/lib/rating/prompt.ts'])
  // A patch range once pulled in a build against a newer expo-modules-core.
  assert.match(
    JSON.parse(read('apps/mobile/package.json')).dependencies['expo-store-review'],
    /^\d+\.\d+\.\d+$/,
  )
})

test('expo-media-library is pinned to a release that matches expo-modules-core', () => {
  // 58.0.15 references a symbol only newer cores have, and the app died at
  // launch in dyld ("Symbol not found ... ExpoModulesCore"). A range would
  // pull a release like that in on any install, so bump both together.
  const deps = JSON.parse(read('apps/mobile/package.json')).dependencies
  assert.match(deps['expo-media-library'], /^\d+\.\d+\.\d+$/)
})

test('the website pins its Cloudflare betas exactly and does not install next', () => {
  const web = JSON.parse(read('apps/web/package.json'))
  const deps = { ...web.dependencies, ...web.devDependencies }
  for (const name of ['cf', '@cloudflare/vite-plugin']) {
    assert.match(deps[name] ?? '', /^\d/, `${name} is a beta: pin it exactly, no ^ or ~`)
  }
  // vinext shims every next/* import; a real `next` would shadow the shims.
  assert.equal(deps.next, undefined)
})
