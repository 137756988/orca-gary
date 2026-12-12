import type SyncDatabase from '../../sqlite/sync-database'
import type { TranscriptMessage } from '../../ai-vault/transcripts/session-transcript-consumers'
import { hanIndexText } from './session-search-cjk'
import { identifierShadowText } from './session-search-identifier-split'
import type { SessionSearchMessageRow } from './session-search-message-chunks'

type InsertMessageStatements = {
  insertHan: ReturnType<SyncDatabase['prepare']>
  insertMessage: ReturnType<SyncDatabase['prepare']>
  insertFts: ReturnType<SyncDatabase['prepare']>
}

type DeleteMessageStatements = {
  selectMessageIds: ReturnType<SyncDatabase['prepare']>
  deleteFts: ReturnType<SyncDatabase['prepare']>
  deleteMessage: ReturnType<SyncDatabase['prepare']>
}

// Reuse compiled sqlite3_stmt handles per database to avoid native statement churn across thousands of indexed messages.
const insertStatementsByDb = new WeakMap<SyncDatabase, InsertMessageStatements>()
const deleteStatementsByDb = new WeakMap<SyncDatabase, DeleteMessageStatements>()

/** One reverse seek in messages_session per transaction. Never infer a number from chunk counts. */
export function insertSearchMessageRows(
  db: SyncDatabase,
  sessionId: number,
  rows: Iterable<SessionSearchMessageRow>
): number {
  const previous = db
    .prepare(
      'SELECT message_number FROM messages WHERE session_row_id = ? ORDER BY id DESC LIMIT 1'
    )
    .get(sessionId)
  // Only a genuinely empty session starts at zero. An unnumbered prefix stays unknown.
  const last = previous === undefined ? 0 : previous.message_number
  let messageNumber = typeof last === 'number' && Number.isSafeInteger(last) ? last : null
  let inserted = 0
  for (const row of rows) {
    if (row.role !== 'user' && row.role !== 'assistant') {
      continue
    }
    if (messageNumber !== null && row.startsMessage) {
      messageNumber++
    } else if (messageNumber === 0) {
      // A continuation without its first chunk cannot establish an ordinal.
      messageNumber = null
    }
    insertSearchMessage(db, sessionId, row, messageNumber)
    inserted++
  }
  return inserted
}

/** Insert metadata and FTS content together in the caller’s transaction. */
export function insertSearchMessage(
  db: SyncDatabase,
  sessionId: number,
  message: TranscriptMessage,
  messageNumber: number | null = null
): void {
  let stmts = insertStatementsByDb.get(db)
  if (!stmts) {
    stmts = {
      insertHan: db.prepare(
        'INSERT INTO messages_han(rowid,user_text,assistant_text) VALUES (?,?,?)'
      ),
      insertMessage: db.prepare(
        'INSERT INTO messages(session_row_id, role, ts, text_truncated, message_number) VALUES (?, ?, ?, ?, ?)'
      ),
      insertFts: db.prepare(
        'INSERT INTO messages_fts(rowid,user_text,assistant_text,tool_text,identifiers) VALUES (?,?,?,?,?)'
      )
    }
    insertStatementsByDb.set(db, stmts)
  }
  const text = message.text
  const id = stmts.insertMessage.run(
    sessionId,
    message.role,
    message.timestamp,
    message.textTruncated ? 1 : 0,
    messageNumber
  ).lastInsertRowid
  const user = message.role === 'user' ? text : ''
  const assistant = message.role === 'assistant' ? text : ''
  const tool = message.role === 'tool' ? text : ''
  stmts.insertFts.run(id, user, assistant, tool, identifierShadowText(text))
  const han = hanIndexText(user || assistant)
  if (han) {
    stmts.insertHan.run(id, user ? han : '', assistant ? han : '')
  }
}

/** Delete matching metadata and FTS rows in the caller’s transaction; limit retention work per step. */
export function deleteSearchMessages(db: SyncDatabase, sessionId: number, limit = -1): number {
  let stmts = deleteStatementsByDb.get(db)
  if (!stmts) {
    stmts = {
      selectMessageIds: db.prepare('SELECT id FROM messages WHERE session_row_id = ? LIMIT ?'),
      deleteFts: db.prepare('DELETE FROM messages_fts WHERE rowid = ?'),
      deleteMessage: db.prepare('DELETE FROM messages WHERE id = ?')
    }
    deleteStatementsByDb.set(db, stmts)
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: SELECT id FROM messages returns rows with numeric id.
  const ids = stmts.selectMessageIds.all(sessionId, limit) as { id: number }[]
  for (const { id } of ids) {
    stmts.deleteFts.run(id)
    stmts.deleteMessage.run(id)
  }
  return ids.length
}
