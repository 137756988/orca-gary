import { expect, it } from 'vitest'
import { syntheticCandidate, syntheticSession } from '../storage/session-search-index-test-fixture'
import { drainOrphanedMessages } from '../storage/session-search-retention-delete'
import { openSessionSearchHarness } from './session-search-engine-test-fixture'

it('keeps scoped Han substring matches and their evidence tied to the live message across replacement', async () => {
  const { db, engine, store, close } = await openSessionSearchHarness('ss-cjk')
  try {
    const index = (id: string, text: string, cwd = '/app') => {
      const filePath = `/test/${id}.jsonl`
      const write = store.beginWrite(syntheticCandidate({ path: filePath }), 'replace', 0)!
      write.add({ role: 'assistant', text, timestamp: null })
      write.add({ role: 'tool', text: '连接池', timestamp: null })
      write.commit({
        session: syntheticSession({ sessionId: id, filePath, cwd }),
        byteOffset: 100,
        incomplete: false
      })
    }
    const search = (query: string) =>
      engine
        .search({ query, scope: 'conversation', filters: { scopePaths: ['/app'] } })
        .hits.map((hit) => hit.evidence?.snippet)
        .sort()
    index('embedded', 'MongoDB 连接池配置优化')
    index('word', '连接池')
    index('split', '连接中断 接池')
    index('elsewhere', '其他连接池', '/another')
    expect(search('连接池')).toEqual(['MongoDB [[连接池]]配置优化', '[[连接池]]'])
    expect(search('配置优化')).toEqual(['MongoDB 连接池[[配置优化]]'])
    expect(search('MongoDB 连接池配置优化')).toEqual(['[[MongoDB]] [[连接池配置优化]]'])
    expect(search('mongodb 连接池')).toEqual(['[[MongoDB]] [[连接池]]配置优化'])
    expect(search('Redis 连接池')).toEqual([])
    index('embedded', '会话搜索测试')
    expect(search('连接池')).toEqual(['[[连接池]]'])
    expect(search('搜索')).toEqual(['会话[[搜索]]测试'])
    store.removeFile('/test/embedded.jsonl')
    await drainOrphanedMessages(db, () => false)
    expect(
      db.prepare('SELECT rowid FROM messages_han WHERE messages_han MATCH ?').all('"搜 索"')
    ).toEqual([])
  } finally {
    await close()
  }
})
