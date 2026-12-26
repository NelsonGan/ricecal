import { useLayoutEffect, useRef } from 'react'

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

/**
 * Hands `rewrite` a converter when the unit changes under an open form, so what
 * is in its energy box still means the same. The setting is applied before the
 * server has it and put back when the server refuses, and 2,092 kJ left in the
 * box would then be saved as 2,092 kcal.
 */
export function useEnergyDraft(rewrite: (inNewUnit: (text: string) => string) => void): void {
  const written = useRef(unit)
  const now = unit
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a change of unit rewrites
  useLayoutEffect(() => {
    const before = written.current
    if (before === now) return
    written.current = now
    rewrite((text) => {
      const typed = Number(text)
      if (!text.trim() || !Number.isFinite(typed)) return text
      return String(Math.round(before === 'kj' ? typed / KJ_PER_KCAL : typed * KJ_PER_KCAL))
    })
  }, [now])
}
