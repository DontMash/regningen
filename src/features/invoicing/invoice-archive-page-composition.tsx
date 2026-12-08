import InvoiceArchivePage from './InvoiceArchivePage'
import { invoiceArchiveHooks } from './invoice-archive-composition'
import { createArchiveVersionDownload } from './invoice-archive-download'
import { invoicePdfCapability } from './pdf'
import { downloadInvoicePdf } from './pdf-download'
import { businessValidation } from './validation-composition'
import { loadProfileVersion } from './business-profile-query'
import { createBrowserBusinessProfileRepository } from './business-profile-repository'

const downloadVersion = createArchiveVersionDownload({
  pdf: invoicePdfCapability,
  download: downloadInvoicePdf,
  validation: businessValidation,
  loadProfileVersion,
  loadCurrentProfile: () =>
    createBrowserBusinessProfileRepository().loadProfile(),
})

export default function InvoiceArchivePageComposition() {
  return (
    <InvoiceArchivePage
      archiveHooks={invoiceArchiveHooks}
      downloadVersion={downloadVersion}
    />
  )
}
