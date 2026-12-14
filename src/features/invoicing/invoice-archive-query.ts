import { useEffect, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Store } from '@tanstack/store'
import type {
  ArchiveFilter,
  InvoiceArchive,
  InvoiceRecord,
  RecordCreation,
} from './invoice-archive-contract'
import type { InvoiceDocument } from './generation-contract'
import { subscribeToApplicationReset } from '@/lib/application-reset-generation'

export const INVOICE_ARCHIVE_QUERY_KEY = ['invoice-archive'] as const
const subscribeToHydration = () => () => {}

export const nextInvoiceNumberStore = new Store<string>('')

export function createInvoiceArchiveHooks(
  archive: InvoiceArchive,
  subscribe: (listener: () => void) => () => void,
  numberLimit: number,
) {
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

  function useSyncNextInvoiceNumber() {
    useArchiveEvents()
    const hydrated = useSyncExternalStore(
      subscribeToHydration,
      () => true,
      () => false,
    )
    const query = useQuery({
      networkMode: 'always',
      queryKey: [...INVOICE_ARCHIVE_QUERY_KEY, 'next-number'],
      queryFn: () => archive.nextNumber(numberLimit),
      enabled: hydrated,
      staleTime: Infinity,
      retry: false,
    })
    useEffect(() => {
      if (query.data !== undefined)
        nextInvoiceNumberStore.setState(() => query.data ?? '')
    }, [query.data])
    return query
  }

  function useArchiveOperations() {
    const client = useQueryClient()
    async function invalidate() {
      await client.invalidateQueries({ queryKey: INVOICE_ARCHIVE_QUERY_KEY })
    }
    async function refreshNextNumber() {
      const next = await archive.nextNumber(numberLimit)
      nextInvoiceNumberStore.setState(() => next ?? '')
    }
    return {
      async recordCreation(
        document: InvoiceDocument,
        profileVersionId: string,
      ): Promise<RecordCreation> {
        const outcome = await archive.recordCreation(document, profileVersionId)
        await invalidate()
        await refreshNextNumber()
        return outcome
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
        await refreshNextNumber()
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
      async refreshNextNumber() {
        await refreshNextNumber()
      },
    }
  }

  return {
    useInvoiceArchive,
    useInvoiceRecord,
    useSyncNextInvoiceNumber,
    useArchiveOperations,
  }
}
