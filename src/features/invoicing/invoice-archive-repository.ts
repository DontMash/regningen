import { z } from '@/lib/validation'
import * as m from '@/paraglide/messages'
import { InvoiceArchiveFailure } from './invoice-archive-contract'
import type {
  InvoiceArchiveStorage,
  InvoiceRecord,
} from './invoice-archive-contract'
import { SUPPORTED_VAT_RATES } from './validation-contract'
import {
  getApplicationResetGeneration,
  INITIAL_APPLICATION_RESET_GENERATION,
} from '@/lib/application-reset-generation'

export const INVOICE_ARCHIVE_STORAGE_KEY = 'regningen.invoice-archive'

function browserStorage<T>(operation: () => T): T {
  try {
    return operation()
  } catch (cause) {
    if (cause instanceof DOMException) {
      throw new InvoiceArchiveFailure('storage', cause.message, { cause })
    }
    throw cause
  }
}

export type InvoiceArchiveLocalStorage = Pick<
  Storage,
  'getItem' | 'setItem' | 'removeItem'
>

const lineSchema = z
  .object({
    description: z.string(),
    amount: z.string(),
    amountLocale: z.enum(['de', 'en']).optional(),
  })
  .strict()

const validatedInvoiceSchema = z
  .object({
    draft: z
      .object({
        number: z.string(),
        date: z.string(),
        subject: z.string(),
        company: z.string(),
        name: z.string(),
        street: z.string(),
        postalCode: z.string(),
        town: z.string(),
        rate: z.literal(SUPPORTED_VAT_RATES),
        items: z.array(lineSchema),
      })
      .strict(),
    positions: z.array(
      z.object({ description: z.string(), grossAmount: z.number() }).strict(),
    ),
  })
  .strict()

const invoiceVersionSchema = z
  .object({
    version: z.number().int().positive(),
    createdAt: z.string(),
    contentHash: z.string(),
    language: z.enum(['de', 'en']),
    profileVersionId: z.string(),
    invoice: validatedInvoiceSchema,
    totals: z
      .object({ gross: z.number(), net: z.number(), tax: z.number() })
      .strict(),
  })
  .strict()

const invoiceRecordSchema = z
  .object({
    number: z.string(),
    versions: z.array(invoiceVersionSchema),
    deletedAt: z.string().optional(),
  })
  .strict()

/** Structural decoding accepts archived records, not business validity. */
const archiveSchema = z
  .object({
    schemaVersion: z.literal(1),
    records: z.array(invoiceRecordSchema),
  })
  .strict()

const storedArchiveSchema = archiveSchema.extend({
  resetGeneration: z.string().optional(),
})

function readStored(text: string): {
  records: InvoiceRecord[]
  generation: string
} {
  let decoded: unknown
  try {
    decoded = JSON.parse(text)
  } catch (cause) {
    throw new InvoiceArchiveFailure(
      'representation',
      m.invoice_archive_storage_invalid(),
      { cause },
    )
  }
  const result = storedArchiveSchema.safeParse(decoded)
  if (!result.success) {
    throw new InvoiceArchiveFailure(
      'representation',
      m.invoice_archive_storage_invalid(),
      { cause: result.error },
    )
  }
  return {
    records: result.data.records,
    generation:
      result.data.resetGeneration ?? INITIAL_APPLICATION_RESET_GENERATION,
  }
}

export function createInvoiceArchiveRepository(
  storage: InvoiceArchiveLocalStorage,
  getGeneration: () => string = getApplicationResetGeneration,
) {
  function loadStored(): {
    records: InvoiceRecord[]
    generation: string
  } | null {
    const text = browserStorage(() =>
      storage.getItem(INVOICE_ARCHIVE_STORAGE_KEY),
    )
    if (text === null) return null
    return readStored(text)
  }

  return {
    /** Archived records of the current generation; null when empty or stale. */
    async loadArchive(): Promise<InvoiceRecord[] | null> {
      const stored = loadStored()
      if (stored === null || stored.generation !== getGeneration()) return null
      return stored.records
    },

    async saveArchive(
      records: InvoiceRecord[],
      generation = getGeneration(),
    ): Promise<void> {
      const normalized = archiveSchema.parse({ schemaVersion: 1, records })
      if (generation !== getGeneration())
        throw new InvoiceArchiveFailure(
          'reset',
          m.invoice_archive_reset_before_save(),
        )
      browserStorage(() =>
        storage.setItem(
          INVOICE_ARCHIVE_STORAGE_KEY,
          JSON.stringify({ ...normalized, resetGeneration: generation }),
        ),
      )
      if (generation !== getGeneration())
        throw new InvoiceArchiveFailure(
          'reset',
          m.invoice_archive_reset_during_save(),
        )
    },

    async deleteArchive(generation = getGeneration()): Promise<void> {
      if (generation !== getGeneration())
        throw new InvoiceArchiveFailure(
          'reset',
          m.invoice_archive_reset_before_delete(),
        )
      browserStorage(() => storage.removeItem(INVOICE_ARCHIVE_STORAGE_KEY))
    },
  }
}

export function createBrowserInvoiceArchiveRepository() {
  if (typeof window === 'undefined') {
    throw new InvoiceArchiveFailure('storage', m.invoice_archive_ssr())
  }
  return createInvoiceArchiveRepository(
    browserStorage(() => window.localStorage),
  )
}

/** Bridge between the persistence repository and the domain storage adapter. */
export function createRepositoryArchiveStorage(
  repository: ReturnType<typeof createInvoiceArchiveRepository>,
): InvoiceArchiveStorage {
  return {
    load: () => repository.loadArchive(),
    save: (records) => repository.saveArchive(records),
  }
}
