import { app } from 'electron'
import { mantaDesktopLabel } from '../../shared/app-lifecycle/identity/app-identity'
import { isMantaDesktop } from '../startup/profile-startup/dev-instance-identity'
import { translateMain } from '../i18n/main-i18n'

export function desktopMenuLabel(label: string): string {
  return isMantaDesktop(!app.isPackaged) ? mantaDesktopLabel(label) : label
}

export function labeledAppMenuRole(
  role: Electron.MenuItemConstructorOptions['role'],
  key: string,
  fallback: string
): Electron.MenuItemConstructorOptions {
  return { role, label: desktopMenuLabel(translateMain(key, fallback)) }
}
