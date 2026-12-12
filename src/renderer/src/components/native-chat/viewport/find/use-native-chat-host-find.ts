import { useNativeChatFindLanding } from './use-native-chat-find-landing'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import type { NativeChatFindResult } from '../../../../../../shared/native-chat/find/native-chat-session-find'
import { isTextSearchQueryTooLarge } from '../../../../../../shared/text-search/text-match-ranges'
import {
  getWindowParkVisible,
  subscribeWindowParkVisibility
} from '@/lib/window-activity/window-park-visibility'
import { RuntimeRpcCallError } from '@/runtime/rpc/calls/runtime-rpc-result'
import type { NativeChatFind } from './use-native-chat-find'
import {
  useNativeChatFindMatches,
  type NativeChatFindMatches
} from './use-native-chat-find-matches'
import {
  mergeNativeChatFindMatches,
  nativeChatFindDrawnRange,
  nativeChatFindHostIndexAt,
  nativeChatFindPlaceOf,
  nativeChatFindSettledKey,
  type NativeChatHostFind
} from './native-chat-host-find'

/** Typing settles before the host is asked; a settled message or a scroll waits a little longer. */
const QUERY_DELAY_MS = 100
const REFRESH_DELAY_MS = 300
const TRANSCRIPT_COLUMN_SELECTOR = '[data-native-chat-transcript-column]'

/** Only a host without the method falls back for good; any other failure tries again later. */
const isUnsupported = (error: unknown): boolean =>
  error instanceof RuntimeRpcCallError && error.code === 'method_not_found'

type DrawnRange = { from: number; to: number }
type SearchRequest = { search: NativeChatHostFind['search'] | undefined; query: string }
type SearchAnswer = {
  request: SearchRequest
  result: (NativeChatFindResult & { range: DrawnRange | undefined }) | null
}

/** Whole-chat Find: the host counts settled stored messages, the drawn transcript adds live, tool
 *  and reasoning text, and a hit outside the drawn rows is brought in before it is selected. */
export function useNativeChatHostFind({
  host,
  revealRow,
  ...drawnArgs
}: Parameters<typeof useNativeChatFindMatches>[0] & {
  host: NativeChatHostFind | null
} & Pick<NativeChatFind, 'revealRow'>): Pick<
  NativeChatFindMatches,
  'matchCount' | 'activeIndex' | 'step'
> & {
  incomplete: boolean
} {
  const { query, isVisible, rootRef, restoredQuery } = drawnArgs
  // A hidden window asks the host nothing, as a hidden pane doesn't.
  const windowShown = useSyncExternalStore(subscribeWindowParkVisibility, getWindowParkVisible)
  const search = host?.search
  const request = useMemo(() => ({ search, query }), [search, query])
  const [unsupportedSearch, setUnsupportedSearch] = useState<{ search: SearchRequest['search'] }>()
  const active =
    !!search &&
    unsupportedSearch?.search !== search &&
    isVisible &&
    windowShown &&
    query.length > 0 &&
    !isTextSearchQueryTooLarge(query)
  const [answer, setAnswer] = useState<SearchAnswer | null>(null)
  const [hostActive, setHostActive] = useState<{ answer: SearchAnswer; hostIndex: number } | null>(
    null
  )
  const [range, setRange] = useState<DrawnRange | undefined>()
  const stepRef = useRef<AbortController | null>(null)
  // A bar restored with its chat has searched already: it keeps the reader's place.
  const searchedQueryRef = useRef<string | null>(restoredQuery ?? null)
  const items = host?.items
  const itemOf = useMemo(() => new Map((items ?? []).map((item) => [item.itemId, item])), [items])
  const [drawnMatches, setDrawnMatches] = useState<{
    matches: readonly Range[]
    itemOf: typeof itemOf
  }>()
  const liveItems = host?.liveItems
  const settled = useMemo(() => (liveItems ? nativeChatFindSettledKey(liveItems) : ''), [liveItems])

  const onSearched = (matches: readonly Range[], allMatches: readonly Range[]): void => {
    if (!host) {
      return
    }
    const column = rootRef.current?.querySelector(TRANSCRIPT_COLUMN_SELECTOR)
    const next = column ? nativeChatFindDrawnRange(column, itemOf) : undefined
    setRange((current) =>
      current?.from === next?.from && current?.to === next?.to ? current : next
    )
    setDrawnMatches({ matches, itemOf })
    observeMatches(matches, allMatches)
  }
  const drawn = useNativeChatFindMatches({
    ...drawnArgs,
    foldSearchVariants: host?.foldSearchVariants,
    onSearched
  })
  const current = active && answer?.request === request ? answer : null
  const result = current?.result
  const incomplete = current !== null && result === null
  const merge = useMemo(
    // During a window swap, the previous frame's ranges still belong to its stored rows.
    () =>
      result
        ? mergeNativeChatFindMatches(
            drawnMatches?.matches ?? [],
            result,
            result.range,
            (id) => itemOf.get(id) ?? drawnMatches?.itemOf.get(id)
          )
        : null,
    [drawnMatches, result, itemOf]
  )
  const target = host?.target
  const { landRef, dropLanding, observeMatches, hasDrawnMatch } = useNativeChatFindLanding({
    host,
    query,
    active,
    rootRef,
    revealRow,
    itemOf,
    onResolved: (index, hostIndex) => {
      // After a window swap the drawn row has no position until the next count arrives.
      setHostActive(
        index !== null && current && result && hostIndex >= 0 && hostIndex < result.totalMatches
          ? { answer: current, hostIndex }
          : null
      )
      if (index !== null) {
        drawn.select(index)
      }
    },
    onTarget: () => {
      stepRef.current?.abort()
      setHostActive(null)
      searchedQueryRef.current = query
    }
  })

  const fail = useCallback(
    (error: unknown, signal: AbortSignal) => {
      if (signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
        return
      }
      if (isUnsupported(error)) {
        setUnsupportedSearch({ search })
      } else {
        setAnswer({ request, result: null })
      }
      setHostActive(null)
    },
    [request, search]
  )
  useLayoutEffect(() => {
    // A new query, or Find stopping, drops a step or landing still on its way.
    return () => {
      stepRef.current?.abort()
      dropLanding()
    }
  }, [active, request, dropLanding])
  useEffect(() => {
    if (!active || !search) {
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    const fresh = searchedQueryRef.current === query || target?.query === query
    const timer = setTimeout(
      () => {
        void (async () => {
          // A far first hit lands before the whole chat is counted; one on screen needs no host.
          if (!fresh && !hasDrawnMatch()) {
            const first = await search({ query, anchor: range?.from, firstOnly: true }, signal)
            signal.throwIfAborted()
            if (first.match && !hasDrawnMatch()) {
              landRef.current(first.match, query)
            }
          }
          const full = await search({ query, range, anchor: range?.from }, signal)
          signal.throwIfAborted()
          searchedQueryRef.current = query
          setAnswer({ request, result: full.complete ? { ...full, range } : null })
        })().catch((error: unknown) => fail(error, signal))
      },
      fresh ? REFRESH_DELAY_MS : QUERY_DELAY_MS
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [active, fail, search, request, query, range, settled, target, landRef, hasDrawnMatch])

  const pendingPlace =
    merge && hostActive?.answer === current
      ? nativeChatFindPlaceOf(merge, hostActive.hostIndex)
      : -1
  const drawnPlace =
    merge && drawn.activeIndex >= 0 ? (merge.positions[drawn.activeIndex] ?? -1) : -1
  const activePlace = pendingPlace >= 0 ? pendingPlace : drawnPlace

  const step = useCallback(
    (direction: 1 | -1) => {
      if (!merge || !search || !current) {
        if (drawn.matchCount > 0) {
          stepRef.current?.abort()
          dropLanding()
        }
        drawn.step(direction)
        return
      }
      const { total, positions } = merge
      if (total === 0) {
        return
      }
      const next =
        activePlace < 0
          ? direction > 0
            ? 0
            : total - 1
          : (activePlace + direction + total) % total
      const index = positions.indexOf(next)
      stepRef.current?.abort()
      dropLanding()
      if (index !== -1) {
        setHostActive(null)
        drawn.select(index)
        return
      }
      const hostIndex = nativeChatFindHostIndexAt(merge, next)
      setHostActive({ answer: current, hostIndex })
      const controller = new AbortController()
      stepRef.current = controller
      const incompleteStep = (): void => {
        // Only the answer that supplied this index can be invalidated by it.
        setAnswer((latest) => (latest === current ? { request, result: null } : latest))
        setHostActive(null)
      }
      void search({ query, range, index: hostIndex }, controller.signal)
        .then((answer) => {
          if (!controller.signal.aborted) {
            if (!answer.complete) {
              incompleteStep()
            } else if (answer.match) {
              landRef.current(answer.match, query)
            } else {
              setHostActive(null)
            }
          }
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) {
            if (error instanceof Error && error.name === 'AbortError') {
              setHostActive(null)
            } else {
              incompleteStep()
            }
          }
        })
    },
    [activePlace, current, drawn, merge, query, range, request, search, dropLanding, landRef]
  )

  return merge
    ? { matchCount: merge.total, activeIndex: activePlace, step, incomplete }
    : { ...drawn, incomplete }
}
