import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { IconArrowLeft } from '@tabler/icons-react'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import * as m from '@/paraglide/messages'
import { LoadingPlaceholder } from './LoadingPlaceholder'

export function InvoiceDetailFrame({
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
export function InvoiceDetailSkeleton() {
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
 *
 * It must not import the detail page: the router puts a loading placeholder,
 * unlike the page itself, into the code every page starts with.
 */
export default function InvoiceDetailPending() {
  return (
    <InvoiceDetailFrame title={m.archive_detail_title_pending()}>
      <InvoiceDetailSkeleton />
    </InvoiceDetailFrame>
  )
}
