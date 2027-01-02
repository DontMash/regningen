import { createFileRoute } from '@tanstack/react-router'
import { pageHead } from '@/lib/page-head'
import { invoiceSettingsVisibility } from '@/features/invoicing/invoice-settings-visibility'
import InvoiceSettingsPage from '@/features/invoicing/invoice-settings-page-composition'

export const Route = createFileRoute('/_application/settings/invoices')({
  component: InvoiceSettingsPage,
  head: ({ matches }) => pageHead(invoiceSettingsVisibility, matches),
})
