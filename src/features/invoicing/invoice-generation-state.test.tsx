// @vitest-environment jsdom

import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { toast } from '@/components/ui/toast'
import { beginApplicationReset } from '@/lib/application-reset-generation'
import { getLocale, overwriteGetLocale } from '@/paraglide/runtime'
import { createBusinessProfileScenario } from '../../../tests/scenarios/business-profile'
import { createInvoiceScenario } from '../../../tests/scenarios/invoice'
import { createInvoiceGeneration } from './generation-domain'
import { businessValidation } from './validation-composition'
import { InvoicePdfFailure } from './generation-contract'
import type { InvoiceDocument } from './generation-contract'
import {
  pdfFailureMessage,
  useInvoiceGeneration,
} from './invoice-generation-state'
import type { InvoiceArchiveAccess } from './invoice-generation-state'
import { archivedPdfFilename } from './invoice-archive-domain'
import type { BusinessProfileVersion } from './profile-contract'
import { InvoiceArchiveFailure } from './invoice-archive-contract'

const originalLocale = getLocale
// Hook tests observe the UI-facing operation; real PDF content has separate
// domain-operation and production-browser evidence.
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  window.localStorage.clear()
  overwriteGetLocale(originalLocale)
})
function currentProfile(): BusinessProfileVersion {
  return {
    id: 'profile-v9',
    createdAt: '2026-06-01T08:00:00.000Z',
    profile: createBusinessProfileScenario(),
  }
}

function draft() {
  const { input } = createInvoiceScenario()
  return {
    ...input,
    ...input.recipient,
    rate: input.vatRate,
    items: input.positions,
  }
}

function createArchiveAccess(
  markIssued: InvoiceArchiveAccess['markIssued'] = async () => null,
) {
  const creations: Array<{ number: string; profileVersionId: string }> = []
  const issued: Array<{ number: string; version: number }> = []
  let version = 0
  return {
    creations,
    issued,
    archive: {
      pdfFilename: archivedPdfFilename,
      markIssued: async (number: string, issuedVersion: number) => {
        issued.push({ number, version: issuedVersion })
        return markIssued(number, issuedVersion)
      },
      recordCreation: async (
        document: InvoiceDocument,
        profileVersionId: string,
      ) => {
        version += 1
        creations.push({
          number: document.invoice.draft.number,
          profileVersionId,
        })
        return {
          status: 'created' as const,
          kind: version === 1 ? ('new' as const) : ('version' as const),
          record: { number: document.invoice.draft.number, versions: [] },
          version: {
            version,
            createdAt: '2026-06-15T10:00:00.000Z',
            contentHash: `h${version}`,
            language: 'de' as const,
            profileVersionId: 'profile-v9',
            invoice: document.invoice,
            totals: document.totals,
          },
        }
      },
    },
  }
}

describe('UI-facing Invoice generation', () => {
  it('reports invalid input without downloading or discarding the failure details', async () => {
    const generation = createInvoiceGeneration(businessValidation, {
      render: async () => new Uint8Array([1]),
    })
    const download = vi.fn()
    const { result } = renderHook(() =>
      useInvoiceGeneration(generation, download, createArchiveAccess().archive),
    )
    await act(async () => {
      expect(
        await result.current.generate(
          currentProfile(),
          { ...draft(), items: [] },
          'de',
        ),
      ).toBe('failed')
    })
    expect(download).not.toHaveBeenCalled()
    expect(result.current.failure).toMatchObject({
      status: 'invalid',
      invoiceFailures: [{ reason: 'position-required' }],
    })
    expect(result.current.isGenerating).toBe(false)
  })

  it('preserves format failure context and reports no successful download', async () => {
    const failure = new InvoicePdfFailure('characters', {
      cause: new Error('encoder'),
    })
    const generation = createInvoiceGeneration(businessValidation, {
      render: async () => {
        throw failure
      },
    })
    const download = vi.fn()
    const { result } = renderHook(() =>
      useInvoiceGeneration(generation, download, createArchiveAccess().archive),
    )
    await act(async () => {
      expect(
        await result.current.generate(currentProfile(), draft(), 'en'),
      ).toBe('failed')
    })
    expect(download).not.toHaveBeenCalled()
    expect(result.current.failure).toBe(failure)
    expect(result.current.isGenerating).toBe(false)
  })

  it.each([
    ['edit', false],
    ['reset', false],
    ['reset', true],
    ['unmount', false],
    ['unmount', true],
    ['application-reset', false],
    ['application-reset', true],
  ] as const)(
    'bounds delayed snapshot completion after %s (rejected: %s)',
    async (action, rejected) => {
      const notify = vi.spyOn(toast, 'add')
      let resolve!: (bytes: Uint8Array) => void
      let reject!: (error: unknown) => void
      let revision = 0
      const generation = createInvoiceGeneration(businessValidation, {
        render: () =>
          new Promise<Uint8Array>((yes, no) => {
            resolve = yes
            reject = no
          }),
      })
      const download = vi.fn()
      const { result, unmount } = renderHook(() =>
        useInvoiceGeneration(
          generation,
          download,
          createArchiveAccess().archive,
          () => revision,
        ),
      )
      let pending!: ReturnType<typeof result.current.generate>
      let working = draft()
      // Let validation finish so the snapshot is waiting on the renderer.
      await act(async () => {
        pending = result.current.generate(currentProfile(), working, 'de')
      })
      if (action === 'edit')
        working = { ...working, number: 'new working number' }
      if (action === 'reset') revision++
      if (action === 'unmount') unmount()
      if (action === 'application-reset')
        await act(() => beginApplicationReset('new-reset'))
      await act(async () => {
        if (rejected) reject(new TypeError('obsolete renderer'))
        else resolve(new Uint8Array([1]))
        expect(await pending).toBe(action === 'edit' ? 'created' : 'canceled')
      })
      expect(download).toHaveBeenCalledTimes(action === 'edit' ? 1 : 0)
      expect(notify).toHaveBeenCalledTimes(action === 'edit' ? 1 : 0)
      if (action === 'edit') {
        expect(working.number).toBe('new working number')
        expect(download.mock.calls[0]?.[1]).not.toContain('new_working_number')
      }
      if (action !== 'unmount') expect(result.current.failure).toBeNull()
    },
  )

  it.each([
    ['business-name', 'Der Unternehmensname ist zu lang für das PDF.'],
    ['service', 'Die Leistungsbeschreibung ist zu lang für das PDF.'],
    ['addresses', 'Die Anschriften sind zu umfangreich für eine Seite.'],
    ['subject', 'Der Betreff ist zu lang für eine Seite.'],
    ['description', 'Eine Positionsbeschreibung ist zu lang für eine Seite.'],
    [
      'positions',
      'Zu viele lange Positionen für eine Seite. Bitte Beschreibungen kürzen.',
    ],
    ['invoice', 'Die Rechnungsdaten sind zu umfangreich für eine Seite.'],
  ] as const)(
    'provides meaningful feedback for the %s format failure',
    (reason, expected) => {
      overwriteGetLocale(() => 'de')
      expect(pdfFailureMessage(new InvoicePdfFailure(reason))).toBe(expected)
    },
  )

  it.each([
    {
      locale: 'de',
      unavailable:
        'PDF-Erstellung oder Download ist in diesem Browser nicht verfügbar.',
      format: 'Bitte Sonderzeichen in den Angaben prüfen.',
    },
    {
      locale: 'en',
      unavailable: 'PDF generation or download is unavailable in this browser.',
      format: 'Please check special characters in the details.',
    },
  ] as const)(
    'localizes capability feedback in $locale independently of Invoice Language',
    ({ locale, unavailable, format }) => {
      overwriteGetLocale(() => locale)
      expect(pdfFailureMessage(new InvoicePdfFailure('unavailable'))).toBe(
        unavailable,
      )
      expect(pdfFailureMessage(new InvoicePdfFailure('characters'))).toContain(
        format,
      )
      expect(pdfFailureMessage(new TypeError('defect'))).not.toBe('defect')
    },
  )
})

describe('UI-facing generation with archiving', () => {
  it('archives the validated document before rendering and suffixes versioned filenames', async () => {
    const { archive, creations } = createArchiveAccess()
    const render = vi.fn(async () => new Uint8Array([1]))
    const generation = createInvoiceGeneration(businessValidation, { render })
    const download = vi.fn()
    const { result } = renderHook(() =>
      useInvoiceGeneration(generation, download, archive),
    )
    const { input } = createInvoiceScenario({ number: '2026-001' })
    const working = {
      ...input,
      ...input.recipient,
      rate: input.vatRate,
      items: input.positions,
    }
    await act(async () => {
      expect(
        await result.current.generate(currentProfile(), working, 'de'),
      ).toBe('created')
    })
    expect(creations).toEqual([
      { number: '2026-001', profileVersionId: 'profile-v9' },
    ])
    expect(download.mock.calls[0]?.[1]).toBe('Rechnung_2026-001_2026-06-15.pdf')
    await act(async () => {
      await result.current.generate(currentProfile(), working, 'de')
    })
    expect(download.mock.calls[1]?.[1]).toBe(
      'Rechnung_2026-001_2026-06-15-v2.pdf',
    )
  })

  it('marks the archived version issued once its PDF is downloaded', async () => {
    const { archive, issued } = createArchiveAccess()
    const generation = createInvoiceGeneration(businessValidation, {
      render: async () => new Uint8Array([1]),
    })
    const download = vi.fn()
    const { result } = renderHook(() =>
      useInvoiceGeneration(generation, download, archive),
    )
    const { input } = createInvoiceScenario({ number: '2026-001' })
    await act(async () => {
      await result.current.generate(
        currentProfile(),
        {
          ...input,
          ...input.recipient,
          rate: input.vatRate,
          items: input.positions,
        },
        'de',
      )
    })
    expect(download).toHaveBeenCalledOnce()
    expect(issued).toEqual([{ number: '2026-001', version: 1 }])
  })

  it('still delivers the PDF and reports it when storing the issued marker fails', async () => {
    overwriteGetLocale(() => 'de')
    const notify = vi.spyOn(toast, 'add')
    const { archive } = createArchiveAccess(async () => {
      throw new InvoiceArchiveFailure('storage', 'Speicher voll')
    })
    const generation = createInvoiceGeneration(businessValidation, {
      render: async () => new Uint8Array([1]),
    })
    const download = vi.fn()
    const { result } = renderHook(() =>
      useInvoiceGeneration(generation, download, archive),
    )
    const { input } = createInvoiceScenario({ number: '2026-001' })
    await act(async () => {
      expect(
        await result.current.generate(
          currentProfile(),
          {
            ...input,
            ...input.recipient,
            rate: input.vatRate,
            items: input.positions,
          },
          'de',
        ),
      ).toBe('created')
    })
    expect(download).toHaveBeenCalledOnce()
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'PDF wurde erstellt', type: 'success' }),
    )
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Ausstellung konnte nicht gespeichert werden',
        description: 'Speicher voll',
        type: 'error',
      }),
    )
  })

  it('keeps the archived invoice when PDF rendering fails and reports the PDF failure', async () => {
    const { archive, creations } = createArchiveAccess()
    const failure = new InvoicePdfFailure('characters')
    const generation = createInvoiceGeneration(businessValidation, {
      render: async () => {
        throw failure
      },
    })
    const download = vi.fn()
    const { result } = renderHook(() =>
      useInvoiceGeneration(generation, download, archive),
    )
    const { input } = createInvoiceScenario({ number: '2026-001' })
    const working = {
      ...input,
      ...input.recipient,
      rate: input.vatRate,
      items: input.positions,
    }
    await act(async () => {
      expect(
        await result.current.generate(currentProfile(), working, 'de'),
      ).toBe('failed')
    })
    expect(creations).toEqual([
      { number: '2026-001', profileVersionId: 'profile-v9' },
    ])
    expect(download).not.toHaveBeenCalled()
    expect(result.current.failure).toBe(failure)
  })

  it('saves a valid invoice to the archive without rendering, downloading or issuing a PDF', async () => {
    overwriteGetLocale(() => 'de')
    const { archive, creations, issued } = createArchiveAccess()
    const render = vi.fn(async () => new Uint8Array([1]))
    const generation = createInvoiceGeneration(businessValidation, { render })
    const download = vi.fn()
    const notify = vi.spyOn(toast, 'add')
    const { result } = renderHook(() =>
      useInvoiceGeneration(generation, download, archive),
    )
    const { input } = createInvoiceScenario({ number: '2026-002' })
    const working = {
      ...input,
      ...input.recipient,
      rate: input.vatRate,
      items: input.positions,
    }
    await act(async () => {
      expect(
        await result.current.archiveWithoutPdf(currentProfile(), working, 'de'),
      ).toBe('archived')
    })
    expect(creations).toEqual([
      { number: '2026-002', profileVersionId: 'profile-v9' },
    ])
    expect(render).not.toHaveBeenCalled()
    expect(issued).toEqual([])
    expect(download).not.toHaveBeenCalled()
    expect(result.current.isSaving).toBe(false)
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Rechnung gespeichert',
        description: 'Rechnung wurde als Version 1 archiviert.',
        type: 'success',
      }),
    )
  })

  it('reports invalid input on save without archiving, rendering or downloading', async () => {
    overwriteGetLocale(() => 'de')
    const { archive, creations } = createArchiveAccess()
    const render = vi.fn(async () => new Uint8Array([1]))
    const generation = createInvoiceGeneration(businessValidation, { render })
    const download = vi.fn()
    const notify = vi.spyOn(toast, 'add')
    const { result } = renderHook(() =>
      useInvoiceGeneration(generation, download, archive),
    )
    await act(async () => {
      expect(
        await result.current.archiveWithoutPdf(
          currentProfile(),
          { ...draft(), items: [] },
          'de',
        ),
      ).toBe('failed')
    })
    expect(creations).toEqual([])
    expect(render).not.toHaveBeenCalled()
    expect(download).not.toHaveBeenCalled()
    expect(result.current.failure).toMatchObject({
      status: 'invalid',
      invoiceFailures: [{ reason: 'position-required' }],
    })
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Rechnung konnte nicht gespeichert werden',
        type: 'error',
      }),
    )
  })
})
