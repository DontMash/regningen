import type { InvoiceLanguagePreference } from '@/lib/invoice-language'
import type { ThemeMode } from '@/lib/theme-policy'
import { InvoiceArchiveFailure } from './invoice-archive-contract'
import type {
  InvoiceArchiveStorage,
  InvoiceRecord,
} from './invoice-archive-contract'
import { ProfileFailure } from './profile-contract'
import type { BusinessProfileVersion } from './profile-contract'
import type { BusinessProfileDraft, EntryLanguage } from './validation-contract'

/** The two Backups this module exports and imports; the Business Profile Backup keeps its own flow. */
export type BackupKind = 'archive' | 'full'

export type InterfaceLanguage = EntryLanguage

/** Everything outside the invoicing data that a reset deletes, except the Invoice Draft. */
export type BackupPreferences = {
  invoiceLanguage: InvoiceLanguagePreference
  interfaceLanguage: InterfaceLanguage
  theme: ThemeMode
  pdfNotifications: boolean
  acknowledgedReleaseNotes: string[]
}

/** Every Invoice with all versions, plus the Business Profile Versions they refer to. */
export type InvoiceArchiveBackup = {
  exportedAt: string
  invoices: InvoiceRecord[]
  profileVersions: BusinessProfileVersion[]
}

export type FullBackup = {
  exportedAt: string
  /** The Business Profile Backup part; null without a current Business Profile. */
  businessProfile: BusinessProfileDraft | null
  invoiceArchive: InvoiceArchiveBackup
  /** All Business Profile Versions, including ones no Invoice refers to. */
  profileVersions: BusinessProfileVersion[]
  currentProfileVersionId?: string
  preferences: BackupPreferences
}

export type DecodedBackup =
  | { kind: 'archive'; backup: InvoiceArchiveBackup }
  | { kind: 'full'; backup: FullBackup }

export type BackupRejectionReason =
  | 'invalid-json'
  | 'wrong-format'
  | 'newer-version'
  | 'invalid-content'
  | 'duplicate-number'
  | 'content-hash-mismatch'
  | 'missing-profile-version'

export type BackupDecoding =
  | { status: 'decoded'; decoded: DecodedBackup }
  | { status: 'rejected'; reason: BackupRejectionReason }

/** Structural encoding and decoding of Backup files; package-specific schema work stays behind it. */
export interface BackupFormat {
  encode: (decoded: DecodedBackup) => string
  /** Decodes only the format of the given kind; parts are decoded like their standalone Backups. */
  decode: (kind: BackupKind, text: string) => BackupDecoding
}

export type ProfileHistory = {
  profileVersions: BusinessProfileVersion[]
  currentVersionId?: string
}

/** Append-only Business Profile Version history. Failures reject with ProfileFailure. */
export interface BackupProfileStore {
  load: () => Promise<ProfileHistory>
  /** Adds versions with unknown ids; makes `adoptCurrentId` current only while none is. */
  add: (
    versions: BusinessProfileVersion[],
    adoptCurrentId?: string,
  ) => Promise<void>
}

/** What a Backup holds of this browser's database, or what a file brings into it. */
export type BackupData = {
  invoices: InvoiceRecord[]
  /** Every Business Profile Version, including ones no Invoice refers to. */
  profileVersions: BusinessProfileVersion[]
  currentProfileVersionId?: string
}

/** What an import would add; numbers that exist here, active or trashed, are skipped. */
export type BackupDataPlan = {
  invoices: InvoiceRecord[]
  profileVersions: BusinessProfileVersion[]
  /** Numbers that already exist here, in file order. */
  skippedNumbers: string[]
  /** The file's current Business Profile, adopted only while none is current here. */
  adoptCurrentProfileVersionId?: string
  /** A different local current Business Profile is kept instead of the file's. */
  keepsLocalProfile: boolean
}

export type BackupDataPlanning =
  | { status: 'planned'; plan: BackupDataPlan }
  | {
      status: 'rejected'
      reason: Extract<
        BackupRejectionReason,
        'duplicate-number' | 'content-hash-mismatch' | 'missing-profile-version'
      >
    }

export type ImportedData = {
  addedInvoices: number
  addedProfileVersions: number
  /** The plan's skipped numbers plus any archived here since planning. */
  skippedNumbers: string[]
}

/**
 * The database half of the Backups. Each operation is one transaction;
 * expected failures reject with BackupStoreFailure.
 */
export interface BackupStore {
  exportData: () => Promise<BackupData>
  /** Checks integrity and references against this browser's data; writes nothing. */
  planImport: (data: BackupData) => Promise<BackupDataPlanning>
  /** Adds everything in one transaction, or nothing. */
  applyImport: (plan: BackupDataPlan) => Promise<ImportedData>
}

export class BackupStoreFailure extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'BackupStoreFailure'
  }
}

/** The preferences as stored in this browser. Failures reject with BackupPreferenceFailure. */
export interface BackupPreferenceStore {
  load: () => Promise<BackupPreferences>
  /** Stores the preferences except the interface language, which the caller switches. */
  save: (preferences: BackupPreferences) => Promise<void>
}

export class BackupPreferenceFailure extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'BackupPreferenceFailure'
  }
}

/** Expected storage failures end a Backup operation with a report; defects propagate. */
export function isBackupStorageFailure(error: unknown): error is Error {
  return (
    error instanceof InvoiceArchiveFailure ||
    error instanceof ProfileFailure ||
    error instanceof BackupStoreFailure ||
    error instanceof BackupPreferenceFailure
  )
}

/** Preferences an import can change; the notification preference always stays local. */
export type PreferenceChange = Exclude<
  keyof BackupPreferences,
  'pdfNotifications'
>

export type ImportSummary = {
  addedInvoices: number
  addedTrashedInvoices: number
  addedProfileVersions: number
  /** Numbers that already exist here, active or trashed, in file order. */
  skippedNumbers: string[]
  /** Full Backup only: the file's current Business Profile becomes the current one. */
  adoptsCurrentProfile: boolean
  /** Full Backup only: a local current Business Profile is kept instead of the file's. */
  keepsLocalProfile: boolean
  changedPreferences: PreferenceChange[]
  /** Nothing would be written. */
  unchanged: boolean
}

export type ImportPlan = {
  kind: BackupKind
  summary: ImportSummary
  invoices: InvoiceRecord[]
  profileVersions: BusinessProfileVersion[]
  adoptCurrentProfileVersionId?: string
  /** Full Backup only: the preferences to store afterwards. */
  preferences?: BackupPreferences
}

export type ImportPlanning =
  | { status: 'planned'; plan: ImportPlan }
  | { status: 'rejected'; reason: BackupRejectionReason }

export type ImportStep = 'profile-versions' | 'archive' | 'preferences'

export type ImportOutcome =
  | {
      status: 'imported'
      addedInvoices: number
      addedProfileVersions: number
      skippedNumbers: string[]
      /** Set when the import changed the interface language; the caller switches to it. */
      interfaceLanguage?: InterfaceLanguage
    }
  | {
      status: 'storage-failed'
      /** Steps that were written before the failure; nothing is rolled back. */
      completed: ImportStep[]
      failedStep: ImportStep
      cause: Error
    }

export interface Backups {
  /** The Invoice Archive Backup text, or null while the archive (including the Trash) is empty. */
  exportArchive: () => Promise<string | null>
  /** The Full Backup text; always available, with absent parts left empty. */
  exportFull: () => Promise<string>
  /** Checks the whole file against this browser's data without writing anything. */
  planImport: (kind: BackupKind, text: string) => Promise<ImportPlanning>
  /** Writes Business Profile Versions, then the archive, then the preferences. */
  applyImport: (plan: ImportPlan) => Promise<ImportOutcome>
}

export type BackupCollaborators = {
  archive: InvoiceArchiveStorage
  profiles: BackupProfileStore
  /** Full Backup preferences; required for the 'full' kind only. */
  preferences: BackupPreferenceStore
  format: BackupFormat
  hash: (value: unknown) => Promise<string>
  now: () => string
}
