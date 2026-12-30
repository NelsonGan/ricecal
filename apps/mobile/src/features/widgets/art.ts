import { setWidgetArt, type WidgetArt, type WidgetSnapshot } from '@modules/ricecal-widgets'
import { Image } from 'react-native'

import { storedImageSource } from '@/data'
import { resolveStoredImage } from '@/data/photos'
import { icons } from '@/ui'
import { doorArt, FALLBACK_ART, LOCK_ART, photoKey } from './artKeys'
import { WIDGET_DOORS } from './look'

/** Pixels, not points: a calendar cell at 3x, and a photo across a medium card. */
const ICON_PX = 132
const PHOTO_PX = 1000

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

/**
 * Copy what these documents draw into the widgets' store, and with `prune`
 * nothing else. Never rejects: a card without its picture is still a card.
 */
export async function publishArt(
  snapshots: WidgetSnapshot[],
  { photoPath, prune }: { photoPath?: string; prune: boolean },
): Promise<void> {
  const art: WidgetArt[] = []
  for (const key of new Set(snapshots.flatMap(artIn))) {
    const uri = bundled(key)
    if (uri) art.push({ key, uri, px: ICON_PX })
  }
  if (photoPath) {
    // Named even with no address for it, so that pruning keeps a copy already there.
    const photo: WidgetArt = { key: photoKey(photoPath), uri: '', px: PHOTO_PX }
    try {
      photo.uri = storedImageSource(photoPath, await resolveStoredImage(photoPath))?.uri ?? ''
    } catch {
      // Offline, or the photo is gone. The card draws its own ground without it.
    }
    art.push(photo)
  }
  await setWidgetArt(art, prune)
}
