import { expect, it } from 'vitest'
import { registerSessionSearchIndexConsumer } from '../../ai-vault-search/indexing/session-search-index-consumer'
import { openSessionSearchHarness } from '../../ai-vault-search/query/session-search-engine-test-fixture'
import { replayTranscriptRead } from '../../ai-vault-search/storage/session-search-index-test-fixture'
import { transcriptMessagesFromContent } from './session-transcript-message-content'

it('indexes visible words without reasoning, empty turns or tool contents', async () => {
  const timestamp = '2026-08-02T00:00:00.000Z'
  const messages = [
    ...transcriptMessagesFromContent('user', 'Check the build', timestamp),
    ...transcriptMessagesFromContent(
      'assistant',
      [{ type: 'reasoning', text: 'privateDraft' }],
      timestamp
    ),
    ...transcriptMessagesFromContent(
      'assistant',
      [
        { type: 'thinking', thinking: 'privatePlan' },
        { type: 'text', text: 'Build' },
        { type: 'tool_use', name: 'read', input: { path: 'private.log' } },
        { type: 'tool_result', content: 'privateOutput' },
        { type: 'reasoning', text: 'privateReview' },
        { type: 'output_text', text: 'passed' }
      ],
      timestamp
    )
  ]
  const index = await openSessionSearchHarness('ss-visible-transcript')
  const unregister = registerSessionSearchIndexConsumer(index.store)
  try {
    replayTranscriptRead({ messages })
    expect(
      index.db
        .prepare(
          'SELECT user_text, assistant_text, tool_text, identifiers FROM messages_fts ORDER BY rowid'
        )
        .all()
    ).toEqual([
      { user_text: 'Check the build', assistant_text: '', tool_text: '', identifiers: '' },
      { user_text: '', assistant_text: 'Build\npassed', tool_text: '', identifiers: '' }
    ])
  } finally {
    unregister()
    await index.close()
  }
})
