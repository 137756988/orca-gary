import { createElement } from 'react'
import type { LucideProps } from 'lucide-react'
import { desktopLogo as logo, isMantaDesktop } from '@/lib/desktop-brand'
import { cn } from '@/lib/class-names'

export function OrcaLogoSettingsIcon({ className }: LucideProps): React.JSX.Element {
  return createElement('img', {
    src: logo,
    alt: '',
    'aria-hidden': true,
    className: cn('object-contain', !isMantaDesktop && 'invert dark:invert-0', className)
  })
}
