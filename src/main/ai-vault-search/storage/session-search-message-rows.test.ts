import { expect, it } from 'vitest'
import {
  openSessionSearchIndexFile,
  syntheticCandidate,
  syntheticSession
} from './session-search-index-test-fixture'
import { SessionSearchIndexWriter } from './session-search-index-writer'

it('keeps one indexed message number across spilled slices and named append batches', async () => {
  const index = await openSessionSearchIndexFile('ss-message-number')
  const pending: (() => Promise<boolean>)[] = []
  const writer = new SessionSearchIndexWriter(index.db, 64, undefined, undefined, (_, run) => {
    pending.push(run)
  })
  try {
    const candidate = syntheticCandidate()
    const session = syntheticSession()
    const write = writer.beginWrite(candidate, 'replace', 0)!
    write.add({ role: 'user', text: 'first', timestamp: null })
    write.add({ role: 'tool', text: 'not indexed', timestamp: null })
    write.add({ role: 'assistant', text: 'x'.repeat(16_001), timestamp: null })
    expect(write.commit({ session, byteOffset: 100, incomplete: false })).toBe(true)
    expect(await pending.shift()!()).toBe(true)
    const append = writer.beginWrite(candidate, 'append', 100, () => session)!
    append.add({ role: 'user', text: 'y'.repeat(8_001), timestamp: null })
    append.add({ role: 'assistant', text: 'last', timestamp: null })
    expect(append.commit({ session, byteOffset: 200, incomplete: false })).toBe(true)
    const rows = index.db.prepare('SELECT message_number FROM messages ORDER BY id').all()
    expect(rows.map((row) => row.message_number)).toEqual([1, 2, 2, 2, 3, 3, 4])
  } finally {
    writer.close()
    await index.close()
  }
})
