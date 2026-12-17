import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { InvoiceLanguageSelect } from '@/components/LanguageSelect'
import * as m from '@/paraglide/messages'
import { BackupCard } from './BackupCard'
import type { createBackupHooks } from './backup-state'
import type { createInvoiceArchiveHooks } from './invoice-archive-query'

export type InvoiceSettingsPageDependencies = {
  archiveHooks: ReturnType<typeof createInvoiceArchiveHooks>
  backupHooks: ReturnType<typeof createBackupHooks>
}

export default function InvoiceSettingsPage({
  archiveHooks,
  backupHooks,
}: InvoiceSettingsPageDependencies) {
  const backup = backupHooks.useBackup('archive')
  // The export covers the Trash too, so it is available while either list has Invoices.
  const activeEntries = archiveHooks.useInvoiceArchive('active').data ?? []
  const trashedEntries = archiveHooks.useInvoiceArchive('trash').data ?? []
  const archiveEmpty = activeEntries.length + trashedEntries.length === 0

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{m.settings_invoice_pdf()}</CardTitle>
          <CardDescription>
            {m.settings_invoice_pdf_description()}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Field>
            <FieldLabel htmlFor="invoice-language">
              {m.common_invoice_language()}
            </FieldLabel>
            <InvoiceLanguageSelect id="invoice-language" />
            <FieldDescription>
              {m.settings_invoice_language_hint()}
            </FieldDescription>
          </Field>
        </CardContent>
      </Card>
      <BackupCard
        controls={backup}
        title={m.backup_archive_title()}
        description={m.backup_archive_description()}
        exportLabel={m.backup_archive_export()}
        importLabel={m.backup_archive_import()}
        exportDisabled={archiveEmpty}
      />
    </div>
  )
}
