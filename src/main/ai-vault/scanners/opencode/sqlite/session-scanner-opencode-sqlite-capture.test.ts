import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { removeTree } from '../../../../../shared/file-write/windows-transient-lock-removal'
import { captureOpenCodeSqliteSession } from './session-scanner-opencode-sqlite-capture'
import {
  OPENCODE_FIXTURE_EPOCH_MS,
  writeOpenCodeSqliteDatabase
} from './session-scanner-opencode-sqlite-fixture'

it.each(['opencode', 'zcode'] as const)(
  'keeps reasoning out of %s captures while preserving turn timestamps and separate tools',
  async (agent) => {
    const root = await mkdtemp(join(tmpdir(), 'orca-visible-parts-'))
    try {
      const dbPath = join(root, 'db.sqlite')
      const sessionId = 'ses_visible'
      writeOpenCodeSqliteDatabase(dbPath, [
        {
          id: sessionId,
          turns: [
            { role: 'user', parts: ['Inspect logs'] },
            { role: 'assistant', parts: [{ type: 'reasoning', text: 'Initial plan' }] },
            {
              role: 'assistant',
              parts: [
                { type: 'reasoning', text: 'Private analysis' },
                { type: 'tool', tool: 'read', output: 'Internal logs' },
                'Success'
              ]
            }
          ]
        }
      ])
      const { session, messages } = await captureOpenCodeSqliteSession({
        dbPath,
        sessionId,
        agent,
        platform: 'linux'
      })
      const first = new Date(OPENCODE_FIXTURE_EPOCH_MS + 60_000).toISOString()
      const last = new Date(OPENCODE_FIXTURE_EPOCH_MS + 180_000).toISOString()
      expect(session?.previewMessages.map(({ text }) => text)).toEqual(['Inspect logs', 'Success'])
      expect(messages).toEqual([
        { role: 'user', text: 'Inspect logs', timestamp: first },
        { role: 'assistant', text: 'Success', timestamp: last },
        { role: 'tool', text: 'read\nInternal logs', timestamp: last }
      ])
    } finally {
      await removeTree(root)
    }
  }
)
