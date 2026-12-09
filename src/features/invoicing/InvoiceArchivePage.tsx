import { useState } from 'react'
import { cn } from 'cn'
import { Link, useNavigate } from '@tanstack/react-router'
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
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { toast } from '@/components/ui/toast'
import * as m from '@/paraglide/messages'
import { getLocale } from '@/paraglide/runtime'
import { formatDate, formatEuro, formattingLocale } from '@/lib/i18n'
import type {
  ArchiveFilter,
  InvoiceRecord,
  InvoiceVersion,
} from './invoice-archive-contract'
import type { createInvoiceArchiveHooks } from './invoice-archive-query'
import { invoiceEditorState } from './invoice-editor-composition'
import {
  invoiceDraftStore,
  invoicePositionDraftStore,
} from './invoice-draft-store'
import { invoiceVersionToDraft } from './invoice-archive-download'
import {
  IconDownload,
  IconEdit,
  IconEye,
  IconPlus,
  IconRestore,
  IconTrash,
} from '@tabler/icons-react'

export type InvoiceArchivePageDependencies = {
  archiveHooks: ReturnType<typeof createInvoiceArchiveHooks>
  downloadVersion: (version: InvoiceVersion) => Promise<string>
}

function lastActivity(record: InvoiceRecord): string {
  const latest = record.versions.at(-1)?.createdAt ?? ''
  return record.deletedAt && record.deletedAt > latest
    ? record.deletedAt
    : latest
}

function formatTimestamp(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(formattingLocale(getLocale()), {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function recipientOf(version: InvoiceVersion): string {
  return (
    version.invoice.draft.company.trim() || version.invoice.draft.name.trim()
  )
}

export default function InvoiceArchivePage({
  archiveHooks,
  downloadVersion,
}: InvoiceArchivePageDependencies) {
  const [view, setView] = useState<ArchiveFilter>('active')
  const [pendingDelete, setPendingDelete] = useState<InvoiceRecord | null>(null)
  const [pendingSoftDelete, setPendingSoftDelete] =
    useState<InvoiceRecord | null>(null)
  const [pendingRestore, setPendingRestore] = useState<InvoiceRecord | null>(
    null,
  )
  const [pendingLoad, setPendingLoad] = useState<{
    record: InvoiceRecord
    version: InvoiceVersion
  } | null>(null)
  const navigate = useNavigate()
  const query = archiveHooks.useInvoiceArchive(view)
  archiveHooks.useSyncNextInvoiceNumber()
  const operations = archiveHooks.useArchiveOperations()
  const records = query.data ?? []

  async function downloadLatest(record: InvoiceRecord) {
    const version = record.versions.at(-1)
    if (!version) return
    try {
      await downloadVersion(version)
    } catch (error) {
      toast.add({
        title: m.archive_operation_failed(),
        description:
          error instanceof Error ? error.message : m.archive_render_failed(),
        type: 'error',
      })
    }
  }

  async function softDelete(record: InvoiceRecord) {
    try {
      await operations.softDelete(record.number)
      toast.add({
        title: m.archive_soft_deleted({ number: record.number }),
        type: 'success',
      })
    } catch (error) {
      toast.add({
        title: m.archive_operation_failed(),
        description:
          error instanceof Error ? error.message : m.archive_operation_failed(),
        type: 'error',
      })
    }
  }

  async function restore(record: InvoiceRecord) {
    try {
      await operations.restore(record.number)
      toast.add({
        title: m.archive_restored({ number: record.number }),
        type: 'success',
      })
    } catch (error) {
      toast.add({
        title: m.archive_operation_failed(),
        description:
          error instanceof Error ? error.message : m.archive_operation_failed(),
        type: 'error',
      })
    }
  }

  async function deletePermanently() {
    const record = pendingDelete
    if (!record) return
    setPendingDelete(null)
    try {
      await operations.deletePermanently(record.number)
      toast.add({
        title: m.archive_deleted({ number: record.number }),
        type: 'success',
      })
    } catch (error) {
      toast.add({
        title: m.archive_operation_failed(),
        description:
          error instanceof Error ? error.message : m.archive_operation_failed(),
        type: 'error',
      })
    }
  }

  async function confirmSoftDelete() {
    const record = pendingSoftDelete
    if (!record) return
    setPendingSoftDelete(null)
    await softDelete(record)
  }

  async function confirmRestore() {
    const record = pendingRestore
    if (!record) return
    setPendingRestore(null)
    await restore(record)
  }

  function applyLoad(pending: {
    record: InvoiceRecord
    version: InvoiceVersion
  }) {
    setPendingLoad(null)
    invoiceDraftStore.setState(() => invoiceVersionToDraft(pending.version))
    invoicePositionDraftStore.setState(() => ({ description: '', amount: '' }))
    toast.add({
      title: m.archive_loaded(),
      type: 'success',
    })
    void navigate({ to: '/invoice' })
  }

  function requestLoad(record: InvoiceRecord, version: InvoiceVersion) {
    if (invoiceEditorState.requiresLoadConfirmation()) {
      setPendingLoad({ record, version })
      return
    }
    applyLoad({ record, version })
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
        <p className="paragraph" aria-live="polite">
          {m.archive_loading()}
        </p>
      ) : query.isError ? (
        <p role="alert" className="paragraph text-destructive">
          {m.archive_storage_error()}
        </p>
      ) : records.length === 0 ? (
        <p className="paragraph text-muted-foreground">
          {view === 'trash'
            ? m.archive_empty_trash()
            : m.archive_empty_active()}
        </p>
      ) : (
        <>
          {view === 'trash' ? (
            <p className="paragraph-small flex items-center gap-2 text-destructive">
              <IconTrash aria-hidden="true" className="size-4 shrink-0" />
              {m.archive_trash_notice()}
            </p>
          ) : null}
          <Table
            aria-label={m.archive_title()}
            className={cn(
              'table-stacked',
              view === 'trash' &&
                'rounded-xl border border-destructive/40 bg-destructive/5',
            )}
          >
            <TableHeader>
              <TableRow>
                <TableHead>{m.invoice_number()}</TableHead>
                <TableHead>{m.invoice_date()}</TableHead>
                <TableHead>{m.invoice_recipient()}</TableHead>
                <TableHead>{m.invoice_subject()}</TableHead>
                <TableHead>{m.invoice_gross()}</TableHead>
                <TableHead>{m.archive_column_versions()}</TableHead>
                <TableHead>{m.archive_column_last_activity()}</TableHead>
                <TableHead>
                  <span className="sr-only">{m.invoice_action()}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {records.map((record) => {
                const latest = record.versions.at(-1)
                if (!latest) return null
                return (
                  <TableRow key={record.number}>
                    <TableCell data-label={m.invoice_number()}>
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
                    </TableCell>
                    <TableCell data-label={m.invoice_date()}>
                      {formatDate(latest.invoice.draft.date)}
                    </TableCell>
                    <TableCell data-label={m.invoice_recipient()}>
                      {recipientOf(latest)}
                    </TableCell>
                    <TableCell data-label={m.invoice_subject()}>
                      {latest.invoice.draft.subject}
                    </TableCell>
                    <TableCell data-label={m.invoice_gross()}>
                      {formatEuro(latest.totals.gross)}
                    </TableCell>
                    <TableCell data-label={m.archive_column_versions()}>
                      {record.versions.length}
                    </TableCell>
                    <TableCell data-label={m.archive_column_last_activity()}>
                      {formatTimestamp(lastActivity(record))}
                    </TableCell>
                    <TableCell data-label={m.invoice_action()}>
                      <div className="flex flex-wrap gap-1">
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
                          onClick={() => void downloadLatest(record)}
                        >
                          <IconDownload aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={m.archive_load()}
                          title={m.archive_load()}
                          onClick={() => requestLoad(record, latest)}
                        >
                          <IconEdit aria-hidden="true" />
                        </Button>
                        {view === 'active' ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={m.archive_soft_delete()}
                            title={m.archive_soft_delete()}
                            onClick={() => setPendingSoftDelete(record)}
                            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          >
                            <IconTrash aria-hidden="true" />
                          </Button>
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
                              variant="ghost"
                              size="icon"
                              aria-label={m.archive_delete_permanently()}
                              title={m.archive_delete_permanently()}
                              onClick={() => setPendingDelete(record)}
                              className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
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

      <AlertDialog
        open={pendingLoad !== null}
        onOpenChange={(open) => {
          if (!open) setPendingLoad(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {m.archive_load_confirm_title({
                number: pendingLoad?.record.number ?? '',
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {m.archive_load_confirm_description()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{m.invoice_cancel()}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingLoad) applyLoad(pendingLoad)
              }}
            >
              {m.archive_load()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
