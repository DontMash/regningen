import { useEffect, useState, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  ArchiveFilter,
  ArchivedPdfFilename,
  ArchiveVersionPdf,
  InvoiceStore,
  InvoiceRecord,
  InvoiceVersion,
  RecordCreation,
} from './invoice-archive-contract'
import { InvoiceArchiveFailure } from './invoice-archive-contract'
import type {
  InvoiceDocument,
  InvoicePdfDownload,
  InvoicePdfPrint,
  PdfPrintOutcome,
} from './generation-contract'
import {
  printPdf,
  usePdfPrintAvailable,
  usePreparedPdfDelivery,
} from './pdf-delivery-state'
import type { PreparedPdf } from './pdf-delivery-state'
import { ProfileFailure } from './profile-contract'
import { pdfFailureMessage } from './invoice-generation-state'
import { subscribeToApplicationReset } from '@/lib/application-reset-generation'
import { toast } from '@/components/ui/toast'
import * as m from '@/paraglide/messages'

export const INVOICE_ARCHIVE_QUERY_KEY = ['invoice-archive'] as const
const subscribeToHydration = () => () => {}

export const NEXT_INVOICE_NUMBER_QUERY_KEY = [
  ...INVOICE_ARCHIVE_QUERY_KEY,
  'next-number',
] as const

/** Storage failures become a toast; programming defects propagate. */
function reportArchiveFailure(error: unknown, title: string) {
  if (!(error instanceof InvoiceArchiveFailure)) throw error
  toast.add({ title, description: error.message, type: 'error' })
}

export function createInvoiceArchiveHooks({
  archive,
  pdfFilename,
  subscribe,
  numberLimit,
  pdf,
  download,
  print,
}: {
  archive: InvoiceStore
  pdfFilename: ArchivedPdfFilename
  subscribe: (listener: () => void) => () => void
  numberLimit: number
  pdf: ArchiveVersionPdf
  download: InvoicePdfDownload
  print: InvoicePdfPrint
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

  /** Keeps archive queries current and reports whether the browser archive can be read yet. */
  function useArchiveReady() {
    useArchiveEvents()
    return useSyncExternalStore(
      subscribeToHydration,
      () => true,
      () => false,
    )
  }

  function useInvoiceArchive(filter: ArchiveFilter) {
    const hydrated = useArchiveReady()
    return useQuery({
      networkMode: 'always',
      queryKey: [...INVOICE_ARCHIVE_QUERY_KEY, 'list', filter],
      queryFn: () => archive.list(filter),
      enabled: hydrated,
      staleTime: Infinity,
      retry: false,
    })
  }

  function useInvoiceRecord(number: string) {
    const hydrated = useArchiveReady()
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
  /** The record holding this number unless it is in the trash. */
  function useActiveInvoiceRecord(number: string) {
    const hydrated = useArchiveReady()
    return useQuery({
      networkMode: 'always',
      queryKey: [...INVOICE_ARCHIVE_QUERY_KEY, 'record', number],
      queryFn: () => archive.get(number),
      select: (record) => (record && !record.deletedAt ? record : null),
      enabled: hydrated && number.trim() !== '',
      staleTime: Infinity,
      retry: false,
    })
  }

  function useNextInvoiceNumber() {
    const hydrated = useArchiveReady()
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
    /** Changes one record and reports the outcome; true once the change is stored. */
    async function changeRecord(
      change: () => Promise<unknown>,
      succeeded: string,
    ): Promise<boolean> {
      try {
        await change()
      } catch (error) {
        reportArchiveFailure(error, m.archive_operation_failed())
        return false
      } finally {
        await invalidate()
      }
      toast.add({ title: succeeded, type: 'success' })
      return true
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
      pdfFilename,
      /**
       * The trashed record holding this number, which must be restored before
       * reuse; 'failed' once an unreadable archive has been reported.
       */
      async findTrashed(
        number: string,
      ): Promise<InvoiceRecord | null | 'failed'> {
        try {
          const record = await archive.get(number)
          return record?.deletedAt ? record : null
        } catch (error) {
          reportArchiveFailure(error, m.invoice_archive_failed())
          return 'failed'
        }
      },
      softDelete: (number: string) =>
        changeRecord(
          () => archive.softDelete(number),
          m.archive_soft_deleted({ number }),
        ),
      restore: (number: string) =>
        changeRecord(
          () => archive.restore(number),
          m.archive_restored({ number }),
        ),
      deletePermanently: (number: string) =>
        changeRecord(
          () => archive.deletePermanently(number),
          m.archive_deleted({ number }),
        ),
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

  /**
   * Renders an archived version in the current Invoice Language and hands it
   * to `deliver`. Every non-success becomes a toast titled `failedTitle`; the
   * version is marked issued only once the PDF has been delivered.
   */
  function useVersionDelivery(
    failedTitle: () => string,
    /** Resolves 'failed' once it has reported a failure itself. */
    deliver: (rendered: {
      bytes: Uint8Array
      filename: string
    }) => void | Promise<PdfPrintOutcome | 'failed'>,
  ) {
    const client = useQueryClient()
    return async function deliverVersion(
      number: string,
      version: InvoiceVersion,
    ) {
      try {
        const outcome = await pdf(version)
        if (outcome.status === 'profile-invalid') {
          toast.add({
            title: failedTitle(),
            description: m.archive_profile_invalid(),
            type: 'error',
          })
          return
        }
        if ((await deliver(outcome)) === 'failed') return
      } catch (error) {
        toast.add({
          title: failedTitle(),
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
        reportArchiveFailure(error, m.archive_issue_marker_failed())
      } finally {
        await client.invalidateQueries({ queryKey: INVOICE_ARCHIVE_QUERY_KEY })
      }
    }
  }

  /** Downloads an archived version, marks it issued and reports every non-success as a toast. */
  function useVersionDownload() {
    return useVersionDelivery(
      m.archive_download_failed,
      ({ bytes, filename }) => download(bytes, filename),
    )
  }

  /**
   * Prints an archived version through the share menu. When rendering took
   * too long for the browser to accept the tap, the rendered PDF waits in a
   * dialog for another tap; its props are `dialog`.
   */
  function useVersionPrint() {
    const available = usePdfPrintAvailable(print)
    const [ready, setReady] = useState<PreparedPdf | null>(null)
    const delivery = usePreparedPdfDelivery(download, print)
    const printVersion = useVersionDelivery(
      m.pdf_print_failed,
      async ({ bytes, filename }) => {
        const outcome = await printPdf(print, bytes, filename)
        if (outcome === 'needs-gesture')
          setReady({
            bytes,
            filename,
            title: m.pdf_ready_title(),
            description: m.pdf_ready_description(),
          })
        return outcome
      },
    )
    return {
      available,
      printVersion,
      dialog: { pdf: ready, onClose: () => setReady(null), delivery },
    }
  }

  return {
    useVersionDownload,
    useVersionPrint,
    useInvoiceArchive,
    useInvoiceRecord,
    useActiveInvoiceRecord,
    useNextInvoiceNumber,
    useArchiveOperations,
  }
}
