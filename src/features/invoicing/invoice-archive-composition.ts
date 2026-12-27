import { archivedPdfFilename } from './invoice-archive-domain'
import { createInvoiceArchiveHooks } from './invoice-archive-query'
import { businessValidation } from './validation-composition'
import { createArchiveVersionPdf } from './invoice-archive-pdf'
import { invoicePdfCapability } from './pdf'
import { downloadInvoicePdf } from './pdf-download'
import { invoicePdfPrint } from './pdf-print'
import { profileHistory } from './business-profile-query'
import { database, subscribeToChanges } from './database/client'
import { createInvoiceStore } from './database-stores'
import type { InvoiceStore } from './invoice-archive-contract'
import { getInvoiceLanguage } from '@/lib/invoice-language'

export const invoiceArchive: InvoiceStore = createInvoiceStore(database)

export const invoiceArchiveHooks = createInvoiceArchiveHooks({
  archive: invoiceArchive,
  pdfFilename: archivedPdfFilename,
  subscribe: (listener) => subscribeToChanges('invoices', listener),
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
