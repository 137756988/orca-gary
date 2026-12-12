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

export function takeChatFindTarget(target: NativeChatFindTarget): boolean {
  if (usePendingChatFind.getState().target !== target) {
    return false
  }
  clearTimeout(expiry)
  usePendingChatFind.setState({ target: null })
  return true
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
  clearTimeout(expiry)
  usePendingChatFind.setState({ target: null })
  if ((await activate()) && latest === intent) {
    usePendingChatFind.setState({ target })
    expiry = setTimeout(() => {
      if (takeChatFindTarget(target)) {
        toast.error(translate('sessionSearch.messages.error', 'Could not load matching messages.'))
      }
    }, 12_000)
  }
}
