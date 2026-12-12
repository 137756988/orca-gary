import type SyncDatabase from '../../sqlite/sync-database'
import { buildContextualLocaleLowercaseIndex } from '../../../shared/locale-lowercase-index'
import { findTextMatchRanges } from '../../../shared/text-search/text-match-ranges'
import {
  sliceAtCodeUnitLimit,
  sliceTailAtCodeUnitLimit
} from '../../../shared/text/surrogate-safe-text-slice'
import {
  SESSION_SEARCH_SNIPPET_MARK_OPEN,
  SESSION_SEARCH_SNIPPET_MARK_CLOSE
} from './session-search-engine-types'

// Han postings admit candidates; verify every original term, including mixed identifiers, in one live message.
export function readHanMatch(
  db: SyncDatabase,
  rowid: number,
  terms: readonly string[]
): string | null {
  const text = db
    .prepare(
      `SELECT CASE WHEN m.role = 'user' THEN f.user_text ELSE f.assistant_text END AS body
     FROM messages_fts f JOIN messages m ON m.id = f.rowid JOIN sessions s ON s.id = m.session_row_id
     WHERE f.rowid = ? AND m.role IN ('user','assistant')`
    )
    .get(rowid)?.body
  if (typeof text !== 'string') {
    return null
  }
  const folded = text.toLocaleLowerCase()
  return terms.every((term) => folded.includes(term)) ? text : null
}

// Positional postings have no stored text. Highlight only verified spans in the original message.
export function hanSnippet(
  db: SyncDatabase,
  rowid: number,
  terms: readonly string[],
  anchor: string,
  limit: number
): { text: string; truncated: boolean } {
  const needles = terms.map((term) => term.toLocaleLowerCase()).filter(Boolean)
  const text = readHanMatch(db, rowid, needles)
  if (!text) {
    return { text: '', truncated: false }
  }
  const folded = buildContextualLocaleLowercaseIndex(text)
  const offset = folded.text.indexOf(anchor.toLocaleLowerCase())
  const at = folded.originalStartByNormalizedOffset?.[offset] ?? offset
  const prefix = sliceTailAtCodeUnitLimit(text.slice(0, at), Math.min(80, limit - anchor.length))
  const start = at - prefix.length
  const excerpt = sliceAtCodeUnitLimit(text.slice(start), limit)
  const ranges = needles
    .flatMap((term) => findTextMatchRanges(excerpt, term))
    .sort((a, b) => a.start - b.start || b.end - a.end)
  let out = start ? '…' : ''
  let end = 0
  for (const range of ranges) {
    if (range.start >= end) {
      out +=
        excerpt.slice(end, range.start) +
        SESSION_SEARCH_SNIPPET_MARK_OPEN +
        excerpt.slice(range.start, range.end) +
        SESSION_SEARCH_SNIPPET_MARK_CLOSE
      end = range.end
    }
  }
  return {
    text: out + excerpt.slice(end) + (start + excerpt.length < text.length ? '…' : ''),
    truncated: excerpt.length < text.length
  }
}
