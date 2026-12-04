#!/usr/bin/env node
/**
 * Imports the design-system icon set into `assets/icons/` and regenerates the
 * static require map at `src/ui/icons.generated.ts`.
 *
 *   node scripts/sync-icons.mjs
 *
 * A developer tool, not a build step: the processed PNGs are committed, so CI and
 * EAS never run it, which is why it may depend on the design system living at
 * `.secrets/RiceCal Design System` (gitignored), on pngquant through npx and on
 * oxipng (`brew install oxipng`).
 *
 * Three transforms matter. Downscale 256 -> 192px, since nothing renders an icon
 * above 64pt, so 192px is @3x for the largest usage. Quantise to a palette:
 * these are flat illustrations, pngquant cuts them ~70% with no visible
 * difference, and skipping it triples the bundle. Then oxipng, which repacks
 * what pngquant wrote without changing a pixel and takes another sixth off:
 * 1.3 MB across the set, in every install.
 *
 * Metro only bundles what the generated map requires, so an icon deleted from
 * `assets/` and from the map leaves the app entirely.
 */
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const APP = join(here, '..')
const SOURCE = join(APP, '..', '..', '.secrets', 'RiceCal Design System', 'icons')
const DEST = join(APP, 'assets', 'icons')
const REGISTRY = join(APP, 'src', 'ui', 'icons.generated.ts')
/**
 * The same names again, for the edge functions.
 *
 * The model that reads a typed meal or a described recipe is asked to pick the
 * drawing for it, so the server needs to know which drawings exist. Edge
 * functions are Deno and outside the pnpm workspace, so they cannot import the
 * registry above; the alternative to writing both files here is a hand-kept
 * second copy, which drifts the first time an icon is renamed and fails
 * silently — the model names an icon nothing can render and the row goes blank.
 *
 * Names only. The server never draws anything.
 */
const EDGE_REGISTRY = join(APP, '..', 'supabase', 'functions', '_shared', 'icons.generated.ts')

const MAX_PX = 192
const QUALITY = '65-88'

/**
 * Rebuild the registry from what is already committed, importing nothing.
 *
 * The design system is not the only way an icon arrives: a sheet cut by
 * `slice-icon-sheet.py` lands straight in `assets/icons`, already at 192px and
 * already quantised. Those need the generated map updating and nothing else,
 * and running the full import for them would be actively destructive — it
 * starts by deleting `assets/icons` and refilling it from a source that has
 * never heard of them.
 *
 * The registry has ONE writer either way, which is the point: two scripts
 * emitting the same file is how the app and the edge functions come to disagree
 * about which drawings exist.
 */
const REGISTRY_ONLY = process.argv.includes('--registry-only')
const FROM = REGISTRY_ONLY ? DEST : SOURCE

if (!existsSync(FROM)) {
  console.error(`Nothing to read at ${FROM}.`)
  console.error('Icons are committed under assets/icons, so this script is only')
  console.error('needed when the source set changes. Nothing to do.')
  process.exit(1)
}

const sets = readdirSync(FROM).filter((name) => statSync(join(FROM, name)).isDirectory())
if (!sets.length) {
  console.error(`No icon sets found under ${SOURCE}`)
  process.exit(1)
}

const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] })

/**
 * Resolve the pngquant binary once. Going through `npx` per file costs about a
 * second of module resolution each, which turns a 30-second job into 10 minutes.
 */
function pngquantBin() {
  run('npx', ['--yes', 'pngquant-bin@9', '--version'])
  const cache = join(process.env.HOME ?? '', '.npm', '_npx')
  const found = execFileSync('find', [cache, '-name', 'pngquant', '-type', 'f'], {
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean)
  if (!found.length)
    throw new Error('pngquant-bin installed but its binary was not found in the npx cache')
  return found[0]
}

const pngquant = REGISTRY_ONLY ? null : pngquantBin()

if (!REGISTRY_ONLY) rmSync(DEST, { recursive: true, force: true })

/** set -> sorted icon names, used for both the copy and the generated types. */
const manifest = {}
let bytes = 0

for (const set of sets.sort()) {
  mkdirSync(join(DEST, set), { recursive: true })
  const names = readdirSync(join(FROM, set))
    .filter((f) => f.endsWith('.png'))
    .map((f) => f.replace(/\.png$/, ''))
    .sort()

  for (const name of names) {
    const to = join(DEST, set, `${name}.png`)
    if (!REGISTRY_ONLY) {
      run('sips', ['-Z', String(MAX_PX), join(SOURCE, set, `${name}.png`), '--out', to])
      // pngquant refuses to overwrite in place without -f, and writes nothing at
      // all if it cannot hit the quality floor — hence --skip-if-larger off and a
      // post-check that the file still exists.
      run(pngquant, ['--quality', QUALITY, '--speed', '3', '-f', '-o', to, to])
      if (!existsSync(to)) throw new Error(`pngquant dropped ${set}/${name}`)
      // Lossless, and the same flags every time, so an icon that has not
      // changed comes out byte for byte as it is committed.
      run('oxipng', ['-o', '4', '--strip', 'safe', '-q', to])
    }
    bytes += statSync(to).size
  }

  manifest[set] = names
  console.log(`${set.padEnd(8)} ${String(names.length).padStart(3)} icons`)
}

const total = Object.values(manifest).reduce((n, names) => n + names.length, 0)

const entries = Object.entries(manifest)
  .map(([set, names]) => {
    // Getters, so a drawing's asset module is evaluated when it is first drawn
    // rather than all 880 of them before the first frame: this registry is
    // imported by `Icon`, which the root layout reaches.
    const rows = names.map(
      (n) => `    get '${n}'() {\n      return require('../../assets/icons/${set}/${n}.png')\n    },`,
    )
    return `  ${set}: {\n${rows.join('\n')}\n  },`
  })
  .join('\n')

writeFileSync(
  REGISTRY,
  `// GENERATED by scripts/sync-icons.mjs — do not edit.
//
// React Native resolves \`require\` for assets at bundle time, so the paths have
// to be literal. That is the only reason this file exists: a runtime
// \`require(\\\`../../assets/icons/\${set}/\${name}.png\\\`)\` silently returns nothing.

export const icons = {
${entries}
} as const

export type IconSet = keyof typeof icons
export type IconName<S extends IconSet = IconSet> = keyof (typeof icons)[S]
`,
)

// Only the two sets a plate of food can be drawn from. `body`, `system` and
// `ui` are exercise and chrome, and offering them to a model asked to
// illustrate a meal is offering it a wrong answer.
const PICKABLE = ['dishes', 'food']

writeFileSync(
  EDGE_REGISTRY,
  `// GENERATED by apps/mobile/scripts/sync-icons.mjs — do not edit.
//
// The icon names the edge functions may hand to a model, so a typed meal or a
// described recipe comes back with a drawing that exists. Names only: nothing
// on the server renders an icon, it only has to know which ones are real.
//
// See \`icons.ts\` beside this file for which of these are actually offered.

export const ICON_NAMES = {
${PICKABLE.map((set) => `  ${set}: [\n${(manifest[set] ?? []).map((n) => `    '${n}',`).join('\n')}\n  ],`).join('\n')}
} as const
`,
)

console.log(
  `\n${total} icons across ${sets.length} sets, ${(bytes / 1024 / 1024).toFixed(1)} MB` +
    `\nwrote ${REGISTRY.replace(APP, '.')}` +
    `\nwrote ${EDGE_REGISTRY.replace(APP, '.')}`,
)

// The design system ships a manifest of intended names. Anything listed there
// but missing on disk is a broken reference waiting to happen in a screen.
const manifestPath = join(SOURCE, 'manifest.json')
if (existsSync(manifestPath)) {
  const declared = JSON.parse(readFileSync(manifestPath, 'utf8'))
  for (const [set, names] of Object.entries(declared)) {
    const missing = names.filter((n) => !manifest[set]?.includes(n))
    if (missing.length)
      console.warn(`warn: ${set} declares but does not ship: ${missing.join(', ')}`)
  }
}
