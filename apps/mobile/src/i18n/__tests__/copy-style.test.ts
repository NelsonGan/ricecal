import { en } from '@/i18n/en'

/**
 * House style for every English string a user reads: no em or en dashes. Use a
 * comma, a full stop, a semicolon or brackets, and rewrite the sentence rather
 * than swapping the punctuation. A lone `—` standing in for a missing number is
 * a symbol, not a sentence, and is allowed.
 *
 * The other locales are translated from these, so English is where to stop it.
 */

function strings(value: unknown, path: string[] = []): [string, string][] {
  if (typeof value === 'string') return [[path.join('.'), value]]
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, child]) => strings(child, [...path, key]))
  }
  return []
}

it('has no em or en dash in an English string', () => {
  const all = strings(en)
  expect(all.length).toBeGreaterThan(500)
  const offenders = all
    .filter(([, text]) => text.trim() !== '—' && /[—–]/.test(text))
    .map(([key, text]) => `${key}: ${text}`)
  expect(offenders).toEqual([])
})
