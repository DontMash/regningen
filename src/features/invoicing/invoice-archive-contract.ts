import type {
  EntryLanguage,
  InvoiceTotals,
  ValidatedInvoice,
} from './validation-contract'
import type { InvoiceDocument } from './generation-contract'

/** One archived state of an issued Invoice, referenced by the profile version it was created with. */
export type InvoiceVersion = {
  version: number
  createdAt: string
  contentHash: string
  language: EntryLanguage
  profileVersionId: string
  invoice: ValidatedInvoice
  totals: InvoiceTotals
}

/** Archive entry keyed by invoice number; soft-deleted records stay in the trash view. */
export type InvoiceRecord = {
  number: string
  versions: InvoiceVersion[]
  deletedAt?: string
}

export type ArchiveFilter = 'active' | 'trash'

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

/** Content hash over canonical JSON; injected so tests can substitute a deterministic hash. */
export type ContentHash = (value: unknown) => Promise<string>

/** Whole-archive storage adapter; the caller sequences reads and writes. */
export interface InvoiceArchiveStorage {
  load: () => Promise<InvoiceRecord[] | null>
  save: (records: InvoiceRecord[]) => Promise<void>
}

export interface InvoiceArchive {
  /** Appends a version when content changed, creates the record otherwise; identical content is a no-op. */
  recordCreation: (
    document: InvoiceDocument,
    profileVersionId: string,
  ) => Promise<RecordCreation>
  /** Latest version per record, sorted by last activity descending. */
  list: (filter: ArchiveFilter) => Promise<InvoiceRecord[]>
  get: (number: string) => Promise<InvoiceRecord | null>
  softDelete: (number: string) => Promise<InvoiceRecord | null>
  restore: (number: string) => Promise<InvoiceRecord | null>
  deletePermanently: (number: string) => Promise<boolean>
  /** Next free number derived from the highest numeric suffix across active and trashed records. */
  nextNumber: (maxLength: number) => Promise<string | null>
}
