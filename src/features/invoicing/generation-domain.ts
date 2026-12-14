import type {
  BusinessProfileDraft,
  BusinessValidation,
  EntryLanguage,
  InvoiceValidationInput,
} from './validation-contract'
import type {
  InvoiceDocument,
  InvoiceGeneration,
  InvoicePdfCapability,
  InvoiceValidationOutcome,
} from './generation-contract'
import { calculateInvoiceTotals } from './validation-domain'

export function createInvoiceGeneration(
  validation: BusinessValidation,
  pdf: InvoicePdfCapability,
): InvoiceGeneration {
  function validateSync(
    profile: BusinessProfileDraft,
    invoice: InvoiceValidationInput,
    language: EntryLanguage,
  ): InvoiceValidationOutcome {
    const issuer = validation.validateBusinessProfile(profile)
    const validated = validation.validateInvoice(invoice)
    if (!issuer.valid || !validated.valid)
      return {
        status: 'invalid',
        profileFailures: issuer.valid ? [] : issuer.failures,
        invoiceFailures: validated.valid ? [] : validated.failures,
      }
    const document: InvoiceDocument = {
      profile: issuer.data,
      invoice: validated.data,
      totals: calculateInvoiceTotals(
        validated.data.positions.map((position) => position.grossAmount),
        validated.data.draft.rate,
      ),
      language,
    }
    return { status: 'valid', document }
  }

  return {
    validate: async (profile, invoice, language) =>
      validateSync(profile, invoice, language),
    render: (document) => pdf.render(document),
  }
}
