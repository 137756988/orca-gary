import type { AgentJournalCursor } from '../../../../../../shared/agent-session/journal/agent-session-journal-identity'
import type { AgentJournalRenderItem } from '../../../../../../shared/agent-session/journal/agent-session-journal-types'
import { isRootAgentJournalItem } from '../../../../../../shared/agent-session/journal/agent-session-journal-producer'
import { projectStructuredItemToNativeChat } from '../../../../../../shared/agent-session/view/structured-agent-session-projection'
import {
  nativeChatFindSource,
  nativeChatFindText
} from '../../../../../../shared/native-chat/find/native-chat-find-text'
import { NATIVE_CHAT_FIND_SEGMENT_BREAK } from '../../../../../../shared/native-chat/find/native-chat-find-match-count'
import type {
  NativeChatFindEntry,
  NativeChatFindHit,
  NativeChatFindInput,
  NativeChatFindResult
} from '../../../../../../shared/native-chat/find/native-chat-session-find'
import { findTextMatchRanges } from '../../../../../../shared/text-search/text-match-ranges'

export type AiVaultMessageTarget = NativeChatFindHit & { epoch: string; revision: number }
export type AiVaultMessageMatch = {
  target: AiVaultMessageTarget
  role: 'user' | 'assistant'
  observedAt: number
  text: string
  ranges: { start: number; end: number }[]
}

export type AiVaultMessagePage = {
  head: AgentJournalCursor
  rows: AiVaultMessageMatch[]
  next: number
  total: number
}

type Reader = {
  head: () => Promise<AgentJournalCursor>
  find: (params: NativeChatFindInput) => Promise<NativeChatFindResult>
  item: (id: string) => Promise<AgentJournalRenderItem | null>
}

const PAGE_SIZE = 6
const RANGE_WIDTH = 128

export class AiVaultMessagesChanged extends Error {}

function requireCurrent(valid: unknown): asserts valid {
  if (!valid) {
    throw new AiVaultMessagesChanged()
  }
}

function verifiedMessage(
  item: AgentJournalRenderItem | null,
  row: NativeChatFindEntry,
  epoch: string,
  query: string
): AiVaultMessageMatch {
  requireCurrent(
    item &&
      item.itemId === row.itemId &&
      item.sequence === row.sequence &&
      Number.isSafeInteger(item.revision) &&
      item.revision >= 0 &&
      !item.shortened &&
      isRootAgentJournalItem(item) &&
      item.body.kind === 'message' &&
      (item.body.role === 'user' || item.body.role === 'assistant') &&
      (item.body.state === undefined || item.body.state === 'completed')
  )
  const message = projectStructuredItemToNativeChat(item)
  const source = message && nativeChatFindSource(message)
  requireCurrent(source)
  // Search the same text runs as the journal before replacing hidden run boundaries for display.
  const text = nativeChatFindText(source)
  const ranges = findTextMatchRanges(text, query, { foldSearchVariants: true })
  requireCurrent(ranges.length === row.count)
  return {
    target: {
      itemId: row.itemId,
      sequence: row.sequence,
      index: row.startIndex,
      occurrence: 0,
      epoch,
      revision: item.revision
    },
    role: item.body.role,
    observedAt: item.observedAt,
    text: text.replaceAll(NATIVE_CHAT_FIND_SEGMENT_BREAK, '\n'),
    ranges
  }
}

export async function readAiVaultMessagePage(
  reader: Reader,
  query: string,
  previous: AiVaultMessagePage | undefined,
  signal: AbortSignal
): Promise<AiVaultMessagePage> {
  signal.throwIfAborted()
  const head = await reader.head()
  // Find and item replies carry no epoch. Bracket the whole page with reads of the live cursor.
  const unchanged = (other: AgentJournalCursor) =>
    other.epoch === head.epoch && other.sequence === head.sequence
  requireCurrent(!previous || unchanged(previous.head))
  const rows = previous?.rows.slice() ?? []
  const seen = new Set(rows.map((row) => row.target.itemId))
  const limit = rows.length + PAGE_SIZE
  let next = previous?.next ?? 0
  let total = previous?.total
  while (rows.length < limit && (total === undefined || next < total)) {
    signal.throwIfAborted()
    const input = { query, index: next, foldSearchVariants: true } as const
    const found = await reader.find(input)
    requireCurrent(
      found.complete &&
        Number.isSafeInteger(found.totalMatches) &&
        found.totalMatches >= next &&
        (total === undefined || total === found.totalMatches)
    )
    total = found.totalMatches
    const hit = found.match
    if (total === 0) {
      requireCurrent(!hit)
      break
    }
    requireCurrent(
      hit &&
        hit.index === next &&
        hit.occurrence === 0 &&
        Number.isSafeInteger(hit.sequence) &&
        hit.sequence > 0 &&
        hit.sequence <= head.sequence
    )
    signal.throwIfAborted()
    // A bounded range can cover several messages, including multiple items at one sequence.
    const range = {
      from: hit.sequence,
      to: Math.min(head.sequence, hit.sequence + RANGE_WIDTH - 1)
    }
    const page = await reader.find({ ...input, range })
    requireCurrent(
      page.complete &&
        page.totalMatches === total &&
        page.match?.itemId === hit.itemId &&
        page.match.sequence === hit.sequence &&
        page.match.index === next &&
        page.match.occurrence === 0
    )
    const start = next
    for (const entry of page.covered) {
      if (!entry.count || entry.startIndex < start) {
        continue
      }
      requireCurrent(
        entry.startIndex === next &&
          Number.isSafeInteger(entry.count) &&
          entry.count > 0 &&
          next + entry.count <= total &&
          entry.itemId &&
          !seen.has(entry.itemId) &&
          Number.isSafeInteger(entry.sequence) &&
          entry.sequence >= range.from &&
          entry.sequence <= range.to &&
          (next !== start || (entry.itemId === hit.itemId && entry.sequence === hit.sequence))
      )
      signal.throwIfAborted()
      const item = await reader.item(entry.itemId)
      signal.throwIfAborted()
      rows.push(verifiedMessage(item, entry, head.epoch, query))
      seen.add(entry.itemId)
      next += entry.count
      if (rows.length === limit) {
        break
      }
    }
    requireCurrent(next > start)
  }
  signal.throwIfAborted()
  requireCurrent(unchanged(await reader.head()))
  signal.throwIfAborted()
  return { head, rows, next, total: total ?? 0 }
}
