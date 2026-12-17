import { createMMKV } from 'react-native-mmkv'

import { isLanguage, type Language } from './languages'

/**
 * Which language the user picked, remembered across launches.
 *
 * MMKV rather than `user_settings.language`, for the reason the theme
 * preference is: i18next is initialised synchronously at import time, before
 * the query client or a session exist, and a first render without it paints raw
 * keys. It is also the only store that works during onboarding, where the
 * language is chosen before the account exists.
 *
 * `LanguageSync` still writes the column, but one way: this file is the owner
 * and the row is a copy the server can read.
 *
 * Not keyed by user. Two accounts on one handset want the same answer.
 */
const storage = createMMKV({ id: 'ricecal-language' })

const KEY = 'language'

/** A choice made this run that a full disk would not let us write down. */
let unsaved: Language | null = null

/**
 * Null when nobody has chosen yet, which is what the first launch turns on: the
 * device's language is then the preselection rather than the answer.
 *
 * Validated rather than cast, because the stored string outlives the build that
 * wrote it and a dropped language has no bundle here.
 */
export function storedLanguage(): Language | null {
  if (unsaved) return unsaved
  const stored = storage.getString(KEY)
  return isLanguage(stored) ? stored : null
}

export function storeLanguage(language: Language): void {
  try {
    storage.set(KEY, language)
    unsaved = null
  } catch {
    // MMKV throws from `set` when the phone has no room left, and this runs
    // from a tap (onboarding's Continue), where a throw closes the app. Held
    // for this run instead; the next launch opens in the last saved language.
    unsaved = language
  }
}
