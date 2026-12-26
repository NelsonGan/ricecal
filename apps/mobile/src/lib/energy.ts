/**
 * Kilocalories are what the database stores and every sum is done in.
 * Kilojoules are only a way to show and type them, for `user_settings.energy`.
 *
 * The unit is kept here like the app's language is in `@/i18n`, rather than
 * read from a query by each of the fifty places that print a figure: it is one
 * choice for the whole app. `setEnergyUnit` in `@/i18n` changes it, because the
 * unit's name in every sentence has to change in the same moment.
 */
export type EnergyUnit = 'kcal' | 'kj'

const KJ_PER_KCAL = 4.184

let unit: EnergyUnit = 'kcal'

export const energyUnit = (): EnergyUnit => unit

/** Only for `setEnergyUnit`, which renames the unit in the copy as well. */
export function keepEnergyUnit(next: EnergyUnit): void {
  unit = next
}

/** Kilocalories as the figure to show. Whole kilojoules; kilocalories are left as they are. */
export const toEnergy = (kcal: number): number =>
  unit === 'kj' ? Math.round(kcal * KJ_PER_KCAL) : kcal

/** {@link toEnergy} with its thousands separator. */
export const energyText = (kcal: number): string => toEnergy(kcal).toLocaleString()

/**
 * A figure typed in the shown unit, in kilocalories and not rounded. A whole
 * kilocalorie shown as whole kilojoules comes back as itself once rounded, so
 * a form opened and saved unchanged moves nothing.
 */
export const fromEnergy = (shown: number): number => (unit === 'kj' ? shown / KJ_PER_KCAL : shown)
