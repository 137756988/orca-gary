import { mantaDesktopLabel } from '../../../shared/app-lifecycle/identity/app-identity'
import orcaLogo from '../../../../resources/logo.svg'
import mantaLogo from '../../../../resources/manta.png?url'

export const isMantaDesktop =
  typeof window !== 'undefined' && window.api?.app?.personalBrand === 'manta'
export const desktopLogo = isMantaDesktop ? mantaLogo : orcaLogo

export function desktopLabel(label: string): string {
  return isMantaDesktop ? mantaDesktopLabel(label) : label
}
