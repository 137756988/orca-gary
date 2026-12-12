import { join, posix, win32 } from 'node:path'
import { agentSessionSetupFor } from '../../shared/agent-session/lifecycle/launch/agent-session-setup-commands'
import { removeAgentArgOption } from '../../shared/agent-session/options/launch/agent-session-option-agent-args'
import { findOptionOccurrence } from '../../shared/cli/command-option-occurrence'
import { resolveAbsoluteDirOverride } from '../../shared/file-access/absolute-dir-override'
import { QODER_ACP_DIALECT } from '../acp/acp-dialects/qoder-dialect'
import { directoryAccountBinding } from '../acp/launch/acp-account-binding'
import { deliverAppendSystemPromptFileInstructions } from '../acp/launch/acp-instructions'
import type { AcpLaunchSpec } from '../acp/launch/acp-launch-contract'
import { resumeInvocationFromOptions } from '../native-chat/conversation-adoption/structured-agent-cli-conversations'
import { parseQoderModelListing } from './qoder-model-listing'

function qoderHome(homePath: string): string {
  return join(homePath, '.qoder')
}

export function qoderInstallDirectories(
  homePath: string,
  platform: NodeJS.Platform = process.platform
): string[] {
  const path = platform === 'win32' ? win32 : posix
  const bin = path.join(homePath, '.qoder', 'bin')
  // The entry dispatcher survives a CLI uninstall and may start the IDE.
  return [
    ...(platform === 'win32' ? [] : [posix.join(homePath, '.local', 'bin')]),
    path.join(bin, 'qodercli'),
    bin
  ]
}

export const QODER_LAUNCH_SPEC: AcpLaunchSpec = {
  agent: 'qoder',
  command: 'qodercli',
  args: () => ['--acp'],
  env: {},
  dialect: QODER_ACP_DIALECT,
  loginCommand: agentSessionSetupFor('qoder')?.loginCommand ?? [],
  account: directoryAccountBinding('QODER_CONFIG_DIR', qoderHome),
  installDirectories: ({ homePath }) => qoderInstallDirectories(homePath),
  // Earlier versions reject switching to Full access through ACP.
  minimumVersions: ['1.1.81'],
  permissionModeConfig: { values: { ask: 'default', 'full-access': 'yolo' } },
  modelDiscovery: {
    kind: 'command',
    args: ['--list-models'],
    parse: parseQoderModelListing,
    listingNamesConfiguredModel: false
  },
  modelConfigFiles: ({ env, homePath }) => [
    join(resolveAbsoluteDirOverride(env.QODER_CONFIG_DIR, qoderHome(homePath)), 'settings.json')
  ],
  instructions: deliverAppendSystemPromptFileInstructions,
  absoluteMcpCommands: true,
  compaction: true,
  compactionInstructions: true,
  transcriptImport: null,
  sessionHistory: {
    rowAgents: ['qoder'],
    rowSessionId: (link) => link.handle.nativeId,
    parseResumeArgs: (args) => {
      const flags = removeAgentArgOption(
        'qoder',
        args,
        ['--prompt-interactive', '-i'],
        undefined,
        'required'
      )
      // Forks write a fresh conversation unless --session-id names the destination.
      const output = findOptionOccurrence(flags, ['--session-id'], true)
      if (output || flags.includes('--fork-session')) {
        return output?.value ? { target: output.value } : null
      }
      return resumeInvocationFromOptions(flags, {
        targetless: ['-c', '--continue'],
        markers: ['-r', '--resume']
      })
    }
  }
}
