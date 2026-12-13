import { app } from 'electron'
import { isMantaDesktop } from '../../startup/profile-startup/dev-instance-identity'
import mantaIcon from '../../../../resources/manta.png?asset'
import classicIcon from '../../../../resources/icon.png?asset'
import classicDevIcon from '../../../../resources/icon-dev.png?asset'
import classicDevMacIcon from '../../../../resources/icon-dev-mac.png?asset'

/** The personal launcher changes only the default tile. User-selected icons still win. */
export function defaultAppIcon(): string {
  if (app.isPackaged) {
    return classicIcon
  }
  if (isMantaDesktop(!app.isPackaged)) {
    return mantaIcon
  }
  return process.platform === 'darwin' ? classicDevMacIcon : classicDevIcon
}
