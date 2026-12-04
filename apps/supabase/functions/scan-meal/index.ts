// The meal-recognition endpoint: a photographed plate, or a typed one.
//
// The cascade itself lives in _shared/cascade.ts, shared with scan-refine —
// this file is auth, the first model call, and the loop. Which model call is
// the only difference between the two inputs: a photo goes to `analysePhoto`
// and a sentence to `describeMeal`, both answer in the same `Vision` shape,
// and from there the catalogue search, the verifier and the estimate are
// line-for-line the same. Text is not a lesser path with its own arithmetic; it
// is the same pipeline asked a question in words.
//
// Once the caller is authenticated, the body parses AND the account is allowed
// to be here, this function does not return an HTTP error: a scan that could
// not be resolved answers 200 with `ok: false`, and the client turns its
// pending row into "we could not read that, try again". Whichever tier answers,
// the numbers are that tier's alone — an LLM figure is never averaged with a
// catalogue figure.
//
// A failed scan writes nothing, which is why every item is resolved before any
// of them is written. There used to be a floor under the cascade that could not
// fail, so the loop resolved and wrote one item at a time; without it a plate
// whose second component cannot be priced leaves the first as half a meal.
//
// The two refusals answer with a status rather than `ok: false`, and sit beside
// the auth check rather than inside the cascade: they are statements about who
// is asking, settled before any work starts.
//
// They are asked of different inputs, which is the freemium shape. A typed meal
// needs a subscription; a photographed one spends one of the day's scans, two
// on a free account (three on an older one) and a hundred on a paid one. So the same endpoint answers 402 to
// one input and 429 to either, and the client reads the `code` in the body.

import { createClient } from '@supabase/supabase-js'
import { signedIn } from '../_shared/auth.ts'
import { gtin14 } from '../_shared/barcode.ts'
import {
  describe,
  productFromLabel,
  type Resolved,
  resolveByLabel,
  resolveItem,
  type WrittenEntry,
  writeEntry,
} from '../_shared/cascade.ts'
import { cacheProduct } from '../_shared/catalogue.ts'
import {
  claimScan,
  createMeter,
  NotEntitled,
  requireEntitlement,
  ScanLimitReached,
} from '../_shared/entitlement.ts'
import { json } from '../_shared/http.ts'
import {
  analysePhoto,
  describeMeal,
  foldMealItems,
  type MockSteer,
  mockActive,
  photoBase64,
  photoNote,
  type Vision,
  type VisionItem,
} from '../_shared/llm.ts'
import { readLocation } from '../_shared/location.ts'
import { readLoggedAt } from '../_shared/logged-at.ts'
import { readSessionId } from '../_shared/posthog.ts'
import { ownsKey, readObject } from '../_shared/r2.ts'

type ScanRequest = {
  photo_path?: string
  /**
   * The meal in words, for a log that had no camera in it. Only read when
   * there is no `photo_path`: a request carrying both has a picture of the
   * food, and a picture is the better evidence of what is on the plate.
   */
  text?: string
  /**
   * What the person added about a PHOTOGRAPHED meal, typed after the shutter:
   * "beef not chicken", "shared with my sister", "teh o kosong". Read only
   * beside `photo_path`, and it does not make the request a typed meal: the
   * photo is still the evidence, still spends a scan rather than needing Pro,
   * and this fills in what a picture cannot show.
   *
   * Absent from every app older than this field, and absent whenever the
   * person skipped it: both are the photo read on its own, exactly as before.
   * Ignored with a `barcode`; see `photoNote`.
   */
  note?: string
  log_date: string
  /**
   * The packet this photo is meant to fill in, when the camera was opened by a
   * barcode nobody had a record of.
   *
   * Only the app's miss handoff sets it, and only for the one shot taken on
   * that screen. It changes nothing about how the photo is read: it decides
   * whether a panel the model manages to read is also written back to the
   * catalogue, against this code, so the next person to scan the packet gets an
   * answer instead of the same dead end.
   */
  barcode?: string
  /**
   * Where the meal was eaten, when the person has Locations on (README: Meal
   * locations): `{ latitude, longitude, name, address?, placeId?, category? }`.
   * Written onto every entry the scan becomes. Absent from every older app and
   * whenever Locations is off, and a malformed one is dropped rather than
   * failing the scan; see `readLocation`.
   */
  location?: unknown
  /**
   * When the meal was taken, for one the app could not send at the time and
   * sent from its queue later (README: The scan cascade). Every entry the
   * scan writes is stamped with it. Absent from every older app and from every
   * scan sent at the shutter, which are stamped on arrival as before; see
   * `readLoggedAt`.
   */
  logged_at?: unknown
  mock?: MockSteer
}

Deno.serve(async (req: Request) => {
  const caller = await signedIn(req)
  if (caller instanceof Response) return caller
  const { userId } = caller

  // -- Body. The last 4xx this function can return.
  let body: ScanRequest
  try {
    body = await req.json()
  } catch {
    return json({ ok: false, error: 'body is not JSON' }, 400)
  }
  const logDate = /^\d{4}-\d{2}-\d{2}$/.test(body.log_date ?? '') ? body.log_date : null
  if (!logDate) return json({ ok: false, error: 'log_date is required' }, 400)

  // Normalised here rather than trusted: this is a client-supplied code that
  // decides which catalogue row gets written, so a misread or a hand-edited one
  // must not reach D1. `gtin14` returns null for anything unusable, and a
  // request that carries a bad code is still an ordinary scan — the photo is
  // read and logged as it would have been, and only the write-back is skipped.
  const barcode = typeof body.barcode === 'string' ? gtin14(body.barcode) : null

  const photoPath = typeof body.photo_path === 'string' ? body.photo_path : null
  // The object is read as `service_role`, which is above every check there is,
  // so the key has to be checked HERE or not at all. Without this the caller
  // could name someone else's plate and be told what was on it — not the image
  // back, but the dish name and the calories, which is most of the answer.
  if (photoPath && !ownsKey(photoPath, userId, 'meal')) {
    return json({ ok: false, error: 'not your photo' }, 403)
  }
  // Same ceiling as a refine instruction. A meal takes a sentence to describe;
  // anything past this is prose, and the model charges by the token for it.
  const description = photoPath ? '' : (body.text ?? '').trim().slice(0, 500)
  const note = photoNote(body.note, photoPath, barcode)
  const location = readLocation(body.location)
  const loggedAt = readLoggedAt(body.logged_at)
  // Steering is a test affordance; outside mock mode it is ignored entirely.
  const mock = mockActive() ? body.mock : undefined

  // NEITHER A PHOTOGRAPH NOR WORDS. There is nothing here to recognise, and
  // asking anyway would spend one of the day's scans to be told so. Checked
  // before the claim, because a request that carries no evidence is a bad
  // request rather than a scan that went badly.
  if (!photoPath && !description) {
    return json({ ok: false, error: 'photo_path or text is required' }, 400)
  }

  /** Read the photo out of the bucket, as base64 for the vision call. */
  const fetchPhoto = async (path: string): Promise<string> => photoBase64(await readObject(path))
  // The photo's read starts now and is waited on after the claim below, so the
  // R2 round trip overlaps the two database ones instead of following them. A
  // scan refused there has cost one object read, a fraction of a cent per
  // million; the model, the part that costs money, is still never called.
  const photoRead = photoPath && !mockActive() ? fetchPhoto(photoPath) : null
  // Awaited inside the vision stage, whose catch reports a failed read; this
  // only keeps a read nobody awaits (a refused scan) from being unhandled.
  photoRead?.catch(() => {})

  const db = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  )

  // May this account be here at all, and has it any scans left today? Before
  // the first model call, because it costs money and is not refundable once
  // spent.
  //
  // The two inputs are not the same product. Photographing a plate is what the
  // app is for, and a free account gets two a day. Typing a meal costs the same
  // model time for a meal the user could have photographed, so it is Pro.
  //
  // Both checks run in mock mode, or a local stack would be the one place every
  // gating bug is invisible.
  if (description) {
    try {
      await requireEntitlement(db, userId, 'describe')
    } catch (error) {
      if (error instanceof NotEntitled) {
        return json(
          {
            ok: false,
            code: 'not_entitled',
            feature: error.feature,
            error: 'subscription required',
          },
          402,
        )
      }
      throw error
    }
  }
  try {
    await claimScan(db, userId)
  } catch (error) {
    if (error instanceof ScanLimitReached) {
      return json(
        {
          ok: false,
          code: 'scan_limit',
          used: error.used,
          limit: error.dailyLimit,
          entitled: error.entitled,
          error: error.message,
        },
        429,
      )
    }
    throw error
  }
  const meter = createMeter({
    distinctId: userId,
    feature: 'scan-meal',
    sessionId: readSessionId(req),
  })

  const scanId = crypto.randomUUID()
  const source = description ? 'text' : 'camera'
  // Stage failures, readable two ways: always in the function logs, and in
  // the response when the caller asks (`debug: true`) — nothing secret is in
  // here, and "which tier failed and why" is exactly what a bug report needs.
  const trace: string[] = []
  const wantDebug = (body as { debug?: boolean }).debug === true
  if (note) trace.push(`[vision] photo with a note: "${note}"`)

  try {
    // The first model call. A failure here ends the scan: there is no item to
    // resolve and nothing left to guess with.
    //
    // One meal, one entry, whichever way it was described: a model that split the
    // tray into per-side items is put back together by `foldMealItems`.
    let vision: Vision | null = null
    try {
      const photoBase64 = photoRead ? await photoRead : null
      vision = foldMealItems(
        description
          ? await describeMeal(description, mock, meter)
          : await analysePhoto(photoBase64, mock, meter, note),
      )
    } catch (error) {
      // Anything that goes wrong here is a model failure, and a model failure
      // is a failed scan. Running out of scans cannot arrive this way: the
      // claim is taken above, before a single request is sent, so the one
      // outcome this catch used to have to re-throw is now unreachable.
      const message = `[vision] ${describe(error)}`
      console.error(message)
      trace.push(message)
      vision = null
    }

    // A photographed nutrition panel: the numbers are printed in the picture,
    // so nothing here has to be guessed and nothing below this line runs.
    if (vision?.label) {
      const resolved = await resolveByLabel(vision.label)
      if (resolved) {
        const entry = await writeEntry(db, {
          userId,
          logDate,
          scanId,
          resolved,
          photoPath,
          suggestedEdits: [],
          source,
          location,
          loggedAt,
        })
        afterResponse(
          db.from('food_scan_items').insert({
            user_id: userId,
            scan_id: scanId,
            item_index: 0,
            scene: 'packaged',
            specific_query: vision.label.name,
            serving_hint: vision.label.serving,
            resolved_tier: 1,
            resolved_food_id: resolved.food.id,
            catalogue_kcal: resolved.food.kcal,
            quantity: resolved.quantity,
            food_log_id: entry.id,
          }),
        )

        // THE MISS, FILLED IN. `resolveByLabel` deliberately keeps a panel to
        // the meal that photographed it — a label read once is this diary's
        // evidence rather than everybody's. The exception is here: the user
        // arrived from a barcode the catalogue could not answer, and this photo
        // is the answer to that exact code. Writing it is what stops the next
        // person hitting the same dead end.
        //
        // The entry is already written either way: the user is owed their log
        // whatever the catalogue does, so nothing below can fail this scan.
        //
        // A PHOTOGRAPH, not a description. `shapeVision` builds `label` from a
        // `nutrition_label` key whichever model call produced it, and
        // `describeMeal` runs the same shaper, so without this a request of
        // `{ text: "nutrition facts: 250 kcal, 30 g carbohydrate, ...", barcode }`
        // writes figures somebody simply typed into a row every other user gets
        // served. The app only ever sends a barcode with a photo, so this costs
        // the feature nothing and is the difference between evidence and an
        // assertion.
        let contributed = false
        if (barcode && photoPath) {
          const judged = productFromLabel(barcode, vision.label)
          if ('reason' in judged) {
            trace.push(`[contribute] ${judged.reason}`)
          } else {
            // The answer from the catalogue, not the absence of a throw.
            // `cacheProduct` swallows a refused connection by design, so
            // assuming success here reported a packet as added while the
            // Worker was unreachable.
            const outcome = await cacheProduct(judged.product)
            // `present` counts: the packet is in the catalogue and the miss is
            // filled, which is what this flow set out to do. Only the row's
            // authorship differs, and that is not the user's business.
            contributed = outcome !== 'failed'
            trace.push(
              outcome === 'stored'
                ? `[contribute] wrote ${barcode} from a photographed panel`
                : outcome === 'present'
                  ? `[contribute] ${barcode} was already in the catalogue`
                  : `[contribute] catalogue would not take ${barcode}`,
            )
          }
        }

        return json({
          ok: true,
          scanId,
          label: true,
          entries: [entry],
          breakdown: false,
          contributed,
          ...(wantDebug ? { trace } : {}),
        })
      }
      trace.push('[label] could not create a row for the panel')
    }

    // Nothing edible in the photo, said deliberately by the model rather than
    // arrived at by a cascade that ran out of tiers. It answers `ok: true` and a
    // row that offers to be dismissed, where a scan that FAILED answers
    // `ok: false` and a row that offers another go — "there is no food here" and
    // "we could not read this" are different things to be told.
    if (vision?.noFood) {
      return json({ ok: true, scanId, food: false, entries: [], ...(wantDebug ? { trace } : {}) })
    }

    const items: VisionItem[] = vision?.items ?? []
    const scene = vision?.scene ?? 'unclear'

    // The model answered and named no food. Not `noFood`, which is the model
    // saying so deliberately and has its own reply above — this is an answer
    // that came back empty, or a vision call that threw and left `vision` null.
    if (items.length === 0) {
      trace.push('[vision] the model named no food')
      return json({
        ok: false,
        scanId,
        entries: [],
        error: 'could not work out what this was',
        ...(wantDebug ? { trace } : {}),
      })
    }

    /**
     * Everything resolved first, and only then written. The cascade can come back
     * with nothing, so a plate that half resolves is reported as a failure rather
     * than logged as the half that worked. Resolution touches no diary row, so
     * abandoning it leaves nothing behind.
     */
    const resolutions: Array<{ item: VisionItem; resolved: Resolved }> = []
    for (const [index, item] of items.entries()) {
      const resolved = await resolveItem(db, scanId, item, mock, meter, trace)
      if (resolved) {
        resolutions.push({ item, resolved })
        continue
      }
      // The eval row is still written, and it is the most interesting one in
      // the table: what the model saw, and no tier that could price it. This is
      // the catalogue-widening backlog, so losing it because the scan failed
      // would lose exactly the scans worth looking at. Behind the answer, as
      // below.
      afterResponse(
        db.from('food_scan_items').insert({
          user_id: userId,
          scan_id: scanId,
          item_index: index,
          described_text: description || note || null,
          scene,
          specific_query: item.specific_query,
          generic_query: item.generic_query,
          components: item.components,
          serving_hint: item.serving_hint,
          llm_kcal_low: Math.round(item.kcal_low),
          llm_kcal_high: Math.round(item.kcal_high),
          confidence: item.confidence,
          resolved_tier: null,
          food_log_id: null,
        }),
      )
      trace.push(`[cascade] no tier could price "${item.name}"`)
      return json({
        ok: false,
        scanId,
        entries: [],
        error: 'could not work out what this was',
        ...(wantDebug ? { trace } : {}),
      })
    }

    const written: WrittenEntry[] = []
    let firstEntry = true

    for (const [index, { item, resolved }] of resolutions.entries()) {
      const entry = await writeEntry(db, {
        userId,
        logDate,
        scanId,
        resolved,
        // On the first row only: N copies of one photo would render the same
        // plate N times in the diary.
        photoPath: firstEntry ? photoPath : null,
        suggestedEdits: item.suggested_edits ?? [],
        source,
        location,
        loggedAt,
        // Only ever set on the typed path — the prompt that asks for it is the
        // one with no photograph behind it. See `writeEntry`.
        icon: item.icon ?? null,
      })
      firstEntry = false
      written.push(entry)

      // The eval row: what the model claimed, what was accepted, which tier.
      // Written behind the answer: nothing the app shows reads it, and a
      // failed insert was never checked here anyway.
      afterResponse(
        db.from('food_scan_items').insert({
          user_id: userId,
          scan_id: scanId,
          item_index: index,
          // What the user typed, when they typed it. The model's queries below
          // are its reading of this sentence, and "which phrasings does it read
          // badly" is only answerable with both halves on the row.
          described_text: description || note || null,
          scene,
          specific_query: item.specific_query,
          generic_query: item.generic_query,
          components: item.components,
          serving_hint: item.serving_hint,
          llm_kcal_low: Math.round(item.kcal_low),
          llm_kcal_high: Math.round(item.kcal_high),
          confidence: item.confidence,
          resolved_tier: resolved.tier,
          resolved_food_id: resolved.food.id,
          catalogue_kcal: resolved.food.kcal,
          quantity: resolved.quantity,
          food_log_id: entry.id,
        }),
      )
    }

    return json({
      ok: true,
      scanId,
      entries: written,
      breakdown: written.some((entry) => entry.ingredients.length > 0),
      ...(wantDebug ? { trace } : {}),
    })
  } catch (error) {
    // The database went away mid-write, or something else nobody planned for.
    // Still not an HTTP error: the client turns its pending row into one that
    // says the plate could not be read, with a way to try again.
    console.error('[scan-meal] unrecoverable:', error)
    return json({
      ok: false,
      scanId,
      entries: [],
      error: error instanceof Error ? error.message : 'scan failed',
    })
  }
})

/**
 * A write the answer does not depend on, finished after the response is sent
 * (`EdgeRuntime.waitUntil`). A failure is logged rather than thrown, as an
 * unchecked insert's always was.
 */
function afterResponse(work: PromiseLike<{ error: unknown }>) {
  const settled = Promise.resolve(work).then(
    ({ error }) => {
      if (error) console.error('[scan-meal] eval row not written', error)
    },
    (error) => console.error('[scan-meal] eval row not written', error),
  )
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } })
    .EdgeRuntime
  runtime?.waitUntil?.(settled)
}
