import InvoicePage from './InvoicePage'
import { createInvoiceGeneration } from './generation-domain'
import { businessValidation } from './validation-composition'
import { invoicePdfCapability } from './pdf'
import { downloadInvoicePdf } from './pdf-download'
import { invoicePdfPrint } from './pdf-print'
import { invoiceArchiveHooks } from './invoice-archive-composition'

const generation = createInvoiceGeneration(
  businessValidation,
  invoicePdfCapability,
)

export default function InvoicePageComposition() {
  return (
    <InvoicePage
      generation={generation}
      downloadPdf={downloadInvoicePdf}
      printPdf={invoicePdfPrint}
      archiveHooks={invoiceArchiveHooks}
    />
  )
}
