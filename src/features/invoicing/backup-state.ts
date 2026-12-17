import { useState } from 'react'
import type {
  BackupKind,
  BackupRejectionReason,
  Backups,
  ImportOutcome,
  ImportPlan,
  ImportStep,
} from './backup-contract'
import { isBackupStorageFailure } from './backup-contract'
import { toast } from '@/components/ui/toast'
import * as m from '@/paraglide/messages'

export type BackupImportState =
  | { status: 'idle' }
  | { status: 'reading' }
  | { status: 'planned'; plan: ImportPlan }
  | { status: 'applying'; plan: ImportPlan }

/** Initiates a file download; throws BackupFileFailure when the browser refuses. */
export type BackupFileDownload = (contents: string, filename: string) => void

export class BackupFileFailure extends Error {
  constructor(options?: ErrorOptions) {
    super(m.backup_export_failed(), options)
    this.name = 'BackupFileFailure'
  }
}

export function rejectionMessage(reason: BackupRejectionReason): string {
  switch (reason) {
    case 'invalid-json':
      return m.backup_rejected_invalid_json()
    case 'wrong-format':
      return m.backup_rejected_wrong_format()
    case 'newer-version':
      return m.backup_rejected_newer_version()
    case 'invalid-content':
      return m.backup_rejected_invalid_content()
    case 'duplicate-number':
      return m.backup_rejected_duplicate_number()
    case 'content-hash-mismatch':
      return m.backup_rejected_content_hash_mismatch()
    case 'missing-profile-version':
      return m.backup_rejected_missing_profile_version()
  }
}

function stepLabel(step: ImportStep): string {
  switch (step) {
    case 'profile-versions':
      return m.backup_step_profile_versions()
    case 'archive':
      return m.backup_step_archive()
    case 'preferences':
      return m.backup_step_preferences()
  }
}

/** The local calendar date of an export, for dated file names. */
function exportDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Reports a finished import; returns the outcome so callers can switch the interface language. */
export function reportImportOutcome(outcome: ImportOutcome) {
  if (outcome.status === 'storage-failed') {
    toast.add({
      title: m.backup_import_incomplete(),
      description: m.backup_import_storage_failed({
        completed:
          outcome.completed.length > 0
            ? outcome.completed.map(stepLabel).join(', ')
            : m.backup_step_nothing(),
      }),
      type: 'error',
    })
    return
  }
  toast.add({
    title: m.backup_imported(),
    description: m.backup_imported_summary({
      added: String(outcome.addedInvoices),
      skipped: String(outcome.skippedNumbers.length),
      versions: String(outcome.addedProfileVersions),
    }),
    type: 'success',
  })
}

export function createBackupHooks({
  backups,
  download,
  filename,
  invalidate,
}: {
  backups: Backups
  download: BackupFileDownload
  filename: (kind: BackupKind, date: string) => string
  /** Refreshes every view of the imported data. */
  invalidate: () => Promise<void>
}) {
  /** Export and the reviewed, confirmed import of one kind of Backup. */
  function useBackup(
    kind: BackupKind,
    {
      onImported = reportImportOutcome,
    }: { onImported?: (outcome: ImportOutcome) => void | Promise<void> } = {},
  ) {
    const [state, setState] = useState<BackupImportState>({ status: 'idle' })

    async function exportBackup() {
      try {
        const contents =
          kind === 'archive'
            ? await backups.exportArchive()
            : await backups.exportFull()
        if (contents === null) {
          toast.add({ title: m.backup_archive_empty(), type: 'info' })
          return
        }
        download(contents, filename(kind, exportDate(new Date())))
      } catch (error) {
        if (
          !isBackupStorageFailure(error) &&
          !(error instanceof BackupFileFailure)
        )
          throw error
        toast.add({
          title: m.backup_export_failed(),
          description: error.message,
          type: 'error',
        })
        return
      }
      toast.add({
        title: m.backup_exported(),
        description: m.backup_sensitive(),
        type: 'success',
      })
    }

    async function chooseFile(file: File) {
      setState({ status: 'reading' })
      let text: string
      try {
        text = await file.text()
      } catch (error) {
        if (!(error instanceof DOMException)) throw error
        setState({ status: 'idle' })
        toast.add({ title: m.backup_read_failed(), type: 'error' })
        return
      }
      try {
        const planning = await backups.planImport(kind, text)
        if (planning.status === 'rejected') {
          setState({ status: 'idle' })
          toast.add({
            title: m.backup_rejected(),
            description: rejectionMessage(planning.reason),
            type: 'error',
          })
          return
        }
        setState({ status: 'planned', plan: planning.plan })
      } catch (error) {
        setState({ status: 'idle' })
        if (!isBackupStorageFailure(error)) throw error
        toast.add({
          title: m.backup_rejected(),
          description: error.message,
          type: 'error',
        })
      }
    }

    function cancel() {
      if (state.status !== 'planned') return
      setState({ status: 'idle' })
      if (!state.plan.summary.unchanged)
        toast.add({ title: m.backup_canceled(), type: 'info' })
    }

    async function confirm() {
      if (state.status !== 'planned') return
      const plan = state.plan
      setState({ status: 'applying', plan })
      try {
        const outcome = await backups.applyImport(plan)
        await invalidate()
        await onImported(outcome)
      } finally {
        setState({ status: 'idle' })
      }
    }

    return { state, exportBackup, chooseFile, cancel, confirm }
  }

  return { useBackup }
}
