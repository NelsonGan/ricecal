/**
 * How text is folded before it is compared, in one place.
 *
 * Both ends of every comparison have to agree: a query normalized one way and a
 * column normalized another is a row nobody can find. So the loader in
 * `apps/supabase/scripts` imports this file rather than reimplementing it, which
 * Node can do because it strips types on the way in. The alternative was a fourth
 * handwritten copy of `normalize`, agreeing with this one until somebody widened
 * a character class in one of them.
 */

/** The echo of what `public.search_normalize` did in Postgres. */
export function normalize(text: string): string {
  return (text ?? '')
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/**
 * A search as it was typed. iOS's Pinyin keyboard shows the letters it is still
 * composing with a six-per-em space (U+2006) between the syllables it guesses,
 * and the field reports that as its value, so "pineapple" arrives as
 * "pi ne a p p le" and found nothing. Nobody types that space, so it is removed
 * rather than read as a word break. Query side only: a name never holds one.
 */
export function asTyped(q: string): string {
  return (q ?? '').replace(/\u2006/g, '')
}

/**
 * Any barcode spelling as a GTIN-14. One packet carries up to four spellings
 * (UPC-E, EAN-8, UPC-A, EAN-13) and an American scanner drops the leading zero an
 * EAN-13 carries, so padding every spelling to fourteen digits makes them one key.
 *
 * The check digit is deliberately not validated: real packets and Open Food Facts
 * both carry codes that fail it. Kept in step with `_shared/barcode.ts` and
 * `public.gtin14`; the header of the first says why three copies is right.
 */
export function gtin14(code: string): string | null {
  const digits = (code ?? '').replace(/[^0-9]/g, '')
  if (digits.length < 8 || digits.length > 14) return null
  if (/^0+$/.test(digits)) return null
  return digits.padStart(14, '0')
}

/**
 * The barcode in a `/product` body, as a GTIN-14.
 *
 * The edge functions send it as a JSON number (`Number(gtin14(code))`, the
 * column's type), and a number has no leading zeros. An EAN-8 such as 01234565
 * arrives as 1234565, seven digits, which `gtin14` rightly refuses from a
 * scanner, so every packet with a short code was turned away and stayed a live
 * Open Food Facts call for everyone. A whole number lost its zeros in transit,
 * not on the packet, so it is padded back before the rule applies.
 */
export function productBarcode(value: unknown): string | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? gtin14(String(value).padStart(14, '0')) : null
  }
  return gtin14(String(value ?? ''))
}

/** Terms that cannot distinguish a food; the same list `search_tsquery` used. */
const STOPWORDS = new Set([
  'a',
  'an',
  'the',
  'of',
  'with',
  'and',
  'or',
  'in',
  'on',
  'at',
  'to',
  'for',
  'some',
  'this',
  'that',
  'it',
  'is',
  'are',
  'plus',
  'served',
  'side',
  'plate',
  'bowl',
  'cup',
  'glass',
  'serving',
  'portion',
  'piece',
  'pieces',
  'order',
  'dish',
  'meal',
  'food',
])

/**
 * FTS5 is a query language, so anything a person types has to be quoted before
 * it reaches it. A bare apostrophe, a hyphen, or the word `OR` would otherwise
 * be read as syntax — and "chicken OR rice" typed by a person means neither.
 */
export function quote(term: string): string {
  return `"${term.replace(/"/g, '""')}"`
}

// Belt-and-braces caps on how wide a single query's MATCH expression can get.
// The caller already bounds the input length, so these are rarely the binding
// limit; they exist so a query near the length cap still cannot OR together an
// unreasonable number of arms, each of which is its own index scan.
const MAX_FTS_TERMS = 24
const MAX_TRIGRAMS = 64

export function ftsQuery(q: string): string | null {
  const terms = normalize(q)
    .split(' ')
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t))
    .slice(0, MAX_FTS_TERMS)
  return terms.length ? terms.map(quote).join(' OR ') : null
}

/**
 * The query's own overlapping trigrams, for the fuzzy arm to OR together.
 *
 * The fuzzy arm, and the one thing that needed rebuilding rather than porting.
 * `pg_trgm` scored SIMILARITY; FTS5's trigram tokenizer only matches
 * substrings, and a misspelling is by definition not a substring of the right
 * spelling — "nasi lemk" is not inside "nasi lemak". Splitting the query into
 * trigrams and letting bm25 rank by how many of them a row shares reconstructs
 * similarity out of the primitive that does exist.
 *
 * Unquoted, because the Worker keeps only the rarest of them and quotes those
 * in SQL. See TRIGRAM_DOC_BUDGET.
 */
export function trigrams(qn: string): string[] {
  // By code point, as the tokenizer counts. Slicing the UTF-16 string cut a
  // character outside the BMP (CJK Extension B, say) in half, and half a
  // character is in no index.
  //
  // Without the words `ftsQuery` drops too: " of" and "wit" match thousands of
  // dishes and name none of them, so they only spend TRIGRAM_DOC_BUDGET. A
  // query that is nothing but such words keeps them, having nothing else.
  const words = qn.split(' ').filter((w) => !STOPWORDS.has(w))
  const chars = Array.from(words.length ? words.join(' ') : qn)
  if (chars.length < 3) return []
  const grams = new Set<string>()
  for (let i = 0; i <= chars.length - 3; i++) grams.add(chars.slice(i, i + 3).join(''))
  return [...grams].filter((g) => g.trim().length > 0).slice(0, MAX_TRIGRAMS)
}
