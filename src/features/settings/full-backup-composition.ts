import { createBrowserBackupHooks } from '@/features/invoicing/backup-composition'
import { openBrowserAcknowledgmentPersistence } from '../release-notes/browser-acknowledgment-persistence'
import { createBrowserBackupPreferences } from './backup-preferences'
import { changeInterfaceLanguage } from './change-interface-language'
import { createFullBackupHook } from './full-backup'

export const useFullBackup = createFullBackupHook({
  hooks: createBrowserBackupHooks(
    createBrowserBackupPreferences(openBrowserAcknowledgmentPersistence),
  ),
  switchInterfaceLanguage: changeInterfaceLanguage,
  session: () => window.sessionStorage,
})
