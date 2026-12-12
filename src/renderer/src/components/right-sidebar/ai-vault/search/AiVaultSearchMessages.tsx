import { useState, type JSX } from 'react'
import { isBotGroupMemberSession } from '../../../../../../shared/bots/bot-group'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../../shared/execution-host/execution-host'
import type { AiVaultSession } from '../../../../../../shared/ai-vault/contracts/ai-vault-types'
import type { AiVaultSearchHit } from '../../../../../../shared/ai-vault/search/ai-vault-search-types'
import { splitAiVaultSearchQuery } from '../../../../../../shared/ai-vault/search/ai-vault-search-query-operators'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { Button } from '@/components/ui/button'
import { activateAiVaultStructuredSession } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import {
  failedChatFindTarget,
  openChatFindTarget
} from '@/lib/agent-session/open/native-chat-find-target'
import { AiVaultMessageMatches } from './AiVaultMessageMatches'
import { AiVaultIndexedExcerpts } from './AiVaultIndexedExcerpts'

export function hasLocalMessageEvidence(session: AiVaultSession, hit: AiVaultSearchHit): boolean {
  if (
    isWebClientLocation() ||
    session.executionHostId !== LOCAL_EXECUTION_HOST_ID ||
    (hit.executionHostId !== undefined && hit.executionHostId !== LOCAL_EXECUTION_HOST_ID) ||
    hit.agent !== session.agent ||
    hit.sessionId !== session.sessionId ||
    hit.source.presence !== 'present' ||
    (hit.evidence?.role !== 'user' && hit.evidence?.role !== 'assistant')
  ) {
    return false
  }
  const owner = hit.structuredSession
  if (owner) {
    return (
      owner.sessionId === session.structuredSession?.sessionId &&
      owner.workspaceId === session.structuredSession.workspaceId &&
      !isBotGroupMemberSession(owner.sessionId)
    )
  }
  return (
    !session.structuredSession && !!hit.source.filePath && hit.source.filePath === session.filePath
  )
}

export function AiVaultSearchMessages({
  session,
  hit,
  query
}: {
  session: AiVaultSession
  hit: AiVaultSearchHit
  query: string
}): JSX.Element | null {
  const t = useTranslate()
  const enabled = useAppStore((state) => state.settings?.aiVaultSearch?.enabled === true)
  const [choice, setChoice] = useState<string>()
  const terms = [...new Set(splitAiVaultSearchQuery(query).terms.filter(Boolean))]
  const snippet = hit.evidence?.snippet.toLowerCase()
  // An OR result may only match a later word. Start with the term the index highlighted.
  const term =
    choice ?? terms.find((word) => snippet?.includes(`[[${word.toLowerCase()}]]`)) ?? terms[0]
  if (!enabled || !term || !hasLocalMessageEvidence(session, hit)) {
    return null
  }
  const sessionId = hit.structuredSession?.sessionId
  return (
    <div
      className="mt-2 min-w-0 cursor-auto border-t border-border pt-1"
      onClick={(event) => event.stopPropagation()}
    >
      {sessionId ? (
        <>
          {terms.length > 1 && (
            <div
              role="group"
              aria-label={t('sessionSearch.messages.chooseTerm', 'Find in this chat')}
              className="flex flex-wrap items-center gap-1"
            >
              {terms.map((word) => (
                <Button
                  type="button"
                  key={word}
                  size="xs"
                  variant={word === term ? 'secondary' : 'ghost-inset'}
                  aria-pressed={word === term}
                  onClick={() => setChoice(word)}
                  className="max-w-full"
                >
                  <span className="truncate">{word}</span>
                </Button>
              ))}
            </div>
          )}
          <AiVaultMessageMatches
            sessionId={sessionId}
            query={term}
            onReveal={(match) => {
              const reveal = (): Promise<void> =>
                openChatFindTarget({ ...match, sessionId, query: term }, () =>
                  activateAiVaultStructuredSession(session, { retry: reveal })
                ).catch(failedChatFindTarget)
              void reveal()
            }}
          />
        </>
      ) : (
        <AiVaultIndexedExcerpts query={query} session={session} />
      )}
    </div>
  )
}
