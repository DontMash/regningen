import { archivedPdfFilename } from './invoice-archive-domain'
import { createInvoiceArchiveHooks } from './invoice-archive-query'
import { businessValidation } from './validation-composition'
import { createArchiveVersionPdf } from './invoice-archive-pdf'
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
    pdf: {
      // The PDF library loads with the first Download or Print, so that the
      // list and the settings open without it.
      render: async (document) =>
        (await import('./pdf')).invoicePdfCapability.render(document),
    },
    validation: businessValidation,
    loadProfileVersion: profileHistory.loadVersion,
    loadCurrentProfile: profileHistory.loadCurrent,
    invoiceLanguage: getInvoiceLanguage,
  }),
})
