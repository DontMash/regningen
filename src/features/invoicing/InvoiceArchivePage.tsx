import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Skeleton } from '@/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import * as m from '@/paraglide/messages'
import { formatDate, formatDateTime, formatEuro } from '@/lib/i18n'
import type {
  ArchiveFilter,
  InvoiceRecord,
  InvoiceVersion,
} from './invoice-archive-contract'
import type { createInvoiceArchiveHooks } from './invoice-archive-query'
import { LoadIntoEditorDialog, useLoadIntoEditor } from './invoice-archive-load'
import type { ArchivedDraftLoading } from './invoice-archive-load'
import { LoadingPlaceholder } from './LoadingPlaceholder'
import { InvoicePdfDialog } from './invoice-pdf-dialog'
import { BackupCard } from './BackupCard'
import type { createBackupHooks } from './backup-state'
import {
  IconDownload,
  IconEdit,
  IconEye,
  IconPlus,
  IconPrinter,
  IconRestore,
  IconTrash,
} from '@tabler/icons-react'

export type InvoiceArchivePageDependencies = {
  archiveHooks: ReturnType<typeof createInvoiceArchiveHooks>
  editor: ArchivedDraftLoading
  backupHooks: ReturnType<typeof createBackupHooks>
}

/** Header and a few rows, roughly the shape of the archive table. */
function InvoiceArchiveSkeleton() {
  return (
    <LoadingPlaceholder label={m.archive_loading()}>
      <div className="flex flex-col">
        <Skeleton className="h-10 w-full" />
        {[0, 1, 2].map((index) => (
          <div key={index} className="flex items-center gap-4 border-b py-3">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="hidden h-4 flex-1 md:block" />
            <Skeleton className="h-4 w-16" />
            <Skeleton className="hidden size-8 sm:block" />
          </div>
        ))}
      </div>
    </LoadingPlaceholder>
  )
}

function recipientOf(version: InvoiceVersion): string {
  return (
    version.invoice.draft.company.trim() || version.invoice.draft.name.trim()
  )
}

export default function InvoiceArchivePage({
  archiveHooks,
  editor,
  backupHooks,
}: InvoiceArchivePageDependencies) {
  const [view, setView] = useState<ArchiveFilter>('active')
  const [pendingDelete, setPendingDelete] = useState<InvoiceRecord | null>(null)
  const [pendingSoftDelete, setPendingSoftDelete] =
    useState<InvoiceRecord | null>(null)
  const [pendingRestore, setPendingRestore] = useState<InvoiceRecord | null>(
    null,
  )
  const load = useLoadIntoEditor(editor)
  const query = archiveHooks.useInvoiceArchive(view)
  // Loading compares the working draft with a fresh one, whose number comes from this query.
  archiveHooks.useNextInvoiceNumber()
  const operations = archiveHooks.useArchiveOperations()
  const downloadVersion = archiveHooks.useVersionDownload()
  const versionPrint = archiveHooks.useVersionPrint()
  const entries = query.data ?? []
  const backup = backupHooks.useBackup('archive')
  // The export covers the Trash too, so it is available while either list has Invoices.
  const activeEntries = archiveHooks.useInvoiceArchive('active').data ?? []
  const trashedEntries = archiveHooks.useInvoiceArchive('trash').data ?? []
  const archiveEmpty = activeEntries.length + trashedEntries.length === 0

  async function deletePermanently() {
    const record = pendingDelete
    if (!record) return
    setPendingDelete(null)
    await operations.deletePermanently(record.number)
  }

  async function confirmSoftDelete() {
    const record = pendingSoftDelete
    if (!record) return
    setPendingSoftDelete(null)
    await operations.softDelete(record.number)
  }

  async function confirmRestore() {
    const record = pendingRestore
    if (!record) return
    setPendingRestore(null)
    await operations.restore(record.number)
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 lg:py-12">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="heading-1">{m.archive_title()}</h1>
          <p className="paragraph-large text-muted-foreground">
            {m.archive_intro()}
          </p>
        </div>
        <Link to="/invoice" className={buttonVariants({ variant: 'outline' })}>
          <IconPlus data-icon="inline-start" />
          {m.invoice_new()}
        </Link>
      </div>

      <ToggleGroup
        value={[view]}
        onValueChange={(selected) => {
          if (selected[0] === 'active' || selected[0] === 'trash')
            setView(selected[0])
        }}
        aria-label={m.archive_title()}
      >
        <ToggleGroupItem value="active">
          {m.archive_view_active()}
        </ToggleGroupItem>
        <ToggleGroupItem value="trash">
          {m.archive_view_trash()}
        </ToggleGroupItem>
      </ToggleGroup>

      {query.isPending ? (
        <InvoiceArchiveSkeleton />
      ) : query.isError ? (
        <p role="alert" className="paragraph text-destructive">
          {m.archive_storage_error()}
        </p>
      ) : entries.length === 0 ? (
        <p className="paragraph text-muted-foreground">
          {view === 'trash'
            ? m.archive_empty_trash()
            : m.archive_empty_active()}
        </p>
      ) : (
        <>
          {view === 'trash' ? (
            <Alert role="note">
              <IconTrash aria-hidden="true" />
              <AlertDescription>{m.archive_trash_notice()}</AlertDescription>
            </Alert>
          ) : null}
          <Table aria-label={m.archive_title()}>
            <TableHeader>
              <TableRow>
                <TableHead>{m.invoice_number()}</TableHead>
                <TableHead>{m.invoice_date()}</TableHead>
                <TableHead>{m.invoice_recipient()}</TableHead>
                <TableHead>{m.invoice_subject()}</TableHead>
                <TableHead>{m.invoice_gross()}</TableHead>
                <TableHead>{m.archive_column_versions()}</TableHead>
                <TableHead>{m.archive_column_issued()}</TableHead>
                <TableHead>{m.archive_column_last_activity()}</TableHead>
                <TableHead>
                  <span className="sr-only">{m.invoice_action()}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map(({ record, latest, lastActivity }) => {
                return (
                  <TableRow key={record.number}>
                    <TableCell>
                      {view === 'active' ? (
                        <Link
                          to="/invoices/$number"
                          params={{ number: record.number }}
                          className="text-primary underline underline-offset-4"
                          aria-label={m.archive_open_record({
                            number: record.number,
                          })}
                        >
                          {record.number}
                        </Link>
                      ) : (
                        record.number
                      )}
                    </TableCell>
                    <TableCell>
                      {formatDate(latest.invoice.draft.date)}
                    </TableCell>
                    <TableCell>{recipientOf(latest)}</TableCell>
                    <TableCell>{latest.invoice.draft.subject}</TableCell>
                    <TableCell>{formatEuro(latest.totals.gross)}</TableCell>
                    <TableCell>{record.versions.length}</TableCell>
                    <TableCell>
                      {latest.issuedAt
                        ? formatDateTime(latest.issuedAt)
                        : m.archive_not_issued()}
                    </TableCell>
                    <TableCell>{formatDateTime(lastActivity)}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {view === 'active' ? (
                          <>
                            <Link
                              to="/invoices/$number"
                              params={{ number: record.number }}
                              aria-label={m.archive_view()}
                              title={m.archive_view()}
                              className={buttonVariants({
                                variant: 'ghost',
                                size: 'icon',
                              })}
                            >
                              <IconEye aria-hidden="true" />
                            </Link>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={m.archive_download()}
                              title={m.archive_download()}
                              onClick={() =>
                                void downloadVersion(record.number, latest)
                              }
                            >
                              <IconDownload aria-hidden="true" />
                            </Button>
                            {versionPrint.available ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={m.archive_print()}
                                title={m.archive_print()}
                                onClick={() =>
                                  void versionPrint.printVersion(
                                    record.number,
                                    latest,
                                  )
                                }
                              >
                                <IconPrinter aria-hidden="true" />
                              </Button>
                            ) : null}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={m.archive_load()}
                              title={m.archive_load()}
                              onClick={() => load.request(latest)}
                            >
                              <IconEdit aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={m.archive_soft_delete()}
                              title={m.archive_soft_delete()}
                              onClick={() => setPendingSoftDelete(record)}
                            >
                              <IconTrash aria-hidden="true" />
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={m.archive_restore()}
                              title={m.archive_restore()}
                              onClick={() => setPendingRestore(record)}
                            >
                              <IconRestore aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="destructive"
                              size="icon"
                              aria-label={m.archive_delete_permanently()}
                              title={m.archive_delete_permanently()}
                              onClick={() => setPendingDelete(record)}
                            >
                              <IconTrash aria-hidden="true" />
                            </Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </>
      )}

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {m.archive_delete_confirm_title({
                number: pendingDelete?.number ?? '',
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {m.archive_delete_confirm_description()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{m.invoice_cancel()}</AlertDialogCancel>
            <AlertDialogAction onClick={deletePermanently}>
              {m.archive_delete_permanently()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={pendingSoftDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingSoftDelete(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {m.archive_soft_delete_confirm_title({
                number: pendingSoftDelete?.number ?? '',
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {m.archive_soft_delete_confirm_description()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{m.invoice_cancel()}</AlertDialogCancel>
            <AlertDialogAction onClick={confirmSoftDelete}>
              {m.archive_soft_delete()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={pendingRestore !== null}
        onOpenChange={(open) => {
          if (!open) setPendingRestore(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {m.archive_restore_confirm_title({
                number: pendingRestore?.number ?? '',
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {m.archive_restore_confirm_description()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{m.invoice_cancel()}</AlertDialogCancel>
            <AlertDialogAction onClick={confirmRestore}>
              {m.archive_restore()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <BackupCard
        controls={backup}
        title={m.backup_archive_title()}
        description={m.backup_archive_description()}
        exportLabel={m.backup_archive_export()}
        importLabel={m.backup_archive_import()}
        exportDisabled={archiveEmpty}
      />

      <LoadIntoEditorDialog load={load} />
      <InvoicePdfDialog {...versionPrint.dialog} />
    </div>
  )
}
