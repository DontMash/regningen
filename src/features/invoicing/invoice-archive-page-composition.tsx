import InvoiceArchivePage from './InvoiceArchivePage'
import { invoiceArchiveHooks } from './invoice-archive-composition'
import { invoiceEditorState } from './invoice-editor-composition'
import { invoiceArchiveBackupHooks } from './backup-composition'

export default function InvoiceArchivePageComposition() {
  return (
    <InvoiceArchivePage
      archiveHooks={invoiceArchiveHooks}
      editor={invoiceEditorState}
      backupHooks={invoiceArchiveBackupHooks}
    />
  )
}
