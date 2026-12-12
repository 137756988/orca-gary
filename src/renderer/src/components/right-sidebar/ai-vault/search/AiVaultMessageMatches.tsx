import { useEffect, useState, type JSX } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import {
  sliceAtCodeUnitLimit,
  sliceFromCodeUnitStart
} from '../../../../../../shared/text/surrogate-safe-text-slice'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { conversationRoleLabel } from '../session-list/ai-vault-session-row-display'
import type {
  AiVaultMessageMatch,
  AiVaultMessagePage,
  AiVaultMessageTarget
} from './ai-vault-message-matches'
import type { AiVaultMessageAnswer } from './ai-vault-message-matches-local'

const loadLocalSearch = () => import('./ai-vault-message-matches-local')

type Props = {
  sessionId: string
  query: string
  onReveal?: (target: AiVaultMessageTarget) => void
}

function MessageMatch({
  row,
  onReveal
}: {
  row: AiVaultMessageMatch
  onReveal: Props['onReveal']
}): JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const [expanded, setExpanded] = useState(false)
  const [occurrence, setOccurrence] = useState(0)
  const { text, ranges, target, observedAt } = row
  const match = ranges[occurrence]
  const date = new Date(observedAt)
  const from = Math.max(0, match.start - (expanded ? 360 : 28))
  const to = Math.min(text.length, match.end + (expanded ? 360 : 72))
  const Chevron = expanded ? ChevronDown : ChevronRight
  const details = (
    <>
      <span className="text-foreground">{conversationRoleLabel(row.role, t)}</span>
      {Number.isFinite(date.valueOf()) && (
        <time dateTime={date.toISOString()} className="truncate text-2xs font-normal">
          {date.toLocaleString(locale, {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit'
          })}
        </time>
      )}
      {ranges.length > 1 && (
        <span className="ml-auto font-normal tabular-nums">
          {t('sessionSearch.messages.occurrences', '{{count}} matches', { count: ranges.length })}
        </span>
      )}
    </>
  )

  return (
    <li className="min-w-0 space-y-1 py-1.5">
      {expanded || from > 0 || to < text.length ? (
        <Button
          type="button"
          variant="ghost-muted-inset"
          size="xs"
          className="w-full justify-start"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <Chevron aria-hidden="true" />
          {details}
        </Button>
      ) : (
        <div className="flex h-6 items-center gap-1 px-2">{details}</div>
      )}
      <p
        dir="auto"
        className={cn(
          'select-text px-2 text-xs leading-4 text-foreground [overflow-wrap:anywhere]',
          expanded ? 'whitespace-pre-wrap' : 'whitespace-normal'
        )}
      >
        {from > 0 && '…'}
        {sliceFromCodeUnitStart(text.slice(0, match.start), from)}
        <mark className="rounded-sm bg-sidebar-accent px-0.5 font-medium text-sidebar-accent-foreground">
          {text.slice(match.start, match.end)}
        </mark>
        {sliceAtCodeUnitLimit(text.slice(match.end), to - match.end)}
        {to < text.length && '…'}
      </p>
      {(onReveal || ranges.length > 1) && (
        <div className="flex flex-wrap items-center gap-1">
          {ranges.length > 1 && (
            <>
              <Button
                type="button"
                size="xs"
                variant="ghost-muted-inset"
                onClick={() => setOccurrence((occurrence + ranges.length - 1) % ranges.length)}
              >
                {t('sessionSearch.messages.previous', 'Previous match')}
              </Button>
              <span className="text-2xs text-muted-foreground tabular-nums" aria-live="polite">
                {occurrence + 1} / {ranges.length}
              </span>
              <Button
                type="button"
                size="xs"
                variant="ghost-muted-inset"
                onClick={() => setOccurrence((occurrence + 1) % ranges.length)}
              >
                {t('sessionSearch.messages.next', 'Next match')}
              </Button>
            </>
          )}
          {onReveal && (
            <Button
              type="button"
              size="xs"
              variant="ghost-inset"
              className="ml-auto"
              onClick={() => onReveal({ ...target, occurrence, index: target.index + occurrence })}
            >
              {t('sessionSearch.messages.open', 'Open in chat')}
            </Button>
          )}
        </div>
      )}
    </li>
  )
}

type PageRequest = { previous?: AiVaultMessagePage }

function MessageList({ sessionId, query, onReveal }: Props): JSX.Element {
  const t = useTranslate()
  const [request, setRequest] = useState<PageRequest>({})
  const [answer, setAnswer] = useState<{ request: PageRequest; result: AiVaultMessageAnswer }>()
  const [slow, setSlow] = useState<PageRequest>()
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => setSlow(request), 200)
    void loadLocalSearch()
      .then(({ localMessageMatches }) =>
        localMessageMatches(sessionId, query, request.previous, controller.signal)
      )
      .catch(() => ({ reason: 'error' }) as const)
      .then((result) => {
        clearTimeout(timer)
        if (!controller.signal.aborted) {
          setAnswer({ request, result })
        }
      })
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [sessionId, query, request])

  const result = answer?.request === request ? answer.result : null
  const page = result ? ('page' in result ? result.page : undefined) : request.previous
  const error = result && 'reason' in result ? result.reason : null
  const rows = page?.rows ?? []
  return (
    <section className="min-w-0 py-1 text-xs text-muted-foreground" aria-busy={!result}>
      <h4 className="px-2 py-1 font-medium">
        {t('sessionSearch.messages.title', 'Matching messages')}
        {rows.length > 0 && (
          <span className="ml-1 tabular-nums">
            {rows.length}
            {page && page.next < page.total ? '+' : ''}
          </span>
        )}
      </h4>
      {rows.length > 0 && (
        <ol className="divide-y divide-border">
          {rows.map((row) => (
            <MessageMatch key={row.target.itemId} row={row} onReveal={onReveal} />
          ))}
        </ol>
      )}
      {!result && slow === request && (
        <div role="status" className="flex items-center gap-1.5 px-2 py-1">
          <LoadingSpinner className="size-3" />
          {t('sessionSearch.messages.loading', 'Searching messages…')}
        </div>
      )}
      {page && rows.length === 0 && (
        <p role="status" className="px-2 py-1">
          {t('sessionSearch.messages.empty', 'No matching messages in this chat.')}
        </p>
      )}
      {page && page.next < page.total && (
        <Button
          type="button"
          variant="ghost-inset"
          size="xs"
          disabled={!result}
          onClick={() => setRequest({ previous: page })}
        >
          {t('sessionSearch.messages.more', 'Show more messages')}
        </Button>
      )}
      {error && (
        <div role="status" className="flex flex-wrap items-center gap-1 px-2 py-1">
          {error === 'changed' &&
            t('sessionSearch.messages.changed', 'This chat changed. Refresh the matches.')}
          {error === 'unsupported' &&
            t('sessionSearch.messages.unsupported', 'Message search is unavailable for this chat.')}
          {error === 'error' &&
            t('sessionSearch.messages.error', 'Could not load matching messages.')}
          <Button type="button" size="xs" variant="ghost-inset" onClick={() => setRequest({})}>
            {t('sessionSearch.messages.retry', 'Retry')}
          </Button>
        </div>
      )}
    </section>
  )
}

export function AiVaultMessageMatches(props: Props): JSX.Element {
  return <MessageList key={JSON.stringify([props.sessionId, props.query])} {...props} />
}
