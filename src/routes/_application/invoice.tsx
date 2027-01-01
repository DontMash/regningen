import { createFileRoute } from '@tanstack/react-router'
import { pageHead } from '@/lib/page-head'
import { invoiceVisibility } from '@/features/invoicing/invoice-visibility'
import InvoicePage from '@/features/invoicing/invoice-page-composition'

export const Route = createFileRoute('/_application/invoice')({
  component: InvoicePage,
  head: ({ matches }) => pageHead(invoiceVisibility, matches),
})
