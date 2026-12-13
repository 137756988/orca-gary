import { expect, it } from 'vitest'
import { ClaudeResponseUsage, claudeTokenUsage } from './claude-context-usage'

it('carries measured cache reads through /context only for the same Claude response', () => {
  const responses = new ClaudeResponseUsage()
  const target = { provider: 'claude' as const, sessionId: 'session', uuid: 'first' }
  const report = {
    model: 'claude',
    usedTokens: 150,
    windowTokens: 1_000,
    percentage: 15,
    capturedAt: 2,
    categories: []
  }
  const input = { input_tokens: 25, cache_creation_input_tokens: 15, output_tokens: 30 }
  responses.record(target, claudeTokenUsage({ ...input, cache_read_input_tokens: 60 })!)
  expect(responses.report(target, report).inputCache).toEqual({ readTokens: 60, inputTokens: 100 })
  expect(responses.report({ ...target, uuid: 'next' }, report).inputCache).toBeUndefined()

  responses.record(target, claudeTokenUsage({ ...input, cache_read_input_tokens: 0 })!)
  expect(responses.report(target, report).inputCache?.readTokens).toBe(0)
  responses.record(target, claudeTokenUsage(input)!)
  expect(responses.report(target, report).inputCache).toBeUndefined()
})
