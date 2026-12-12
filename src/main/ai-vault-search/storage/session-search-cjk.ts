// ASCII tokenization preserves every Han code point, including newer Unicode extensions.
const HAN_RUNS = /\p{Script=Han}{2,}/gu

export function hanIndexText(text: string): string | null {
  const runs = text.match(HAN_RUNS)
  // A non-Han token prevents phrases from crossing run boundaries.
  return runs?.map((run) => [...run].join(' ')).join(' x ') ?? null
}

export function firstHanTerm(terms: readonly string[]): string | undefined {
  return terms.find((term) => term.search(HAN_RUNS) !== -1)
}

export function hanSearchExpression(terms: readonly string[]): string | null {
  const runs = terms.join(' ').match(HAN_RUNS)
  return runs ? [...new Set(runs)].map((run) => `"${[...run].join(' ')}"`).join(' AND ') : null
}
