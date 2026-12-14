import InvoiceArchivePage from './InvoiceArchivePage'
import { invoiceArchiveHooks } from './invoice-archive-composition'

export default function InvoiceArchivePageComposition() {
  return <InvoiceArchivePage archiveHooks={invoiceArchiveHooks} />
}
