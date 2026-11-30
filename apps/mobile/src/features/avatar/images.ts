import { type SkImage, Skia } from '@shopify/react-native-skia'
import { useEffect, useRef, useState } from 'react'
import { Image } from 'react-native'

import { AVATAR_LAYERS, type AvatarLayerName } from './layers.generated'

/**
 * Avatar drawings, decoded once and shared by every figure on screen: a board
 * of twenty avatars in the same tee holds one copy of the tee.
 *
 * Decoded, the whole wardrobe is about 50 MB, so drawings no figure is showing
 * are let go once more than `KEEP` are held, oldest first. Decoding one again
 * takes a few milliseconds.
 */
const decoded = new Map<AvatarLayerName, SkImage>()
/** How many figures on screen are drawing each layer. */
const inUse = new Map<AvatarLayerName, number>()
// One tab of tiles (25 figures sharing a body, each in its own hairstyle) and
// the figure above them, so going back to a tab does not decode it again.
const KEEP = 128

function trim(): void {
  for (const name of decoded.keys()) {
    if (decoded.size <= KEEP) return
    if (!inUse.get(name)) decoded.delete(name)
  }
}
const pending = new Map<AvatarLayerName, Promise<SkImage | null>>()
/** Drawings that would not decode: skipped rather than waited for forever. */
const failed = new Set<AvatarLayerName>()

function load(name: AvatarLayerName): Promise<SkImage | null> {
  const cached = decoded.get(name)
  if (cached) return Promise.resolve(cached)
  const inFlight = pending.get(name)
  if (inFlight) return inFlight
  const uri = Image.resolveAssetSource(AVATAR_LAYERS[name].source)?.uri
  if (!uri) {
    failed.add(name)
    return Promise.resolve(null)
  }
  const promise = Skia.Data.fromURI(uri)
    .then((data) => {
      const image = Skia.Image.MakeImageFromEncoded(data)
      if (image) {
        decoded.set(name, image)
        trim()
      } else failed.add(name)
      return image
    })
    .catch(() => {
      failed.add(name)
      return null
    })
    .finally(() => pending.delete(name))
  pending.set(name, promise)
  return promise
}

/**
 * The decoded drawings for `names`, once every one has decoded or failed: for
 * a still picture drawn off screen, which cannot wait a render for a late one.
 */
export async function loadAvatarLayers(
  names: readonly AvatarLayerName[],
): Promise<ReadonlyMap<AvatarLayerName, SkImage>> {
  const loaded = await Promise.all(names.map(load))
  return new Map(
    names.flatMap((name, index) => {
      const image = loaded[index]
      return image ? [[name, image] as const] : []
    }),
  )
}

/** Start decoding drawings that are about to be needed, such as the next pose. */
export function preloadAvatarLayers(names: Iterable<AvatarLayerName>): void {
  for (const name of names) void load(name)
}

/**
 * The decoded drawings for `names`, or null until the first full set is
 * ready: a figure drawn half-loaded would show a body with no face. After
 * that a drawing still decoding is simply skipped until it arrives, so a new
 * pose never blanks the whole figure. Answers synchronously when everything
 * is cached, so a re-render never flashes.
 */
export function useAvatarImages(
  names: readonly AvatarLayerName[],
): ReadonlyMap<AvatarLayerName, SkImage> | null {
  const key = names.join('|')
  const ready = () => names.every((name) => decoded.has(name) || failed.has(name))
  const [, setVersion] = useState(0)
  const shown = useRef(false)

  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `names`
  useEffect(() => {
    for (const name of names) inUse.set(name, (inUse.get(name) ?? 0) + 1)
    return () => {
      for (const name of names) inUse.set(name, (inUse.get(name) ?? 1) - 1)
    }
  }, [key])

  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `names`
  useEffect(() => {
    if (ready()) return
    let live = true
    void Promise.all(names.map(load)).then(() => {
      if (live) setVersion((v) => v + 1)
    })
    return () => {
      live = false
    }
  }, [key])

  if (ready()) shown.current = true
  return shown.current ? decoded : null
}
