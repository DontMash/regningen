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

export function createBackups({
  archive,
  profiles,
  preferences,
  format,
  hash,
  now,
}: BackupCollaborators): Backups {
  async function archiveBackup(
    history: BusinessProfileVersion[],
  ): Promise<InvoiceArchiveBackup> {
    const invoices = (await archive.load()) ?? []
    const referenced = new Set(
      invoices.flatMap((record) =>
        record.versions.map((version) => version.profileVersionId),
      ),
    )
    return {
      exportedAt: now(),
      invoices,
      profileVersions: history.filter((version) => referenced.has(version.id)),
    }
  }

  /** Whole-file checks the format cannot express: identity, integrity and references. */
  async function verify(
    invoices: InvoiceRecord[],
    fileVersions: BusinessProfileVersion[],
    localVersions: BusinessProfileVersion[],
  ) {
    const numbers = new Set<string>()
    for (const record of invoices) {
      if (numbers.has(record.number)) return 'duplicate-number' as const
      numbers.add(record.number)
    }
    const knownProfiles = new Set(
      [...fileVersions, ...localVersions].map((version) => version.id),
    )
    for (const record of invoices) {
      for (const version of record.versions) {
        // Same canonical input as archive creation; the Invoice Language is not archived content.
        const contentHash = await hash({
          invoice: version.invoice,
          profileVersionId: version.profileVersionId,
        })
        if (contentHash !== version.contentHash)
          return 'content-hash-mismatch' as const
        if (!knownProfiles.has(version.profileVersionId))
          return 'missing-profile-version' as const
      }
    }
    return null
  }

  async function planDecoded(decoded: DecodedBackup): Promise<ImportPlanning> {
    const importedArchive =
      decoded.kind === 'archive'
        ? decoded.backup
        : decoded.backup.invoiceArchive
    const fileVersions =
      decoded.kind === 'archive'
        ? importedArchive.profileVersions
        : [
            ...decoded.backup.profileVersions,
            ...importedArchive.profileVersions.filter(
              (version) =>
                !decoded.backup.profileVersions.some(
                  (entry) => entry.id === version.id,
                ),
            ),
          ]
    const history = await profiles.load()
    const rejection = await verify(
      importedArchive.invoices,
      fileVersions,
      history.profileVersions,
    )
    if (rejection) return { status: 'rejected', reason: rejection }

    const localNumbers = new Set(
      ((await archive.load()) ?? []).map((record) => record.number),
    )
    const invoices = importedArchive.invoices.filter(
      (record) => !localNumbers.has(record.number),
    )
    const skippedNumbers = importedArchive.invoices
      .filter((record) => localNumbers.has(record.number))
      .map((record) => record.number)
    const localProfileIds = new Set(
      history.profileVersions.map((version) => version.id),
    )
    const profileVersions = fileVersions.filter(
      (version) => !localProfileIds.has(version.id),
    )

    const plan: ImportPlan = {
      kind: decoded.kind,
      invoices,
      profileVersions,
      summary: {
        addedInvoices: invoices.length,
        addedTrashedInvoices: invoices.filter(
          (record) => record.deletedAt != null,
        ).length,
        addedProfileVersions: profileVersions.length,
        skippedNumbers,
        adoptsCurrentProfile: false,
        keepsLocalProfile: false,
        changedPreferences: [],
        unchanged: false,
      },
    }

    if (decoded.kind === 'full') {
      const imported = decoded.backup
      if (imported.currentProfileVersionId !== undefined) {
        if (history.currentVersionId === undefined) {
          plan.adoptCurrentProfileVersionId = imported.currentProfileVersionId
          plan.summary.adoptsCurrentProfile = true
        } else if (
          history.currentVersionId !== imported.currentProfileVersionId
        ) {
          plan.summary.keepsLocalProfile = true
        }
      }
      const local = await preferences.load()
      const next = mergePreferences(local, imported.preferences)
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
      plan.invoices.length === 0 &&
      plan.profileVersions.length === 0 &&
      !plan.summary.adoptsCurrentProfile &&
      plan.preferences === undefined
    return { status: 'planned', plan }
  }

  return {
    async exportArchive() {
      const backup = await archiveBackup(
        (await profiles.load()).profileVersions,
      )
      if (backup.invoices.length === 0) return null
      return format.encode({ kind: 'archive', backup })
    },

    async exportFull() {
      const history = await profiles.load()
      const current = history.profileVersions.find(
        (version) => version.id === history.currentVersionId,
      )
      return format.encode({
        kind: 'full',
        backup: {
          exportedAt: now(),
          businessProfile: current?.profile ?? null,
          invoiceArchive: await archiveBackup(history.profileVersions),
          profileVersions: history.profileVersions,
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
      let step: ImportStep = 'profile-versions'
      let addedInvoices = 0
      const skippedNumbers = [...plan.summary.skippedNumbers]
      try {
        if (
          plan.profileVersions.length > 0 ||
          plan.adoptCurrentProfileVersionId !== undefined
        ) {
          await profiles.add(
            plan.profileVersions,
            plan.adoptCurrentProfileVersionId,
          )
          completed.push(step)
        }
        step = 'archive'
        if (plan.invoices.length > 0) {
          // Re-read so a number archived since planning is skipped, never replaced.
          const records = (await archive.load()) ?? []
          const numbers = new Set(records.map((record) => record.number))
          const added = plan.invoices.filter(
            (record) => !numbers.has(record.number),
          )
          skippedNumbers.push(
            ...plan.invoices
              .filter((record) => numbers.has(record.number))
              .map((record) => record.number),
          )
          if (added.length > 0) await archive.save([...records, ...added])
          addedInvoices = added.length
          completed.push(step)
        }
        step = 'preferences'
        if (plan.preferences) {
          await preferences.save(plan.preferences)
          completed.push(step)
        }
      } catch (error) {
        if (!isBackupStorageFailure(error)) throw error
        return {
          status: 'storage-failed',
          completed,
          failedStep: step,
          cause: error,
        }
      }
      return {
        status: 'imported',
        addedInvoices,
        addedProfileVersions: completed.includes('profile-versions')
          ? plan.profileVersions.length
          : 0,
        skippedNumbers,
        ...(plan.summary.changedPreferences.includes('interfaceLanguage') &&
        plan.preferences
          ? { interfaceLanguage: plan.preferences.interfaceLanguage }
          : {}),
      }
    },
  }
}
