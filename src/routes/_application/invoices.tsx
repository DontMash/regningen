import { createFileRoute, Outlet } from '@tanstack/react-router'
import { pageHead } from '@/lib/page-head'
import { invoiceArchiveVisibility } from '@/features/invoicing/invoice-archive-visibility'

export const Route = createFileRoute('/_application/invoices')({
  component: () => <Outlet />,
  head: ({ matches }) => pageHead(invoiceArchiveVisibility, matches),
})
