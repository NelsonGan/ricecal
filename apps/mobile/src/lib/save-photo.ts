import { requireOptionalNativeModule } from 'expo'
import { File, Paths } from 'expo-file-system'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { Platform } from 'react-native'

import { PHOTO_CROP } from './photo'

/**
 * Whether this binary can put a picture in the phone's photo library.
 *
 * `expo-media-library` is a native module, and a binary built before it was
 * added has none: importing the package there throws at module load. So the
 * package is only ever required inside `savePhotoToLibrary`, after this has
 * said yes, and the button that calls it is not drawn when it says no.
 */
export function canSavePhotos(): boolean {
  return requireOptionalNativeModule('ExpoMediaLibraryNext') != null
}

export type SaveOutcome = 'saved' | 'denied' | 'failed'

/**
 * Put a meal photo in the phone's photo library, as the person framed it.
 *
 * WRITE-ONLY access, on purpose. iOS asks "add only" and the app never sees
 * the library. Android 11 and later need no permission to add a picture, so
 * nothing is asked there: the library would still ask for storage write up to
 * Android 12, and a refusal would have stopped a save the OS allows. Android 8
 * to 10 go through the library's legacy path, which needs storage write
 * (`expo-image-picker` already declares it). Left to its defaults the package's config plugin (which prebuild
 * applies even when it is not listed) declares READ_MEDIA_IMAGES, _VIDEO and
 * _AUDIO, which Google Play allows only for apps whose core feature is a
 * gallery. So `app.json` lists it with `granularPermissions: []` and blocks
 * READ_MEDIA_VISUAL_USER_SELECTED, the one read permission the library's own
 * manifest still adds.
 *
 * The stored photo is wider than the picture on screen (see `PHOTO_CROP`), so
 * it is cropped back before it is saved: the library gets the plate the
 * viewfinder showed, not the table around it.
 *
 * Takes the uri the screen is drawing, a cached `file://` or a signed URL.
 * Never throws, and every temporary file is deleted before it returns.
 */
export async function savePhotoToLibrary(uri: string): Promise<SaveOutcome> {
  if (!canSavePhotos()) return 'failed'

  const temporary: string[] = []
  try {
    // Required here, not imported: see `canSavePhotos`.
    const MediaLibrary = require('expo-media-library') as typeof import('expo-media-library')
    if (needsWritePermission()) {
      const permission = await MediaLibrary.requestPermissionsAsync(true)
      if (!permission.granted) return 'denied'
    }

    let local = uri
    if (!uri.startsWith('file://')) {
      const download = await File.downloadFileAsync(
        uri,
        new File(Paths.cache, `meal-photo-${Date.now()}`),
        { idempotent: true },
      )
      temporary.push(download.uri)
      local = download.uri
    }

    const framed = await framedJpeg(local)
    temporary.push(framed)
    await MediaLibrary.Asset.create(framed)
    return 'saved'
  } catch (error) {
    console.warn('[save-photo] could not save', error)
    return 'failed'
  } finally {
    for (const path of temporary) {
      try {
        const file = new File(path)
        if (file.exists) file.delete()
      } catch {
        // A file left in the cache directory is the OS's to clear.
      }
    }
  }
}

/** Android 11 (API 30) is where the library adds through MediaStore unasked. */
function needsWritePermission(): boolean {
  return Platform.OS !== 'android' || Number(Platform.Version) < 30
}

/**
 * The centre of the photo, `1 / PHOTO_CROP` of each side, as a JPEG with an
 * extension. The extension matters as well as the crop: an expo-image cache
 * entry has none, and the photo library decides what a file is by its name.
 */
async function framedJpeg(localUri: string): Promise<string> {
  const loaded = await ImageManipulator.manipulate(localUri).renderAsync()
  try {
    const width = Math.round(loaded.width / PHOTO_CROP)
    const height = Math.round(loaded.height / PHOTO_CROP)
    const context = ImageManipulator.manipulate(loaded).crop({
      originX: Math.round((loaded.width - width) / 2),
      originY: Math.round((loaded.height - height) / 2),
      width,
      height,
    })
    try {
      const cropped = await context.renderAsync()
      try {
        const saved = await cropped.saveAsync({ compress: 0.92, format: SaveFormat.JPEG })
        return saved.uri
      } finally {
        cropped.release()
      }
    } finally {
      context.release()
    }
  } finally {
    loaded.release()
  }
}
