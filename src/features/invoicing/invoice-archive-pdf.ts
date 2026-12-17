import * as m from '@/paraglide/messages'
import type {
  BusinessProfileDraft,
  BusinessValidation,
  EntryLanguage,
} from './validation-contract'
import type {
  InvoiceDocument,
  InvoicePdfCapability,
} from './generation-contract'
import type { ArchiveVersionPdf } from './invoice-archive-contract'
import { archivedPdfFilename } from './invoice-archive-domain'

/** Renders archived versions for Download and Print alike. */
export function createArchiveVersionPdf({
  pdf,
  validation,
  loadProfileVersion,
  loadCurrentProfile,
  invoiceLanguage,
}: {
  pdf: InvoicePdfCapability
  validation: BusinessValidation
  loadProfileVersion: (id: string) => Promise<BusinessProfileDraft | null>
  loadCurrentProfile: () => Promise<BusinessProfileDraft | null>
  /** The Invoice Language when rendering; archived versions do not fix it. */
  invoiceLanguage: () => EntryLanguage
}) {
  /** Render failures reject with InvoicePdfFailure; a missing or incomplete profile is an outcome. */
  const renderArchiveVersion: ArchiveVersionPdf = async (version) => {
    const profileDraft =
      (await loadProfileVersion(version.profileVersionId)) ??
      (await loadCurrentProfile())
    const profile = profileDraft
      ? validation.validateBusinessProfile(profileDraft)
      : null
    if (!profile?.valid) return { status: 'profile-invalid' }
    const language = invoiceLanguage()
    const document: InvoiceDocument = {
      profile: profile.data,
      invoice: version.invoice,
      totals: version.totals,
      language,
    }
    const bytes = await pdf.render(document)
    const filename = archivedPdfFilename(version, (parts) =>
      m.pdf_filename(parts, { locale: language }),
    )
    return { status: 'rendered', bytes, filename }
  }
  return renderArchiveVersion
}
