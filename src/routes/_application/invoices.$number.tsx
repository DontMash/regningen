import { createFileRoute } from '@tanstack/react-router'
import { pageHead } from '@/lib/page-head'
import { invoiceArchiveVisibility } from '@/features/invoicing/invoice-archive-visibility'
import InvoiceDetailPending from '@/features/invoicing/InvoiceDetailPending'
import InvoiceDetailPageComposition from '@/features/invoicing/invoice-detail-page-composition'

export const Route = createFileRoute('/_application/invoices/$number')({
  // The record lives only in browser storage. Rendering it in the client lets
  // one prepared document serve every invoice number offline.
  ssr: false,
  pendingComponent: InvoiceDetailPending,
  component: function InvoiceDetailRoute() {
    const { number } = Route.useParams()
    return <InvoiceDetailPageComposition number={number} />
  },
  head: ({ matches }) => pageHead(invoiceArchiveVisibility, matches),
})
