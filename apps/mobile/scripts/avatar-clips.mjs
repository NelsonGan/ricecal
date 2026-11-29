#!/usr/bin/env node
/**
 * Measures the avatar drawings for the cuts `buildStack` makes and writes them
 * to `src/features/avatar/clips.generated.ts`.
 *
 *   node scripts/avatar-clips.mjs
 *
 * Run it after the avatar art export replaces a hat, a hairstyle or a bottom,
 * or after `BUNS` in `wardrobe.ts` changes. A developer tool, not a build
 * step: the output is committed. It borrows sharp from the App Studio, which
 * already depends on it, rather than adding it to the app.
 *
 * Three things come out of it (README: The avatar on Today, *How the layers fit*):
 *
 * - Each hat's lower edge. Hair is hidden above it rather than above the
 *   hat's flat hair line, so pigtails or curls wider than the hat come out
 *   from under the brim instead of being sliced flat where the line crosses
 *   them. Buns (`BUNS`) keep the flat line, which hides them whole.
 * - Each bottom's hem, widened a little to each side. Shoes are hidden above
 *   it, so a boot's shaft or a slipper's ears do not show beside a trouser leg
 *   narrower than the boot.
 * - Each bottom's width, row by row. The body is hidden outside it, so the
 *   briefs or a thigh never show as a pale strip and a second outline beside a
 *   sarong or a trouser leg narrower than the hips.
 * - The scraps a hat leaves of each hairstyle: pieces of hair left on their own
 *   once the part joining them to the rest is cut away, which showed as flecks
 *   floating beside the hat. They are hidden too.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const mobile = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const sharp = createRequire(path.join(mobile, '../app-studio/package.json'))('sharp')
const avatar = path.join(mobile, 'src/features/avatar')

/** Canvas units between samples along an edge. */
const STEP = 4
/** Alpha at which a pixel counts as drawn. */
const SOLID = 128
/** How far past a trouser leg its hem still hides a shoe, in canvas units. */
const HEM_REACH = 14
/** Rows between the samples of a bottom's width, joined by straight lines. */
const SPAN_STEP = 2
/** Alpha at which a garment's edge counts as covering what is under it. */
const COVERS = 40
/**
 * Rows above a bottom's lowest that its width no longer holds the body to:
 * the rounded corners of a hem, where the thigh below shows.
 */
const HEM_SKIP = 12
/** Alpha at which a hair pixel joins the piece beside it. */
const JOINED = 24
/** A piece of hair this small, or this small next to the largest, is a scrap. */
const SCRAP_AREA = 300
const SCRAP_SHARE = 0.02

const layers = readFileSync(path.join(avatar, 'layers.generated.ts'), 'utf8')
const LAYERS = Object.fromEntries(
  [
    ...layers.matchAll(
      /'?([\w-]+)'?: \{\s*source: require\('\.\.\/\.\.\/\.\.\/assets\/avatar\/([^']+)'\),\s*x: (-?\d+),\s*y: (-?\d+),\s*w: (\d+),\s*h: (\d+)/g,
    ),
  ].map(([, name, file, x, y, w, h]) => [name, { file, x: +x, y: +y, w: +w, h: +h }]),
)
const HAT_HAIR_CLIP = Object.fromEntries(
  [...layers.slice(layers.indexOf('HAT_HAIR_CLIP')).matchAll(/'?([\w-]+)'?: (\d+|null),/g)].map(
    ([, hat, y]) => [hat, y === 'null' ? null : +y],
  ),
)
const wardrobe = readFileSync(path.join(avatar, 'wardrobe.ts'), 'utf8')
const BUNS = new Set(
  [...wardrobe.match(/BUNS[^=]*= new Set\(\[([^\]]*)\]\)/)[1].matchAll(/'([\w-]+)'/g)].map(
    ([, id]) => id,
  ),
)

const cache = new Map()
/** A layer's alpha, one byte per canvas unit. */
async function alphaOf(name) {
  if (cache.has(name)) return cache.get(name)
  const box = LAYERS[name]
  const { data } = await sharp(path.join(mobile, 'assets/avatar', box.file))
    .resize(box.w, box.h, { fit: 'fill' })
    .ensureAlpha()
    .extractChannel('alpha')
    .raw()
    .toBuffer({ resolveWithObject: true })
  const out = { ...box, a: data }
  cache.set(name, out)
  return out
}

/**
 * A layer's lower edge sampled every STEP units: per column, the foot of the
 * first solid run from the top (a crown and brim, not a tassel hanging past a
 * gap) or of the lowest solid pixel. `pick` chooses within each step.
 */
async function edgeOf(name, { firstRun, pick, reach = 0 }) {
  const l = await alphaOf(name)
  const foot = []
  for (let x = 0; x < l.w; x++) {
    let found = null
    if (firstRun) {
      let y = 0
      while (y < l.h && l.a[y * l.w + x] < SOLID) y++
      if (y < l.h) {
        while (y < l.h && l.a[y * l.w + x] >= SOLID) y++
        found = y
      }
    } else {
      for (let y = l.h - 1; y >= 0; y--)
        if (l.a[y * l.w + x] >= SOLID) {
          found = y + 1
          break
        }
    }
    foot.push(found)
  }
  // Each column takes the lowest foot within `reach` of it.
  const wide = foot.map((_, x) => {
    const near = foot.slice(Math.max(0, x - reach), x + reach + 1).filter((y) => y !== null)
    return near.length ? Math.max(...near) : null
  })
  const first = wide.findIndex((y) => y !== null)
  const last = wide.length - 1 - [...wide].reverse().findIndex((y) => y !== null)
  const bottoms = []
  for (let x = first; x <= last; x += STEP) {
    const run = wide.slice(x, Math.min(x + STEP, last + 1)).filter((y) => y !== null)
    bottoms.push(l.y + (run.length ? pick(...run) : 0))
  }
  return { x: l.x + first, bottoms }
}

const edges = {}
const hats = Object.keys(HAT_HAIR_CLIP).filter((hat) => HAT_HAIR_CLIP[hat] !== null)
// The highest foot in a step, so hair never shows above the hat's outline;
// below it the hat covers what is hidden anyway.
for (const hat of hats)
  edges[`hat-${hat}`] = await edgeOf(`hat-${hat}`, { firstRun: true, pick: Math.min })
const bottoms = Object.keys(LAYERS).filter((name) => name.startsWith('bottom-'))
for (const bottom of bottoms)
  edges[bottom] = await edgeOf(bottom, { firstRun: false, pick: Math.max, reach: HEM_REACH })

/** Joined pieces of a mask: \`id\` per cell (-1 where empty) and each piece's cells. */
function label(mask, w, h) {
  const id = new Int32Array(w * h).fill(-1)
  const pieces = []
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || id[i] >= 0) continue
    const n = pieces.length
    const cells = []
    const stack = [i]
    id[i] = n
    while (stack.length) {
      const j = stack.pop()
      cells.push(j)
      const jx = j % w
      const jy = (j - jx) / w
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const kx = jx + dx
          const ky = jy + dy
          if (kx < 0 || ky < 0 || kx >= w || ky >= h) continue
          const k = ky * w + kx
          if (mask[k] && id[k] < 0) {
            id[k] = n
            stack.push(k)
          }
        }
    }
    pieces.push(cells)
  }
  return { id, pieces }
}

/**
 * A bottom's width every SPAN_STEP rows from its top to HEM_SKIP above its
 * foot, the widest of the rows in each step so nothing it covers is hidden.
 */
async function spanOf(name) {
  const l = await alphaOf(name)
  const rows = []
  for (let y = 0; y < l.h; y++) {
    let left = null
    let right = null
    for (let x = 0; x < l.w; x++)
      if (l.a[y * l.w + x] >= COVERS) {
        left ??= x
        right = x
      }
    rows.push(left === null ? null : [l.x + left, l.x + right + 1])
  }
  const first = rows.findIndex((r) => r !== null)
  const last = rows.length - 1 - [...rows].reverse().findIndex((r) => r !== null) - HEM_SKIP
  const left = []
  const right = []
  for (let y = first; y + SPAN_STEP - 1 <= last; y += SPAN_STEP) {
    const step = rows.slice(y, y + SPAN_STEP).filter((r) => r !== null)
    left.push(Math.min(...step.map((r) => r[0])))
    right.push(Math.max(...step.map((r) => r[1])))
  }
  return { y: l.y + first, left, right }
}
const spans = {}
for (const bottom of bottoms) spans[bottom] = await spanOf(bottom)

/** Whether canvas point (x, y) is hidden by a hair cut under `hat`. */
function cutAt(hat, hair, x, y) {
  if (BUNS.has(hair)) return y < HAT_HAIR_CLIP[hat]
  const edge = edges[`hat-${hat}`]
  const i = Math.floor((x - edge.x) / STEP)
  return i >= 0 && i < edge.bottoms.length && y < edge.bottoms[i]
}

const hairs = [
  ...new Set(
    Object.keys(LAYERS)
      .filter((name) => /^hair-.+-(front|back)$/.test(name))
      .map((name) => name.replace(/^hair-|-(front|back)$/g, '')),
  ),
]
const scraps = {}
for (const hat of hats)
  for (const hair of hairs) {
    const boxes = []
    for (const part of ['front', 'back']) {
      const name = `hair-${hair}-${part}`
      if (name in LAYERS) boxes.push(await alphaOf(name))
    }
    const x0 = Math.min(...boxes.map((b) => b.x))
    const y0 = Math.min(...boxes.map((b) => b.y))
    const w = Math.max(...boxes.map((b) => b.x + b.w)) - x0
    const h = Math.max(...boxes.map((b) => b.y + b.h)) - y0
    // The hairstyle whole, and what is left of it under the hat, front and back together.
    const whole = new Uint8Array(w * h)
    const left = new Uint8Array(w * h)
    for (const b of boxes)
      for (let y = 0; y < b.h; y++)
        for (let x = 0; x < b.w; x++) {
          if (b.a[y * b.w + x] < JOINED) continue
          const i = (b.y + y - y0) * w + (b.x + x - x0)
          whole[i] = 1
          if (!cutAt(hat, hair, b.x + x, b.y + y)) left[i] = 1
        }
    const wholeLabel = label(whole, w, h)
    const leftLabel = label(left, w, h)
    // Hair the hat itself touches comes out from under it, so it is never a scrap.
    const hatLayer = await alphaOf(`hat-${hat}`)
    const touchesHat = (i) => {
      const cx = (i % w) + x0
      const cy = Math.floor(i / w) + y0
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const hx = cx + dx - hatLayer.x
          const hy = cy + dy - hatLayer.y
          if (hx >= 0 && hy >= 0 && hx < hatLayer.w && hy < hatLayer.h)
            if (hatLayer.a[hy * hatLayer.w + hx] >= JOINED) return true
        }
      return false
    }
    const largest = Math.max(0, ...leftLabel.pieces.map((p) => p.length))
    const rects = []
    for (const cells of leftLabel.pieces) {
      if (cells.length >= Math.max(SCRAP_AREA, largest * SCRAP_SHARE)) continue
      // Only what the cut cut loose: a strand drawn apart from the rest stays.
      const was = wholeLabel.pieces[wholeLabel.id[cells[0]]].length
      if (was <= cells.length) continue
      if (cells.some(touchesHat)) continue
      const xs = cells.map((c) => c % w)
      const ys = cells.map((c) => Math.floor(c / w))
      const bx = Math.min(...xs)
      const by = Math.min(...ys)
      const bw = Math.max(...xs) - bx + 1
      const bh = Math.max(...ys) - by + 1
      // The piece's box, when nothing else that stays is inside it; its rows otherwise.
      let clear = true
      for (let y = by; y < by + bh && clear; y++)
        for (let x = bx; x < bx + bw; x++) {
          const k = y * w + x
          if (left[k] && leftLabel.id[k] !== leftLabel.id[cells[0]]) {
            clear = false
            break
          }
        }
      if (clear) {
        rects.push([x0 + bx, y0 + by, bw, bh])
        continue
      }
      const rows = new Map()
      ys.forEach((cy, n) => {
        if (!rows.has(cy)) rows.set(cy, [])
        rows.get(cy).push(xs[n])
      })
      for (const [cy, row] of [...rows].sort((a, b) => a[0] - b[0])) {
        row.sort((a, b) => a - b)
        let begin = row[0]
        for (let k = 1; k <= row.length; k++)
          if (k === row.length || row[k] !== row[k - 1] + 1) {
            rects.push([x0 + begin, y0 + cy, row[k - 1] - begin + 1, 1])
            begin = row[k]
          }
      }
    }
    if (rects.length) scraps[`${hat} ${hair}`] = rects
  }

const json = (value) => JSON.stringify(value)
writeFileSync(
  path.join(avatar, 'clips.generated.ts'),
  `// Generated by scripts/avatar-clips.mjs from the avatar drawings. Do not edit by hand.

/** Canvas units between the samples of an edge. */
export const EDGE_STEP = ${STEP}

/**
 * A layer's lower edge on the canvas: \`bottoms[i]\` is its foot at x + i * EDGE_STEP.
 * Hats by their crown and brim; bottoms by their hem, widened to each side.
 */
export const EDGES: Record<string, { x: number; bottoms: readonly number[] }> = {
${Object.entries(edges)
  .map(([name, edge]) => `  '${name}': { x: ${edge.x}, bottoms: ${json(edge.bottoms)} },`)
  .join('\n')}
}

/** Rows between the samples of a bottom's width. */
export const SPAN_STEP = ${SPAN_STEP}

/**
 * A bottom's width on the canvas, sampled every SPAN_STEP rows from \`y\`: the
 * body is hidden left of \`left[i]\` and from \`right[i]\` on, between straight
 * lines joining the samples.
 */
export const SPANS: Record<string, { y: number; left: readonly number[]; right: readonly number[] }> = {
${Object.entries(spans)
  .map(
    ([name, span]) =>
      `  '${name}': { y: ${span.y}, left: ${json(span.left)}, right: ${json(span.right)} },`,
  )
  .join('\n')}
}

/**
 * Pieces of a hairstyle a hat leaves on their own, keyed \`hat hair\`: canvas
 * rectangles [x, y, w, h] that are hidden with the rest of the cut.
 */
export const HAIR_SCRAPS: Record<string, readonly (readonly [number, number, number, number])[]> = {
${Object.entries(scraps)
  .map(([key, rects]) => `  '${key}': ${json(rects)},`)
  .join('\n')}
}
`,
)
console.log(
  `${Object.keys(edges).length} edges, ${Object.keys(scraps).length} hat and hair pairs with scraps`,
)
