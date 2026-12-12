import { useCallback, useRef, useEffect, useLayoutEffect } from 'react'
import type { NativeChatFindHit } from '../../../../../../shared/native-chat/find/native-chat-session-find'
import type { AgentJournalRenderItem } from '../../../../../../shared/agent-session/journal/agent-session-journal-types'
import type { NativeChatFind } from './use-native-chat-find'
import { nativeChatFindEntryOf, type NativeChatHostFind } from './native-chat-host-find'
import {
  failedChatFindTarget,
  finishChatFindTarget,
  staleChatFindTarget,
  takeChatFindTarget,
  type NativeChatFindTarget
} from '@/lib/agent-session/open/native-chat-find-target'
import {
  NATIVE_CHAT_BOT_FIND_UNFOLDED_ATTRIBUTE,
  NATIVE_CHAT_FIND_FOLD_ATTRIBUTE
} from './native-chat-find-query'

type Landing = NativeChatFindHit & {
  query: string
  target?: NativeChatFindTarget
  step: 'start' | 'opening' | 'revealing' | 'unfolding'
  open?: AbortController
}

export function useNativeChatFindLanding({
  host,
  query,
  active,
  rootRef,
  revealRow,
  itemOf,
  onResolved,
  onTarget
}: Pick<NativeChatFind, 'revealRow' | 'rootRef'> & {
  host: NativeChatHostFind | null
  query: string
  active: boolean
  itemOf: ReadonlyMap<string, AgentJournalRenderItem>
  onResolved: (index: number | null, hostIndex: number) => void
  onTarget: () => void
}) {
  const landingRef = useRef<Landing | null>(null)
  const dropLanding = useCallback((): void => {
    const landing = landingRef.current
    landingRef.current = null
    landing?.open?.abort()
    if (landing?.target) {
      finishChatFindTarget(landing.target)
    }
  }, [])

  const failLanding = (landing: Landing): void => {
    if (landingRef.current !== landing) {
      return
    }
    dropLanding()
    if (landing.target) {
      failedChatFindTarget()
    }
  }

  // A hit is selected once its row draws: loaded rows scroll in, others replace the window first.
  const settleLanding = (matches: readonly Range[], allMatches: readonly Range[]): void => {
    const landing = landingRef.current
    if (!landing || !host || landing.query !== query) {
      return
    }
    if (landing.target) {
      const item = itemOf.get(landing.itemId)
      if (
        host.epoch !== landing.target.epoch ||
        (item && (item.sequence !== landing.sequence || item.revision !== landing.target.revision))
      ) {
        dropLanding()
        staleChatFindTarget()
        return
      }
    }
    const match = allMatches.filter((part) => nativeChatFindEntryOf(part) === landing.itemId)[
      landing.occurrence
    ]
    const index = match ? matches.indexOf(match) : -1
    if (index !== -1) {
      dropLanding()
      onResolved(index, landing.index)
      return
    }
    if (match) {
      const fold = match.startContainer.parentElement?.closest(
        `[${NATIVE_CHAT_FIND_FOLD_ATTRIBUTE}]`
      )
      if (fold && landing.step !== 'unfolding') {
        landing.step = 'unfolding'
        fold.dispatchEvent(new Event('beforematch'))
      }
      return
    }
    if (landing.step === 'revealing' || landing.step === 'unfolding') {
      return
    }
    if (itemOf.has(landing.itemId)) {
      if (rootRef.current?.querySelector(`[${NATIVE_CHAT_BOT_FIND_UNFOLDED_ATTRIBUTE}="false"]`)) {
        return
      }
      landing.step = 'revealing'
      // Keep the host position so Next can move past an unavailable row.
      revealRow(landing.itemId, () => failLanding(landing))
    } else if (host.liveItems.some((item) => item.itemId === landing.itemId)) {
      host.returnToLive()
    } else if (landing.step === 'start') {
      landing.step = 'opening'
      const controller = new AbortController()
      landing.open = controller
      void host
        .openAt(landing.sequence, controller.signal)
        .catch(() => false)
        .then((opened) => {
          if (!opened && landingRef.current === landing) {
            failLanding(landing)
            onResolved(null, landing.index)
          }
        })
    }
  }
  const drawnMatchesRef = useRef<readonly Range[]>([])
  const allMatchesRef = useRef<readonly Range[]>([])

  const observeMatches = (matches: readonly Range[], allMatches: readonly Range[]): void => {
    drawnMatchesRef.current = matches
    allMatchesRef.current = allMatches
    settleLanding(matches, allMatches)
  }

  // Async answers land through the latest render's view, and only for the query they answer.
  const landRef = useRef((_hit: NativeChatFindHit, _for: string) => {})
  useLayoutEffect(() => {
    landRef.current = (hit, forQuery) => {
      if (forQuery === query) {
        dropLanding()
        landingRef.current = { ...hit, query, step: 'start' }
        settleLanding(drawnMatchesRef.current, allMatchesRef.current)
      }
    }
  })

  const target = host?.target
  const waiting = useRef<NativeChatFindTarget | undefined>(undefined)
  useLayoutEffect(() => {
    if (!target || target.query !== query) {
      return
    }
    waiting.current = target
    return () => {
      // Closing or editing while capabilities load also retires a still-unclaimed target.
      waiting.current = undefined
      queueMicrotask(() => {
        if (waiting.current !== target) {
          takeChatFindTarget(target)
        }
      })
    }
  }, [target, query])

  useEffect(() => {
    if (!target || !active || target.query !== query || !host?.foldSearchVariants) {
      return
    }
    // StrictMode can discard a mount before the first history read returns.
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled || waiting.current !== target || !takeChatFindTarget(target, dropLanding)) {
        return
      }
      onTarget()
      dropLanding()
      landingRef.current = { ...target, target, step: 'start' }
      settleLanding(drawnMatchesRef.current, allMatchesRef.current)
    })
    return () => {
      cancelled = true
    }
  })

  const hasDrawnMatch = useCallback(() => drawnMatchesRef.current.length > 0, [])
  return { landRef, dropLanding, observeMatches, hasDrawnMatch }
}
