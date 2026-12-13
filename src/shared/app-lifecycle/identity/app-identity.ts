export const MANTA_DESKTOP_ARGUMENT = '--orca-personal-brand=manta'

/** For static labels about the app itself. Service names, accounts and links keep their original identity. */
export function mantaDesktopLabel(label: string): string {
  return label.replaceAll('Orca', 'Manta').replaceAll('ORCA', 'MANTA')
}

export type AppIdentity = {
  name: string
  isDev: boolean
  devLabel: string | null
  devBranch: string | null
  devWorktreeName: string | null
  devRepoRoot: string | null
  dockBadgeLabel: string | null
}
