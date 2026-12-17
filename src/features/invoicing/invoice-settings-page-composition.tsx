import InvoiceSettingsPage from './InvoiceSettingsPage'
import { invoiceArchiveHooks } from './invoice-archive-composition'
import { invoiceArchiveBackupHooks } from './backup-composition'

export default function InvoiceSettingsPageComposition() {
  return (
    <InvoiceSettingsPage
      archiveHooks={invoiceArchiveHooks}
      backupHooks={invoiceArchiveBackupHooks}
    />
  )
}
