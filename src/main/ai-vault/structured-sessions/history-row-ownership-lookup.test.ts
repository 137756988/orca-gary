import { describe, expect, it } from 'vitest'
import { buildAgentStartupPlan } from '../../../shared/agent-launch/startup/tui-agent-startup'
import { setStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { parseResumeInvocations } from './history-row-ownership-lookup'
import { assertLegacyAiVaultResumeCommandAllowed } from './structured-session-ownership'
import { installOwnership, PROVIDER_SESSION } from './structured-session-ownership.test-support'

const targets = (command: string) =>
  parseResumeInvocations(command).map(({ provider, target }) => ({ provider, target }))

describe('parseResumeInvocations at the `--` terminator', () => {
  it('protects Qoder resumes through either launcher while keeping China and prompt text separate', () => {
    expect(targets('qoder -r one -- --continue')).toEqual([{ provider: 'qoder', target: 'one' }])
    expect(targets('"C:\\Program Files\\QODERCLI.EXE" --resume=two')).toEqual([
      { provider: 'qoder', target: 'two' }
    ])
    expect(targets('qoder.cmd --continue')).toEqual([{ provider: 'qoder', target: null }])
    expect(targets('qodercli -- --resume two')).toEqual([])
  })

  it.each([
    ['codex', 'resume'],
    ['claude', '--continue'],
    ['grok', '-c'],
    ['devin', '--resume'],
    ['qoder', '--continue']
  ] as const)('reads an Orca-launched %s prompt %s as the prompt', (agent, prompt) => {
    for (const shell of ['posix', 'powershell', 'cmd'] as const) {
      const plan = buildAgentStartupPlan({
        agent,
        prompt,
        cmdOverrides: {},
        platform: shell === 'posix' ? 'linux' : 'win32',
        shell
      })
      if (!plan) {
        throw new Error(`no startup plan for ${agent} on ${shell}`)
      }
      expect(targets(plan.launchCommand)).toEqual([])
    }
  })

  it('keeps a targeted resume when the prompt after `--` names a target-less flag', () => {
    expect(targets('claude --resume sess-1 -- -c')).toEqual([
      { provider: 'claude', target: 'sess-1' }
    ])
  })

  it('reads a `--` that a required-value option consumes as that value', () => {
    expect(targets('qoder -i -- --resume sess-1')).toEqual([
      { provider: 'qoder', target: 'sess-1' }
    ])
    expect(targets('claude --append-system-prompt -- --resume sess-1')).toEqual([
      { provider: 'claude', target: 'sess-1' }
    ])
  })
})

it('guards only the Qoder conversation a terminal would write, including a named fork', async ({
  onTestFinished
}) => {
  onTestFinished(() => setStructuredAgentSessionHost(null))
  installOwnership({
    handle: { transport: 'acp', agent: 'qoder', nativeId: PROVIDER_SESSION },
    accountHome: { variable: 'QODER_CONFIG_DIR', path: '/home/test/.qoder' }
  })
  const check = (command: string) =>
    assertLegacyAiVaultResumeCommandAllowed(command, async () => undefined)
  await expect(check(`qoder -r ${PROVIDER_SESSION}`)).rejects.toThrow('agent_session_conflict')
  await expect(check(`qodercli --session-id=${PROVIDER_SESSION}`)).rejects.toThrow(
    'agent_session_conflict'
  )
  await expect(
    check(`qodercli -r other --fork-session --session-id ${PROVIDER_SESSION}`)
  ).rejects.toThrow('agent_session_conflict')
  await check(`qoder -r ${PROVIDER_SESSION} --fork-session`)
  await check('qodercli --session-id other -i "--continue"')
  await check(`qoderclicn --resume ${PROVIDER_SESSION}`)
})
