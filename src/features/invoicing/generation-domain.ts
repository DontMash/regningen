import type {
  BusinessProfileDraft,
  BusinessValidation,
  EntryLanguage,
  InvoiceValidationInput,
} from './validation-contract'
import type {
  InvoiceDocument,
  InvoiceGeneration,
  InvoiceGenerationHooks,
  InvoicePdfCapability,
  InvoiceValidationOutcome,
} from './generation-contract'
import { calculateInvoiceTotals } from './validation-domain'

export function createInvoiceGeneration(
  validation: BusinessValidation,
  pdf: InvoicePdfCapability,
): InvoiceGeneration {
  // Synchronous core shared by generate and validate: generate must reach
  // pdf.render in the same tick so callers can observe a started render.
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
    async generate(profile, invoice, language, hooks?: InvoiceGenerationHooks) {
      const outcome = validateSync(profile, invoice, language)
      if (outcome.status === 'invalid') return outcome
      const document = outcome.document
      // A validated invoice is reported before rendering, so archiving never
      // depends on PDF capability success and is never rolled back on failure.
      if (hooks?.onValidated) await hooks.onValidated(document)
      const bytes = await pdf.render(document)
      return {
        status: 'generated',
        bytes,
        number: document.invoice.draft.number,
        date: document.invoice.draft.date,
        document,
      }
    },
  }
}
