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
  | 'share'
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
export type InvoiceValidationOutcome =
  | InvalidInvoiceOutcome
  | {
      status: 'valid'
      document: InvoiceDocument
    }
export type InvoiceGeneration = {
  /** Validate inputs and return the normalized document; never add unfinished positions.
   * Only a valid document can be archived or rendered.
   */
  validate: (
    profile: BusinessProfileDraft,
    invoice: InvoiceValidationInput,
    language: EntryLanguage,
  ) => Promise<InvoiceValidationOutcome>
  /** Render a validated document to PDF bytes. Known capability failures and
   * unexpected defects reject rather than claim success.
   */
  render: (document: InvoiceDocument) => Promise<Uint8Array>
}
export type InvoicePdfDownload = (bytes: Uint8Array, filename: string) => void

/**
 * How a Print ended: the share menu was used, dismissed, or refused because the
 * tap that asked for it is no longer recent enough to open the share menu.
 */
export type PdfPrintOutcome = 'shared' | 'dismissed' | 'needs-gesture'

/** Hands a PDF to the device's share menu, which offers printing on mobile devices. */
export type InvoicePdfPrint = {
  /** Whether Print is offered: a mobile device whose browser can share a PDF file. */
  isAvailable: () => boolean
  /** Any failure other than the outcomes rejects with InvoicePdfFailure('share'). */
  print: (bytes: Uint8Array, filename: string) => Promise<PdfPrintOutcome>
}
