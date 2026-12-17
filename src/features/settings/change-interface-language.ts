import { getLocale, setLocale } from '@/paraglide/runtime'
import type { Locale } from '@/paraglide/runtime'
import { waitForInvoiceDraftPersistence } from '@/features/invoicing/invoice-draft'
import { waitForPwaCriticalOperations } from '@/features/pwa/pwa-critical-operations'
import { confirmDiscardProfileChanges } from '@/features/invoicing/profile-editing'
import * as m from '@/paraglide/messages'

/** Resolves true once the switch (a reload into the locale) has started; false when it was not needed or declined. */
export async function changeInterfaceLanguage(
  locale: Locale,
): Promise<boolean> {
  if (locale === getLocale()) return false
  await waitForPwaCriticalOperations()
  if (!(await waitForInvoiceDraftPersistence()))
    throw new Error(m.common_switch_failed())
  if (!(await confirmDiscardProfileChanges())) return false
  setLocale(locale)
  return true
}
