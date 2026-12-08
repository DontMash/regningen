/** Supported composition: consumers receive the archive domain and hooks, never concrete storage. */
import { createInvoiceArchive } from './invoice-archive-domain'
import {
  createBrowserInvoiceArchiveRepository,
  createRepositoryArchiveStorage,
  INVOICE_ARCHIVE_STORAGE_KEY,
} from './invoice-archive-repository'
import { sha256ContentHash } from './invoice-archive-hash'
import { createInvoiceArchiveHooks } from './invoice-archive-query'
import { businessValidation } from './validation-composition'
import type { InvoiceArchive } from './invoice-archive-contract'

// Browser access is deferred until an operation; composition also executes during SSR.
let archive: InvoiceArchive | null = null
function openBrowserArchive(): InvoiceArchive {
  archive ??= createInvoiceArchive(
    createRepositoryArchiveStorage(createBrowserInvoiceArchiveRepository()),
    sha256ContentHash,
  )
  return archive
}

export const invoiceArchive: InvoiceArchive = {
  recordCreation: (document, profileVersionId) =>
    openBrowserArchive().recordCreation(document, profileVersionId),
  list: (filter) => openBrowserArchive().list(filter),
  get: (number) => openBrowserArchive().get(number),
  softDelete: (number) => openBrowserArchive().softDelete(number),
  restore: (number) => openBrowserArchive().restore(number),
  deletePermanently: (number) => openBrowserArchive().deletePermanently(number),
  nextNumber: (maxLength) => openBrowserArchive().nextNumber(maxLength),
}

function subscribeToArchiveStorage(listener: () => void) {
  if (typeof window === 'undefined') return () => {}
  const onStorage = (event: StorageEvent) => {
    if (event.key === INVOICE_ARCHIVE_STORAGE_KEY || event.key === null)
      listener()
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

export const invoiceArchiveHooks = createInvoiceArchiveHooks(
  invoiceArchive,
  subscribeToArchiveStorage,
  businessValidation.invoiceFieldLimits.number,
)

export { nextInvoiceNumberStore } from './invoice-archive-query'
