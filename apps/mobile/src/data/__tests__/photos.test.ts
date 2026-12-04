import { Image } from 'expo-image'
import { ImageManipulator } from 'expo-image-manipulator'

import {
  CHAT_PHOTO_MAX_BYTES,
  clearImageCache,
  PhotoTooLarge,
  resolveStoredImage,
  storedImageSource,
  uploadAvatar,
  uploadChatPhoto,
} from '@/data/photos'

jest.mock('@/lib/supabase', () => ({
  supabase: { functions: { invoke: jest.fn() } },
}))

const { supabase } = require('@/lib/supabase') as {
  supabase: { functions: { invoke: jest.Mock } }
}

const cache = Image as unknown as {
  clearMemoryCache: jest.Mock
  clearDiskCache: jest.Mock
  getCachePathAsync: jest.Mock
  writeToCacheAsync: jest.Mock
}

/**
 * What the image cache is keyed on.
 *
 * `storedImageSource` is three lines, and every one of them is a decision that
 * is invisible at the call site: which of two URIs wins, what the bytes are
 * filed under, and when nothing should be drawn at all. Get the key wrong and
 * the failure is not an error — it is a plate that quietly re-downloads on
 * every launch, or worse, one that keeps showing the picture it used to be.
 */

const KEY = 'meals/user-1/1f0c9a5e-0000-4000-8000-000000000001.jpg'
const SIGNED = `https://bucket.r2.example/${KEY}?X-Amz-Date=20260806T000000Z&X-Amz-Signature=aaa`
const RESIGNED = `https://bucket.r2.example/${KEY}?X-Amz-Date=20260806T010000Z&X-Amz-Signature=bbb`

describe('avatar uploads', () => {
  const manipulate = jest.mocked(ImageManipulator.manipulate)
  const saveAsync = jest.fn()
  const release = jest.fn()
  let originalFetch: typeof fetch

  beforeEach(() => {
    originalFetch = global.fetch
    global.fetch = jest.fn().mockResolvedValue({ ok: true })
    manipulate.mockReset()
    release.mockClear()
    manipulate.mockImplementation(
      () =>
        ({
          renderAsync: async () => ({ saveAsync, release }),
          release,
        }) as never,
    )
    saveAsync.mockReset()
    saveAsync.mockResolvedValue({
      uri: 'file:///small.jpg',
      width: 128,
      height: 256,
      base64: 'AQID',
    })
    supabase.functions.invoke.mockResolvedValue({ data: { ok: true, key: KEY, url: SIGNED } })
    cache.writeToCacheAsync.mockClear()
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  /**
   * Bounds on the decode, not a resize after it. A resize could only shrink a
   * bitmap already decoded at full size, which for a 200 megapixel Android
   * photo is most of a gigabyte held at once.
   */
  it('decodes within the cap and caches the uploaded bytes', async () => {
    await expect(uploadAvatar('file:///portrait.jpg')).resolves.toBe(KEY)
    expect(manipulate).toHaveBeenCalledWith('file:///portrait.jpg', {
      maxWidth: 256,
      maxHeight: 256,
    })
    expect(saveAsync).toHaveBeenCalledWith({ compress: 0.7, format: 'jpeg', base64: true })
    expect(global.fetch).toHaveBeenCalledWith(SIGNED, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
      body: new Uint8Array([1, 2, 3]),
    })
    expect(cache.writeToCacheAsync).toHaveBeenCalledWith('file:///small.jpg', KEY)
  })

  /**
   * The function only checks a declared size, so the URL is asked for while
   * the photo encodes, declaring the ceiling, and the real size is the app's
   * to check: a scan used to wait on the encode, then on this round trip.
   */
  it('asks for the URL while the photo is still encoding, declaring the ceiling', async () => {
    let finishEncode: (value: unknown) => void = () => {}
    saveAsync.mockReturnValueOnce(new Promise((resolve) => (finishEncode = resolve)))
    const upload = uploadAvatar('file:///portrait.jpg')
    await new Promise((resolve) => setImmediate(resolve))
    expect(supabase.functions.invoke).toHaveBeenCalledWith('photos', {
      body: { action: 'upload', kind: 'avatar', contentType: 'image/jpeg', size: 5 * 1024 * 1024 },
    })
    expect(global.fetch).not.toHaveBeenCalled()
    finishEncode({ uri: 'file:///small.jpg', width: 128, height: 256, base64: 'AQID' })
    await expect(upload).resolves.toBe(KEY)
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('refuses an encode over the ceiling before anything is put', async () => {
    saveAsync.mockResolvedValueOnce({
      uri: 'file:///huge.jpg',
      width: 256,
      height: 256,
      base64: 'A'.repeat(((5 * 1024 * 1024 + 3) / 3) * 4),
    })
    await expect(uploadAvatar('file:///huge.jpg')).rejects.toBeInstanceOf(PhotoTooLarge)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  /**
   * Base64 pads a short last group with `=`. Counting the padding off after
   * stripping it cut a photo's last byte or two, which is a JPEG's end marker,
   * on iOS; Android's trailing newline hid the padding and so the bug.
   */
  it.each([
    ['AQID', [1, 2, 3]],
    ['AQI=', [1, 2]],
    ['AQ==', [1]],
    ['AQI=\n', [1, 2]],
  ])('uploads every byte of %j', async (base64, want) => {
    saveAsync.mockResolvedValueOnce({ uri: 'file:///small.jpg', width: 100, height: 100, base64 })
    await uploadAvatar('file:///a.jpg')
    expect(jest.mocked(global.fetch).mock.calls[0][1]?.body).toEqual(new Uint8Array(want))
  })

  /**
   * iOS drops a request sent down a connection that went stale while the camera
   * was open ("The network connection was lost.") and retries only a GET. Both
   * steps of an upload are safe to send twice: the first only mints a key, the
   * second puts the same bytes at the same signed URL.
   */
  describe('a connection lost on the way', () => {
    const lost = () =>
      new Error('fetch failed: UnexpectedException: The network connection was lost.')

    beforeEach(() => {
      supabase.functions.invoke.mockClear()
    })

    it('asks for the upload URL once more', async () => {
      supabase.functions.invoke.mockResolvedValueOnce({
        data: null,
        error: Object.assign(new Error('Failed to send a request to the Edge Function'), {
          name: 'FunctionsFetchError',
          context: lost(),
        }),
      })
      await expect(uploadAvatar('file:///a.jpg')).resolves.toBe(KEY)
      expect(supabase.functions.invoke).toHaveBeenCalledTimes(2)
    })

    it('sends the photo once more', async () => {
      jest.mocked(global.fetch).mockRejectedValueOnce(lost())
      await expect(uploadAvatar('file:///a.jpg')).resolves.toBe(KEY)
      expect(global.fetch).toHaveBeenCalledTimes(2)
    })

    it('gives up after the second try', async () => {
      jest.mocked(global.fetch).mockRejectedValue(lost())
      await expect(uploadAvatar('file:///a.jpg')).rejects.toThrow('connection was lost')
      expect(global.fetch).toHaveBeenCalledTimes(2)
    })

    it('does not repeat a request that ran to a timeout', async () => {
      const now = jest.spyOn(Date, 'now')
      let clock = 0
      now.mockImplementation(() => clock)
      jest.mocked(global.fetch).mockImplementationOnce(async () => {
        clock += 60_000
        throw new Error('fetch failed: UnexpectedException: The request timed out.')
      })
      try {
        await expect(uploadAvatar('file:///a.jpg')).rejects.toThrow('timed out')
        expect(global.fetch).toHaveBeenCalledTimes(1)
      } finally {
        now.mockRestore()
      }
    })

    it('does not repeat an answer the server gave', async () => {
      supabase.functions.invoke.mockResolvedValueOnce({
        data: null,
        error: Object.assign(new Error('Edge Function returned a non-2xx status code'), {
          name: 'FunctionsHttpError',
        }),
      })
      await expect(uploadAvatar('file:///a.jpg')).rejects.toThrow()
      expect(supabase.functions.invoke).toHaveBeenCalledTimes(1)

      jest.mocked(global.fetch).mockResolvedValueOnce({ ok: false, status: 403 } as Response)
      await expect(uploadAvatar('file:///a.jpg')).rejects.toThrow('Upload failed (403)')
      expect(global.fetch).toHaveBeenCalledTimes(1)
    })
  })

  it('frees both native images, even when the save fails', async () => {
    saveAsync.mockRejectedValueOnce(new Error('disk full'))
    await expect(uploadAvatar('file:///a.jpg')).rejects.toThrow('disk full')
    expect(release).toHaveBeenCalledTimes(2)
  })
})

describe('chat photo uploads', () => {
  const manipulate = jest.mocked(ImageManipulator.manipulate)
  const saveAsync = jest.fn()
  const release = jest.fn()
  let originalFetch: typeof fetch
  const CHAT_KEY = 'chats/user-1/1f0c9a5e-0000-4000-8000-000000000002.jpg'
  /** Base64 that decodes to exactly `bytes` bytes. */
  const base64Of = (bytes: number) => 'A'.repeat(Math.ceil((bytes * 4) / 3))

  beforeEach(() => {
    originalFetch = global.fetch
    global.fetch = jest.fn().mockResolvedValue({ ok: true })
    manipulate.mockReset()
    manipulate.mockImplementation(
      () => ({ renderAsync: async () => ({ saveAsync, release }), release }) as never,
    )
    saveAsync.mockReset()
    supabase.functions.invoke.mockReset()
    supabase.functions.invoke.mockResolvedValue({ data: { ok: true, key: CHAT_KEY, url: SIGNED } })
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('sends a 1600 pixel JPEG and declares its size as a chat photo', async () => {
    saveAsync.mockResolvedValue({
      uri: 'file:///chat.jpg',
      width: 1600,
      height: 1200,
      base64: 'AQID',
    })
    await expect(uploadChatPhoto('file:///laksa.heic')).resolves.toBe(CHAT_KEY)
    expect(manipulate).toHaveBeenCalledWith('file:///laksa.heic', {
      maxWidth: 1600,
      maxHeight: 1600,
    })
    expect(supabase.functions.invoke).toHaveBeenCalledWith('photos', {
      body: { action: 'upload', kind: 'chat', contentType: 'image/jpeg', size: 3 },
    })
  })

  it('encodes smaller once when the first is over the ceiling', async () => {
    saveAsync
      .mockResolvedValueOnce({
        uri: 'file:///big.jpg',
        width: 1600,
        height: 1200,
        base64: base64Of(CHAT_PHOTO_MAX_BYTES + 10),
      })
      .mockResolvedValueOnce({
        uri: 'file:///small.jpg',
        width: 1080,
        height: 810,
        base64: base64Of(400_000),
      })
    await expect(uploadChatPhoto('file:///busy.jpg')).resolves.toBe(CHAT_KEY)
    expect(manipulate).toHaveBeenLastCalledWith('file:///busy.jpg', {
      maxWidth: 1080,
      maxHeight: 1080,
    })
    expect(saveAsync).toHaveBeenLastCalledWith({ compress: 0.5, format: 'jpeg', base64: true })
    const declared = supabase.functions.invoke.mock.calls[0][1].body.size
    expect(declared).toBeLessThanOrEqual(CHAT_PHOTO_MAX_BYTES)
  })

  it('refuses without asking for a URL when nothing fits', async () => {
    saveAsync.mockResolvedValue({
      uri: 'file:///big.jpg',
      width: 1080,
      height: 810,
      base64: base64Of(CHAT_PHOTO_MAX_BYTES + 10),
    })
    await expect(uploadChatPhoto('file:///noise.jpg')).rejects.toBeInstanceOf(PhotoTooLarge)
    expect(supabase.functions.invoke).not.toHaveBeenCalled()
    expect(global.fetch).not.toHaveBeenCalled()
  })
})

describe('storedImageSource', () => {
  it('files the bytes under the stored key, not the signed URL', () => {
    expect(storedImageSource(KEY, SIGNED)).toEqual({ uri: SIGNED, cacheKey: KEY })
  })

  /**
   * The whole point. The signature is re-minted every launch and again every
   * 55 minutes; the object under it never changes. Keyed on the URL — which is
   * what expo-image does by default — each of those is a fresh download.
   */
  it('keeps one cache key across a re-sign of the same object', () => {
    const before = storedImageSource(KEY, SIGNED)
    const after = storedImageSource(KEY, RESIGNED)

    expect(before?.uri).not.toBe(after?.uri)
    expect(before?.cacheKey).toBe(after?.cacheKey)
  })

  /**
   * The invalidation, such as it is. Every upload mints its own UUID key, so a
   * photo replaced by hand cannot collide with the one it replaced — there is
   * no entry to bust because the new picture is asking for a different name.
   */
  it('gives a replaced photo a cache key of its own', () => {
    const replacement = 'meals/user-1/1f0c9a5e-0000-4000-8000-000000000002.jpg'

    expect(storedImageSource(KEY, SIGNED)?.cacheKey).not.toBe(
      storedImageSource(replacement, SIGNED)?.cacheKey,
    )
  })

  /**
   * A shot taken on this screen is the newer answer, and it is a file rather
   * than a download — so it wins, and it is given no key. Keying it would file
   * a local temp file under the key of the object it has not become yet, and
   * the real photo would then be served from a path that is about to be swept.
   */
  it('prefers a local file and leaves it unkeyed', () => {
    expect(storedImageSource(KEY, SIGNED, 'file:///tmp/shot.jpg')).toEqual({
      uri: 'file:///tmp/shot.jpg',
    })
  })

  /**
   * The disk copy is the cache entry, not a candidate for it. Keying it would
   * ask expo-image to file what it just handed back, and both platforms throw
   * the key away for a local file anyway.
   */
  it('leaves the disk copy unkeyed, the same as a fresh shot', () => {
    expect(storedImageSource(KEY, 'file:///var/cache/expo-image/abc')).toEqual({
      uri: 'file:///var/cache/expo-image/abc',
    })
  })

  it('has nothing to draw before the URL is signed for', () => {
    expect(storedImageSource(KEY, undefined)).toBeUndefined()
    expect(storedImageSource(undefined, undefined)).toBeUndefined()
  })

  /**
   * An entry with no photo at all still renders — the row falls back to its
   * dish illustration — so this must not become a source with no key rather
   * than no source.
   */
  it('falls back to the URL when there is no key to file it under', () => {
    expect(storedImageSource(undefined, SIGNED)).toEqual({ uri: SIGNED, cacheKey: undefined })
  })
})

/**
 * Which of the two places a picture can come from gets asked first.
 *
 * This is the whole of what makes a cold launch instant, and it is the kind of
 * order a later edit reverses without anything failing to typecheck — signing
 * first still WORKS, it is just a round trip per plate for photographs that
 * were already on the phone.
 */
describe('resolveStoredImage', () => {
  beforeEach(() => {
    cache.getCachePathAsync.mockReset().mockResolvedValue(null)
    supabase.functions.invoke.mockReset().mockResolvedValue({
      data: { ok: true, urls: { [KEY]: SIGNED } },
      error: null,
    })
  })

  it('hands back the copy on this device without asking the server', async () => {
    cache.getCachePathAsync.mockResolvedValue('/var/cache/expo-image/abc')

    await expect(resolveStoredImage(KEY)).resolves.toBe('file:///var/cache/expo-image/abc')
    expect(supabase.functions.invoke).not.toHaveBeenCalled()
  })

  /**
   * Both platforms answer with a bare filesystem path — `cachePath(forKey:)` on
   * iOS, `File.absolutePath` on Android — and a source with no scheme on it is
   * a source nothing reads back.
   */
  it('puts a scheme on the path it is given', async () => {
    cache.getCachePathAsync.mockResolvedValue(
      '/data/user/0/com.ricecal/cache/image_manager_disk/xyz',
    )

    await expect(resolveStoredImage(KEY)).resolves.toMatch(/^file:\/\//)
  })

  it('signs for a picture this device has never seen', async () => {
    await expect(resolveStoredImage(KEY)).resolves.toBe(SIGNED)
    expect(supabase.functions.invoke).toHaveBeenCalledWith('photos', {
      body: { action: 'read', keys: [KEY] },
    })
  })

  it('carries a private recipe link into photo authorization', async () => {
    const shareSlug = '0123456789abcdef0123456789abcdef'
    await expect(resolveStoredImage(KEY, shareSlug)).resolves.toBe(SIGNED)
    expect(supabase.functions.invoke).toHaveBeenCalledWith('photos', {
      body: {
        action: 'read',
        keys: [KEY],
        shareSlug,
      },
    })
  })

  /**
   * A cache that will not answer is not a reason to leave the tile blank: the
   * signature is still there to be asked for, which is what happened before
   * the disk was consulted at all.
   */
  it('falls through to signing when the cache cannot be read', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    cache.getCachePathAsync.mockRejectedValue(new Error('no such directory'))

    await expect(resolveStoredImage(KEY)).resolves.toBe(SIGNED)

    warn.mockRestore()
  })
})

/**
 * The other side of keying on something stable: entries that used to age out
 * on their own no longer do, so leaving an account has to say so explicitly.
 */
describe('clearImageCache', () => {
  beforeEach(() => {
    cache.clearMemoryCache.mockClear().mockResolvedValue(true)
    cache.clearDiskCache.mockClear().mockResolvedValue(true)
  })

  it('empties the disk as well as the memory', async () => {
    await clearImageCache()

    // The disk is the one that matters — it is what survives the app being
    // closed, and a decoded bitmap in memory does not outlive the process.
    expect(cache.clearDiskCache).toHaveBeenCalled()
    expect(cache.clearMemoryCache).toHaveBeenCalled()
  })

  /**
   * It runs while an account is being torn down. A cache that will not empty
   * is not a reason to fail somebody's sign-out, so the failure is logged and
   * swallowed — the same bargain `removeImages` makes.
   */
  it('never rejects', async () => {
    cache.clearDiskCache.mockRejectedValue(new Error('no such directory'))
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})

    await expect(clearImageCache()).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalled()

    warn.mockRestore()
  })
})
