import * as m from '@/paraglide/messages'
import type {
  BusinessProfileDraft,
  BusinessValidation,
} from './validation-contract'
import type {
  InvoiceDocument,
  InvoicePdfCapability,
  InvoicePdfDownload,
} from './generation-contract'
import type { InvoiceVersion } from './invoice-archive-contract'

/** Re-renders a stored version; a missing profile version falls back to the current profile. */
export function createArchiveVersionDownload({
  pdf,
  download,
  validation,
  loadProfileVersion,
  loadCurrentProfile,
}: {
  pdf: InvoicePdfCapability
  download: InvoicePdfDownload
  validation: BusinessValidation
  loadProfileVersion: (id: string) => Promise<BusinessProfileDraft | null>
  loadCurrentProfile: () => Promise<BusinessProfileDraft | null>
}) {
  return async function downloadArchiveVersion(
    version: InvoiceVersion,
  ): Promise<string> {
    const profileDraft =
      (await loadProfileVersion(version.profileVersionId)) ??
      (await loadCurrentProfile())
    const profile = profileDraft
      ? validation.validateBusinessProfile(profileDraft)
      : null
    if (!profile?.valid) throw new Error(m.archive_render_failed())
    const document: InvoiceDocument = {
      profile: profile.data,
      invoice: version.invoice,
      totals: version.totals,
      language: version.language,
    }
    const bytes = await pdf.render(document)
    let filename: string = m.pdf_filename(
      {
        number: document.invoice.draft.number.replace(/[^a-zA-Z0-9_-]/g, '_'),
        date: document.invoice.draft.date,
      },
      { locale: version.language },
    )
    if (version.version > 1)
      filename = filename.replace(/\.pdf$/i, `-v${version.version}.pdf`)
    download(bytes, filename)
    return filename
  }
}

/** Latest version's editable fields become the working Invoice Draft (original date kept). */
export function invoiceVersionToDraft(version: InvoiceVersion) {
  return { ...version.invoice.draft }
}
