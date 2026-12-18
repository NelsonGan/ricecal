/**
 * Which JavaScript this launch is running, for PostHog (README: Over-the-air
 * updates, "What PostHog is told").
 *
 * A seam with no native import, like `errors.ts`: `ota.ts` writes it when it
 * loads, before anything is checked or downloaded, and `posthog.ts` reads it
 * into the super properties every event and exception carries. Read later, the
 * SDK's bundle id would name an update that has downloaded but is not running
 * yet.
 */

export type RunningBundle = {
  /**
   * The id `hot-updater bundle show` and the Console take: an OTA release's,
   * or the store build's own built-in bundle id when no update is running.
   */
  bundleId: string
  /** The release's label (`v12` is 12); null on the built-in bundle. */
  release: number | null
}

let running: RunningBundle | null = null

export function setRunningBundle(next: RunningBundle | null): void {
  running = next
}

/** `ota_bundle_id`, and `ota_release` when an update is running. */
export function otaProperties(): Record<string, string | number> {
  if (!running) return {}
  return running.release === null
    ? { ota_bundle_id: running.bundleId }
    : { ota_bundle_id: running.bundleId, ota_release: running.release }
}

/**
 * The update this launch runs (`v12` is 12), or null on the store build's own
 * bundle. The Me tab shows it after the app version.
 */
export function runningRelease(): number | null {
  return running?.release ?? null
}
