import { createMMKV } from 'react-native-mmkv'

export type LogPanel = 'camera' | 'describe' | 'search'

// Read synchronously so the modal opens on the right option, including offline.
// Each account keeps its own choice when a phone is shared.
const storage = createMMKV({ id: 'ricecal-logging' })
const key = (userId: string) => `panel:${userId}`

/** Choices made this run that a full disk would not let us write down. */
const unsaved = new Map<string, LogPanel>()

export function storedLogPanel(userId: string): LogPanel {
  const value = unsaved.get(userId) ?? storage.getString(key(userId))
  return value === 'camera' || value === 'describe' || value === 'search' ? value : 'camera'
}

export function storeLogPanel(userId: string, panel: LogPanel): void {
  try {
    storage.set(key(userId), panel)
    unsaved.delete(userId)
  } catch {
    // MMKV throws from `set` when the phone has no room left, and the log
    // sheet calls this from an effect each time it opens, where a throw takes
    // the sheet down. Held for this run instead.
    unsaved.set(userId, panel)
  }
}
