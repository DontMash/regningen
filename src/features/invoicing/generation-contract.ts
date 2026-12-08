import type {
  BusinessProfile,
  BusinessProfileDraft,
  EntryLanguage,
  InvoiceTotals,
  InvoiceValidationInput,
  ValidatedInvoice,
  ValidationFailure,
} from './validation-contract'

/** Only the generation operation supplies this normalized, business-valid document. */
export type InvoiceDocument = {
  profile: BusinessProfile
  invoice: ValidatedInvoice
  totals: InvoiceTotals
  language: EntryLanguage
}

/** Browser-local PDF capability. Format failures retain their underlying cause. */
export type InvoicePdfCapability = {
  render: (document: InvoiceDocument) => Promise<Uint8Array>
}
export type PdfFailureReason =
  | 'unavailable'
  | 'characters'
  | 'business-name'
  | 'service'
  | 'addresses'
  | 'subject'
  | 'description'
  | 'positions'
  | 'invoice'
export class InvoicePdfFailure extends Error {
  constructor(
    readonly reason: PdfFailureReason,
    options?: ErrorOptions,
  ) {
    super(`Invoice PDF capability: ${reason}`, options)
    this.name = 'InvoicePdfFailure'
  }
}
export type InvalidInvoiceOutcome = {
  status: 'invalid'
  profileFailures: ValidationFailure[]
  invoiceFailures: ValidationFailure[]
}
export type InvoiceGenerationOutcome =
  | InvalidInvoiceOutcome
  | {
      status: 'generated'
      bytes: Uint8Array
      number: string
      date: string
      /** Normalized document, also exposed so validated invoices can be archived. */
      document: InvoiceDocument
    }
export type InvoiceValidationOutcome =
  | InvalidInvoiceOutcome
  | {
      status: 'valid'
      /** Normalized document, exposed so a validated invoice can be archived
       * without rendering or downloading a PDF. */
      document: InvoiceDocument
    }
export type InvoiceGenerationHooks = {
  /** Invoked with the normalized document after validation success, before PDF
   * rendering, so a validated invoice can be archived even when rendering fails.
   */
  onValidated?: (document: InvoiceDocument) => void | Promise<void>
}
export type InvoiceGeneration = {
  /** Reject invalid inputs before invoking PDF rendering; never add unfinished positions.
   * Known capability failures and unexpected defects reject rather than claim success.
   */
  generate: (
    profile: BusinessProfileDraft,
    invoice: InvoiceValidationInput,
    language: EntryLanguage,
    hooks?: InvoiceGenerationHooks,
  ) => Promise<InvoiceGenerationOutcome>
  /** Validate inputs and return the normalized document without any PDF rendering,
   * so a valid invoice can be archived on its own.
   */
  validate: (
    profile: BusinessProfileDraft,
    invoice: InvoiceValidationInput,
    language: EntryLanguage,
  ) => Promise<InvoiceValidationOutcome>
}
export type InvoicePdfDownload = (bytes: Uint8Array, filename: string) => void
