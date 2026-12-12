import { useEffect, useState, type JSX } from 'react'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../../shared/execution-host/execution-host'
import type { AiVaultSession } from '../../../../../../shared/ai-vault/contracts/ai-vault-types'
import type { AiVaultSearchHit } from '../../../../../../shared/ai-vault/search/ai-vault-search-types'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { conversationRoleLabel } from '../session-list/ai-vault-session-row-display'
import { highlightedSearchSnippet } from './AiVaultSearchEvidence'

type Excerpt = NonNullable<AiVaultSearchHit['evidence']> & { messageNumber: number }
type Page = { rows: Excerpt[]; cursor: string | null; truncated: boolean }
type Request = { previous?: Page }
type Source = Pick<AiVaultSession, 'agent' | 'sessionId' | 'filePath'>

async function readExcerpts(
  source: Source,
  query: string,
  previous?: Page
): Promise<Page | 'changed' | 'error'> {
  const reply = await window.api.aiVault.searchSessions(
    {
      query,
      titles: false,
      filters: { agents: [source.agent], messagesFor: source },
      limit: 6,
      cursor: previous?.cursor ?? undefined
    },
    LOCAL_EXECUTION_HOST_ID
  )
  if (reply.kind !== 'results') {
    return reply.kind === 'stale-cursor' ? 'changed' : 'error'
  }
  const rows = previous?.rows.slice() ?? []
  for (const hit of reply.hits) {
    const evidence = hit.evidence
    if (
      hit.structuredSession ||
      hit.agent !== source.agent ||
      hit.sessionId !== source.sessionId ||
      hit.source.presence !== 'present' ||
      hit.source.filePath !== source.filePath ||
      (hit.executionHostId !== undefined && hit.executionHostId !== LOCAL_EXECUTION_HOST_ID) ||
      !evidence?.messageNumber ||
      evidence.messageNumber <= (rows.at(-1)?.messageNumber ?? 0) ||
      (evidence.role !== 'user' && evidence.role !== 'assistant')
    ) {
      return 'changed'
    }
    rows.push({ ...evidence, messageNumber: evidence.messageNumber })
  }
  if (!reply.hits.length && (previous || reply.page.hasMore)) {
    return 'changed'
  }
  return {
    rows,
    cursor: reply.page.cursor,
    truncated: reply.truncated.candidates || reply.truncated.query
  }
}

export function AiVaultIndexedExcerpts({
  session: { agent, sessionId, filePath },
  query
}: {
  session: Source
  query: string
}): JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const [request, setRequest] = useState<Request>({})
  const [answer, setAnswer] = useState<{
    request: Request
    result: Awaited<ReturnType<typeof readExcerpts>>
  }>()
  useEffect(() => {
    let cancelled = false
    void readExcerpts({ agent, sessionId, filePath }, query, request.previous)
      .catch(() => 'error' as const)
      .then((result) => {
        if (!cancelled) {
          setAnswer({ request, result })
        }
      })
    return () => {
      cancelled = true
    }
  }, [agent, sessionId, filePath, query, request])

  const result = request === answer?.request ? answer.result : undefined
  const page = result ?? request.previous
  return (
    <section aria-busy={!result} className="min-w-0 px-2 py-1 text-xs text-muted-foreground">
      <h4 className="py-1 font-medium">
        {t('sessionSearch.messages.indexedTitle', 'Matching excerpts')}
      </h4>
      {typeof page === 'string' ? (
        <div role="status">
          {page === 'changed'
            ? t('sessionSearch.messages.changed', 'This chat changed. Refresh the matches.')
            : t('sessionSearch.messages.error', 'Could not load matching messages.')}
          <Button type="button" size="xs" variant="ghost-inset" onClick={() => setRequest({})}>
            {t('sessionSearch.messages.retry', 'Retry')}
          </Button>
        </div>
      ) : page ? (
        <>
          <ol className="divide-y divide-border">
            {page.rows.map(({ messageNumber, role, snippet, timestamp }) => (
              <li key={messageNumber} className="min-w-0 space-y-1 py-1.5">
                <div className="flex flex-wrap items-baseline gap-x-2 text-2xs">
                  <span className="font-medium text-foreground">
                    {conversationRoleLabel(role, t)}
                  </span>
                  <span>
                    {t('sessionSearch.messages.indexed', 'Indexed message {{number}}', {
                      number: messageNumber
                    })}
                  </span>
                  {timestamp && Number.isFinite(Date.parse(timestamp)) && (
                    <time dateTime={timestamp}>
                      {new Date(timestamp).toLocaleString(locale, {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit'
                      })}
                    </time>
                  )}
                </div>
                <p
                  dir="auto"
                  className="select-text leading-4 whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]"
                >
                  {highlightedSearchSnippet(snippet)}
                </p>
              </li>
            ))}
          </ol>
          {!page.rows.length && !page.truncated && (
            <p role="status">
              {t('sessionSearch.messages.empty', 'No matching messages in this chat.')}
            </p>
          )}
          {page.cursor ? (
            <Button
              type="button"
              size="xs"
              variant="ghost-inset"
              disabled={!result}
              onClick={() => setRequest({ previous: page })}
            >
              {t('sessionSearch.messages.more', 'Show more messages')}
            </Button>
          ) : (
            page.truncated && (
              <p>
                {t(
                  'sessionSearch.messages.moreExcerpts',
                  'More matches may be available. Narrow your search.'
                )}
              </p>
            )
          )}
        </>
      ) : (
        <p role="status">{t('sessionSearch.messages.loading', 'Searching messages…')}</p>
      )}
    </section>
  )
}
