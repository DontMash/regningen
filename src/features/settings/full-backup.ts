import { useEffect } from 'react'
import { createBrowserBackupHooks } from '@/features/invoicing/backup-composition'
import { reportImportOutcome } from '@/features/invoicing/backup-state'
import type { ImportOutcome } from '@/features/invoicing/backup-contract'
import { openBrowserAcknowledgmentPersistence } from '../release-notes/browser-acknowledgment-persistence'
import { createBrowserBackupPreferences } from './backup-preferences'
import { changeInterfaceLanguage } from './change-interface-language'

/** Survives the reload into the imported interface language, then is reported once. */
const PENDING_IMPORT_REPORT_KEY = 'regningen.full-backup.import-report'

const hooks = createBrowserBackupHooks(
  createBrowserBackupPreferences(openBrowserAcknowledgmentPersistence),
)

async function finishImport(outcome: ImportOutcome) {
  if (outcome.status !== 'imported' || !outcome.interfaceLanguage) {
    reportImportOutcome(outcome)
    return
  }
  try {
    window.sessionStorage.setItem(
      PENDING_IMPORT_REPORT_KEY,
      JSON.stringify({
        addedInvoices: outcome.addedInvoices,
        skippedNumbers: outcome.skippedNumbers,
      }),
    )
  } catch {
    // Without session storage the report is shown before switching instead.
    reportImportOutcome(outcome)
  }
  try {
    await changeInterfaceLanguage(outcome.interfaceLanguage)
  } catch {
    // The data is imported; only the switch failed, so report it in this language.
    reportImportOutcome(outcome)
  }
}

/** Reports an import that finished just before the switch into its interface language. */
function usePendingImportReport() {
  useEffect(() => {
    let stored: string | null = null
    try {
      stored = window.sessionStorage.getItem(PENDING_IMPORT_REPORT_KEY)
      window.sessionStorage.removeItem(PENDING_IMPORT_REPORT_KEY)
    } catch {
      return
    }
    if (stored === null) return
    // Written by finishImport in this tab's session, never by another source.
    const report = JSON.parse(stored) as {
      addedInvoices: number
      skippedNumbers: string[]
    }
    reportImportOutcome({ status: 'imported', ...report })
  }, [])
}

/** Full Backup export and import, including switching to an imported interface language. */
export function useFullBackup() {
  usePendingImportReport()
  return hooks.useBackup('full', { onImported: finishImport })
}
