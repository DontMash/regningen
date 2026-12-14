import { createInvoiceEditorState } from './invoice-editor-state'
import {
  clearStoredInvoiceDraft,
  createEmptyInvoiceDraft,
  invoiceDraftPersistenceStore,
  invoiceDraftStore,
  invoicePositionDraftStore,
} from './invoice-draft-store'
import { invoiceEditingDomain } from './validation-domain'
import { businessValidation } from './validation-composition'
import { NEXT_INVOICE_NUMBER_QUERY_KEY } from './invoice-archive-query'
import { getQueryClient } from '@/integrations/tanstack-query/query-client'

export function localInvoiceDate() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10)
}

export const invoiceEditorState = createInvoiceEditorState({
  invoice: invoiceDraftStore,
  unfinished: invoicePositionDraftStore,
  editing: invoiceEditingDomain,
  validation: businessValidation,
  freshInvoice: () => ({
    ...createEmptyInvoiceDraft(),
    date: localInvoiceDate(),
    number:
      getQueryClient().getQueryData<string | null>(
        NEXT_INVOICE_NUMBER_QUERY_KEY,
      ) ?? '',
  }),
  isRestored: () => invoiceDraftPersistenceStore.state.restored,
  clearPersisted: clearStoredInvoiceDraft,
})
