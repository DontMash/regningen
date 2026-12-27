import type { InvoiceTotals, ValidatedInvoice } from './validation-contract'
import type { InvoiceDocument } from './generation-contract'

export type InvoiceVersion = {
  version: number
  createdAt: string
  /** Time of the first PDF produced from this version; set once, never part of the content hash. */
  issuedAt?: string
  contentHash: string
  profileVersionId: string
  invoice: ValidatedInvoice
  totals: InvoiceTotals
}

export type InvoiceRecord = {
  number: string
  versions: InvoiceVersion[]
  deletedAt?: string
}

export type ArchiveFilter = 'active' | 'trash'

/** One list row: a record with its latest version and when it last changed. */
export type ArchiveListEntry = {
  record: InvoiceRecord
  latest: InvoiceVersion
  lastActivity: string
}

export type RecordCreation =
  | {
      status: 'created'
      kind: 'new' | 'version'
      record: InvoiceRecord
      version: InvoiceVersion
    }
  | { status: 'unchanged'; record: InvoiceRecord; version: InvoiceVersion }

/** Expected operational failures only. Arbitrary defects must retain their identity. */
export class InvoiceArchiveFailure extends Error {
  constructor(
    public readonly reason: 'storage' | 'representation' | 'reset',
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'InvoiceArchiveFailure'
  }
}

export type ArchiveVersionPdfOutcome =
  | { status: 'rendered'; bytes: Uint8Array; filename: string }
  /** Neither the referenced nor the current Business Profile can render the version. */
  | { status: 'profile-invalid' }

/** Re-renders an archived version; PDF failures reject with InvoicePdfFailure. */
export type ArchiveVersionPdf = (
  version: InvoiceVersion,
) => Promise<ArchiveVersionPdfOutcome>

export type ContentHash = (value: unknown) => Promise<string>

/** Whole-archive storage adapter; the caller sequences reads and writes. */
export interface InvoiceArchiveStorage {
  load: () => Promise<InvoiceRecord[] | null>
  save: (records: InvoiceRecord[]) => Promise<void>
}

/**
 * The archived Invoices in this browser. Each operation is one transaction
 * that every tab sees; expected failures reject with InvoiceArchiveFailure.
 */
export interface InvoiceStore {
  /** Appends a version when content changed, creates the record otherwise; identical content is a no-op. */
  recordCreation: (
    document: InvoiceDocument,
    profileVersionId: string,
  ) => Promise<RecordCreation>
  /** Records with their latest version, most recent activity first. */
  list: (filter: ArchiveFilter) => Promise<ArchiveListEntry[]>
  get: (number: string) => Promise<InvoiceRecord | null>
  softDelete: (number: string) => Promise<InvoiceRecord | null>
  restore: (number: string) => Promise<InvoiceRecord | null>
  /** Deletes the record with all its versions and positions. */
  deletePermanently: (number: string) => Promise<boolean>
  /** Records the first PDF of a version; later calls and unknown versions change nothing. */
  markIssued: (number: string, version: number) => Promise<InvoiceRecord | null>
  /** Next free number derived from the highest numeric suffix across active and trashed records. */
  nextNumber: (maxLength: number) => Promise<string | null>
}

/**
 * The PDF filename of an archived version: the localized name for its number
 * (made filename-safe) and date, with "-vN" from the second version on.
 */
export type ArchivedPdfFilename = (
  version: InvoiceVersion,
  localizedName: (parts: { number: string; date: string }) => string,
) => string

/** The localStorage archive, until the database replaces it. */
export type InvoiceArchive = InvoiceStore & { pdfFilename: ArchivedPdfFilename }
