import { posix, win32 } from 'node:path'
import type { TuiAgent } from '../../shared/agent-launch/catalog/tui-agent'
import {
  isSpawnableCommand,
  normalizePathEntry,
  type ResolveCommandOptions
} from '../../shared/shell/command-resolution/node-cli-command-resolution'

export function qoderChatFallback(
  agent: TuiAgent,
  command: string,
  resolved: string | null,
  options: ResolveCommandOptions
) {
  if (agent !== 'qoder' || command !== 'qodercli') {
    return null
  }
  const platform = options.platform ?? process.platform
  if (resolved && resolved !== command && isSpawnableCommand(platform, resolved)) {
    return null
  }
  // The installer's .qoder/entry/qoder only forwards to qodercli and can outlive it.
  const path = platform === 'win32' ? win32 : posix
  const pathEnv = (options.pathEnv ?? process.env.PATH ?? process.env.Path ?? '')
    .split(path.delimiter)
    .filter((dir) => {
      const normalized = path.normalize(normalizePathEntry(platform, dir.trim()))
      return !/(?:^|[\\/])\.qoder[\\/]entry[\\/]*$/i.test(normalized)
    })
    .join(path.delimiter)
  // A Windows-only primary stays refused in WSL even when no alias is installed.
  const missing = resolved === null ? null : command
  return {
    name: 'qoder',
    options: { ...options, pathEnv },
    select: (alias: string | null) =>
      alias && alias !== 'qoder' && isSpawnableCommand(platform, alias) ? alias : missing
  }
}
