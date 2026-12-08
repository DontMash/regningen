import { createFileRoute } from '@tanstack/react-router'
import { pageHead } from '@/lib/page-head'
import { invoiceArchiveVisibility } from '@/features/invoicing/invoice-archive-visibility'
import InvoiceDetailPageComposition from '@/features/invoicing/invoice-detail-page-composition'

export const Route = createFileRoute('/invoices/$number')({
  component: function InvoiceDetailRoute() {
    const { number } = Route.useParams()
    return <InvoiceDetailPageComposition number={number} />
  },
  head: ({ matches }) => pageHead(invoiceArchiveVisibility, matches),
})
