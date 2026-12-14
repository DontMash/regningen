import { afterEach, describe, expect, it, vi } from 'vitest'
import { getLocale, overwriteGetLocale } from '@/paraglide/runtime'
import { createArchiveVersionDownload } from './invoice-archive-download'
import { businessValidation } from './validation-composition'
import type { InvoiceVersion } from './invoice-archive-contract'
import type { InvoiceDocument } from './generation-contract'
import { InvoicePdfFailure } from './generation-contract'
import type { BusinessProfileDraft, EntryLanguage } from './validation-contract'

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
  language = 'de',
}: {
  versions?: Record<string, BusinessProfileDraft | null>
  current?: BusinessProfileDraft | null
  language?: EntryLanguage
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
    invoiceLanguage: () => language,
  })
  return { render, download, downloadVersion }
}

describe('archive version download', () => {
  it('re-renders the stored version with its referenced profile version', async () => {
    const { render, download, downloadVersion } = createHarness({
      versions: { 'profile-old': olderProfile },
    })
    const outcome = await downloadVersion(createVersion())
    expect(render).toHaveBeenCalledTimes(1)
    const document = render.mock.calls[0][0]
    expect(document.profile.businessName).toBe('Nordlicht Alt')
    expect(document.invoice.draft.number).toBe('2026-001')
    expect(document.totals).toEqual({ gross: 10700, net: 10000, tax: 700 })
    expect(download).toHaveBeenCalledWith(
      expect.any(Uint8Array),
      'Rechnung_2026-001_2026-06-15.pdf',
    )
    expect(outcome).toEqual({
      status: 'downloaded',
      filename: 'Rechnung_2026-001_2026-06-15.pdf',
    })
  })

  it('falls back to the current profile when the referenced version is missing', async () => {
    const { render, downloadVersion } = createHarness({ versions: {} })
    await downloadVersion(createVersion())
    expect(render.mock.calls[0][0].profile.businessName).toBe(
      'Nordlicht Catering',
    )
  })

  it('adds a -vN suffix only for versions greater than 1', async () => {
    const { download, downloadVersion } = createHarness({
      versions: { 'profile-old': olderProfile },
    })
    await downloadVersion(createVersion({ version: 2 }))
    expect(download.mock.calls[0][1]).toBe(
      'Rechnung_2026-001_2026-06-15-v2.pdf',
    )
  })

  it.each([
    { language: 'de', filename: 'Rechnung_2026-001_2026-06-15-v3.pdf' },
    { language: 'en', filename: 'Invoice_2026-001_2026-06-15-v3.pdf' },
  ] as const)(
    'renders and names the PDF in the current $language Invoice Language regardless of the interface',
    async ({ language, filename }) => {
      overwriteGetLocale(() => (language === 'de' ? 'en' : 'de'))
      const { render, download, downloadVersion } = createHarness({
        versions: { 'profile-old': olderProfile },
        language,
      })
      await downloadVersion(createVersion({ version: 3 }))
      expect(render.mock.calls[0][0].language).toBe(language)
      expect(download.mock.calls[0][1]).toBe(filename)
    },
  )

  it.each([
    ['no profile exists', null],
    ['the profile is incomplete', { ...profile, ownerName: '' }],
  ])(
    'reports an invalid profile without rendering when %s',
    async (_case, current) => {
      const { render, download, downloadVersion } = createHarness({
        versions: {},
        current,
      })
      expect(await downloadVersion(createVersion())).toEqual({
        status: 'profile-invalid',
      })
      expect(render).not.toHaveBeenCalled()
      expect(download).not.toHaveBeenCalled()
    },
  )

  it('keeps a render failure typed so callers can explain it', async () => {
    const failure = new InvoicePdfFailure('characters')
    const { downloadVersion } = createHarness({
      versions: { 'profile-old': olderProfile },
    })
    const rejecting = createArchiveVersionDownload({
      pdf: {
        render: async () => {
          throw failure
        },
      },
      download: vi.fn(),
      validation: businessValidation,
      loadProfileVersion: async () => olderProfile,
      loadCurrentProfile: async () => profile,
      invoiceLanguage: () => 'de',
    })
    await expect(rejecting(createVersion())).rejects.toBe(failure)
    expect((await downloadVersion(createVersion())).status).toBe('downloaded')
  })
})
