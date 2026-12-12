import { expect, it } from 'vitest'
import { syntheticCandidate, syntheticSession } from '../storage/session-search-index-test-fixture'
import {
  openSessionSearchHarness,
  type SessionSearchHarness
} from './session-search-engine-test-fixture'
import { SessionSearchCursorError } from './session-search-page-cursor'

const target = { agent: 'claude', sessionId: 'shared-id', filePath: '/sessions/a.jsonl' } as const

function indexConversation({ store }: SessionSearchHarness, filePath: string): void {
  const write = store.beginWrite(syntheticCandidate({ path: filePath }), 'replace', 0)!
  write.add({ role: 'assistant', text: 'needle 会话搜索测试', timestamp: null })
  write.add({ role: 'tool', text: 'needle hiddenword', timestamp: null })
  write.add({ role: 'user', text: `unrelated ${filePath}`, timestamp: null })
  // Both ends of the same logical message match, in separate FTS rows.
  write.add({ role: 'user', text: `needle 搜索 ${'x '.repeat(4100)}needle 搜索`, timestamp: null })
  write.add({ role: 'assistant', text: 'needle 搜索结果', timestamp: null })
  write.commit({
    session: syntheticSession({ ...target, filePath, cwd: '/app', title: 'hiddenword' }),
    byteOffset: 100,
    incomplete: false
  })
}

it('pages matching messages in indexed order without counting chunks, tools or titles as hits', async () => {
  const index = await openSessionSearchHarness('ss-message-page')
  try {
    indexConversation(index, target.filePath)
    const request = { query: 'needle', filters: { messagesFor: target }, limit: 2 }
    const first = index.engine.search(request)
    expect(first.hits.map((hit) => [hit.evidence?.messageNumber, hit.evidence?.role])).toEqual([
      [1, 'assistant'],
      [3, 'user']
    ])
    const second = index.engine.search({ ...request, cursor: first.page.cursor! })
    expect(second.hits.map((hit) => hit.evidence?.messageNumber)).toEqual([4])
    expect(second.page.cursor).toBeNull()
    expect(index.engine.search({ ...request, query: 'hiddenword' }).hits).toEqual([])
    expect(index.engine.search({ query: 'needle' }).hits).toHaveLength(1)
  } finally {
    await index.close()
  }
})

it('keeps the highest scoring chunk when expanding a long message', async () => {
  const index = await openSessionSearchHarness('ss-best-chunk')
  try {
    const write = index.store.beginWrite(
      syntheticCandidate({ path: target.filePath, sizeBytes: 9000 }),
      'replace',
      0
    )!
    write.add({
      role: 'user',
      text: `needle first ${'x '.repeat(3993)} needle final`,
      timestamp: null
    })
    write.commit({ session: syntheticSession(target), byteOffset: 9000, incomplete: false })
    const query = 'needle'
    const summary = index.engine.search({ query })
    const details = index.engine.search({ query, filters: { messagesFor: target } })
    expect(summary.hits[0]?.evidence?.snippet).toBe('[[needle]] final')
    expect(details.hits.map((hit) => hit.evidence?.snippet)).toEqual(['[[needle]] final'])
  } finally {
    await index.close()
  }
})

it('binds Han message pages to the exact source, query, scope and live index', async () => {
  const index = await openSessionSearchHarness('ss-message-source')
  try {
    indexConversation(index, target.filePath)
    indexConversation(index, '/sessions/b.jsonl')
    const filters = { messagesFor: target, scopePaths: ['/app'] }
    const first = index.engine.search({ query: '搜索', filters, limit: 2 })
    expect(first.hits.map((hit) => [hit.filePath, hit.evidence?.messageNumber])).toEqual([
      [target.filePath, 1],
      [target.filePath, 3]
    ])
    expect(first.hits[0]?.evidence?.snippet).toContain('会话[[搜索]]测试')
    const page = { query: '搜索', filters, cursor: first.page.cursor!, limit: 2 }
    expect(index.engine.search(page).hits.map((hit) => hit.evidence?.messageNumber)).toEqual([4])
    for (const changed of [
      { query: 'needle' },
      { scope: 'conversation' as const },
      { filters: { scopePaths: ['/app'] } },
      { filters: { ...filters, scopePaths: ['/other'] } },
      { filters: { ...filters, messagesFor: { ...target, agent: 'codex' as const } } },
      { filters: { ...filters, messagesFor: { ...target, sessionId: 'another-id' } } },
      { filters: { ...filters, messagesFor: { ...target, filePath: '/sessions/b.jsonl' } } }
    ]) {
      expect(() => index.engine.search({ ...page, ...changed })).toThrow(SessionSearchCursorError)
    }
    index.store.removeFile(target.filePath)
    expect(() => index.engine.search(page)).toThrow(/stale-generation/)
    expect(index.engine.search({ query: '搜索', filters }).hits).toEqual([])
  } finally {
    await index.close()
  }
})
