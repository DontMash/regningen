import { createFileRoute } from '@tanstack/react-router'
import { pageHead } from '@/lib/page-head'
import { invoiceArchiveVisibility } from '@/features/invoicing/invoice-archive-visibility'
import InvoiceArchivePage from '@/features/invoicing/invoice-archive-page-composition'

export const Route = createFileRoute('/_application/invoices/')({
  component: InvoiceArchivePage,
  head: ({ matches }) => pageHead(invoiceArchiveVisibility, matches),
})
