import type { ChatQuote } from '@/data/groups'
import i18n from '@/i18n'
import { energyText, energyUnit } from '@/lib/energy'

/** How `private.group_share_label` ends the words for a shared food or recipe. */
const SHARED_KCAL = / \((\d+) kcal\)$/

/**
 * A shared food's or recipe's words in the unit the app shows. The server
 * writes them once for the whole group, in kilocalories, so a quote said
 * "(299 kcal)" under a card saying 1,251 kJ. Only for words known to be a
 * share's: what a member typed is theirs, even when it ends the same way.
 */
export function shareText(body: string, shared: boolean): string {
  if (!shared || energyUnit() === 'kcal') return body
  return body.replace(
    SHARED_KCAL,
    (_, kcal: string) => ` (${energyText(Number(kcal))} ${i18n.t('common:unit.kcal')})`,
  )
}

/** What a reply says of the message it answers, from the server's word on what that was. */
export function quoteText(quote: Pick<ChatQuote, 'body' | 'is_food' | 'is_recipe'>): string {
  return shareText(quote.body, quote.is_food || Boolean(quote.is_recipe))
}
