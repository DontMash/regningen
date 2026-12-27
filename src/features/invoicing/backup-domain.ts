import type {
  BackupCollaborators,
  BackupData,
  BackupDataPlan,
  BackupDataPlanning,
  BackupKind,
  BackupPreferences,
  Backups,
  DecodedBackup,
  ImportOutcome,
  ImportPlan,
  ImportPlanning,
  ImportStep,
  InvoiceArchiveBackup,
  PreferenceChange,
} from './backup-contract'
import { isBackupStorageFailure } from './backup-contract'
import { contentHashInput } from './invoice-archive-domain'
import type { InvoiceRecord } from './invoice-archive-contract'
import type { BusinessProfileVersion } from './profile-contract'

const IMPORTED_PREFERENCES: PreferenceChange[] = [
  'invoiceLanguage',
  'interfaceLanguage',
  'theme',
]

function mergePreferences(
  local: BackupPreferences,
  imported: BackupPreferences,
): BackupPreferences {
  return {
    invoiceLanguage: imported.invoiceLanguage,
    interfaceLanguage: imported.interfaceLanguage,
    theme: imported.theme,
    // Notifications depend on this browser's permission, so the local choice stays.
    pdfNotifications: local.pdfNotifications,
    acknowledgedReleaseNotes: [
      ...new Set([
        ...local.acknowledgedReleaseNotes,
        ...imported.acknowledgedReleaseNotes,
      ]),
    ],
  }
}

/** The Business Profile Versions the Invoices refer to. */
function referencedVersions(
  invoices: InvoiceRecord[],
  versions: BusinessProfileVersion[],
) {
  const referenced = new Set(
    invoices.flatMap((record) =>
      record.versions.map((version) => version.profileVersionId),
    ),
  )
  return versions.filter((version) => referenced.has(version.id))
}

function archiveBackupOf(
  data: BackupData,
  exportedAt: string,
): InvoiceArchiveBackup {
  return {
    exportedAt,
    invoices: data.invoices,
    profileVersions: referencedVersions(data.invoices, data.profileVersions),
  }
}

/** The database part of a decoded file, with every Business Profile Version it holds. */
function dataOf(decoded: DecodedBackup): BackupData {
  if (decoded.kind === 'archive')
    return {
      invoices: decoded.backup.invoices,
      profileVersions: decoded.backup.profileVersions,
    }
  const { invoiceArchive, profileVersions, currentProfileVersionId } =
    decoded.backup
  const known = new Set(profileVersions.map((version) => version.id))
  return {
    invoices: invoiceArchive.invoices,
    profileVersions: [
      ...profileVersions,
      ...invoiceArchive.profileVersions.filter(
        (version) => !known.has(version.id),
      ),
    ],
    ...(currentProfileVersionId === undefined
      ? {}
      : { currentProfileVersionId }),
  }
}

/**
 * Checks of a file that need no data of this browser: unique numbers and the
 * content hash of every version. Slow, so it runs before any transaction.
 */
export async function checkBackupIntegrity(
  invoices: InvoiceRecord[],
  hash: (value: unknown) => Promise<string>,
): Promise<'duplicate-number' | 'content-hash-mismatch' | null> {
  const numbers = new Set<string>()
  for (const record of invoices) {
    if (numbers.has(record.number)) return 'duplicate-number'
    numbers.add(record.number)
  }
  for (const record of invoices)
    for (const version of record.versions)
      if (
        (await hash(
          contentHashInput(version.invoice, version.profileVersionId),
        )) !== version.contentHash
      )
        return 'content-hash-mismatch'
  return null
}

/**
 * What a file adds to this browser's data: Invoices and Business Profile
 * Versions it does not have yet, and the file's current Business Profile only
 * while none is current here. Never replaces or changes local data.
 */
export function planBackupData(
  data: BackupData,
  local: {
    numbers: ReadonlySet<string>
    profileVersionIds: ReadonlySet<string>
    currentProfileVersionId?: string
  },
): BackupDataPlanning {
  const fileVersionIds = new Set(data.profileVersions.map(({ id }) => id))
  for (const record of data.invoices)
    for (const version of record.versions)
      if (
        !fileVersionIds.has(version.profileVersionId) &&
        !local.profileVersionIds.has(version.profileVersionId)
      )
        return { status: 'rejected', reason: 'missing-profile-version' }
  const plan: BackupDataPlan = {
    invoices: data.invoices.filter(
      (record) => !local.numbers.has(record.number),
    ),
    profileVersions: data.profileVersions.filter(
      (version) => !local.profileVersionIds.has(version.id),
    ),
    skippedNumbers: data.invoices
      .filter((record) => local.numbers.has(record.number))
      .map((record) => record.number),
    keepsLocalProfile: false,
  }
  if (data.currentProfileVersionId !== undefined) {
    if (local.currentProfileVersionId === undefined)
      plan.adoptCurrentProfileVersionId = data.currentProfileVersionId
    else if (local.currentProfileVersionId !== data.currentProfileVersionId)
      plan.keepsLocalProfile = true
  }
  return { status: 'planned', plan }
}

/** Page-side Backups: files and preferences here, the database half in one transaction each. */
export function createBackups({
  store,
  preferences,
  format,
  now,
}: BackupCollaborators): Backups {
  async function planDecoded(decoded: DecodedBackup): Promise<ImportPlanning> {
    const planning = await store.planImport(dataOf(decoded))
    if (planning.status === 'rejected') return planning
    const data = planning.plan
    const plan: ImportPlan = {
      kind: decoded.kind,
      data,
      summary: {
        addedInvoices: data.invoices.length,
        addedTrashedInvoices: data.invoices.filter(
          (record) => record.deletedAt != null,
        ).length,
        addedProfileVersions: data.profileVersions.length,
        skippedNumbers: data.skippedNumbers,
        adoptsCurrentProfile: data.adoptCurrentProfileVersionId !== undefined,
        keepsLocalProfile: data.keepsLocalProfile,
        changedPreferences: [],
        unchanged: false,
      },
    }

    if (decoded.kind === 'full') {
      const local = await preferences.load()
      const next = mergePreferences(local, decoded.backup.preferences)
      plan.summary.changedPreferences = IMPORTED_PREFERENCES.filter(
        (key) => local[key] !== next[key],
      )
      if (
        next.acknowledgedReleaseNotes.length !==
        local.acknowledgedReleaseNotes.length
      )
        plan.summary.changedPreferences.push('acknowledgedReleaseNotes')
      if (plan.summary.changedPreferences.length > 0) plan.preferences = next
    }

    plan.summary.unchanged =
      data.invoices.length === 0 &&
      data.profileVersions.length === 0 &&
      !plan.summary.adoptsCurrentProfile &&
      plan.preferences === undefined
    return { status: 'planned', plan }
  }

  return {
    async exportArchive() {
      const data = await store.exportData()
      if (data.invoices.length === 0) return null
      return format.encode({
        kind: 'archive',
        backup: archiveBackupOf(data, now()),
      })
    },

    async exportFull() {
      const data = await store.exportData()
      const exportedAt = now()
      const current = data.profileVersions.find(
        (version) => version.id === data.currentProfileVersionId,
      )
      return format.encode({
        kind: 'full',
        backup: {
          exportedAt,
          businessProfile: current?.profile ?? null,
          invoiceArchive: archiveBackupOf(data, exportedAt),
          profileVersions: data.profileVersions,
          ...(current ? { currentProfileVersionId: current.id } : {}),
          preferences: await preferences.load(),
        },
      })
    },

    async planImport(kind: BackupKind, text: string) {
      const decoding = format.decode(kind, text)
      if (decoding.status === 'rejected') return decoding
      return planDecoded(decoding.decoded)
    },

    async applyImport(plan: ImportPlan): Promise<ImportOutcome> {
      const completed: ImportStep[] = []
      let imported = {
        addedInvoices: 0,
        addedProfileVersions: 0,
        skippedNumbers: plan.summary.skippedNumbers,
      }
      const writesData =
        plan.data.invoices.length > 0 ||
        plan.data.profileVersions.length > 0 ||
        plan.data.adoptCurrentProfileVersionId !== undefined
      try {
        if (writesData) imported = await store.applyImport(plan.data)
      } catch (error) {
        if (!isBackupStorageFailure(error)) throw error
        return {
          status: 'storage-failed',
          completed,
          failedStep: 'profile-versions',
          cause: error,
        }
      }
      if (
        imported.addedProfileVersions > 0 ||
        plan.data.adoptCurrentProfileVersionId !== undefined
      )
        completed.push('profile-versions')
      if (imported.addedInvoices > 0) completed.push('archive')
      // Applied after the data has committed, so its failure is reported on its own.
      if (plan.preferences) {
        try {
          await preferences.save(plan.preferences)
        } catch (error) {
          if (!isBackupStorageFailure(error)) throw error
          return {
            status: 'storage-failed',
            completed,
            failedStep: 'preferences',
            cause: error,
          }
        }
      }
      return {
        status: 'imported',
        ...imported,
        ...(plan.summary.changedPreferences.includes('interfaceLanguage') &&
        plan.preferences
          ? { interfaceLanguage: plan.preferences.interfaceLanguage }
          : {}),
      }
    },
  }
}
