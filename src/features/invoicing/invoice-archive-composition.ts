import {
  archivedPdfFilename,
  createInvoiceArchive,
} from './invoice-archive-domain'
import {
  createBrowserInvoiceArchiveRepository,
  INVOICE_ARCHIVE_STORAGE_KEY,
} from './invoice-archive-repository'
import { sha256ContentHash } from './invoice-archive-hash'
import { createInvoiceArchiveHooks } from './invoice-archive-query'
import { businessValidation } from './validation-composition'
import { createArchiveVersionPdf } from './invoice-archive-pdf'
import { invoicePdfCapability } from './pdf'
import { downloadInvoicePdf } from './pdf-download'
import { invoicePdfPrint } from './pdf-print'
import { profileHistory } from './business-profile-query'
import type { InvoiceArchive } from './invoice-archive-contract'
import { getInvoiceLanguage } from '@/lib/invoice-language'

// Browser access is deferred until an operation; composition also executes during SSR.
let archive: InvoiceArchive | null = null
function openBrowserArchive(): InvoiceArchive {
  archive ??= createInvoiceArchive(
    createBrowserInvoiceArchiveRepository(),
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
  markIssued: (number, version) =>
    openBrowserArchive().markIssued(number, version),
  nextNumber: (maxLength) => openBrowserArchive().nextNumber(maxLength),
  pdfFilename: archivedPdfFilename,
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

export const invoiceArchiveHooks = createInvoiceArchiveHooks({
  archive: invoiceArchive,
  subscribe: subscribeToArchiveStorage,
  numberLimit: businessValidation.invoiceFieldLimits.number,
  download: downloadInvoicePdf,
  print: invoicePdfPrint,
  pdf: createArchiveVersionPdf({
    pdf: invoicePdfCapability,
    validation: businessValidation,
    loadProfileVersion: profileHistory.loadVersion,
    loadCurrentProfile: profileHistory.loadCurrent,
    invoiceLanguage: getInvoiceLanguage,
  }),
})
