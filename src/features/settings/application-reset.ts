import { cookieName } from '@/paraglide/runtime'
import { THEME_STORAGE_KEY } from '@/lib/theme-policy'
import { resetInvoicingData } from '../invoicing/data-reset'
import { PDF_NOTIFICATION_PREFERENCE_KEY } from '../pwa/notification-preference'
import { ACKNOWLEDGMENT_STORAGE_KEY } from '../release-notes/browser-acknowledgment-persistence'
import {
  INVOICE_LANGUAGE_KEY,
  resetInvoiceLanguage,
} from '@/lib/invoice-language'
import { clearInvoiceDraftForApplicationReset } from '../invoicing/invoice-draft'
import {
  runPwaCriticalOperation,
  waitForPwaCriticalOperations,
} from '../pwa/pwa-critical-operations'
import {
  beginApplicationReset,
  publishApplicationReset,
} from '@/lib/application-reset-generation'

export {
  getApplicationResetGeneration,
  subscribeToApplicationReset,
} from '@/lib/application-reset-generation'

/**
 * Where 1.x kept the Business Profile and the Invoice archive. They are never
 * read or deleted on startup, but a reset removes them, so that it leaves no
 * names, addresses or IBANs behind.
 */
const LEGACY_DATA_KEYS = [
  'regningen.business-profile',
  'regningen.invoice-archive',
]

const USER_DATA_KEYS = [
  INVOICE_LANGUAGE_KEY,
  ...LEGACY_DATA_KEYS,
  THEME_STORAGE_KEY,
  PDF_NOTIFICATION_PREFERENCE_KEY,
  ACKNOWLEDGMENT_STORAGE_KEY,
]

/** Browser-local, app-scoped deletion; a rejected attempt may have partly deleted data. */
export async function resetApplication(): Promise<void> {
  await waitForPwaCriticalOperations()
  await runPwaCriticalOperation(async () => {
    const generation = window.crypto.randomUUID()
    const draftInvalidation = beginApplicationReset(generation)
    await draftInvalidation
    await clearInvoiceDraftForApplicationReset(generation)
    // Every Business Profile and Invoice row, in one transaction.
    await resetInvoicingData()
    for (const key of USER_DATA_KEYS) window.localStorage.removeItem(key)
    document.cookie = `${cookieName}=; path=/; max-age=0; samesite=lax`
    resetInvoiceLanguage()
    await publishApplicationReset(generation)
  })
}
