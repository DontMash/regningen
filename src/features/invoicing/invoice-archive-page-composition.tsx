import InvoiceArchivePage from './InvoiceArchivePage'
import { invoiceArchiveHooks } from './invoice-archive-composition'
import { createArchiveVersionDownload } from './invoice-archive-download'
import { invoicePdfCapability } from './pdf'
import { downloadInvoicePdf } from './pdf-download'
import { businessValidation } from './validation-composition'
import { profileHistory } from './business-profile-query'

const downloadVersion = createArchiveVersionDownload({
  pdf: invoicePdfCapability,
  download: downloadInvoicePdf,
  validation: businessValidation,
  loadProfileVersion: profileHistory.loadVersion,
  loadCurrentProfile: profileHistory.loadCurrent,
})

export default function InvoiceArchivePageComposition() {
  return (
    <InvoiceArchivePage
      archiveHooks={invoiceArchiveHooks}
      downloadVersion={downloadVersion}
    />
  )
}
