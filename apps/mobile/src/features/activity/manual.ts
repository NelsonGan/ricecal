import type { EnergyBody } from '@/features/workouts/energy'
import type { WorkoutKind } from './workoutKind'

/**
 * The suggestion beside the calories on the add-activity page.
 *
 * The person types the figure; this only offers one for somebody who has no
 * watch to read it off. Priced as a logged workout is (`estimateKcal`): the
 * kind's MET from the 2024 Adult Compendium of Physical Activities, times body
 * weight, times time, less the person's own resting energy over that time,
 * since the budget's goal already holds it.
 *
 * One general-effort MET per kind, because the page asks nothing about pace or
 * intensity: it is a starting point to correct, not a measurement.
 */
const MET: Record<WorkoutKind, number> = {
  run: 9.8, // 12020, 6 mph
  walk: 3.5, // 17200, 2.8-3.4 mph
  hike: 6.0, // 17080, cross country
  cycle: 7.5, // 01015, general
  swim: 5.8, // 18240, laps, moderate
  badminton: 5.5, // 15030, social
  tennis: 7.3, // 15675, general
  football: 7.0, // 15610, casual
  basketball: 6.5, // 15055, general
  volleyball: 4.0, // 15710, non-competitive
  gym: 5.0, // 02040, circuit, general
  strength: 3.5, // 02054, resistance, moderate
  hiit: 8.0, // 02040, vigorous circuit
  yoga: 2.5, // 02150, hatha
  dance: 5.0, // 03031, general
  martialArts: 5.3, // 15430, slower pace
  rowing: 7.0, // 02071, stationary, moderate
  stairs: 8.8, // 17133, stair climbing
  other: 4.0,
}

/** The kinds the page offers, in the order a person in this app reaches for them. */
export const MANUAL_KINDS: readonly WorkoutKind[] = [
  'walk',
  'run',
  'cycle',
  'swim',
  'badminton',
  'football',
  'basketball',
  'tennis',
  'volleyball',
  'hike',
  'gym',
  'strength',
  'hiit',
  'yoga',
  'dance',
  'martialArts',
  'rowing',
  'stairs',
  'other',
]

/** The most a typed-in activity may claim. The server allows more; nobody burns this in a day. */
export const MAX_MANUAL_KCAL = 5000

/**
 * Active kilocalories for `durationS` of `kind`, or null without a body weight
 * (a figure for a made-up weight is a made-up figure).
 */
export function estimateActivityKcal(
  kind: WorkoutKind,
  durationS: number,
  body: EnergyBody | undefined,
): number | null {
  if (!body || body.weightKg <= 0 || durationS <= 0) return null
  const kg = body.weightKg
  const resting =
    body.restingKcalPerDay && body.restingKcalPerDay > 0 ? body.restingKcalPerDay / 24 : kg
  const perHour = Math.max(0, MET[kind] * kg - resting)
  return Math.min(MAX_MANUAL_KCAL, Math.round((perHour * durationS) / 3600))
}
