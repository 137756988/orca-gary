import { expect, it } from 'vitest'
import { AiVaultMessagesChanged, readAiVaultMessagePage } from './ai-vault-message-matches'

function messageReads(): Parameters<typeof readAiVaultMessagePage>[0] {
  return {
    head: async () => ({ epoch: 'original', sequence: 7 }),
    find: async () => ({
      match: { itemId: 'first', sequence: 7, index: 0, occurrence: 0 },
      totalMatches: 3,
      complete: true,
      before: 0,
      covered: [
        { itemId: 'first', sequence: 7, startIndex: 0, count: 2 },
        { itemId: 'second', sequence: 7, startIndex: 2, count: 1 }
      ]
    }),
    item: async (itemId) => ({
      itemId,
      revision: 1,
      sequence: 7,
      observedAt: 9,
      body: {
        kind: 'message',
        role: itemId === 'first' ? 'user' : 'assistant',
        blocks: [{ type: 'text', text: itemId === 'first' ? '搜索 **搜索**' : '再搜索' }]
      }
    })
  }
}

const read = (reader: ReturnType<typeof messageReads>) =>
  readAiVaultMessagePage(reader, '搜索', undefined, new AbortController().signal)

it('joins by item identity within a sequence, keeping occurrence offsets distinct from message counts', async () => {
  const { rows } = await read(messageReads())
  expect(rows.map(({ target, ranges }) => [target.itemId, target.index, ranges.length])).toEqual([
    ['first', 0, 2],
    ['second', 2, 1]
  ])
})

it('discards a page when a detail read crosses a journal reset at the same sequence', async () => {
  const reader = messageReads()
  const original = reader.item
  reader.item = async (id) => {
    reader.head = async () => ({ epoch: 'replaced', sequence: 7 })
    return original(id)
  }
  await expect(read(reader)).rejects.toBeInstanceOf(AiVaultMessagesChanged)
})

it('never shows reasoning returned under a formerly searchable identity', async () => {
  const reader = messageReads()
  reader.item = async (itemId) => ({
    itemId,
    revision: 2,
    sequence: 7,
    observedAt: 9,
    body: { kind: 'message', role: 'reasoning', blocks: [{ type: 'text', text: '搜索 搜索' }] }
  })
  await expect(read(reader)).rejects.toBeInstanceOf(AiVaultMessagesChanged)
})
