// Rules about the repository itself that used to be prose in AGENTS.md. Each one
// is here because it was broken at least once; the message says what to do.
// Run by `pnpm check` (`pnpm test:repo`) and by repo-rules.yml on every pull
// request, including the website- and App Studio-only ones `pnpm check` skips.
// Node built-ins only: that workflow installs nothing.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix } from 'node:path'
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
  // Every released binary keeps calling the backend, and an OTA reaches only
  // binaries with its native fingerprint, never the ones already out. Add, default and keep answering; renaming is deleting. When a removal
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
  // Without it, Expo reads the installed react-dom as a web build, and every
  // export (the CI Bundle job, an OTA deploy) fails on a platform the app does
  // not have.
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

test('only deploy.yml ships an over-the-air update, to beta first and production an hour later', () => {
  // AGENTS.md: never push a hot update unasked. A merge sends an update to
  // `beta` (TestFlight) and, after an hour, promotes the same bundle to
  // `production` (README: Over-the-air updates), which is why nothing else may
  // send one: no other workflow, no package script a `pnpm` habit could run,
  // and no helper script but the promotion's. Docs and skills may name the
  // commands; nothing that runs may. `ota.yml` changes a sent update's
  // rollout or promotes one by hand, and is checked below.
  // Treat the Node entry point and the package bin identically in every guard.
  const normalizeCli = (text) => text.replaceAll('hot-updater/dist/index.mjs', 'hot-updater')
  const changing =
    /hot-updater\s+(deploy|bundle\s+(update|enable|promote))\b|\bhu\s+bundle\s+promote\b/
  const runnable = tracked.filter(
    (path) =>
      (/^\.github\/(workflows|scripts)\//.test(path) ||
        /(^|\/)package\.json$/.test(path) ||
        /^(scripts|apps\/[^/]+\/scripts)\//.test(path)) &&
      !path.endsWith('.test.mjs') &&
      !path.includes('node_modules/'),
  )
  // repo-rules.yml checks out only part of the tree, and a pull request that
  // touches only the website or the App Studio runs nothing else, so a file
  // the checkout left out is read from git rather than skipped.
  const contents = (path) =>
    existsSync(join(root, path))
      ? read(path)
      : execFileSync('git', ['show', `:${path}`], { cwd: root, encoding: 'utf8' })
  const allowed = [
    '.github/workflows/deploy.yml',
    '.github/workflows/ota.yml',
    '.github/scripts/ota-promote.sh',
  ]
  const offenders = runnable.filter(
    (path) => !allowed.includes(path) && changing.test(normalizeCli(contents(path))),
  )
  assert.deepEqual(
    offenders,
    [],
    "ship updates from deploy.yml's `beta` job and ota-promote.yml only",
  )

  const workflow = read('.github/workflows/deploy.yml')
  const slice = (from, to) =>
    workflow.slice(workflow.indexOf(`\n  ${from}:\n`), workflow.indexOf(`\n  ${to}:\n`))
  // Comments may name the command; only a line that runs it counts.
  const code = (text) =>
    text
      .split('\n')
      .filter((line) => !/^\s*#/.test(line))
      .join('\n')

  // The one deploy: in `beta`, from main, in the `ota` environment (the only
  // place the signing key is), to the `beta` channel, on a merge or an `ota`
  // dispatch.
  const beta = slice('beta', 'handoff')
  assert.ok(beta.length > 0, 'deploy.yml has a `beta` job before `handoff`')
  assert.match(
    beta,
    /^ {6}\(github\.event_name == 'push' \|\| \(github\.event_name == 'workflow_dispatch' && github\.event\.inputs\.profile == 'ota'\)\)$/m,
    'the `beta` job runs on a merge or an `ota` dispatch',
  )
  assert.match(beta, /^\s+environment: ota$/m)
  assert.match(beta, /github\.ref != 'refs\/heads\/main'/)
  assert.match(beta, /^\s+CHANNEL: beta$/m)
  const deploys = normalizeCli(code(workflow)).match(/hot-updater\s+deploy\b/g) ?? []
  assert.equal(deploys.length, 1, 'one `hot-updater deploy` in deploy.yml')
  assert.match(
    code(beta),
    /ota-compression\.mjs \.\/node_modules\/hot-updater\/dist\/index\.mjs deploy .* -c "\$CHANNEL"/,
  )
  assert.doesNotMatch(
    normalizeCli(code(workflow)),
    /hot-updater\s+bundle\s+(update|enable|promote)\b/,
  )

  // Production only through ota-promote.yml, after `soak`'s hour (the `ota-soak`
  // environment's wait timer), with ota-promote.sh's checks. The hour is not in
  // deploy.yml: GitHub cannot re-run a dropped store build while its run is
  // still going (retry-unstarted-builds.yml).
  assert.match(slice('handoff', 'dev-build'), /gh workflow run ota-promote\.yml/)
  assert.doesNotMatch(code(workflow), /ota-soak|ota-promote\.sh/)
  const promotion = read('.github/workflows/ota-promote.yml')
  assert.match(promotion, /^on:\n {2}workflow_dispatch:\n(?: {4}.*\n|\n)*(?! )/m)
  const promoteAt = promotion.indexOf('\n  promote:\n')
  assert.match(promotion.slice(0, promoteAt), /^ {4}environment: ota-soak$/m)
  const promote = promotion.slice(promoteAt)
  assert.match(promote, /^ {4}needs: soak$/m)
  assert.match(promote, /^ {4}environment: ota$/m)
  assert.match(promote, /ota-promote\.sh/)
  assert.ok(read('.github/scripts/ota-promote.sh').includes('ota-pending.sh'))

  // ota.yml: dispatched by hand from main only, in the `ota` environment, and
  // never a deploy, so it can change a rollout or promote, but cannot build an
  // update.
  const manage = read('.github/workflows/ota.yml')
  assert.match(manage, /^on:\n {2}workflow_dispatch:\n(?: {4}.*\n|\n)*(?! )/m)
  assert.doesNotMatch(manage, /^ {2}(push|pull_request|schedule|workflow_run):/m)
  assert.match(manage, /if: github\.ref != 'refs\/heads\/main'\n(?: {8}.*\n)*? {10}exit 1\n/)
  assert.match(manage, /^ {4}environment: ota$/m)
  assert.doesNotMatch(normalizeCli(manage), /\b(hu|hot-updater)\s+deploy\b/)

  // A store build always takes `production`, so a test channel's updates can
  // never reach a customer, and it refuses to build without the client key.
  const config = read('apps/mobile/app.config.ts')
  assert.match(config, /HOT_UPDATER_CHANNEL=\$\{channel\} is set for a production build/)
  assert.match(config, /EXPO_PUBLIC_HOT_UPDATER_API_KEY is not set for this production build/)
  const plugin = JSON.parse(read('apps/mobile/app.json')).expo.plugins.find(
    (p) => Array.isArray(p) && p[0] === '@hot-updater/expo',
  )
  assert.equal(plugin?.[1]?.channel, 'production')
  assert.equal(plugin?.[1]?.publicKeyPath, './keys/public-key.pem', 'bundles stay signed')
})

test('deploy.yml decides from NON_APP_PATHS which pushes reach the app', () => {
  // A push that changes only these paths sends no OTA update and builds for no
  // store, and `promote` uses the same list to tell whether main has moved past
  // a commit with an app change, in which case that commit's run stands down
  // for the newer one.
  // The push trigger has no path filter: GitHub reads only the first 300
  // changed files against one, so a big push with an app change could start
  // no run while the run before it stood down for that change.
  const workflow = read('.github/workflows/deploy.yml')
  const push = workflow.slice(
    workflow.indexOf('\n  push:\n'),
    workflow.indexOf('\n  pull_request:\n'),
  )
  assert.doesNotMatch(
    push,
    /^ {4}paths(-ignore)?:/m,
    'no path filter on push; plan and store_plan classify the diff',
  )
  for (const [job, next] of [
    ['plan', 'store_plan'],
    ['store_plan', 'deploy'],
  ]) {
    const body = workflow.slice(
      workflow.indexOf(`\n  ${job}:\n`),
      workflow.indexOf(`\n  ${next}:\n`),
    )
    assert.match(
      body,
      /^ {8}run: \.github\/scripts\/push-changes-app\.sh "\$BEFORE"$/m,
      `\`${job}\` classifies the push with push-changes-app.sh`,
    )
  }
  const pattern = workflow.match(/^ {2}NON_APP_PATHS: '([^']+)'$/m)?.[1]
  assert.ok(pattern, 'deploy.yml sets NON_APP_PATHS in its top-level env')
  const nonApp = new RegExp(pattern)
  for (const path of [
    'apps/cloudflare/workers/ota/src/index.ts',
    'apps/web/src/app/page.tsx',
    'apps/app-studio/scenes/a.ts',
    '.github/workflows/deploy.yml',
    '.githooks/pre-push',
    '.agents/skills/a/SKILL.md',
    '.claude/settings.json',
    '.codex/config.toml',
    'scripts/repo-rules.test.mjs',
    'README.md',
    'apps/mobile/notes.md',
    'apps/supabase/migrations/20260101000000_a.sql',
    'apps/supabase/schemas/a.sql',
    'apps/supabase/tests/a.test.sql',
    'apps/supabase/scripts/lib/a.mjs',
    'apps/supabase/config.toml',
    'apps/supabase/functions/scan-meal/index.ts',
    'apps/supabase/functions/_shared/a.test.ts',
  ]) {
    assert.match(path, nonApp, `${path} cannot reach the app, so it must ship nothing to phones`)
  }
  for (const path of [
    'apps/mobile/app.json',
    'apps/mobile/scripts/a.mjs',
    'apps/supabase/functions/_shared/icon-match.ts',
    'apps/supabase/a-new-folder/a.ts',
    'packages/a/b.ts',
    'patches/a.patch',
    'pnpm-lock.yaml',
    'package.json',
  ]) {
    assert.doesNotMatch(path, nonApp, `NON_APP_PATHS must not match ${path}, which reaches the app`)
  }

  // The app may import from outside its own folder (`src/lib/ingredient-icon.ts`
  // takes the edge functions' matcher). Follow each such import, and what it
  // imports in turn: a listed path the app bundles would change the app without
  // an update or a store build.
  const contents = (path) =>
    existsSync(join(root, path))
      ? read(path)
      : execFileSync('git', ['show', `:${path}`], { cwd: root, encoding: 'utf8' })
  const source = /\.(?:[cm]?[jt]sx?)$/
  const imports = (path) =>
    [...contents(path).matchAll(/(?:from|import|require)\s*\(?\s*['"](\.[^'"]+)['"]/g)].map((m) =>
      posix.normalize(posix.join(posix.dirname(path), m[1])),
    )
  const outside = tracked
    .filter((path) => /^(apps\/mobile|packages)\//.test(path) && source.test(path))
    .filter((path) => !/(^|\/)__tests__\/|\.test\./.test(path))
    .flatMap(imports)
    .filter((path) => !/^(apps\/mobile|packages)\//.test(path))
  const reached = new Set()
  while (outside.length > 0) {
    const path = outside.pop()
    if (reached.has(path)) continue
    reached.add(path)
    assert.doesNotMatch(path, nonApp, `the app imports ${path}, so NON_APP_PATHS must not list it`)
    if (tracked.includes(path) && source.test(path)) outside.push(...imports(path))
  }
  assert.ok(
    reached.has('apps/supabase/functions/_shared/icon-match.ts'),
    'the import scan still finds the matcher the app takes from the edge functions',
  )
})

test('a push whose changes cannot be read counts as an app change', () => {
  const pattern = read('.github/workflows/deploy.yml').match(/^ {2}NON_APP_PATHS: '([^']+)'$/m)?.[1]
  const dir = mkdtempSync(join(tmpdir(), 'push-changes-app-'))
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args], {
      cwd: dir,
      encoding: 'utf8',
    }).trim()
  const commit = (...paths) => {
    for (const path of paths) {
      mkdirSync(join(dir, dirname(path)), { recursive: true })
      writeFileSync(join(dir, path), `${Math.random()}`)
    }
    git('add', '-A')
    git('commit', '-qm', 'a')
    return git('rev-parse', 'HEAD')
  }
  const answer = (before, nonApp = pattern) => {
    const output = join(dir, '.git', 'output')
    writeFileSync(output, '')
    execFileSync('bash', [join(root, '.github/scripts/push-changes-app.sh'), before], {
      cwd: dir,
      env: { ...process.env, GITHUB_OUTPUT: output, NON_APP_PATHS: nonApp },
      stdio: 'pipe',
    })
    return readFileSync(output, 'utf8').trim()
  }
  try {
    git('init', '-q')
    const first = commit('README.md')
    const app = commit('apps/mobile/src/a.ts', 'README.md')
    assert.equal(answer(first), 'app=true')
    const database = commit('apps/supabase/schemas/a.sql', 'apps/web/ä.ts')
    assert.equal(answer(app), 'app=false')
    // The whole push counts, not its last commit.
    assert.equal(answer(first), 'app=true')
    commit('a-path-nobody-listed')
    assert.equal(answer(database), 'app=true')
    // Unreadable: a commit that is not there, a new branch, no commit at all,
    // and a pattern that is missing or broken.
    commit('README.md')
    assert.equal(answer('1'.repeat(40)), 'app=true')
    assert.equal(answer('0'.repeat(40)), 'app=true')
    assert.equal(answer(''), 'app=true')
    assert.equal(answer('HEAD^', ''), 'app=true')
    assert.equal(answer('HEAD^', '('), 'app=true')
    assert.equal(answer('HEAD^'), 'app=false')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('CI runs all of `pnpm check`, and nothing ships before it passed', () => {
  // `pnpm check` runs in three jobs in CI: the app's jest in halves
  // (`app-tests`), the rest in `test`. A part added to `pnpm check` alone would
  // pass everywhere and be run by nobody.
  const workflow = read('.github/workflows/deploy.yml')
  const job = (from, to) =>
    workflow.slice(workflow.indexOf(`\n  ${from}:\n`), workflow.indexOf(`\n  ${to}:\n`))
  const rest = job('test', 'app-tests')
  const appTests = job('app-tests', 'bundle')
  const [turbo, ...others] = JSON.parse(read('package.json')).scripts.check.split(' && ')
  assert.equal(turbo, 'turbo typecheck test lint', 'split a new turbo task between the jobs too')
  assert.match(rest, /^ {10}pnpm exec turbo typecheck lint$/m)
  assert.match(rest, /^ {10}pnpm exec turbo test --filter='!@ricecal\/mobile'$/m)
  for (const part of others) {
    const command = part.replace(/^biome/, 'pnpm exec biome')
    assert.ok(rest.includes(`\n          ${command}\n`), `the Test job runs \`${command}\``)
  }
  assert.equal(
    JSON.parse(read('apps/mobile/package.json')).scripts.test,
    'jest --passWithNoTests',
    'App tests runs what the app calls its tests',
  )
  const shards = appTests.match(/^ {8}shard: \[([\d, ]+)\]$/m)[1].split(', ')
  assert.ok(
    appTests.includes(`--shard=\${{ matrix.shard }}/${shards.length}\n`),
    'every shard runs',
  )

  // The store build and the update wait for these jobs by name.
  const waits = workflow.match(/wait-for-jobs\.sh .*$/gm)
  assert.equal(waits.length, 2)
  const names = ['Test', ...shards.map((n) => `"App tests (${n}/${shards.length})"`)]
  for (const wait of waits) assert.equal(wait, `wait-for-jobs.sh ${names.join(' ')}`)
  assert.ok(appTests.includes(`name: App tests (\${{ matrix.shard }}/${shards.length})\n`))
})

test('every GitHub Action is pinned to a commit', () => {
  const workflows = tracked.filter((path) => /^\.github\/workflows\/.*\.ya?ml$/.test(path))
  for (const file of workflows) {
    for (const [, ref] of read(file).matchAll(/^\s*(?:- )?uses:\s+(\S+)/gm)) {
      if (ref.startsWith('./')) continue
      assert.match(ref, /@[a-f0-9]{40}$/, `${file}: pin ${ref} to a full commit hash`)
    }
  }
})

test('the Android widgets fetch their pictures off the thread every Expo module shares', () => {
  const module = read(
    'apps/mobile/modules/ricecal-widgets/android/src/main/java/expo/modules/ricecalwidgets/RiceCalWidgetsModule.kt',
  )
  const setArt = module
    .slice(module.indexOf('AsyncFunction("setArtAsync")'))
    .split('AsyncFunction(')[1]
  assert.match(
    setArt ?? '',
    /Coroutine[\s\S]*withContext\(Dispatchers\.IO\)[\s\S]*ArtStore\.write/,
    'a plain AsyncFunction holds the keychain, and so every request, while a photo downloads (README: A widget is not the app)',
  )
})
