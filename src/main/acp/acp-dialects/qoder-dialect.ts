import type { ToolCallUpdate } from '../generated/acp-protocol.generated'
import type { AcpDialect } from './acp-dialect'

// Built-ins are listed by display name. A name shared by several keys stays unresolved.
const unlistedChatModel: AcpDialect['unlistedChatModel'] = (value, listed) => {
  const named = listed.filter((model) => model.label.replace(/ \(default\)$/, '') === value)
  return named.length === 1 ? { model: named[0].id, fastMode: 'false', thinking: 'false' } : null
}

export const QODER_CN_ACP_DIALECT: AcpDialect = { unlistedChatModel }

function normalizeToolUpdate(update: ToolCallUpdate): ToolCallUpdate {
  const block = update.content?.length === 1 ? update.content[0] : undefined
  if (block?.type !== 'content' || block.content.type !== 'text') {
    return update
  }

  const text = block.content.text
  const input = update.rawInput
  if (
    update.kind === 'execute' &&
    update.status === 'pending' &&
    input &&
    typeof input === 'object' &&
    'command' in input &&
    input.command === text
  ) {
    return { ...update, content: [] }
  }

  // The CLI also renders raw output in a fence longer than any fence in the output.
  const raw = update.rawOutput
  if (typeof raw !== 'string') {
    return update
  }
  const fence = /^(`{3,})(console)?\r?\n/u.exec(text)
  if (!fence || !text.endsWith(`\n${fence[1]}`)) {
    return update
  }
  const body = text.slice(fence[0].length, -fence[1].length)
  const expected = fence[2] ? raw.trimEnd() : raw
  return body === raw || body === `${expected}\n` ? { ...update, content: [] } : update
}

export const QODER_ACP_DIALECT: AcpDialect = {
  unlistedChatModel,
  clientCapabilities: { elicitation: { form: {} } },
  // Rewinding also rolls files back and invalidates Orca's saved transcript.
  withheldCommands: ['rewind'],
  reactiveWakeups: true,
  normalizeToolUpdate,
  toolName: ({ _meta }) => {
    const meta = _meta?.qoder
    if (!meta || typeof meta !== 'object' || !('toolName' in meta)) {
      return undefined
    }
    return typeof meta.toolName === 'string' ? meta.toolName.trim() || undefined : undefined
  }
}
