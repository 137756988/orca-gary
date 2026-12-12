import { expect, it, vi } from 'vitest'
import { SessionSearchStore } from './session-search-store'
import {
  compactSessionSearchIndex,
  sessionSearchIndexCompactionDue
} from './session-search-index-compaction'
import { deleteSearchMessages, insertSearchMessage } from './session-search-message-rows'
import { openSessionSearchDatabase } from './session-search-schema'
import {
  ROWS,
  churnedStore,
  ftsBytes,
  insertRow,
  orphaningReplace,
  uncountedReplace
} from './session-search-index-compaction.test-fixture'

it('compacts an index whose replaced rows left their postings behind', async () => {
  const churned = await churnedStore('ss-index-compaction', orphaningReplace)
  const { index, compact } = churned
  let store = churned.store
  try {
    expect(ftsBytes(store.connection)).toBeGreaterThan(compact * 2)

    // The next open drains the orphaned rows, finds those deletes due and compacts.
    store.close()
    store = new SessionSearchStore(index.path)
    await vi.waitFor(
      () => {
        expect(store.connection.prepare('SELECT COUNT(*) AS n FROM messages').get()!.n).toBe(ROWS)
        expect(ftsBytes(store.connection)).toBeLessThan(compact * 1.5)
      },
      { timeout: 20_000 }
    )
    expect(
      store.connection
        .prepare("SELECT COUNT(*) AS n FROM messages_fts WHERE messages_fts MATCH 'term7'")
        .get()!.n
    ).toBeGreaterThan(0)
  } finally {
    store.close()
    await index.close()
  }
})

it('resumes a Han merge after interruption and retains the live postings', async () => {
  const db = openSessionSearchDatabase(':memory:')
  try {
    db.exec(`INSERT INTO sessions(id, agent, session_id, file_path, title, resume_command)
      VALUES (1, 'claude', 'old', 'old', '', ''), (2, 'claude', 'live', 'live', '', '')`)
    const text = Array.from({ length: 550 }, (_, i) =>
      String.fromCodePoint(0x4e00 + i).repeat(10)
    ).join(' ')
    for (let batch = 0; batch < 12; batch++) {
      db.exec('BEGIN')
      for (let row = 0; row < 12; row++) {
        insertSearchMessage(db, row % 3 === 0 ? 2 : 1, { role: 'user', text, timestamp: null })
      }
      db.exec('COMMIT')
    }
    db.exec('BEGIN')
    db.exec('DELETE FROM sessions WHERE id = 1')
    deleteSearchMessages(db, 1)
    db.exec('COMMIT')
    const hanBytes = () =>
      Number(db.prepare('SELECT SUM(LENGTH(block)) AS n FROM messages_han_data').get()!.n)
    let stopped = false
    await compactSessionSearchIndex(
      db,
      () => stopped,
      async () => {
        stopped = true
      }
    )
    expect(sessionSearchIndexCompactionDue(db)).toBe(true)
    const paused = hanBytes()
    await compactSessionSearchIndex(
      db,
      () => false,
      async () => undefined
    )
    expect(sessionSearchIndexCompactionDue(db)).toBe(false)
    expect(hanBytes()).toBeLessThan(paused)
    expect(
      db.prepare("SELECT COUNT(*) AS n FROM messages_han WHERE messages_han MATCH '一'").get()!.n
    ).toBe(48)
  } finally {
    db.close()
  }
})

it('finishes compacting while indexing commits between its steps', async () => {
  const { index, store, compact } = await churnedStore('ss-index-compaction-busy', uncountedReplace)
  try {
    const db = store.connection
    let steps = 0
    await compactSessionSearchIndex(
      db,
      () => false,
      async () => {
        steps++
        insertRow(db, 1, ROWS + steps, 0)
      }
    )
    expect(ftsBytes(db)).toBeLessThan(compact * 1.5)
  } finally {
    store.close()
    await index.close()
  }
})
