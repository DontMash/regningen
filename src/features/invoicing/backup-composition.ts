import { createBackups } from './backup-domain'
import { jsonBackupFormat } from './backup-format'
import type {
  BackupKind,
  BackupPreferenceStore,
  Backups,
} from './backup-contract'
import { createBackupHooks } from './backup-state'
import { downloadBackupFile } from './backup-download'
import { createBrowserInvoiceArchiveRepository } from './invoice-archive-repository'
import { createBrowserBusinessProfileRepository } from './business-profile-repository'
import { sha256ContentHash } from './invoice-archive-hash'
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
 * Browser Backups over this browser's archive and Business Profile history.
 * Browser access is deferred until an operation; composition also executes during SSR.
 */
export function createBrowserBackupHooks(
  preferences: BackupPreferenceStore = noPreferences,
) {
  const open = (): Backups =>
    createBackups({
      archive: createBrowserInvoiceArchiveRepository(),
      profiles: {
        load: () => createBrowserBusinessProfileRepository().loadHistory(),
        add: (versions, adoptCurrentId) =>
          createBrowserBusinessProfileRepository().addVersions(
            versions,
            adoptCurrentId,
          ),
      },
      preferences,
      format: jsonBackupFormat,
      hash: sha256ContentHash,
      now: () => new Date().toISOString(),
    })
  return createBackupHooks({
    backups: {
      exportArchive: () => open().exportArchive(),
      exportFull: () => open().exportFull(),
      planImport: (kind, text) => open().planImport(kind, text),
      applyImport: (plan) => open().applyImport(plan),
    },
    download: downloadBackupFile,
    filename,
    invalidate: () => getQueryClient().invalidateQueries(),
  })
}

export const invoiceArchiveBackupHooks = createBrowserBackupHooks()
