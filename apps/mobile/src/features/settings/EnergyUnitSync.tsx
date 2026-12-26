import { useLayoutEffect } from 'react'

import { useIdentity, useSettings } from '@/data'
import { setEnergyUnit } from '@/i18n'

/**
 * Renderless. Shows energy in the unit the account chose (`user_settings.energy`),
 * and in kilocalories with nobody signed in. Split in two for the reason
 * `LanguageSync` is: `useSettings` throws without a session.
 */
export function EnergyUnitSync() {
  const { userId } = useIdentity()
  return userId ? <Sync /> : null
}

function Sync() {
  const energy = useSettings().data?.energy ?? 'kcal'
  // Before the paint, so a saved kJ account never shows a frame of kcal.
  useLayoutEffect(() => setEnergyUnit(energy), [energy])
  useLayoutEffect(() => () => setEnergyUnit('kcal'), [])
  return null
}
