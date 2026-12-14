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
import type { ArchiveVersionDownload } from './invoice-archive-contract'
import { archivedPdfFilename } from './invoice-archive-domain'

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
  /** Render failures reject with InvoicePdfFailure; a missing or incomplete profile is an outcome. */
  const downloadArchiveVersion: ArchiveVersionDownload = async (version) => {
    const profileDraft =
      (await loadProfileVersion(version.profileVersionId)) ??
      (await loadCurrentProfile())
    const profile = profileDraft
      ? validation.validateBusinessProfile(profileDraft)
      : null
    if (!profile?.valid) return { status: 'profile-invalid' }
    const document: InvoiceDocument = {
      profile: profile.data,
      invoice: version.invoice,
      totals: version.totals,
      language: version.language,
    }
    const bytes = await pdf.render(document)
    const filename = archivedPdfFilename(version, (parts) =>
      m.pdf_filename(parts, { locale: version.language }),
    )
    download(bytes, filename)
    return { status: 'downloaded', filename }
  }
  return downloadArchiveVersion
}
