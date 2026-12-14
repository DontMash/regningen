import { useEffect, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  ArchiveFilter,
  ArchiveListEntry,
  ArchiveVersionDownload,
  InvoiceArchive,
  InvoiceRecord,
  InvoiceVersion,
  RecordCreation,
} from './invoice-archive-contract'
import { InvoiceArchiveFailure } from './invoice-archive-contract'
import type { InvoiceDocument } from './generation-contract'
import { ProfileFailure } from './profile-contract'
import { pdfFailureMessage } from './invoice-generation-state'
import { lastActivity } from './invoice-archive-domain'
import { subscribeToApplicationReset } from '@/lib/application-reset-generation'
import { toast } from '@/components/ui/toast'
import * as m from '@/paraglide/messages'

export const INVOICE_ARCHIVE_QUERY_KEY = ['invoice-archive'] as const
const subscribeToHydration = () => () => {}

export const NEXT_INVOICE_NUMBER_QUERY_KEY = [
  ...INVOICE_ARCHIVE_QUERY_KEY,
  'next-number',
] as const

export function createInvoiceArchiveHooks({
  archive,
  subscribe,
  numberLimit,
  download,
}: {
  archive: InvoiceArchive
  subscribe: (listener: () => void) => () => void
  numberLimit: number
  download: ArchiveVersionDownload
}) {
  function useArchiveEvents() {
    const client = useQueryClient()
    useEffect(() => {
      const invalidate = () => {
        void client.invalidateQueries({ queryKey: INVOICE_ARCHIVE_QUERY_KEY })
      }
      const unsubscribeStorage = subscribe(invalidate)
      const unsubscribeReset = subscribeToApplicationReset(invalidate)
      return () => {
        unsubscribeStorage()
        unsubscribeReset()
      }
    }, [client])
  }

  function useInvoiceArchive(filter: ArchiveFilter) {
    useArchiveEvents()
    const hydrated = useSyncExternalStore(
      subscribeToHydration,
      () => true,
      () => false,
    )
    return useQuery({
      networkMode: 'always',
      queryKey: [...INVOICE_ARCHIVE_QUERY_KEY, 'list', filter],
      queryFn: () => archive.list(filter),
      select: (records): ArchiveListEntry[] =>
        records.flatMap((record) => {
          const latest = record.versions.at(-1)
          return latest
            ? [{ record, latest, lastActivity: lastActivity(record) }]
            : []
        }),
      enabled: hydrated,
      staleTime: Infinity,
      retry: false,
    })
  }

  function useInvoiceRecord(number: string) {
    useArchiveEvents()
    const hydrated = useSyncExternalStore(
      subscribeToHydration,
      () => true,
      () => false,
    )
    return useQuery({
      networkMode: 'always',
      queryKey: [...INVOICE_ARCHIVE_QUERY_KEY, 'record', number],
      queryFn: () => archive.get(number),
      enabled: hydrated && number.trim() !== '',
      staleTime: Infinity,
      retry: false,
    })
  }

  /** The suggested number for a fresh invoice; kept current by archive invalidation. */
  function useNextInvoiceNumber() {
    useArchiveEvents()
    const hydrated = useSyncExternalStore(
      subscribeToHydration,
      () => true,
      () => false,
    )
    return useQuery({
      networkMode: 'always',
      queryKey: NEXT_INVOICE_NUMBER_QUERY_KEY,
      queryFn: () => archive.nextNumber(numberLimit),
      enabled: hydrated,
      staleTime: Infinity,
      retry: false,
    })
  }

  function useArchiveOperations() {
    const client = useQueryClient()
    async function invalidate() {
      await client.invalidateQueries({ queryKey: INVOICE_ARCHIVE_QUERY_KEY })
    }
    return {
      async recordCreation(
        document: InvoiceDocument,
        profileVersionId: string,
      ): Promise<RecordCreation> {
        const outcome = await archive.recordCreation(document, profileVersionId)
        await invalidate()
        return outcome
      },
      /** The trashed record holding this number, which must be restored before reuse. */
      async findTrashed(number: string): Promise<InvoiceRecord | null> {
        const record = await archive.get(number)
        return record?.deletedAt ? record : null
      },
      async softDelete(number: string): Promise<InvoiceRecord | null> {
        const record = await archive.softDelete(number)
        await invalidate()
        return record
      },
      async restore(number: string): Promise<InvoiceRecord | null> {
        const record = await archive.restore(number)
        await invalidate()
        return record
      },
      async deletePermanently(number: string): Promise<boolean> {
        const deleted = await archive.deletePermanently(number)
        await invalidate()
        return deleted
      },
      async markIssued(
        number: string,
        version: number,
      ): Promise<InvoiceRecord | null> {
        const record = await archive.markIssued(number, version)
        await invalidate()
        return record
      },
    }
  }

  /** Downloads an archived version, marks it issued and reports every non-success as a toast. */
  function useVersionDownload() {
    const client = useQueryClient()
    return async function downloadVersion(
      number: string,
      version: InvoiceVersion,
    ) {
      try {
        const outcome = await download(version)
        if (outcome.status === 'profile-invalid') {
          toast.add({
            title: m.archive_download_failed(),
            description: m.archive_profile_invalid(),
            type: 'error',
          })
          return
        }
      } catch (error) {
        toast.add({
          title: m.archive_download_failed(),
          description:
            error instanceof ProfileFailure
              ? error.message
              : pdfFailureMessage(error),
          type: 'error',
        })
        return
      }
      try {
        await archive.markIssued(number, version.version)
      } catch (error) {
        if (!(error instanceof InvoiceArchiveFailure)) throw error
        toast.add({
          title: m.archive_issue_marker_failed(),
          description: error.message,
          type: 'error',
        })
      } finally {
        await client.invalidateQueries({ queryKey: INVOICE_ARCHIVE_QUERY_KEY })
      }
    }
  }

  return {
    useVersionDownload,
    useInvoiceArchive,
    useInvoiceRecord,
    useNextInvoiceNumber,
    useArchiveOperations,
  }
}
