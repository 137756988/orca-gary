import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { getDefaultSettings } from '../../../../../../shared/orca-profiles/constants'
import type {
  SessionOptionDescriptor,
  SessionOptionsSurface
} from '../../../../../../shared/native-chat/input/native-chat-session-options'
import { setRendererUiLanguage } from '@/i18n/i18n'
import { NativeChatComposerActions } from './NativeChatComposerActions'

const noop = (): void => {}
const snapshot: SessionOptionDescriptor[] = [
  {
    id: 'model',
    label: 'Model',
    category: 'model',
    transport: 'agent-session',
    valueSource: 'applied',
    settable: true,
    kind: {
      type: 'select',
      currentValue: 'gpt-6.3-astra',
      choices: [{ value: 'gpt-6.3-astra', label: 'GPT-6.3-Astra Persistent' }]
    }
  }
]
const surface: SessionOptionsSurface = {
  getSnapshot: () => snapshot,
  subscribe: () => noop,
  setOption: async () => ({ snapshot }),
  invokeAction: async () => ({ snapshot })
}

function scene(width: number, readTokens?: number, open = false, language: 'en' | 'zh' = 'zh') {
  const critical = readTokens === 0
  return defineFixture({
    width,
    store: { settings: { ...getDefaultSettings('/home/fixture'), uiLanguage: language } },
    render: () => (
      <div className={open ? 'pt-48' : ''}>
        <div
          data-composer-field
          className="native-chat-appearance rounded-xl border border-chat-composer-border bg-chat-composer-surface p-1.5"
        >
          <NativeChatComposerActions
            attachDisabled={false}
            dictationDisabled={false}
            sendDisabled={false}
            isWorking={false}
            isDictating={false}
            isDictationHoldMode={false}
            onAttach={noop}
            onDictationToggle={noop}
            onDictationHoldStart={noop}
            onDictationHoldEnd={noop}
            onSend={noop}
            sessionOptionsSurface={surface}
            sessionOptionsSnapshot={snapshot}
            agent="codex"
            contextUsage={{
              usedTokens: critical ? 93_000 : 36_000,
              windowTokens: 100_000,
              percentage: critical ? 93 : 36,
              estimated: false,
              rows: [],
              ...(readTokens !== undefined
                ? { inputCache: { readTokens, inputTokens: critical ? 92_000 : 35_000 } }
                : {})
            }}
          />
        </div>
      </div>
    ),
    interact: async (frame) => {
      await setRendererUiLanguage(language)
      if (open) {
        frame.querySelector<HTMLButtonElement>('button[data-native-chat-context-usage]')?.click()
      }
    }
  })
}

export const cache720 = scene(720, 29_400)
export const withoutCache390 = scene(390)
export const cache390 = scene(390, 29_400)
export const cache320 = scene(320, 29_400)
export const detail720 = scene(720, 29_400, true)
export const detail390 = scene(390, 29_400, true)
export const miss = scene(720, 0, true, 'en')
export const noReading = scene(720)
