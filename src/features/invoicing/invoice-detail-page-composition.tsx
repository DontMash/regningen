import InvoiceDetailPage from './InvoiceDetailPage'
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

export default function InvoiceDetailPageComposition({
  number,
}: {
  number: string
}) {
  return (
    <InvoiceDetailPage
      number={number}
      archiveHooks={invoiceArchiveHooks}
      downloadVersion={downloadVersion}
      loadProfileVersion={profileHistory.loadVersion}
    />
  )
}
