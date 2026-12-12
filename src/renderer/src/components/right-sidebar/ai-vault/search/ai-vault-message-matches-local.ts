import type { AgentSessionHistoryResult } from '../../../../../../shared/agent-session/agent-session-wire'
import type { NativeChatFindResult } from '../../../../../../shared/native-chat/find/native-chat-session-find'
import { isTextSearchQueryTooLarge } from '../../../../../../shared/text-search/text-match-ranges'
import { supportsStructuredAgentSessionItemDetail } from '@/runtime/native-chat/host-capabilities/structured-agent-session-host-support'
import { readStructuredAgentSessionItem } from '@/runtime/native-chat/journal/structured-agent-session-journal-reads'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { RuntimeRpcCallError } from '@/runtime/rpc/calls/runtime-rpc-result'
import {
  AiVaultMessagesChanged,
  readAiVaultMessagePage,
  type AiVaultMessagePage
} from './ai-vault-message-matches'

const LOCAL = { kind: 'local' } as const

export type AiVaultMessageAnswer =
  | { page: AiVaultMessagePage }
  | { reason: 'changed' | 'unsupported' | 'error' }

export async function localMessageMatches(
  sessionId: string,
  query: string,
  previous: AiVaultMessagePage | undefined,
  signal: AbortSignal
): Promise<AiVaultMessageAnswer> {
  try {
    signal.throwIfAborted()
    if (
      !sessionId ||
      !query.trim() ||
      query.includes('\u0000') ||
      isTextSearchQueryTooLarge(query) ||
      !(await supportsStructuredAgentSessionItemDetail(LOCAL))
    ) {
      return { reason: 'unsupported' }
    }
    const options = { signal, abortableLocal: true }
    const page = await readAiVaultMessagePage(
      {
        head: async () => {
          const result = await callStructuredAgentSession<AgentSessionHistoryResult>(
            LOCAL,
            'agentSession.history',
            { sessionId, direction: 'tail', limit: 1 },
            options
          )
          const { liveCursor, epoch } = result.page
          if (
            !result.ok ||
            result.page.sessionId !== sessionId ||
            !epoch ||
            liveCursor?.epoch !== epoch ||
            !Number.isSafeInteger(liveCursor.sequence) ||
            liveCursor.sequence < 0
          ) {
            throw new AiVaultMessagesChanged()
          }
          return liveCursor
        },
        find: (input) =>
          callStructuredAgentSession<NativeChatFindResult>(
            LOCAL,
            'agentSession.find',
            { sessionId, ...input },
            options
          ),
        item: (itemId) => readStructuredAgentSessionItem(LOCAL, sessionId, itemId)
      },
      query,
      previous,
      signal
    )
    return { page }
  } catch (error) {
    if (error instanceof AiVaultMessagesChanged) {
      return { reason: 'changed' }
    }
    if (error instanceof RuntimeRpcCallError && error.code === 'method_not_found') {
      return { reason: 'unsupported' }
    }
    return { reason: 'error' }
  }
}
