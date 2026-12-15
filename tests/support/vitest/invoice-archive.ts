import { createBusinessProfileScenario } from '../../scenarios/business-profile'
import type { BusinessProfileScenarioInput } from '../../scenarios/business-profile'
import type { InvoiceScenarioInput } from '../../scenarios/invoice'
import { createInvoiceGeneration } from '@/features/invoicing/generation-domain'
import { businessValidation } from '@/features/invoicing/validation-composition'
import type { InvoiceDocument } from '@/features/invoicing/generation-contract'
import { createInvoiceArchive } from '@/features/invoicing/invoice-archive-domain'
import { createInvoiceArchiveRepository } from '@/features/invoicing/invoice-archive-repository'
import { sha256ContentHash } from '@/features/invoicing/invoice-archive-hash'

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

/** The browser archive over this test's localStorage, with a deterministic clock. */
export function openTestInvoiceArchive(now = sequentialArchiveClock()) {
  return createInvoiceArchive(
    createInvoiceArchiveRepository(window.localStorage),
    sha256ContentHash,
    now,
  )
}
