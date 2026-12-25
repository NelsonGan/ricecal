import type { MMKV } from 'react-native-mmkv'

const BLANK = '.blank'

/**
 * Overwrites what a store has deleted.
 *
 * MMKV appends to a file and moves an end marker, so a removed value stays in
 * the file until something is written over it, and neither `clearAll` nor
 * `trim` writes: they shorten the file to a page and leave that page as it was.
 *
 * So one value longer than the file goes in, which makes MMKV rewrite the live
 * keys from the start and lay blanks over the rest, and is taken out again.
 * What the store still holds is untouched, before, during and after.
 *
 * `trim` first leaves a file no longer than a page or four times its content,
 * whichever is more, and no phone's page is over 16 KB.
 */
export function scrub(storage: MMKV): void {
  try {
    storage.trim()
    storage.set(BLANK, ' '.repeat(64 * 1024 + storage.byteSize * 4))
  } catch {
    // MMKV throws from `set` when the phone has no room left. The old bytes
    // stay until the next time, and nothing is lost.
  } finally {
    storage.remove(BLANK)
    storage.trim()
  }
}
