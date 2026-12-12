import { create } from 'zustand'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import type { NativeChatFindHit } from '../../../../../shared/native-chat/find/native-chat-session-find'

export type NativeChatFindTarget = NativeChatFindHit & {
  sessionId: string
  query: string
  epoch: string
  revision: number
}

// A chat may mount after the sidebar has opened it. Never persist the query or replay a late open.
export const usePendingChatFind = create<{ target: NativeChatFindTarget | null }>()(() => ({
  target: null
}))
let latest = 0
let expiry: ReturnType<typeof setTimeout> | undefined
let landing: { target: NativeChatFindTarget; cancel: () => void } | undefined

// Claiming a target stops other panes taking it. The deadline still covers loading and drawing its row.
export function takeChatFindTarget(target: NativeChatFindTarget, cancel?: () => void): boolean {
  if (usePendingChatFind.getState().target !== target) {
    return false
  }
  if (cancel) {
    landing = { target, cancel }
  } else {
    clearTimeout(expiry)
  }
  usePendingChatFind.setState({ target: null })
  return true
}

export function finishChatFindTarget(target: NativeChatFindTarget): void {
  if (landing?.target === target) {
    clearTimeout(expiry)
    landing = undefined
  }
}

// A reader returning to the live tail supersedes only this chat's pending sidebar jump.
export function cancelChatFindTarget(sessionId: string | null): void {
  if (!sessionId) {
    return
  }
  const target = usePendingChatFind.getState().target
  if (target?.sessionId === sessionId) {
    takeChatFindTarget(target)
  }
  if (landing?.target.sessionId === sessionId) {
    landing.cancel()
  }
}

export function failedChatFindTarget(): void {
  toast.error(translate('sessionSearch.messages.error', 'Could not load matching messages.'))
}

export function staleChatFindTarget(): void {
  toast.error(
    translate(
      'sessionSearch.messages.staleTarget',
      'This message changed. Search again to locate it.'
    )
  )
}

export async function openChatFindTarget(
  target: NativeChatFindTarget,
  activate: () => Promise<boolean>
): Promise<void> {
  const intent = ++latest
  landing?.cancel()
  clearTimeout(expiry)
  usePendingChatFind.setState({ target: null })
  if ((await activate()) && latest === intent) {
    expiry = setTimeout(() => {
      if (landing?.target === target) {
        landing.cancel()
      } else if (!takeChatFindTarget(target)) {
        return
      }
      failedChatFindTarget()
    }, 12_000)
    usePendingChatFind.setState({ target })
  }
}
