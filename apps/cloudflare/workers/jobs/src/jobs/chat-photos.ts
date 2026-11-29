/**
 * The chat-photos sweep: what keeps `chats/` in R2 down to the photos a group
 * chat still shows, each within its ceiling.
 *
 * A chat photo is uploaded straight to a presigned PUT, and a presigned PUT
 * cannot cap its length, so the size the app declared is all the photos
 * function checked. This is where the ceiling becomes real for the bytes: an
 * object over `MAX_UPLOAD_BYTES.chat` is deleted whatever names it (the photos
 * function already refuses to sign one). It is also the only thing that
 * deletes a chat photo's bytes, since no row owns the object: a photo whose
 * message was deleted, whose group went, or whose send never landed is one no
 * message names, and goes once it is a day old. A day rather than an hour, so
 * a send that failed and is retried later still finds its photo there.
 *
 * Listed from R2 rather than read from Postgres, because the objects to find
 * are exactly the ones no row knows about.
 */
import { MAX_UPLOAD_BYTES } from '../../../../../supabase/functions/_shared/upload-limits.ts'
import type { Job } from '../job.ts'

const PREFIX = 'chats/'

/** How old an object no message names must be before it goes. */
export const ORPHAN_AFTER_MS = 24 * 60 * 60 * 1000

/** R2 lists at most a thousand keys a page, and deletes at most a thousand at once. */
const PAGE = 1000

/**
 * How many keys one in-use lookup sends. Well under PostgREST's row cap (a
 * dashboard setting on the hosted project, 1,000 locally), since an answer
 * cut short by it would read as photos nobody uses, and they would be deleted.
 */
const LOOKUP = 200

/**
 * Which of these keys a message names. Anything that is not a list of strings
 * fails the run instead: a malformed answer would read as nothing in use and
 * delete every photo on the page.
 */
async function namedKeys(
  rpc: Parameters<Job['run']>[0]['rpc'],
  keys: string[],
): Promise<Set<string>> {
  const named = new Set<string>()
  for (let index = 0; index < keys.length; index += LOOKUP) {
    const answer = await rpc<unknown>('group_chat_photos_in_use', {
      p_keys: keys.slice(index, index + LOOKUP),
    })
    if (!Array.isArray(answer) || !answer.every((key) => typeof key === 'string')) {
      throw new Error('group_chat_photos_in_use did not answer with a list of keys')
    }
    for (const key of answer) named.add(key)
  }
  return named
}

/**
 * Pages one run will walk before stopping. Half a million photos is far past
 * what the chats hold, and the next hour starts again from the top, so a cap
 * reached is logged rather than silent.
 */
const MAX_PAGES = 500

export const chatPhotos: Job = {
  name: 'chat-photos',
  cron: '47 * * * *',

  async run({ env, rpc, log, scheduledAt }) {
    const cutoff = scheduledAt.getTime() - ORPHAN_AFTER_MS
    let listed = 0
    let oversized = 0
    let orphaned = 0
    let pages = 0
    let cursor: string | undefined

    for (;;) {
      const page = await env.PHOTOS.list({ prefix: PREFIX, cursor, limit: PAGE })
      pages += 1
      listed += page.objects.length

      const tooLarge = page.objects.filter((object) => object.size > MAX_UPLOAD_BYTES.chat)
      // Young objects are left alone: their message may still be on its way.
      const old = page.objects.filter(
        (object) => object.size <= MAX_UPLOAD_BYTES.chat && object.uploaded.getTime() < cutoff,
      )
      const inUse = await namedKeys(
        rpc,
        old.map((object) => object.key),
      )
      const unnamed = old.filter((object) => !inUse.has(object.key))

      const doomed = [...tooLarge, ...unnamed].map((object) => object.key)
      if (doomed.length > 0) await env.PHOTOS.delete(doomed)
      oversized += tooLarge.length
      orphaned += unnamed.length

      if (!page.truncated) break
      cursor = page.cursor
      if (pages >= MAX_PAGES) {
        log('stopped with chat photos still to list; the next run starts again', { pages })
        break
      }
    }

    return { listed, oversized, orphaned, pages }
  },
}
