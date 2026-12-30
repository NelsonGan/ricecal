import { setWidgetArt, type WidgetArt, type WidgetSnapshot } from '@modules/ricecal-widgets'
import { Image, PixelRatio } from 'react-native'

import { storedImageSource } from '@/data'
import { resolveStoredImage } from '@/data/photos'
import { icons } from '@/ui'
import { doorArt, FALLBACK_ART, LOCK_ART, photoKey } from './artKeys'
import { WIDGET_DOORS } from './look'

/** Pixels, not points: a calendar cell at 3x, and a photo across a medium card. */
const ICON_PX = 132
/**
 * A photo is cut to the strip it is drawn in. WidgetKit refuses to draw a widget
 * holding a picture much larger than itself, and a square plate at this width is.
 */
const PHOTO_PX = Math.min(1000, Math.round(PixelRatio.get() * 340))
const PHOTO_ASPECT = 2.4

/** Every widget may need these, whatever the day holds. */
const ALWAYS = [...WIDGET_DOORS.map(doorArt), FALLBACK_ART, LOCK_ART]

/** The keys a document names, tomorrow's included. */
export function artIn(snapshot: WidgetSnapshot): string[] {
  const keys = new Set<string>(ALWAYS)
  for (const day of [snapshot, snapshot.fresh]) {
    if (day?.streak) keys.add(day.streak.art)
    if (day?.plate) keys.add(day.plate.art)
    for (const cell of day?.calendar?.cells ?? []) if (cell.art) keys.add(cell.art)
  }
  return [...keys].sort()
}

function bundled(key: string): string | undefined {
  const [set = '', name = ''] = key.split('__')
  const source = (icons as Record<string, Record<string, number>>)[set]?.[name]
  return source === undefined ? undefined : Image.resolveAssetSource(source)?.uri
}

/** Moved on whenever an account leaves the phone. */
let account = 0

/**
 * An account has left: whatever is still being fetched for it is not to be
 * written. The native side guards its own half (`artGeneration`), but a photo's
 * address is asked for here first, and one answered after a sign-out would have
 * put that person's plate back into a folder just emptied.
 */
export function dropArtInFlight(): void {
  account += 1
}

/** The copy under way. See `publishArt`. */
let last: Promise<void> = Promise.resolve()

/**
 * Copy what these documents draw into the widgets' store, and with `prune`
 * nothing else. Never rejects: a card without its picture is still a card.
 *
 * One at a time and in order. Each prunes to its own list, so an older one still
 * waiting on a photograph would finish last and delete what a newer one brought.
 */
export function publishArt(
  snapshots: WidgetSnapshot[],
  options: { photoPath?: string; prune: boolean },
): Promise<void> {
  const owner = account
  last = last.then(() => copy(snapshots, options, owner)).catch(() => {})
  return last
}

async function copy(
  snapshots: WidgetSnapshot[],
  { photoPath, prune }: { photoPath?: string; prune: boolean },
  owner: number,
): Promise<void> {
  const art: WidgetArt[] = []
  for (const key of new Set(snapshots.flatMap(artIn))) {
    const uri = bundled(key)
    if (uri) art.push({ key, uri, px: ICON_PX })
  }
  if (photoPath) {
    // Named even with no address for it, so that pruning keeps a copy already there.
    const photo: WidgetArt = {
      key: photoKey(photoPath),
      uri: '',
      px: PHOTO_PX,
      aspect: PHOTO_ASPECT,
    }
    try {
      photo.uri = storedImageSource(photoPath, await resolveStoredImage(photoPath))?.uri ?? ''
    } catch {
      // Offline, or the photo is gone. The card draws its own ground without it.
    }
    art.push(photo)
  }
  if (owner !== account) return
  await setWidgetArt(art, prune)
}
