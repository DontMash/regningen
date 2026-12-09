import { useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Button, buttonVariants } from '@/components/ui/button'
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
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toast } from '@/components/ui/toast'
import * as m from '@/paraglide/messages'
import { getLocale } from '@/paraglide/runtime'
import { formatDate, formatEuro, formattingLocale } from '@/lib/i18n'
import type { InvoiceRecord, InvoiceVersion } from './invoice-archive-contract'
import type { createInvoiceArchiveHooks } from './invoice-archive-query'
import type { BusinessProfileDraft } from './validation-contract'
import { invoiceEditorState } from './invoice-editor-composition'
import {
  invoiceDraftStore,
  invoicePositionDraftStore,
} from './invoice-draft-store'
import { invoiceVersionToDraft } from './invoice-archive-download'
import { IconArrowLeft, IconDownload, IconEdit } from '@tabler/icons-react'

export type InvoiceDetailPageDependencies = {
  archiveHooks: ReturnType<typeof createInvoiceArchiveHooks>
  downloadVersion: (version: InvoiceVersion) => Promise<string>
  loadProfileVersion: (id: string) => Promise<BusinessProfileDraft | null>
}

function formatTimestamp(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(formattingLocale(getLocale()), {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function useProfileVersion(
  loadProfileVersion: (id: string) => Promise<BusinessProfileDraft | null>,
  id: string,
) {
  return useQuery({
    networkMode: 'always',
    queryKey: ['invoice-archive', 'profile-version', id],
    queryFn: () => loadProfileVersion(id),
    staleTime: Infinity,
    retry: false,
  })
}

function VersionCard({
  version,
  downloadVersion,
  loadProfileVersion,
  onLoad,
}: {
  version: InvoiceVersion
  downloadVersion: (version: InvoiceVersion) => Promise<string>
  loadProfileVersion: (id: string) => Promise<BusinessProfileDraft | null>
  onLoad: (version: InvoiceVersion) => void
}) {
  const profileQuery = useProfileVersion(
    loadProfileVersion,
    version.profileVersionId,
  )
  const profile = profileQuery.data
  const draft = version.invoice.draft
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {m.archive_version_heading({ version: version.version })}
        </CardTitle>
        <CardDescription className="flex flex-col gap-1">
          <span>
            {m.archive_created_at({ date: formatTimestamp(version.createdAt) })}
          </span>
          <span>
            {m.archive_hash_label()}: {version.contentHash.slice(0, 12)}
          </span>
          <span>
            {profile
              ? m.archive_profile_version({ name: profile.businessName })
              : m.archive_profile_missing()}
          </span>
          <span>
            {m.archive_language()}:{' '}
            {version.language === 'de' ? 'Deutsch' : 'English'}
          </span>
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid gap-2 sm:grid-cols-2">
          <div>
            <dt className="paragraph-small text-muted-foreground">
              {m.invoice_number()}
            </dt>
            <dd>{draft.number}</dd>
          </div>
          <div>
            <dt className="paragraph-small text-muted-foreground">
              {m.invoice_date()}
            </dt>
            <dd>{formatDate(draft.date)}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="paragraph-small text-muted-foreground">
              {m.invoice_subject()}
            </dt>
            <dd>{draft.subject}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="paragraph-small text-muted-foreground">
              {m.invoice_recipient()}
            </dt>
            <dd>
              {[draft.company, draft.name]
                .filter((value) => value.trim())
                .join(', ')}
              <br />
              {draft.street}
              <br />
              {draft.postalCode} {draft.town}
            </dd>
          </div>
        </dl>
        <Table aria-label={m.invoice_positions()} className="table-stacked">
          <TableHeader>
            <TableRow>
              <TableHead>{m.invoice_description()}</TableHead>
              <TableHead>{m.invoice_amount()}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {version.invoice.positions.map((position, index) => (
              <TableRow key={index}>
                <TableCell data-label={m.invoice_description()}>
                  {position.description}
                </TableCell>
                <TableCell data-label={m.invoice_amount()}>
                  {formatEuro(position.grossAmount)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <dl className="grid gap-2 sm:grid-cols-3">
          <div>
            <dt className="paragraph-small text-muted-foreground">
              {m.invoice_net()}
            </dt>
            <dd>{formatEuro(version.totals.net)}</dd>
          </div>
          <div>
            <dt className="paragraph-small text-muted-foreground">
              {m.invoice_tax({ rate: draft.rate })}
            </dt>
            <dd>{formatEuro(version.totals.tax)}</dd>
          </div>
          <div>
            <dt className="paragraph-small text-muted-foreground">
              {m.invoice_gross()}
            </dt>
            <dd>{formatEuro(version.totals.gross)}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              try {
                await downloadVersion(version)
              } catch (error) {
                toast.add({
                  title: m.archive_operation_failed(),
                  description:
                    error instanceof Error
                      ? error.message
                      : m.archive_render_failed(),
                  type: 'error',
                })
              }
            }}
          >
            <IconDownload data-icon="inline-start" />
            {m.archive_download_version({ version: version.version })}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => onLoad(version)}
          >
            <IconEdit data-icon="inline-start" />
            {m.archive_load_version()}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

export default function InvoiceDetailPage({
  number,
  archiveHooks,
  downloadVersion,
  loadProfileVersion,
}: { number: string } & InvoiceDetailPageDependencies) {
  const navigate = useNavigate()
  const query = archiveHooks.useInvoiceRecord(number)
  archiveHooks.useSyncNextInvoiceNumber()
  const [pendingLoad, setPendingLoad] = useState<InvoiceVersion | null>(null)
  const record: InvoiceRecord | null = query.data ?? null

  function applyLoad(version: InvoiceVersion) {
    setPendingLoad(null)
    invoiceDraftStore.setState(() => invoiceVersionToDraft(version))
    invoicePositionDraftStore.setState(() => ({ description: '', amount: '' }))
    toast.add({ title: m.archive_loaded(), type: 'success' })
    void navigate({ to: '/invoice' })
  }

  function requestLoad(version: InvoiceVersion) {
    if (invoiceEditorState.requiresLoadConfirmation()) {
      setPendingLoad(version)
      return
    }
    applyLoad(version)
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 lg:py-12">
      <div className="flex items-center gap-3">
        <Link
          to="/invoices"
          aria-label={m.archive_back_to_list()}
          title={m.archive_back_to_list()}
          className={buttonVariants({ variant: 'outline', size: 'icon' })}
        >
          <IconArrowLeft aria-hidden="true" />
        </Link>
        <h1 className="heading-1">{m.archive_detail_title({ number })}</h1>
      </div>

      {query.isPending ? (
        <p className="paragraph" aria-live="polite">
          {m.archive_loading()}
        </p>
      ) : query.isError ? (
        <p role="alert" className="paragraph text-destructive">
          {m.archive_storage_error()}
        </p>
      ) : record === null ? (
        <p className="paragraph text-muted-foreground">
          {m.archive_record_missing()}
        </p>
      ) : (
        <div className="flex flex-col gap-6">
          {[...record.versions].reverse().map((version) => (
            <VersionCard
              key={version.version}
              version={version}
              downloadVersion={downloadVersion}
              loadProfileVersion={loadProfileVersion}
              onLoad={requestLoad}
            />
          ))}
        </div>
      )}

      <AlertDialog
        open={pendingLoad !== null}
        onOpenChange={(open) => {
          if (!open) setPendingLoad(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {m.archive_load_confirm_title({ number })}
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
