/** Total input includes the tokens served from cache. Output and reasoning tokens never count. */
export type InputCacheUsage = { readTokens: number; inputTokens: number }

export function reportedInputCache(
  inputTokens: unknown,
  readTokens: unknown
): InputCacheUsage | undefined {
  return typeof inputTokens === 'number' &&
    Number.isSafeInteger(inputTokens) &&
    inputTokens > 0 &&
    typeof readTokens === 'number' &&
    Number.isSafeInteger(readTokens) &&
    readTokens >= 0 &&
    readTokens <= inputTokens
    ? { readTokens, inputTokens }
    : undefined
}

/** Rounding must not turn a partial hit into a complete hit or miss. */
export function formatInputCacheRate({ readTokens, inputTokens }: InputCacheUsage): string {
  const rate = Math.round((readTokens / inputTokens) * 100)
  if (rate === 0 && readTokens > 0) {
    return '<1%'
  }
  if (rate === 100 && readTokens < inputTokens) {
    return '>99%'
  }
  return `${rate}%`
}
