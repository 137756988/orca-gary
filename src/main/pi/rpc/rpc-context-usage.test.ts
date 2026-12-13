import { expect, it } from 'vitest'
import { PiRpcContextUsage } from './rpc-context-usage'

it('retains the Pi response denominator across a stats refresh, never across compaction or a new response', () => {
  const context = new PiRpcContextUsage()
  const response = { input: 30, cacheRead: 60, cacheWrite: 10, output: 20 }
  const refresh = () => {
    const [event] = context.stats({ contextUsage: { contextWindow: 1_000, tokens: 140 } }, 2)
    if (event?.type !== 'context.usage' || event.usage.used?.kind !== 'report') {
      throw new Error('Expected a measured context report')
    }
    return event.usage.used.inputCache
  }
  context.live(response, 1)
  expect(refresh()).toEqual({ readTokens: 60, inputTokens: 100 })
  context.beginResponse()
  expect(refresh()).toBeUndefined()
  context.live(response, 3)
  context.compacting()
  expect(refresh()).toBeUndefined()
})
