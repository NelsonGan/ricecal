import { useMemo } from 'react'

import { useEntitlement, useProfile, useSettings, useUpdateSettings } from '@/data'
import { type AvatarBase, freeOutfit, type Outfit, parseOutfit, serialiseOutfit } from './wardrobe'

/**
 * The outfit to draw, and the one saved.
 *
 * They differ only for an account known to be without Pro, which draws its
 * saved first-row pieces and the default for the rest (`freeOutfit`) while
 * the saved outfit waits, untouched, for the day the subscription comes back.
 * Somebody who has never saved one gets the base that matches their profile.
 */
export function useAvatar() {
  const { data: settings, isPending, isPaused } = useSettings()
  const { data: profile, isPending: profilePending, isPaused: profilePaused } = useProfile()
  const { entitled, loading, unknown } = useEntitlement()
  // Only a definite no draws the plain outfit. A cold start or an offline
  // launch has not answered yet, and a Pro figure undressing until it does
  // would be the app forgetting what somebody paid for.
  const free = !entitled && !loading && !unknown
  const fallbackBase: AvatarBase = profile?.sex === 'female' ? 'girl' : 'guy'
  const stored = settings?.avatar
  // The same objects until something in them changes: the figure keys its
  // drawing and its animation on the outfit.
  const storedKey = JSON.stringify(stored ?? null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `storedKey` stands for `stored`
  const saved = useMemo(() => parseOutfit(stored, fallbackBase), [storedKey, fallbackBase])
  const outfit = useMemo(() => (free ? freeOutfit(saved) : saved), [free, saved])
  // Somebody else's eyes get Pro pieces only on a definite yes, as
  // `social_avatar` decides: an account whose subscription lapsed must not
  // send them out while the answer is still loading or unknown.
  const sharedOutfit = useMemo(() => (entitled ? saved : freeOutfit(saved)), [entitled, saved])
  return {
    outfit,
    /** The outfit as other people are shown it, for a picture sent to them. */
    sharedOutfit,
    /** The entitlement has not answered yet, so `sharedOutfit` may still change. */
    sharedPending: loading,
    saved,
    free,
    /**
     * Whether an outfit was ever saved. Only then is it on the profile page:
     * before that the base is a guess from the profile's sex.
     */
    chosen: Boolean(
      stored && typeof stored === 'object' && !Array.isArray(stored) && 'base' in stored,
    ),
    // Until both have answered, `saved` is a guess (the defaults, on a base
    // read from a profile that is not there yet), and must not be saved over
    // the real one.
    loading: isPending || profilePending,
    /** Offline with nothing cached: the saved outfit cannot be read, so it cannot be edited. */
    unreachable: (isPending && isPaused) || (profilePending && profilePaused),
  }
}

/** Saves the outfit to the account, so every phone signed in draws the same one. */
export function useSaveAvatar() {
  const update = useUpdateSettings()
  const { data: settings } = useSettings()
  // Not awaited: the settings cache moves at once, and offline the write waits
  // for the connection, which an awaited save would sit spinning on.
  return (outfit: Outfit, onError: () => void, touched?: ReadonlySet<string>) =>
    update.mutate({ avatar: serialiseOutfit(outfit, settings?.avatar, touched) }, { onError })
}
