import InvoiceDetailPage from './InvoiceDetailPage'
import { invoiceArchiveHooks } from './invoice-archive-composition'
import { invoiceEditorState } from './invoice-editor-composition'
import { useBusinessProfileVersion } from './business-profile-query'

export { InvoiceDetailPending } from './InvoiceDetailPage'

export default function InvoiceDetailPageComposition({
  number,
}: {
  number: string
}) {
  return (
    <InvoiceDetailPage
      number={number}
      archiveHooks={invoiceArchiveHooks}
      editor={invoiceEditorState}
      useProfileVersion={useBusinessProfileVersion}
    />
  )
}
