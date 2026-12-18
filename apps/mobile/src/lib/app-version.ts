import * as Application from 'expo-application'

import { runningRelease } from './ota-identity'

/**
 * The version line at the foot of the Me tab: the store version, its build
 * number and the over-the-air update running on top of it, so a support reply
 * can tell exactly which code somebody has.
 *
 *   1.0.1 (42)        the store build as installed
 *   1.0.1 (42) · v12  with update 12 applied
 */
export function formatAppVersion({
  version,
  build,
  release,
}: {
  version: string | null
  build: string | null
  release: number | null
}): string | null {
  if (!version) return null
  let label = build && build !== version ? `${version} (${build})` : version
  if (release !== null) label += ` · v${release}`
  return label
}

/**
 * This launch's line. Fixed for the launch: a downloaded update runs only after
 * a restart, and `ota.ts` records the running one before anything renders.
 */
export function appVersionLabel(): string | null {
  return formatAppVersion({
    version: Application.nativeApplicationVersion,
    build: Application.nativeBuildVersion,
    release: runningRelease(),
  })
}
