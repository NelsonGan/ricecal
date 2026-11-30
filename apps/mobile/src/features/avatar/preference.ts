import { createJsonStore } from '@/lib/jsonStore'

/**
 * What the summary card on Today shows: the stats, or the avatar.
 *
 * Per phone and per account, like the other glance preferences: it is how this
 * person likes to read this screen, not a fact about their account, and two
 * people sharing a phone each keep their own. Stats until somebody chooses
 * the avatar, so nobody updates the app to find their numbers gone.
 */
export type SummaryView = 'stats' | 'avatar'

type Preference = {
  view: SummaryView
  /**
   * Whether the avatar is on Today at all: the toggle in the card's corner,
   * and the bite over the stats when a meal lands. On until turned off in
   * Personalisation, so the release that brings it shows it to everyone.
   */
  enabled: boolean
}

const store = createJsonStore<Preference>(
  'ricecal-avatar',
  (stored) => {
    const value = stored as { view?: unknown; enabled?: unknown } | undefined
    return {
      view: value?.view === 'avatar' ? 'avatar' : 'stats',
      enabled: value?.enabled !== false,
    }
  },
  { bestEffort: true },
)

export function setSummaryView(userId: string, view: SummaryView): void {
  store.set(userId, { ...store.get(userId), view })
}

export function useSummaryView(userId: string): SummaryView {
  return store.useValue(userId, (value) => value.view)
}

export function setAvatarEnabled(userId: string, enabled: boolean): void {
  store.set(userId, { ...store.get(userId), enabled })
}

export function useAvatarEnabled(userId: string): boolean {
  return store.useValue(userId, (value) => value.enabled)
}
