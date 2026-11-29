#!/usr/bin/env node
/**
 * Measures the avatar drawings for the cuts `buildStack` makes and writes them
 * to `src/features/avatar/clips.generated.ts`.
 *
 *   node scripts/avatar-clips.mjs
 *
 * Run it after the avatar art export replaces a hat, a hairstyle or a bottom,
 * or after `BUNS` or `BUNCHES` in `wardrobe.ts` changes. A developer tool, not a build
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
 *   it, so a boot's shaft does not show beside a trouser leg
 *   narrower than the boot.
 * - Each bottom's width, row by row. The body is hidden outside it, so the
 *   briefs or a thigh never show as a pale strip and a second outline beside a
 *   sarong or a trouser leg narrower than the hips.
 * - The scraps a hat leaves of each hairstyle: pieces of hair left on their own
 *   once the part joining them to the rest is cut away, which showed as flecks
 *   floating beside the hat. They are hidden too.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const mobile = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const sharp = createRequire(path.join(mobile, '../app-studio/package.json'))('sharp')
const avatar = path.join(mobile, 'src/features/avatar')

/** Canvas units between samples along an edge. */
const STEP = 4
/** The columns of both arms and the row of the shoulder, for the sleeve hems. */
const SLEEVES = { from: 100, to: 392, shoulder: 400 }
/** A top's run longer than this is its body, not a sleeve. */
const SLEEVE_MAX = 495
/** How far inside the head's edge a crown's side may sit, in canvas units. */
const CROWN_IN = 40
/** Steps either side within which a gap in a hat's edge is closed. */
const CLOSE = 6
/** Rows of gap a hat's outline may dip in by and still count as one piece. */
const RUN_GAP = 12
/** Alpha at which a pixel counts as drawn. */
const SOLID = 128
/** How far past a trouser leg its hem still hides a shoe, in canvas units. */
const HEM_REACH = 14
/** How far above the hem beside it a garment's foot is, to count as beside the leg. */
const ABOVE_HEM = 60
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
const BUNCHES = new Set(
  [...wardrobe.match(/BUNCHES[^=]*= new Set\(\[([^\]]*)\]\)/)[1].matchAll(/'([\w-]+)'/g)].map(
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
 * hat's body from the top (a crown and brim, not a tassel hanging past a gap)
 * or of the lowest solid pixel. `pick` chooses within each step.
 */
async function edgeOf(name, { firstRun, pick, reach = 0, hemOnly = false }) {
  const l = await alphaOf(name)
  const foot = []
  for (let x = 0; x < l.w; x++) {
    let found = null
    if (firstRun) {
      // Down through the hat, across a small gap where its outline dips in
      // between a crown and a cuff, to the first gap a tassel or strap hangs past.
      let y = 0
      while (y < l.h && l.a[y * l.w + x] < SOLID) y++
      while (y < l.h) {
        while (y < l.h && l.a[y * l.w + x] >= SOLID) y++
        found = y
        let gap = y
        while (gap < l.h && l.a[gap * l.w + x] < SOLID) gap++
        if (gap >= l.h || gap - y > RUN_GAP) break
        y = gap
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
  // A column the layer covers keeps its own foot; one beside it, within
  // `reach`, takes the highest foot near it. Taking the lowest cut a shoe below
  // the hem at its curved corners, a sneaker's top flat and a slipper's ears off.
  // A column whose own foot is far above the hem beside it (a samping's cloth
  // over the trousers) is beside the leg too, and takes the leg's hem.
  const wide = foot.map((own, x) => {
    const near = foot.slice(Math.max(0, x - reach), x + reach + 1).filter((y) => y !== null)
    if (near.length === 0) return null
    const hem = Math.max(...near)
    if (hemOnly) return hem
    if (own !== null && hem - own <= ABOVE_HEM) return own
    return Math.min(...near.filter((y) => hem - y <= ABOVE_HEM))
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
const hatTops = {}
const hats = Object.keys(HAT_HAIR_CLIP).filter((hat) => HAT_HAIR_CLIP[hat] !== null)
for (const hat of hats) {
  // The highest foot in a step, so hair never shows above the hat's outline;
  // below it the hat covers what is hidden anyway.
  const edge = await edgeOf(`hat-${hat}`, { firstRun: true, pick: Math.min })
  // A step far higher than the hat on both sides of it is a gap in the
  // outline, not the hat's shape: a beanie's left one by its cuff, which let
  // the top of a pigtail show through. It takes the lower of the two sides.
  const near = (from, to) => Math.max(...edge.bottoms.slice(Math.max(0, from), to))
  edge.bottoms = edge.bottoms.map((y, i) =>
    Math.max(y, Math.min(near(i - CLOSE, i + 1), near(i, i + CLOSE + 1))),
  )
  // Each step's own top, where the hat starts, for placing the crown's sides.
  const xOf = (i) => edge.x + i * STEP
  const l = await alphaOf(`hat-${hat}`)
  hatTops[`hat-${hat}`] = edge.bottoms.map((_, i) => {
    let top = l.h
    for (let x = xOf(i); x < xOf(i) + STEP; x++) {
      const lx = x - l.x
      if (lx < 0 || lx >= l.w) continue
      let y = 0
      while (y < l.h && l.a[y * l.w + lx] < SOLID) y++
      top = Math.min(top, y)
    }
    return l.y + top
  })
  edges[`hat-${hat}`] = edge
}
const bottoms = Object.keys(LAYERS).filter((name) => name.startsWith('bottom-'))
for (const bottom of bottoms) {
  edges[bottom] = await edgeOf(bottom, { firstRun: false, pick: Math.min, reach: HEM_REACH })
  // For a boot whose shaft rises past the hem: hidden above the hem itself
  // across the leg's width. A leg that tapers to its cuff left the shaft
  // showing beside the cuff, under the wider part of the leg above it.
  edges[`${bottom}-boot`] = await edgeOf(bottom, {
    firstRun: false,
    pick: Math.max,
    reach: HEM_REACH,
    hemOnly: true,
  })
}

// Each top's sleeve hems, for the forearms drawn over it: a hand at rest or
// holding something is drawn over the top, and its straight upper edge cut
// across any sleeve that hung lower than it. Per column across both arms, the
// foot of the top's first run below the shoulder; a run that goes on past
// SLEEVE_MAX is the body of the top, where a forearm crossing it must show.
const tops = Object.keys(LAYERS).filter((name) => name.startsWith('top-'))
for (const top of tops) {
  const l = await alphaOf(top)
  const bottoms = []
  for (let cx = SLEEVES.from; cx < SLEEVES.to; cx += STEP) {
    const feet = []
    for (let x = cx; x < cx + STEP; x++) {
      const lx = x - l.x
      if (lx < 0 || lx >= l.w) {
        feet.push(0)
        continue
      }
      let y = Math.max(0, SLEEVES.shoulder - l.y)
      while (y < l.h && l.a[y * l.w + lx] < SOLID) y++
      while (y < l.h && l.a[y * l.w + lx] >= SOLID) y++
      const foot = l.y + y
      feet.push(y >= l.h || foot > SLEEVE_MAX ? 0 : foot)
    }
    // The highest foot in the step, so no sleeve is hidden under a forearm.
    bottoms.push(Math.min(...feet))
  }
  edges[`sleeves-${top}`] = { x: SLEEVES.from, bottoms }
}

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
  if (i < 0 || i >= edge.bottoms.length) return false
  const [from, to] = crowns[`${hat} ${hair}`]
  return i >= from && i <= to && y < edge.bottoms[i]
}

const hairs = [
  ...new Set(
    Object.keys(LAYERS)
      .filter((name) => /^hair-.+-(front|back)$/.test(name))
      .map((name) => name.replace(/^hair-|-(front|back)$/g, '')),
  ),
]
/**
 * Where over the crown begins and ends for each hat and hairstyle, as steps of
 * the hat's edge: between them everything above the hat's foot is hidden, and
 * outside them the hat is drawn over what it covers. For most hairstyles that
 * is the hat's whole width. For bunches (\`BUNCHES\`) the hair is cut straight
 * up where the two meet, so each side is put where the least hair stands
 * above the hat, best in a gap between the crown and a pigtail. Cut at the
 * head's edge, it split pigtails and a ponytail down the middle.
 */
const crowns = {}
const headCentre = LAYERS.head.x + LAYERS.head.w / 2
for (const hat of hats) {
  const edge = edges[`hat-${hat}`]
  const n = edge.bottoms.length
  const centre = Math.round((headCentre - edge.x) / STEP)
  // How far in from the hat's end a side may go: as far as the head's edge and a little past it.
  const reach = Math.round((headCentre - LAYERS.head.x + CROWN_IN) / STEP)
  for (const hair of hairs) {
    if (!BUNCHES.has(hair)) {
      crowns[`${hat} ${hair}`] = [0, n - 1]
      continue
    }
    const parts = []
    for (const part of ['front', 'back']) {
      const name = `hair-${hair}-${part}`
      if (name in LAYERS) parts.push(await alphaOf(name))
    }
    const cost = edge.bottoms.map((_, i) => {
      let above = 0
      for (let x = edge.x + i * STEP; x < edge.x + (i + 1) * STEP; x++)
        for (const p of parts) {
          const lx = x - p.x
          if (lx < 0 || lx >= p.w) continue
          for (let y = 0; y < Math.min(p.h, hatTops[`hat-${hat}`][i] - p.y); y++)
            if (p.a[y * p.w + lx] >= JOINED) above++
        }
      return above
    })
    // The cheapest step on each side; among equals the one furthest out.
    const best = (from, to, step) => {
      let pick = from
      for (let i = from; step > 0 ? i <= to : i >= to; i += step) if (cost[i] < cost[pick]) pick = i
      return pick
    }
    const leftmost = Math.max(0, centre - reach)
    const rightmost = Math.min(n - 1, centre + reach)
    crowns[`${hat} ${hair}`] = [
      best(leftmost, Math.max(leftmost, centre - reach + Math.round((2 * CROWN_IN) / STEP)), 1),
      best(rightmost, Math.min(rightmost, centre + reach - Math.round((2 * CROWN_IN) / STEP)), -1),
    ]
  }
}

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
 * Hats by their crown and brim; bottoms by their hem, widened to each side;
 * tops (\`sleeves-top-*\`) by their sleeve hems, 0 where there is no sleeve.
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
 * Over the crown for each hat and hairstyle, keyed \`hat hair\`: the first and
 * last step of the hat's edge where everything above its foot is hidden.
 * Beside them the hat is drawn over what it covers and nothing is hidden.
 */
export const HAIR_CROWNS: Record<string, readonly [number, number]> = {
${Object.entries(crowns)
  .map(([key, range]) => `  '${key}': ${json(range)},`)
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
// Formatted as the rest of the code is, so a run leaves `pnpm check` clean.
execFileSync(
  'pnpm',
  ['exec', 'biome', 'format', '--write', path.join(avatar, 'clips.generated.ts')],
  {
    cwd: mobile,
    stdio: 'ignore',
  },
)
console.log(
  `${Object.keys(edges).length} edges, ${Object.keys(scraps).length} hat and hair pairs with scraps`,
)
