import { Directory, File, Paths } from 'expo-file-system'
import { createMMKV } from 'react-native-mmkv'

import { scrub } from '@/lib/scrub'
import { pendingPhotoUris } from './pending-snaps'

/**
 * What an account leaves on the phone that no screen shows: the system's HTTP
 * cache, the picker's and the camera's copies of its photos, deleted bytes in
 * the stores, and its notifications.
 *
 * What a screen does show goes elsewhere, and what stays on purpose is listed
 * in the README ("What signing out leaves on the phone"). Nothing here touches
 * a meal or a workout that has not been sent.
 */

/** Kept to save a request, and naming the account. Emptied, not only scrubbed. */
const EMPTIED = ['ricecal-push', 'ricecal-posthog-person']

/** Emptied by their owners, which leaves the bytes. */
const SCRUBBED = ['ricecal-query-cache', 'ricecal-pending-snaps', 'ricecal-onboarding']

/** Every store that files something under an account's id. */
const KEYED_BY_ACCOUNT = [
  'ricecal-avatar',
  'ricecal-groups',
  'ricecal-health-read',
  'ricecal-heart-heard',
  'ricecal-heart-outbox',
  'ricecal-logging',
  'ricecal-paywall',
  'ricecal-photo-removals',
  'ricecal-places',
  'ricecal-rating',
  'ricecal-trial-reminder',
  'ricecal-tutorial',
  'ricecal-widget-looks',
  'ricecal-workout',
  'ricecal-workout-ended',
  'ricecal-workout-outbox',
]

/** Where expo's camera, picker and manipulator put the files they hand back. */
const PHOTO_FOLDERS = ['Camera', 'ImageManipulator', 'ImagePicker']
/** Written by `lib/share.ts`, `lib/save-photo.ts` and the workout export. */
const LOOSE_FILES = /^(share-\d+\.png|meal-photo-\d+.*|ricecal-workouts-.*\.csv)$/

/** One failure must not stop the rest, and none may reach a sign-out. */
function attempt(what: string, step: () => void): void {
  try {
    step()
  } catch (error) {
    console.warn(`[sign-out] could not clear ${what}`, error)
  }
}

const fileName = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1)

function deleteFiles(folder: Directory, which: (name: string) => boolean): void {
  if (!folder.exists) return
  for (const entry of folder.list()) {
    if (entry instanceof File && which(entry.name)) {
      attempt(entry.name, () => entry.delete())
    }
  }
}

/**
 * The system's HTTP cache, which React Native has no call for.
 *
 * Android's is OkHttp's `http-cache`. Its journal holds only hashes and stays,
 * and an entry whose file is gone reads as a miss.
 *
 * iOS's is the `Cache.db` in a folder named after the app, with the longer
 * answers beside it in `fsCachedData`. The system has the database open, and
 * goes on using the deleted file until the app closes: nothing more reaches
 * the disk in this run, and the next launch starts a new one.
 */
function clearHttpCache(cache: Directory): void {
  deleteFiles(new Directory(cache, 'http-cache'), (name) => !name.startsWith('journal'))
  for (const entry of cache.list()) {
    if (!(entry instanceof Directory) || !new File(entry, 'Cache.db').exists) continue
    deleteFiles(entry, (name) => name.startsWith('Cache.db'))
    deleteFiles(new Directory(entry, 'fsCachedData'), () => true)
  }
}

/**
 * Copies of photos somebody took or picked, and pictures and lists they shared.
 * A meal still waiting to be sent keeps its photo: a switch of account leaves
 * the meal in the queue, and this file can be the only copy.
 */
function clearTemporaryFiles(cache: Directory): void {
  const waiting = new Set(pendingPhotoUris().map(fileName))
  for (const name of PHOTO_FOLDERS) {
    deleteFiles(new Directory(cache, name), (file) => !waiting.has(file))
  }
  deleteFiles(cache, (file) => LOOSE_FILES.test(file) && !waiting.has(file))
}

/**
 * Called whenever an account leaves the phone: a sign-out, a removed account,
 * another account signing in over it. And at a launch with nobody signed in,
 * for an account that left under a version that did not do this.
 *
 * That launch can also be a keychain that would not answer, with the account
 * still there, which is why nothing here is the only copy of anything.
 */
export function clearAccountTraces(): void {
  for (const id of EMPTIED) {
    attempt(id, () => {
      const storage = createMMKV({ id })
      storage.clearAll()
      scrub(storage)
    })
  }
  for (const id of SCRUBBED) attempt(id, () => scrub(createMMKV({ id })))
  attempt('the HTTP cache', () => clearHttpCache(new Directory(Paths.cache)))
  attempt('temporary files', () => clearTemporaryFiles(new Directory(Paths.cache)))
}

/**
 * What is kept per account through a sign-out, for the person to come back to:
 * the offers already made, how they like a screen, a workout not yet sent. A
 * removed account is not coming back.
 */
export function forgetRemovedAccount(userId: string): void {
  for (const id of KEYED_BY_ACCOUNT) {
    attempt(id, () => {
      const storage = createMMKV({ id })
      for (const key of storage.getAllKeys()) if (key.includes(userId)) storage.remove(key)
      scrub(storage)
    })
  }
}
