import type {
  ArchiveFilter,
  ArchiveListEntry,
  InvoiceRecord,
  RecordCreation,
} from '../invoice-archive-contract'
import type {
  BackupData,
  BackupDataPlan,
  BackupDataPlanning,
  ImportedData,
} from '../backup-contract'
import type { BusinessProfileVersion } from '../profile-contract'
import type {
  BusinessProfileDraft,
  InvoiceTotals,
  ValidatedInvoice,
} from '../validation-contract'

/**
 * Everything a page can ask its database worker. Each operation is one whole
 * change or read and runs as one transaction; the business decisions it needs
 * run in the worker, inside that transaction.
 */
export interface DatabaseOperations {
  loadCurrentProfile: (input: void) => Promise<BusinessProfileVersion | null>
  /** Appends a Business Profile Version and makes it current. */
  saveProfile: (
    profile: BusinessProfileDraft,
  ) => Promise<BusinessProfileVersion>
  /** Removes only the current pointer; the versions stay. */
  deleteCurrentProfile: (input: void) => Promise<void>
  loadProfileVersion: (id: string) => Promise<BusinessProfileDraft | null>

  archiveInvoice: (input: {
    invoice: ValidatedInvoice
    totals: InvoiceTotals
    profileVersionId: string
  }) => Promise<RecordCreation>
  listInvoices: (filter: ArchiveFilter) => Promise<ArchiveListEntry[]>
  findInvoice: (number: string) => Promise<InvoiceRecord | null>
  trashInvoice: (number: string) => Promise<InvoiceRecord | null>
  restoreInvoice: (number: string) => Promise<InvoiceRecord | null>
  deleteInvoice: (number: string) => Promise<boolean>
  markInvoiceIssued: (input: {
    number: string
    version: number
  }) => Promise<InvoiceRecord | null>
  nextInvoiceNumber: (maxLength: number) => Promise<string | null>

  exportAllData: (input: void) => Promise<BackupData>
  planImport: (data: BackupData) => Promise<BackupDataPlanning>
  applyImport: (plan: BackupDataPlan) => Promise<ImportedData>
  /** Deletes every row. */
  reset: (input: void) => Promise<void>
}

export type DatabaseOperation = keyof DatabaseOperations
export type DatabaseInput<TOperation extends DatabaseOperation> = Parameters<
  DatabaseOperations[TOperation]
>[0]
export type DatabaseResult<TOperation extends DatabaseOperation> = Awaited<
  ReturnType<DatabaseOperations[TOperation]>
>

/** What a committed change touched, announced to the other tabs. */
export type DatabaseTopic = 'business-profile' | 'invoices'

export type DatabaseRequest = {
  id: number
  operation: DatabaseOperation
  input: unknown
}

/**
 * - `unavailable`: the database cannot be opened, for example in private
 *   browsing, or another tab holds it for too long.
 * - `outdated`: a newer version of the app changed the schema; reload.
 * - `migration`: the schema could not be upgraded.
 * - `storage`: SQLite refused a read or write, including a broken constraint.
 * - `defect`: anything else, a programming error.
 */
export type DatabaseErrorKind =
  'unavailable' | 'outdated' | 'migration' | 'storage' | 'defect'

export type DatabaseResponse = { id: number } & (
  | { result: unknown }
  | { error: { kind: DatabaseErrorKind; message: string; code?: number } }
)

/** `code` is SQLite's extended result code, such as 787 for a foreign key violation. */
export class DatabaseError extends Error {
  constructor(
    public readonly kind: DatabaseErrorKind,
    message: string,
    options?: ErrorOptions & { code?: number },
  ) {
    super(message, options)
    this.name = 'DatabaseError'
    this.code = options?.code
  }

  readonly code?: number
}
