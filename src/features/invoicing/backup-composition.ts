import { createBackups } from './backup-domain'
import { jsonBackupFormat } from './backup-format'
import type {
  BackupKind,
  BackupPreferenceStore,
  Backups,
} from './backup-contract'
import { createBackupHooks } from './backup-state'
import { downloadBackupFile } from './backup-download'
import { database } from './database/client'
import { createBackupStore } from './database-stores'
import * as m from '@/paraglide/messages'
import { getQueryClient } from '@/integrations/tanstack-query/query-client'

/** The Invoice Archive Backup never reads or writes preferences. */
const noPreferences: BackupPreferenceStore = {
  load: () =>
    Promise.reject(new Error('Preferences belong to the Full Backup only.')),
  save: () =>
    Promise.reject(new Error('Preferences belong to the Full Backup only.')),
}

function filename(kind: BackupKind, date: string) {
  return kind === 'archive'
    ? m.backup_archive_filename({ date })
    : m.settings_backup_filename({ date })
}

/**
 * Browser Backups over this browser's database; it opens on the first operation.
 */
export function createBrowserBackupHooks(
  preferences: BackupPreferenceStore = noPreferences,
) {
  const backups: Backups = createBackups({
    store: createBackupStore(database),
    preferences,
    format: jsonBackupFormat,
    now: () => new Date().toISOString(),
  })
  return createBackupHooks({
    backups,
    download: downloadBackupFile,
    filename,
    invalidate: () => getQueryClient().invalidateQueries(),
  })
}

export const invoiceArchiveBackupHooks = createBrowserBackupHooks()
