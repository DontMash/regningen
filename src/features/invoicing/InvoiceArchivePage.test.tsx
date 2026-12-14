// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import InvoiceArchivePage from './invoice-archive-page-composition'
import InvoiceDetailPageComposition from './invoice-detail-page-composition'
import {
  createInvoiceArchiveRepository,
  createRepositoryArchiveStorage,
} from './invoice-archive-repository'
import { createBusinessProfileRepository } from './business-profile-repository'
import { createInvoiceArchive } from './invoice-archive-domain'
import { sha256ContentHash } from './invoice-archive-hash'
import { nextInvoiceNumberStore } from './invoice-archive-query'
import {
  invoiceDraftStore,
  createEmptyInvoiceDraft,
} from './invoice-draft-store'
import { saveBusinessProfile } from '../../../tests/support/vitest/business-profile'
import { createBusinessProfileScenario } from '../../../tests/scenarios/business-profile'
import {
  disposeTestRouters,
  renderAtRoute,
} from '../../../tests/support/vitest/render'
import { setLocale } from '@/paraglide/runtime'
import type { InvoiceDocument } from './generation-contract'

const profile = createBusinessProfileScenario()

function documentFor(number: string, subject = 'Speisen'): InvoiceDocument {
  return {
    profile,
    invoice: {
      draft: {
        number,
        date: '2026-06-15',
        subject,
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
    language: 'de',
  }
}

async function seedArchive() {
  let tick = 0
  const archive = createInvoiceArchive(
    createRepositoryArchiveStorage(
      createInvoiceArchiveRepository(localStorage),
    ),
    sha256ContentHash,
    () => `2026-06-15T10:00:${String(tick++).padStart(2, '0')}.000Z`,
  )
  await archive.recordCreation(documentFor('2026-001'), 'p1')
  await archive.recordCreation(documentFor('2026-001', 'Geändert'), 'p1')
  await archive.recordCreation(documentFor('2026-002'), 'p1')
  return archive
}

function tableRows(view: typeof screen) {
  return view.getAllByRole('row')
}

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  localStorage.clear()
  sessionStorage.clear()
  nextInvoiceNumberStore.setState(() => '')
  setLocale('de', { reload: false })
  invoiceDraftStore.setState(() => createEmptyInvoiceDraft())
  saveBusinessProfile(profile)
})

afterEach(() => {
  cleanup()
  disposeTestRouters()
  localStorage.clear()
  sessionStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('invoice archive list', () => {
  it('lists the latest version of each invoice sorted by last activity', async () => {
    await seedArchive()
    await renderAtRoute('/invoices', InvoiceArchivePage)
    expect(
      await screen.findByRole('heading', { name: 'Rechnungsarchiv' }),
    ).toBeInTheDocument()
    const rows = await screen.findAllByRole('row')
    expect(rows).toHaveLength(3)
    expect(rows[1]).toHaveTextContent('2026-002')
    expect(rows[2]).toHaveTextContent('2026-001')
    expect(rows[2]).toHaveTextContent('Max Mustermann')
    expect(rows[2]).toHaveTextContent('107,00 €')
    expect(rows[2]).toHaveTextContent('2')
    const viewActions = screen.getAllByRole('link', { name: 'Ansehen' })
    expect(viewActions).toHaveLength(2)
    expect(viewActions[1]).toHaveAttribute('href', '/invoices/2026-001')
  })

  it('shows empty states and moves records through trash, restore and permanent delete', async () => {
    const archive = await seedArchive()
    const user = userEvent.setup()
    await renderAtRoute('/invoices', InvoiceArchivePage)
    await screen.findByRole('heading', { name: 'Rechnungsarchiv' })
    await screen.findByText('2026-002')

    await user.click(
      screen.getAllByRole('button', {
        name: 'In den Papierkorb verschieben',
      })[0],
    )
    let dialog = await screen.findByRole('alertdialog')
    expect(
      within(dialog).getByRole('heading', {
        name: 'Rechnung 2026-002 in den Papierkorb verschieben?',
      }),
    ).toBeInTheDocument()
    await user.click(
      within(dialog).getByRole('button', {
        name: 'In den Papierkorb verschieben',
      }),
    )
    expect(
      await screen.findByText(
        'Rechnung 2026-002 wurde in den Papierkorb verschoben.',
      ),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Papierkorb' }))
    expect(await screen.findByText('2026-002')).toBeInTheDocument()
    expect(
      await screen.findByText(/^Papierkorb: Gelöschte Rechnungen/),
    ).toBeInTheDocument()
    const trashedRow = tableRows(screen)[1]
    expect(
      within(trashedRow)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Wiederherstellen', 'Endgültig löschen'])
    expect(within(trashedRow).queryAllByRole('link')).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Wiederherstellen' }))
    dialog = await screen.findByRole('alertdialog')
    expect(
      within(dialog).getByRole('heading', {
        name: 'Rechnung 2026-002 wiederherstellen?',
      }),
    ).toBeInTheDocument()
    await user.click(
      within(dialog).getByRole('button', { name: 'Wiederherstellen' }),
    )
    await screen.findByText('Rechnung 2026-002 wurde wiederhergestellt.')
    await user.click(screen.getByRole('button', { name: 'Rechnungen' }))
    expect(await screen.findByText('2026-002')).toBeInTheDocument()

    await user.click(
      screen.getAllByRole('button', {
        name: 'In den Papierkorb verschieben',
      })[0],
    )
    dialog = await screen.findByRole('alertdialog')
    await user.click(
      within(dialog).getByRole('button', {
        name: 'In den Papierkorb verschieben',
      }),
    )
    expect((await archive.get('2026-002'))?.deletedAt).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Papierkorb' }))
    await screen.findByText('2026-002')
    await user.click(screen.getByRole('button', { name: 'Endgültig löschen' }))
    dialog = await screen.findByRole('alertdialog')
    await user.click(
      within(dialog).getByRole('button', { name: 'Endgültig löschen' }),
    )
    await screen.findByText('Rechnung 2026-002 wurde endgültig gelöscht.')
    expect(await archive.get('2026-002')).toBeNull()
    expect(
      await screen.findByText('Der Papierkorb ist leer.'),
    ).toBeInTheDocument()
  })

  it('downloads the latest version PDF, marks it issued and loads a record into the editor', async () => {
    const archive = await seedArchive()
    const user = userEvent.setup()
    const createObjectURL = vi.fn(() => 'blob:archive')
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }),
    )
    const downloads: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push(this.download)
    })
    await renderAtRoute('/invoices', InvoiceArchivePage)
    await screen.findByRole('heading', { name: 'Rechnungsarchiv' })
    await screen.findByText('2026-001')

    expect(tableRows(screen)[2]).toHaveTextContent('Nicht ausgestellt')
    await user.click(
      screen.getAllByRole('button', { name: 'PDF herunterladen' })[1],
    )
    expect(downloads).toEqual(['Rechnung_2026-001_2026-06-15-v2.pdf'])
    await waitFor(() =>
      expect(tableRows(screen)[2]).not.toHaveTextContent('Nicht ausgestellt'),
    )
    expect(tableRows(screen)[2]).toHaveTextContent('2026-001')
    expect(
      (await archive.get('2026-001'))?.versions.map((v) => v.issuedAt != null),
    ).toEqual([false, true])

    await user.click(
      screen.getAllByRole('button', { name: 'In Editor laden' })[1],
    )
    expect(
      await screen.findByRole('heading', { name: 'Rechnungsseite geöffnet' }),
    ).toBeInTheDocument()
    expect(invoiceDraftStore.state.number).toBe('2026-001')
    expect(invoiceDraftStore.state.subject).toBe('Geändert')
    expect(invoiceDraftStore.state.date).toBe('2026-06-15')
  })
  it('explains in the interface language why a version cannot be downloaded', async () => {
    const archive = createInvoiceArchive(
      createRepositoryArchiveStorage(
        createInvoiceArchiveRepository(localStorage),
      ),
      sha256ContentHash,
      () => '2026-06-15T10:00:00.000Z',
    )
    const unrenderable = documentFor('2026-003')
    unrenderable.invoice.positions = [
      { description: 'Emoji 🎉', grossAmount: 10700 },
    ]
    await archive.recordCreation(unrenderable, 'scenario-profile-version')
    const user = userEvent.setup()
    const downloads: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push(this.download)
    })
    await renderAtRoute('/invoices', InvoiceArchivePage)
    await screen.findByText('2026-003')

    await user.click(screen.getByRole('button', { name: 'PDF herunterladen' }))
    expect(
      await screen.findByText('PDF konnte nicht heruntergeladen werden'),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Bitte Sonderzeichen in den Angaben prüfen\./),
    ).toBeInTheDocument()

    saveBusinessProfile({ ...profile, ownerName: '' })
    await archive.recordCreation(documentFor('2026-004'), 'missing-version')
    cleanup()
    await renderAtRoute('/invoices', InvoiceArchivePage)
    await screen.findByText('2026-004')
    await user.click(
      within(tableRows(screen)[1]).getByRole('button', {
        name: 'PDF herunterladen',
      }),
    )
    expect(
      await screen.findByText(
        'Für diese Version gibt es kein vollständiges Unternehmensprofil. Bitte das Unternehmensprofil vervollständigen.',
      ),
    ).toBeInTheDocument()
    expect(downloads).toEqual([])
    expect(
      (await archive.get('2026-004'))?.versions[0].issuedAt,
    ).toBeUndefined()
  })
})

describe('invoice detail', () => {
  it('shows every version newest-first with hash and profile name, and downloads a version', async () => {
    const { id } =
      await createBusinessProfileRepository(localStorage).saveProfile(profile)
    const archive = createInvoiceArchive(
      createRepositoryArchiveStorage(
        createInvoiceArchiveRepository(localStorage),
      ),
      sha256ContentHash,
      () => '2026-06-15T10:00:00.000Z',
    )
    await archive.recordCreation(documentFor('2026-001'), id)
    await archive.recordCreation(documentFor('2026-001', 'Geändert'), id)

    const user = userEvent.setup()
    const createObjectURL = vi.fn(() => 'blob:detail')
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }),
    )
    const downloads: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push(this.download)
    })
    await renderAtRoute('/invoices/2026-001', () => (
      <InvoiceDetailPageComposition number="2026-001" />
    ))
    expect(
      await screen.findByRole('heading', { name: 'Rechnung 2026-001' }),
    ).toBeInTheDocument()
    const back = screen.getByRole('link', { name: 'Zurück zum Archiv' })
    expect(back).toHaveAttribute('href', '/invoices')
    expect(back).toHaveTextContent('')
    const cards = await screen.findAllByText(/^Version \d$/)
    expect(cards.map((card) => card.textContent)).toEqual([
      'Version 2',
      'Version 1',
    ])
    expect(screen.getAllByText(/SHA-256: [0-9a-f]{12}/)).toHaveLength(2)
    expect(screen.getAllByText('Nicht ausgestellt')).toHaveLength(2)
    expect(await screen.findAllByText(/Profil: /)).toHaveLength(2)

    await user.click(
      screen.getAllByRole('button', { name: 'PDF Version 1 herunterladen' })[0],
    )
    expect(downloads).toEqual(['Rechnung_2026-001_2026-06-15.pdf'])
    expect(await screen.findByText(/^Ausgestellt am /)).toBeInTheDocument()
    expect(screen.getAllByText('Nicht ausgestellt')).toHaveLength(1)
    expect((await archive.get('2026-001'))?.versions).toHaveLength(2)
  })

  it('notes a missing profile version and still offers the current profile fallback', async () => {
    const archive = createInvoiceArchive(
      createRepositoryArchiveStorage(
        createInvoiceArchiveRepository(localStorage),
      ),
      sha256ContentHash,
      () => '2026-06-15T10:00:00.000Z',
    )
    await archive.recordCreation(
      documentFor('2026-009'),
      'deleted-profile-version',
    )
    await renderAtRoute('/invoices/2026-009', () => (
      <InvoiceDetailPageComposition number="2026-009" />
    ))
    expect(await screen.findByText(/Profilversion fehlt/)).toBeInTheDocument()
  })
})
