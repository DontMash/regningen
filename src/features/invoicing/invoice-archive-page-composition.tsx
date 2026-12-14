import InvoiceArchivePage from './InvoiceArchivePage'
import { invoiceArchiveHooks } from './invoice-archive-composition'
import { invoiceEditorState } from './invoice-editor-composition'

export default function InvoiceArchivePageComposition() {
  return (
    <InvoiceArchivePage
      archiveHooks={invoiceArchiveHooks}
      editor={invoiceEditorState}
    />
  )
}
