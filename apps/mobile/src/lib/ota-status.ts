import { useSyncExternalStore } from 'react'

/**
 * Where this session's over-the-air update stands, for the Version page
 * (`app/settings/version.tsx`). `ota.ts` writes it as it checks and downloads;
 * nothing here talks to HotUpdater. Money2Time keeps the same store.
 *
 * It covers this session only: an update staged now runs at the next launch,
 * and that launch starts at `idle` again on the release it applied.
 */
export type OtaStatus =
  /** A development build, a binary without HotUpdater, or no client key. */
  | { phase: 'unavailable' }
  /** Nothing asked yet this session. */
  | { phase: 'idle' }
  | { phase: 'checking' }
  | { phase: 'upToDate' }
  /** `progress` runs from 0 to 1. */
  | { phase: 'downloading'; progress: number }
  /** Staged; runs after a restart. `release` is its `v` label, if it has one. */
  | { phase: 'ready'; release: number | null }
  /** The check or the download failed; a later check tries again by itself. */
  | { phase: 'failed' }

let status: OtaStatus = { phase: 'idle' }
const listeners = new Set<() => void>()

export function getOtaStatus(): OtaStatus {
  return status
}

export function setOtaStatus(next: OtaStatus): void {
  // A staged update stays ready: a later check finds nothing newer than it,
  // and only another download replaces it.
  if (status.phase === 'ready' && next.phase !== 'downloading' && next.phase !== 'ready') return
  if (sameStatus(status, next)) return
  status = next
  for (const listener of listeners) listener()
}

function sameStatus(a: OtaStatus, b: OtaStatus): boolean {
  if (a.phase === 'downloading' && b.phase === 'downloading') return a.progress === b.progress
  if (a.phase === 'ready' && b.phase === 'ready') return a.release === b.release
  return a.phase === b.phase
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useOtaStatus(): OtaStatus {
  return useSyncExternalStore(subscribe, getOtaStatus, getOtaStatus)
}

/** For tests: back to a fresh session. */
export function resetOtaStatusForTest(): void {
  status = { phase: 'idle' }
}
