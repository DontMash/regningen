import { useEffect } from 'react'
import type { createBackupHooks } from '@/features/invoicing/backup-state'
import { reportImportOutcome } from '@/features/invoicing/backup-state'
import type {
  ImportOutcome,
  InterfaceLanguage,
} from '@/features/invoicing/backup-contract'

/** Survives the reload into the imported interface language, then is reported once. */
const PENDING_IMPORT_REPORT_KEY = 'regningen.full-backup.import-report'

type PendingImportReport = {
  addedInvoices: number
  addedProfileVersions: number
  skippedNumbers: string[]
}

function isPendingImportReport(value: unknown): value is PendingImportReport {
  if (typeof value !== 'object' || value === null) return false
  const report = value as Record<string, unknown>
  return (
    typeof report.addedInvoices === 'number' &&
    typeof report.addedProfileVersions === 'number' &&
    Array.isArray(report.skippedNumbers) &&
    report.skippedNumbers.every((number) => typeof number === 'string')
  )
}

/** Full Backup export and import, including switching to an imported interface language. */
export function createFullBackupHook({
  hooks,
  switchInterfaceLanguage,
  session,
}: {
  hooks: ReturnType<typeof createBackupHooks>
  /** Resolves true once a reload into the locale has started. */
  switchInterfaceLanguage: (locale: InterfaceLanguage) => Promise<boolean>
  session: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
}) {
  function forgetPendingReport() {
    try {
      session().removeItem(PENDING_IMPORT_REPORT_KEY)
    } catch {
      // Nothing was kept, so nothing can be reported twice.
    }
  }

  async function finishImport(outcome: ImportOutcome) {
    if (outcome.status !== 'imported' || !outcome.interfaceLanguage) {
      reportImportOutcome(outcome)
      return
    }
    const report: PendingImportReport = {
      addedInvoices: outcome.addedInvoices,
      addedProfileVersions: outcome.addedProfileVersions,
      skippedNumbers: outcome.skippedNumbers,
    }
    let kept = false
    try {
      session().setItem(PENDING_IMPORT_REPORT_KEY, JSON.stringify(report))
      kept = true
    } catch {
      // Without session storage the report is shown before switching instead.
    }
    let switching = false
    try {
      switching = await switchInterfaceLanguage(outcome.interfaceLanguage)
    } catch {
      // The data is imported; only the switch failed.
    }
    // Without a reload, report here in the current language, exactly once.
    if (!switching || !kept) {
      forgetPendingReport()
      reportImportOutcome(outcome)
    }
  }

  /** Reports an import that finished just before the reload into its interface language. */
  function usePendingImportReport() {
    useEffect(() => {
      let stored: string | null
      try {
        stored = session().getItem(PENDING_IMPORT_REPORT_KEY)
        session().removeItem(PENDING_IMPORT_REPORT_KEY)
      } catch {
        return
      }
      if (stored === null) return
      let report: unknown
      try {
        report = JSON.parse(stored)
      } catch {
        return
      }
      if (isPendingImportReport(report))
        reportImportOutcome({ status: 'imported', ...report })
    }, [])
  }

  return function useFullBackup() {
    usePendingImportReport()
    return hooks.useBackup('full', { onImported: finishImport })
  }
}
