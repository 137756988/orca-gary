import { expect, it } from 'vitest'
import { sameAgentSessionContextUsageFacts } from '../../../../shared/agent-session/conversation-context/agent-session-context-usage'
import { AgentSessionContextUsageSchema } from '../../../../shared/agent-session/conversation-context/agent-session-context-usage-schema'
import { selectStructuredAgentContextUsage } from '../../../../shared/agent-session/conversation-context/structured-agent-session-context-usage'
import { readCodexContextUsage } from './codex-context-usage'

function reading(cachedInputTokens: unknown, capturedAt = 1) {
  return readCodexContextUsage(
    {
      tokenUsage: {
        total: { inputTokens: 100_000, cachedInputTokens: 80_000 },
        last: { totalTokens: 1_200, inputTokens: 1_000, cachedInputTokens, outputTokens: 200 },
        modelContextWindow: 10_000
      }
    },
    capturedAt
  )!
}

it('persists the last request’s cache reads separately from the context and cumulative spend', () => {
  const saved = AgentSessionContextUsageSchema.parse(reading(750))
  expect(selectStructuredAgentContextUsage([], saved)).toMatchObject({
    usedTokens: 1_200,
    percentage: 12,
    inputCache: { readTokens: 750, inputTokens: 1_000 }
  })
  // A cache-only change must not be deduplicated, even with identical context sizes.
  const miss = reading(0, 2)
  expect(sameAgentSessionContextUsageFacts(saved, miss)).toBe(false)
  expect(selectStructuredAgentContextUsage([], saved, 0, miss)?.inputCache).toEqual({
    readTokens: 0,
    inputTokens: 1_000
  })
})

it('drops an earlier hit when a newer request has no trustworthy cache reading', () => {
  for (const value of [undefined, null, -1, 0.5, 1_001, '100', Number.NaN]) {
    const next = selectStructuredAgentContextUsage([], reading(750), 0, reading(value, 2))
    expect(next?.percentage).toBe(12)
    expect(next?.inputCache).toBeUndefined()
  }
})
