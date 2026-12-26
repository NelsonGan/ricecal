import i18n from '@/i18n'
import { energyText, energyUnit } from '@/lib/energy'

/** How `private.group_share_label` ends the words for a shared food or recipe. */
const SHARED_KCAL = / \((\d+) kcal\)$/

/**
 * A message's words in the unit the app shows. The server writes a share's
 * words once for the whole group, in kilocalories, so a quote said "(299 kcal)"
 * under a card saying 1,251 kJ.
 */
export function shareText(body: string): string {
  if (energyUnit() === 'kcal') return body
  return body.replace(
    SHARED_KCAL,
    (_, kcal: string) => ` (${energyText(Number(kcal))} ${i18n.t('common:unit.kcal')})`,
  )
}
