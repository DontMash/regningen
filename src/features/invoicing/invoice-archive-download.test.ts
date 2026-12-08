import { afterEach, describe, expect, it, vi } from 'vitest'
import { getLocale, overwriteGetLocale } from '@/paraglide/runtime'
import {
  createArchiveVersionDownload,
  invoiceVersionToDraft,
} from './invoice-archive-download'
import { businessValidation } from './validation-composition'
import type { InvoiceVersion } from './invoice-archive-contract'
import type { InvoiceDocument } from './generation-contract'
import type { BusinessProfileDraft } from './validation-contract'

const originalGetLocale = getLocale
afterEach(() => overwriteGetLocale(originalGetLocale))

const profile: BusinessProfileDraft = {
  businessName: 'Nordlicht Catering',
  serviceDescription: 'Party-Service',
  ownerName: 'Erika Beispiel',
  street: 'Hauptstraße 12',
  postalCode: '20095',
  town: 'Hamburg',
  phone: '040 123456',
  mobile: '',
  iban: 'DE89370400440532013000',
  vatId: 'DE123456789',
  taxNumber: '',
}

const olderProfile: BusinessProfileDraft = {
  ...profile,
  businessName: 'Nordlicht Alt',
}

function createVersion(
  overrides: Partial<InvoiceVersion> = {},
): InvoiceVersion {
  return {
    version: 1,
    createdAt: '2026-06-15T10:00:00.000Z',
    contentHash: '0123456789abcdef',
    language: 'de',
    profileVersionId: 'profile-old',
    invoice: {
      draft: {
        number: '2026-001',
        date: '2026-06-15',
        subject: 'Speisen',
        company: '',
        name: 'Max Mustermann',
        street: 'Musterstraße 1',
        postalCode: '20095',
        town: 'Hamburg',
        rate: 7,
        items: [{ description: 'Catering', amount: '107,00' }],
      },
      positions: [{ description: 'Catering', grossAmount: 10700 }],
    },
    totals: { gross: 10700, net: 10000, tax: 700 },
    ...overrides,
  }
}

function createHarness({
  versions = {},
  current = profile,
}: {
  versions?: Record<string, BusinessProfileDraft | null>
  current?: BusinessProfileDraft | null
} = {}) {
  const render = vi.fn(
    async (_document: InvoiceDocument) => new Uint8Array([1]),
  )
  const download = vi.fn()
  const downloadVersion = createArchiveVersionDownload({
    pdf: { render },
    download,
    validation: businessValidation,
    loadProfileVersion: async (id) => versions[id] ?? null,
    loadCurrentProfile: async () => current,
  })
  return { render, download, downloadVersion }
}

describe('archive version download', () => {
  it('re-renders the stored version with its referenced profile version', async () => {
    const { render, download, downloadVersion } = createHarness({
      versions: { 'profile-old': olderProfile },
    })
    const filename = await downloadVersion(createVersion())
    expect(render).toHaveBeenCalledTimes(1)
    const document = render.mock.calls[0][0]
    expect(document.profile.businessName).toBe('Nordlicht Alt')
    expect(document.invoice.draft.number).toBe('2026-001')
    expect(document.totals).toEqual({ gross: 10700, net: 10000, tax: 700 })
    expect(download).toHaveBeenCalledWith(
      expect.any(Uint8Array),
      'Rechnung_2026-001_2026-06-15.pdf',
    )
    expect(filename).toBe('Rechnung_2026-001_2026-06-15.pdf')
  })

  it('falls back to the current profile when the referenced version is missing', async () => {
    const { render, downloadVersion } = createHarness({ versions: {} })
    await downloadVersion(createVersion())
    expect(render.mock.calls[0][0].profile.businessName).toBe(
      'Nordlicht Catering',
    )
  })

  it('adds a -vN suffix only for versions greater than 1 and localizes the filename', async () => {
    overwriteGetLocale(() => 'de')
    const { download, downloadVersion } = createHarness({
      versions: { 'profile-old': olderProfile },
    })
    await downloadVersion(createVersion({ version: 2 }))
    expect(download.mock.calls[0][1]).toBe(
      'Rechnung_2026-001_2026-06-15-v2.pdf',
    )
    await downloadVersion(createVersion({ version: 3, language: 'en' }))
    expect(download.mock.calls[1][1]).toBe('Invoice_2026-001_2026-06-15-v3.pdf')
  })

  it('rejects when no usable profile exists', async () => {
    const { downloadVersion } = createHarness({ versions: {}, current: null })
    await expect(downloadVersion(createVersion())).rejects.toThrow(
      'Das PDF dieser Version kann nicht erneut erstellt werden.',
    )
  })

  it('maps a stored version back to editable draft fields', () => {
    const draft = invoiceVersionToDraft(createVersion())
    expect(draft.number).toBe('2026-001')
    expect(draft.date).toBe('2026-06-15')
    expect(draft.items).toEqual([{ description: 'Catering', amount: '107,00' }])
  })
})
