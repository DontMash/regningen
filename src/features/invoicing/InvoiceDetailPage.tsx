import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import * as m from '@/paraglide/messages'
import { formatDate, formatDateTime, formatEuro } from '@/lib/i18n'
import type { InvoiceRecord, InvoiceVersion } from './invoice-archive-contract'
import type { createInvoiceArchiveHooks } from './invoice-archive-query'
import type { BusinessProfileDraft } from './validation-contract'
import { LoadIntoEditorDialog, useLoadIntoEditor } from './invoice-archive-load'
import type { ArchivedDraftLoading } from './invoice-archive-load'
import { LoadingPlaceholder } from './LoadingPlaceholder'
import {
  IconArrowLeft,
  IconDownload,
  IconEdit,
  IconPrinter,
} from '@tabler/icons-react'
import { InvoicePdfDialog } from './invoice-pdf-dialog'

export type InvoiceDetailPageDependencies = {
  archiveHooks: ReturnType<typeof createInvoiceArchiveHooks>
  editor: ArchivedDraftLoading
  /** The referenced Business Profile Version, or null once it is gone. */
  useProfileVersion: (id: string) => {
    data: BusinessProfileDraft | null | undefined
  }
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
  useProfileVersion,
  onLoad,
  onDownload,
  onPrint,
}: {
  version: InvoiceVersion
  useProfileVersion: InvoiceDetailPageDependencies['useProfileVersion']
  onLoad: (version: InvoiceVersion) => void
  onDownload: (version: InvoiceVersion) => Promise<void>
  /** Offered only on mobile devices that can share files. */
  onPrint: ((version: InvoiceVersion) => Promise<void>) | null
}) {
  const profile = useProfileVersion(version.profileVersionId).data
  const content = version.invoice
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
          {profile === undefined ? null : (
            <span>
              {profile
                ? m.archive_profile_version({ name: profile.businessName })
                : m.archive_profile_missing()}
            </span>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid gap-2 sm:grid-cols-2">
          <Fact label={m.invoice_number()}>{content.number}</Fact>
          <Fact label={m.invoice_date()}>{formatDate(content.date)}</Fact>
          <Fact wide label={m.invoice_subject()}>
            {content.subject}
          </Fact>
          <Fact wide label={m.invoice_recipient()}>
            {[content.company, content.name]
              .filter((value) => value.trim())
              .join(', ')}
            <br />
            {content.street}
            <br />
            {content.postalCode} {content.town}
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
          <Fact label={m.invoice_tax({ rate: content.rate })}>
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
          {onPrint ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => void onPrint(version)}
            >
              <IconPrinter data-icon="inline-start" />
              {m.archive_print_version({ version: version.version })}
            </Button>
          ) : null}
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

/** Roughly one version card: metadata, facts, positions, totals and actions. */
function InvoiceDetailSkeleton() {
  return (
    <LoadingPlaceholder label={m.archive_loading()}>
      <Card>
        <CardHeader className="flex flex-col gap-2">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-4 w-56" />
          <Skeleton className="h-4 w-44" />
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
            <Skeleton className="h-10 sm:col-span-2" />
            <Skeleton className="h-16 sm:col-span-2" />
          </div>
          <div className="flex flex-col gap-2">
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-9 w-48" />
            <Skeleton className="h-9 w-48" />
          </div>
        </CardContent>
      </Card>
    </LoadingPlaceholder>
  )
}

/**
 * Rendered by the server and during hydration. It names no invoice number, so
 * one prepared document can stand in for every invoice when offline.
 */
export function InvoiceDetailPending() {
  return (
    <InvoiceDetailFrame title={m.archive_detail_title_pending()}>
      <InvoiceDetailSkeleton />
    </InvoiceDetailFrame>
  )
}

export default function InvoiceDetailPage({
  number,
  archiveHooks,
  editor,
  useProfileVersion,
}: { number: string } & InvoiceDetailPageDependencies) {
  const query = archiveHooks.useInvoiceRecord(number)
  // Loading compares the working draft with a fresh one, whose number comes from this query.
  archiveHooks.useNextInvoiceNumber()
  const load = useLoadIntoEditor(editor)
  const downloadVersion = archiveHooks.useVersionDownload()
  const versionPrint = archiveHooks.useVersionPrint()
  const record: InvoiceRecord | null = query.data ?? null

  return (
    <InvoiceDetailFrame title={m.archive_detail_title({ number })}>
      {query.isPending ? (
        <InvoiceDetailSkeleton />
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
              useProfileVersion={useProfileVersion}
              onLoad={load.request}
              onDownload={(selected) => downloadVersion(number, selected)}
              onPrint={
                versionPrint.available
                  ? (selected) => versionPrint.printVersion(number, selected)
                  : null
              }
            />
          ))}
        </div>
      )}

      <LoadIntoEditorDialog load={load} />
      <InvoicePdfDialog {...versionPrint.dialog} />
    </InvoiceDetailFrame>
  )
}
