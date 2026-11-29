import assert from 'node:assert/strict'
import test from 'node:test'
import { chatPhotos, ORPHAN_AFTER_MS } from './chat-photos.ts'

const NOW = new Date('2026-11-29T03:47:00.000Z')
const OLD = new Date(NOW.getTime() - ORPHAN_AFTER_MS - 60_000)
const YOUNG = new Date(NOW.getTime() - 60_000)
const MB = 1024 * 1024

function bucket(pages) {
  const deleted = []
  const listed = []
  return {
    deleted,
    listed,
    PHOTOS: {
      list: async (options) => {
        listed.push(options)
        const index = options.cursor ? Number(options.cursor) : 0
        const objects = pages[index]
        const more = index + 1 < pages.length
        return more
          ? { objects, truncated: true, cursor: String(index + 1) }
          : { objects, truncated: false }
      },
      delete: async (keys) => {
        deleted.push(...keys)
      },
    },
  }
}

test('deletes oversized photos at once and unnamed ones once a day old', async () => {
  const env = bucket([
    [
      { key: 'chats/a/sent.jpg', size: 300_000, uploaded: OLD },
      { key: 'chats/a/never-sent.jpg', size: 300_000, uploaded: OLD },
      { key: 'chats/a/huge.jpg', size: 4 * MB, uploaded: YOUNG },
    ],
    [
      { key: 'chats/b/sending.jpg', size: 300_000, uploaded: YOUNG },
      { key: 'chats/b/huge-but-named.jpg', size: MB + 1, uploaded: OLD },
    ],
  ])
  const asked = []
  const detail = await chatPhotos.run({
    env,
    rpc: async (name, args) => {
      assert.equal(name, 'group_chat_photos_in_use')
      asked.push(...args.p_keys)
      return args.p_keys.filter((key) => key.includes('sent.jpg') && !key.includes('never'))
    },
    log: () => undefined,
    scheduledAt: NOW,
  })

  // Only old photos within the ceiling are looked up; an oversized one goes
  // whatever names it, and a young one is left for its message.
  assert.deepEqual(asked, ['chats/a/sent.jpg', 'chats/a/never-sent.jpg'])
  assert.deepEqual(env.deleted.sort(), [
    'chats/a/huge.jpg',
    'chats/a/never-sent.jpg',
    'chats/b/huge-but-named.jpg',
  ])
  assert.deepEqual(
    env.listed.map((options) => options.prefix),
    ['chats/', 'chats/'],
  )
  assert.deepEqual(detail, { listed: 5, oversized: 2, orphaned: 1, pages: 2 })
})

test('an empty prefix asks Postgres nothing and deletes nothing', async () => {
  const env = bucket([[]])
  const detail = await chatPhotos.run({
    env,
    rpc: async () => assert.fail('nothing to look up'),
    log: () => undefined,
    scheduledAt: NOW,
  })
  assert.deepEqual(env.deleted, [])
  assert.deepEqual(detail, { listed: 0, oversized: 0, orphaned: 0, pages: 1 })
})

test('exactly the ceiling is allowed', async () => {
  const env = bucket([[{ key: 'chats/a/edge.jpg', size: MB, uploaded: YOUNG }]])
  await chatPhotos.run({
    env,
    rpc: async () => [],
    log: () => undefined,
    scheduledAt: NOW,
  })
  assert.deepEqual(env.deleted, [])
})

test('asks about keys in small batches, so a row cap cannot cut the answer short', async () => {
  const objects = Array.from({ length: 450 }, (_, i) => ({
    key: `chats/a/${i}.jpg`,
    size: 1000,
    uploaded: OLD,
  }))
  const env = bucket([objects])
  const sizes = []
  await chatPhotos.run({
    env,
    rpc: async (_name, args) => {
      sizes.push(args.p_keys.length)
      return args.p_keys
    },
    log: () => undefined,
    scheduledAt: NOW,
  })
  assert.deepEqual(sizes, [200, 200, 50])
  assert.deepEqual(env.deleted, [])
})

test('a malformed answer fails the run and deletes nothing', async () => {
  const env = bucket([[{ key: 'chats/a/sent.jpg', size: 1000, uploaded: OLD }]])
  await assert.rejects(
    chatPhotos.run({
      env,
      rpc: async () => [{ group_chat_photos_in_use: 'chats/a/sent.jpg' }],
      log: () => undefined,
      scheduledAt: NOW,
    }),
    /list of keys/,
  )
  assert.deepEqual(env.deleted, [])
})
