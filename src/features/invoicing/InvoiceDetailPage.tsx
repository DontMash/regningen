import { useState } from 'react'
import type { ReactNode } from 'react'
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
import { formatDate, formatDateTime, formatEuro } from '@/lib/i18n'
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
  loadProfileVersion: (id: string) => Promise<BusinessProfileDraft | null>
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

function Fact({
  label,
  wide = false,
  children,
}: {
  label: string
  wide?: boolean
  children: ReactNode
}) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="paragraph-small text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function VersionCard({
  version,
  loadProfileVersion,
  onLoad,
  onDownload,
}: {
  version: InvoiceVersion
  loadProfileVersion: (id: string) => Promise<BusinessProfileDraft | null>
  onLoad: (version: InvoiceVersion) => void
  onDownload: (version: InvoiceVersion) => Promise<void>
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
            {m.archive_created_at({ date: formatDateTime(version.createdAt) })}
          </span>
          <span>
            {version.issuedAt
              ? m.archive_issued_at({ date: formatDateTime(version.issuedAt) })
              : m.archive_not_issued()}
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
          <Fact label={m.invoice_number()}>{draft.number}</Fact>
          <Fact label={m.invoice_date()}>{formatDate(draft.date)}</Fact>
          <Fact wide label={m.invoice_subject()}>
            {draft.subject}
          </Fact>
          <Fact wide label={m.invoice_recipient()}>
            {[draft.company, draft.name]
              .filter((value) => value.trim())
              .join(', ')}
            <br />
            {draft.street}
            <br />
            {draft.postalCode} {draft.town}
          </Fact>
        </dl>
        <Table aria-label={m.invoice_positions()}>
          <TableHeader>
            <TableRow>
              <TableHead>{m.invoice_description()}</TableHead>
              <TableHead>{m.invoice_amount()}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {version.invoice.positions.map((position, index) => (
              <TableRow key={index}>
                <TableCell>{position.description}</TableCell>
                <TableCell>{formatEuro(position.grossAmount)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <dl className="grid gap-2 sm:grid-cols-3">
          <Fact label={m.invoice_net()}>{formatEuro(version.totals.net)}</Fact>
          <Fact label={m.invoice_tax({ rate: draft.rate })}>
            {formatEuro(version.totals.tax)}
          </Fact>
          <Fact label={m.invoice_gross()}>
            {formatEuro(version.totals.gross)}
          </Fact>
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => void onDownload(version)}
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

function InvoiceDetailFrame({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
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
        <h1 className="heading-1">{title}</h1>
      </div>
      {children}
    </div>
  )
}

function ArchiveLoading() {
  return (
    <p className="paragraph" aria-live="polite">
      {m.archive_loading()}
    </p>
  )
}

/**
 * Rendered by the server and during hydration. It names no invoice number, so
 * one prepared document can stand in for every invoice when offline.
 */
export function InvoiceDetailPending() {
  return (
    <InvoiceDetailFrame title={m.archive_detail_title_pending()}>
      <ArchiveLoading />
    </InvoiceDetailFrame>
  )
}

export default function InvoiceDetailPage({
  number,
  archiveHooks,
  loadProfileVersion,
}: { number: string } & InvoiceDetailPageDependencies) {
  const navigate = useNavigate()
  const query = archiveHooks.useInvoiceRecord(number)
  archiveHooks.useSyncNextInvoiceNumber()
  const [pendingLoad, setPendingLoad] = useState<InvoiceVersion | null>(null)
  const downloadVersion = archiveHooks.useVersionDownload()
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
    <InvoiceDetailFrame title={m.archive_detail_title({ number })}>
      {query.isPending ? (
        <ArchiveLoading />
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
              loadProfileVersion={loadProfileVersion}
              onLoad={requestLoad}
              onDownload={(selected) => downloadVersion(number, selected)}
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
    </InvoiceDetailFrame>
  )
}
