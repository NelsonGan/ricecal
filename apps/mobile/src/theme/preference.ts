import { createMMKV } from 'react-native-mmkv'

import type { ColorSchemePreference } from './ThemeProvider'

/**
 * Which appearance the user picked, remembered across launches.
 *
 * `ThemeProvider` takes an `initialPreference` and leaves the storing to the
 * app, so the provider stays a pure piece of the design system. Nothing held
 * that end of the contract for a while, so a chosen Dark lasted only as long as
 * the process.
 *
 * MMKV rather than `user_settings`, because it is read on the first frame,
 * before the query client or a session exist. A column would mean painting the
 * wrong palette and correcting it, which is a flash of colour on every cold
 * start.
 *
 * Not keyed by user: two accounts on one phone want the same answer.
 */
const storage = createMMKV({ id: 'ricecal-theme' })

const KEY = 'preference'

const VALUES: ColorSchemePreference[] = ['light', 'dark', 'system']

/** A choice made this run that a full disk would not let us write down. */
let unsaved: ColorSchemePreference | null = null

/**
 * Validated rather than cast: the stored string outlives the build that wrote
 * it, so a renamed preference comes back as something with no palette here.
 * Anything unrecognised falls to `system`, the fresh-install default.
 */
export function storedThemePreference(): ColorSchemePreference {
  if (unsaved) return unsaved
  const stored = storage.getString(KEY)
  return VALUES.find((value) => value === stored) ?? 'system'
}

export function storeThemePreference(preference: ColorSchemePreference): void {
  try {
    storage.set(KEY, preference)
    unsaved = null
  } catch {
    // MMKV throws from `set` when the phone has no room left, and this runs
    // from the appearance picker's tap, where a throw closes the app. The
    // screen already shows the choice; the next launch opens in the saved one.
    unsaved = preference
  }
}
