import { createBusinessProfileScenario } from '../../scenarios/business-profile'
import type { BusinessProfileScenarioInput } from '../../scenarios/business-profile'
import type { InvoiceScenarioInput } from '../../scenarios/invoice'
import { createInvoiceGeneration } from '@/features/invoicing/generation-domain'
import { businessValidation } from '@/features/invoicing/validation-composition'
import type { InvoiceDocument } from '@/features/invoicing/generation-contract'
import { database } from '@/features/invoicing/database/client'
import { createInvoiceStore } from '@/features/invoicing/database-stores'
import { setDatabaseClock } from './database'

const validateOnly = createInvoiceGeneration(businessValidation, {
  render: () => Promise.reject(new Error('Archive support never renders.')),
})

/** The document the editor would archive for this input, normalized by the app's own validation. */
export async function archivedInvoiceDocument(
  invoice: InvoiceScenarioInput,
  {
    profile = createBusinessProfileScenario(),
    language = 'de',
  }: {
    profile?: BusinessProfileScenarioInput
    language?: 'de' | 'en'
  } = {},
): Promise<InvoiceDocument> {
  const outcome = await validateOnly.validate(
    profile,
    {
      number: invoice.number,
      date: invoice.date,
      subject: invoice.subject,
      ...invoice.recipient,
      rate: invoice.vatRate,
      items: invoice.positions,
    },
    language,
  )
  if (outcome.status !== 'valid')
    throw new Error(
      `Invoice scenario ${invoice.number} cannot be archived: ${JSON.stringify(outcome)}`,
    )
  return outcome.document
}

/** Timestamps one second apart, so archive order follows recording order. */
export function sequentialArchiveClock() {
  let tick = 0
  return () => `2026-06-15T10:00:${String(tick++).padStart(2, '0')}.000Z`
}

/** The page's Invoice store over this test's database, with a deterministic clock. */
export function openTestInvoiceArchive(now = sequentialArchiveClock()) {
  setDatabaseClock(now)
  return createInvoiceStore(database)
}
