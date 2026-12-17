// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import InvoiceArchivePage from './invoice-archive-page-composition'
import InvoiceDetailPageComposition, {
  InvoiceDetailPending,
} from './invoice-detail-page-composition'
import { createBusinessProfileRepository } from './business-profile-repository'
import {
  invoiceDraftStore,
  createEmptyInvoiceDraft,
} from './invoice-draft-store'
import {
  saveBusinessProfile,
  SCENARIO_PROFILE_VERSION_ID,
} from '../../../tests/support/vitest/business-profile'
import {
  archivedInvoiceDocument,
  openTestInvoiceArchive,
} from '../../../tests/support/vitest/invoice-archive'
import { InvoiceArchiveRobot } from '../../../tests/robots/vitest/invoice-archive'
import { createBusinessProfileScenario } from '../../../tests/scenarios/business-profile'
import { createInvoiceScenario } from '../../../tests/scenarios/invoice'
import type { InvoiceScenarioOverrides } from '../../../tests/scenarios/invoice'
import {
  disposeTestRouters,
  renderAtRoute,
} from '../../../tests/support/vitest/render'
import {
  emulateDevice,
  emulateMobileSharing,
  restoreDevice,
  userAgents,
} from '../../../tests/support/vitest/device'
import { setLocale } from '@/paraglide/runtime'

const profile = createBusinessProfileScenario()

function documentFor(overrides: InvoiceScenarioOverrides) {
  return archivedInvoiceDocument(createInvoiceScenario(overrides).input)
}

/** 2026-001 with two versions, then 2026-002 with one. */
async function seedArchive() {
  const archive = openTestInvoiceArchive()
  await archive.recordCreation(await documentFor({ number: '2026-001' }), 'p1')
  await archive.recordCreation(
    await documentFor({ number: '2026-001', subject: 'Geändert' }),
    'p1',
  )
  await archive.recordCreation(await documentFor({ number: '2026-002' }), 'p1')
  return archive
}

/** Filenames of initiated downloads; jsdom cannot prove file contents. */
function interceptDownloads() {
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: vi.fn(() => 'blob:archive'),
      revokeObjectURL: vi.fn(),
    }),
  )
  const downloads: string[] = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push(this.download)
  })
  return downloads
}

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  localStorage.clear()
  sessionStorage.clear()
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
  restoreDevice()
})

describe('invoice archive list', () => {
  it('announces the loading archive while showing a skeleton in place of the list', async () => {
    await seedArchive()
    const archive = new InvoiceArchiveRobot(userEvent.setup())
    await renderAtRoute('/invoices', InvoiceArchivePage)

    archive.expectListLoading()
    await archive.expectListedInOrder(['2026-002', '2026-001'])
  })

  it('lists the latest version of each invoice sorted by last activity', async () => {
    const archive = new InvoiceArchiveRobot(userEvent.setup())
    const { expected } = createInvoiceScenario()
    await seedArchive()
    await renderAtRoute('/invoices', InvoiceArchivePage)
    await archive.expectListReady()

    await archive.expectListedInOrder(['2026-002', '2026-001'])
    await archive.expectRowShows('2026-001', [
      'Max Mustermann',
      expected.totals.gross,
      '2',
    ])
    await archive.expectViewLink('2026-001', '/invoices/2026-001')
    await archive.expectViewLink('2026-002', '/invoices/2026-002')
  })

  it('shows empty states and moves records through trash, restore and permanent delete', async () => {
    const stored = await seedArchive()
    const archive = new InvoiceArchiveRobot(userEvent.setup())
    await renderAtRoute('/invoices', InvoiceArchivePage)
    await archive.expectListReady()

    await archive.requestRowAction('2026-002', 'trash')
    await archive.expectConfirmation(
      'Rechnung 2026-002 in den Papierkorb verschieben?',
    )
    await archive.confirm('trash')
    await archive.expectMessage(
      'Rechnung 2026-002 wurde in den Papierkorb verschoben.',
    )

    await archive.showTrash()
    await archive.expectMessage(/^Papierkorb: Gelöschte Rechnungen/)
    await archive.expectOnlyRowActions('2026-002', ['restore', 'delete'])

    await archive.requestRowAction('2026-002', 'restore')
    await archive.expectConfirmation('Rechnung 2026-002 wiederherstellen?')
    await archive.confirm('restore')
    await archive.expectMessage('Rechnung 2026-002 wurde wiederhergestellt.')
    await archive.showInvoices()
    await archive.expectListedInOrder(['2026-002', '2026-001'])

    await archive.requestRowAction('2026-002', 'trash')
    await archive.confirm('trash')
    await archive.expectListedInOrder(['2026-001'])
    expect((await stored.get('2026-002'))?.deletedAt).toBeTruthy()
    await archive.showTrash()
    await archive.requestRowAction('2026-002', 'delete')
    await archive.confirm('delete')
    await archive.expectMessage('Rechnung 2026-002 wurde endgültig gelöscht.')
    expect(await stored.get('2026-002')).toBeNull()
    await archive.expectMessage('Der Papierkorb ist leer.')
  })

  it('downloads the latest version PDF, marks it issued and loads a record into the editor', async () => {
    const stored = await seedArchive()
    const archive = new InvoiceArchiveRobot(userEvent.setup())
    const downloads = interceptDownloads()
    await renderAtRoute('/invoices', InvoiceArchivePage)
    await archive.expectListReady()

    await archive.expectIssued('2026-001', false)
    await archive.requestRowAction('2026-001', 'download')
    expect(downloads).toEqual(['Rechnung_2026-001_2026-06-15-v2.pdf'])
    await archive.expectIssued('2026-001', true)
    expect(
      (await stored.get('2026-001'))?.versions.map((v) => v.issuedAt != null),
    ).toEqual([false, true])

    await archive.requestRowAction('2026-001', 'load')
    await archive.expectEditorOpened()
    expect(invoiceDraftStore.state.number).toBe('2026-001')
    expect(invoiceDraftStore.state.subject).toBe('Geändert')
    expect(invoiceDraftStore.state.date).toBe('2026-06-15')
  })

  it('explains in the interface language why a version cannot be downloaded', async () => {
    const stored = openTestInvoiceArchive()
    await stored.recordCreation(
      await documentFor({
        number: '2026-003',
        positions: [{ description: 'Emoji 🎉', amount: '107,00' }],
      }),
      SCENARIO_PROFILE_VERSION_ID,
    )
    const archive = new InvoiceArchiveRobot(userEvent.setup())
    const downloads = interceptDownloads()
    await renderAtRoute('/invoices', InvoiceArchivePage)

    await archive.requestRowAction('2026-003', 'download')
    await archive.expectMessage('PDF konnte nicht heruntergeladen werden')
    await archive.expectMessage(/Bitte Sonderzeichen in den Angaben prüfen\./)

    saveBusinessProfile({ ...profile, ownerName: '' })
    await stored.recordCreation(
      await documentFor({ number: '2026-004' }),
      'missing-version',
    )
    cleanup()
    await renderAtRoute('/invoices', InvoiceArchivePage)
    await archive.requestRowAction('2026-004', 'download')
    await archive.expectMessage(
      'Für diese Version gibt es kein vollständiges Unternehmensprofil. Bitte das Unternehmensprofil vervollständigen.',
    )
    expect(downloads).toEqual([])
    expect((await stored.get('2026-004'))?.versions[0].issuedAt).toBeUndefined()
  })
})

describe('invoice detail', () => {
  it('announces the loading invoice while showing a skeleton under its number', async () => {
    await seedArchive()
    const archive = new InvoiceArchiveRobot(userEvent.setup())
    await renderAtRoute('/invoices/2026-001', () => (
      <InvoiceDetailPageComposition number="2026-001" />
    ))

    archive.expectDetailLoading('Rechnung 2026-001')
    await archive.expectVersions([2, 1])
  })

  it('shows the prepared pending page as a skeleton that names no invoice', async () => {
    const archive = new InvoiceArchiveRobot(userEvent.setup())
    await renderAtRoute('/invoices/2026-001', InvoiceDetailPending)

    archive.expectDetailLoading('Rechnung')
    archive.expectBackToArchiveLink()
  })

  it('shows every version newest-first with hash and profile name, and downloads a version', async () => {
    const { id } =
      await createBusinessProfileRepository(localStorage).saveProfile(profile)
    const stored = openTestInvoiceArchive()
    await stored.recordCreation(await documentFor({ number: '2026-001' }), id)
    await stored.recordCreation(
      await documentFor({ number: '2026-001', subject: 'Geändert' }),
      id,
    )
    const archive = new InvoiceArchiveRobot(userEvent.setup())
    const downloads = interceptDownloads()
    await renderAtRoute('/invoices/2026-001', () => (
      <InvoiceDetailPageComposition number="2026-001" />
    ))
    await archive.expectDetailReady('2026-001')
    archive.expectBackToArchiveLink()
    await archive.expectVersions([2, 1])
    await archive.expectVersionDetails(2)
    await archive.expectNotIssuedVersions(2)

    await archive.downloadVersion(1)
    expect(downloads).toEqual(['Rechnung_2026-001_2026-06-15.pdf'])
    await archive.expectMessage(/^Ausgestellt am /)
    await archive.expectNotIssuedVersions(1)
    expect((await stored.get('2026-001'))?.versions).toHaveLength(2)
  })

  it('notes a missing profile version and still offers the current profile fallback', async () => {
    const stored = openTestInvoiceArchive()
    await stored.recordCreation(
      await documentFor({ number: '2026-009' }),
      'deleted-profile-version',
    )
    const archive = new InvoiceArchiveRobot(userEvent.setup())
    await renderAtRoute('/invoices/2026-009', () => (
      <InvoiceDetailPageComposition number="2026-009" />
    ))
    await archive.expectMessage(/Profilversion fehlt/)
  })
})

describe('archive Print on a mobile device', () => {
  it('prints the latest version from the list in one tap and marks it issued', async () => {
    const stored = await seedArchive()
    const device = emulateMobileSharing()
    const downloads = interceptDownloads()
    const archive = new InvoiceArchiveRobot(userEvent.setup())
    await renderAtRoute('/invoices', InvoiceArchivePage)
    await archive.expectListReady()

    await archive.requestRowAction('2026-001', 'print')
    await archive.expectIssued('2026-001', true)
    expect(device.requests).toHaveLength(1)
    expect(device.requests[0].keys).toEqual(['files'])
    expect(
      device.requests[0].files.map(({ name, type }) => ({ name, type })),
    ).toEqual([
      { name: 'Rechnung_2026-001_2026-06-15-v2.pdf', type: 'application/pdf' },
    ])
    expect(downloads).toEqual([])
    expect(
      (await stored.get('2026-001'))?.versions.map((v) => v.issuedAt != null),
    ).toEqual([false, true])
  })

  it('asks for another tap when the share menu refused the first one, then prints', async () => {
    const stored = await seedArchive()
    const device = emulateMobileSharing()
    device.nextShare('reject-without-tap')
    const archive = new InvoiceArchiveRobot(userEvent.setup())
    await renderAtRoute('/invoices', InvoiceArchivePage)
    await archive.expectListReady()

    await archive.requestRowAction('2026-002', 'print')
    await archive.expectPdfReadyDialog()
    await archive.printFromReadyDialog()
    await waitFor(() => expect(device.requests).toHaveLength(2))
    expect(device.requests[1].files.map(({ name }) => name)).toEqual([
      'Rechnung_2026-002_2026-06-15.pdf',
    ])
    expect((await stored.get('2026-002'))?.versions[0].issuedAt).toBeTruthy()
  })

  it('explains why a version cannot be printed and when the share menu fails', async () => {
    const stored = openTestInvoiceArchive()
    await stored.recordCreation(
      await documentFor({ number: '2026-001' }),
      SCENARIO_PROFILE_VERSION_ID,
    )
    const device = emulateMobileSharing()
    device.nextShare({ reject: new DOMException('Bad data', 'DataError') })
    const archive = new InvoiceArchiveRobot(userEvent.setup())
    await renderAtRoute('/invoices', InvoiceArchivePage)

    await archive.requestRowAction('2026-001', 'print')
    await archive.expectMessage('PDF konnte nicht gedruckt werden')
    await archive.expectMessage(
      'Das Teilen-Menü konnte nicht geöffnet werden. Bitte das PDF stattdessen herunterladen.',
    )

    saveBusinessProfile({ ...profile, ownerName: '' })
    await stored.recordCreation(
      await documentFor({ number: '2026-004' }),
      'missing-version',
    )
    cleanup()
    await renderAtRoute('/invoices', InvoiceArchivePage)
    await archive.requestRowAction('2026-004', 'print')
    await archive.expectMessage(
      'Für diese Version gibt es kein vollständiges Unternehmensprofil. Bitte das Unternehmensprofil vervollständigen.',
    )
    expect(device.requests).toHaveLength(1)
    expect((await stored.get('2026-004'))?.versions[0].issuedAt).toBeUndefined()
  })

  it('prints a specific version from the detail page', async () => {
    const { id } =
      await createBusinessProfileRepository(localStorage).saveProfile(profile)
    const stored = openTestInvoiceArchive()
    await stored.recordCreation(await documentFor({ number: '2026-001' }), id)
    await stored.recordCreation(
      await documentFor({ number: '2026-001', subject: 'Geändert' }),
      id,
    )
    const device = emulateMobileSharing()
    const archive = new InvoiceArchiveRobot(userEvent.setup())
    await renderAtRoute('/invoices/2026-001', () => (
      <InvoiceDetailPageComposition number="2026-001" />
    ))
    await archive.expectDetailReady('2026-001')

    await archive.printVersion(1)
    await archive.expectNotIssuedVersions(1)
    expect(device.requests.map((r) => r.files[0].name)).toEqual([
      'Rechnung_2026-001_2026-06-15.pdf',
    ])
  })

  it('offers no Print on a desktop, even one that can share files', async () => {
    await seedArchive()
    emulateDevice({ userAgent: userAgents.windows, maxTouchPoints: 10 })
    const archive = new InvoiceArchiveRobot(userEvent.setup())
    await renderAtRoute('/invoices', InvoiceArchivePage)
    await archive.expectListReady()
    await archive.expectNoPrintAction('2026-001')
  })
})

/** Initiated JSON downloads with the Blob handed to the browser; jsdom cannot prove the saved file. */
function interceptBackupFiles() {
  const files: { name: string; blob: Blob }[] = []
  let handed: Blob | undefined
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: vi.fn((blob: Blob) => {
        handed = blob
        return 'blob:backup'
      }),
      revokeObjectURL: vi.fn(),
    }),
  )
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    if (handed) files.push({ name: this.download, blob: handed })
  })
  return files
}

async function archiveInvoices(numbers: string[], subject?: string) {
  const archive = openTestInvoiceArchive()
  for (const number of numbers)
    await archive.recordCreation(
      await documentFor({ number, ...(subject ? { subject } : {}) }),
      SCENARIO_PROFILE_VERSION_ID,
    )
  return archive
}

describe('Invoice Archive Backup', () => {
  it('offers the invoice export only while the archive or the trash holds invoices', async () => {
    const archive = new InvoiceArchiveRobot(userEvent.setup())
    await renderAtRoute('/invoices', InvoiceArchivePage)
    await archive.expectInvoiceExportAvailable(false)

    cleanup()
    const stored = await archiveInvoices(['2026-001'])
    await stored.softDelete('2026-001')
    await renderAtRoute('/invoices', InvoiceArchivePage)
    await archive.expectInvoiceExportAvailable(true)
  })

  it('moves invoices into another browser after a reviewed import that skips existing numbers', async () => {
    const archive = new InvoiceArchiveRobot(userEvent.setup())
    const files = interceptBackupFiles()
    const source = await archiveInvoices(['2026-001', '2026-002'])
    await renderAtRoute('/invoices', InvoiceArchivePage)
    await archive.expectInvoiceExportAvailable(true)
    await archive.exportInvoices()
    await archive.expectMessage('Sicherung erstellt.')
    expect(files.map((file) => file.name)).toEqual([
      expect.stringMatching(/^regningen-rechnungen-\d{4}-\d{2}-\d{2}\.json$/),
    ])
    const exported = await source.get('2026-002')

    cleanup()
    localStorage.clear()
    saveBusinessProfile(profile)
    const target = await archiveInvoices(['2026-001'], 'Hier geschrieben')
    const local = await target.get('2026-001')
    await renderAtRoute('/invoices', InvoiceArchivePage)
    await archive.expectListReady()
    const backup = new File([await files[0].blob.text()], files[0].name)

    await archive.importInvoices(backup)
    await archive.expectImportReview('Sicherung importieren?', [
      'Rechnungen: 1 (davon im Papierkorb: 0)',
      'Diese Rechnungsnummern existieren hier bereits und werden nicht importiert: 2026-001',
      'kann nicht rückgängig gemacht werden',
    ])
    await archive.cancelImport()
    await archive.expectMessage(
      'Import abgebrochen. Es wurde nichts importiert.',
    )
    expect(await target.get('2026-002')).toBeNull()

    await archive.importInvoices(backup)
    await archive.confirmImport()
    await archive.expectMessage('Rechnungen hinzugefügt: 1. Übersprungen: 1.')
    await archive.expectRowShows('2026-002', [])
    expect(await target.get('2026-002')).toEqual(exported)
    expect(await target.get('2026-001')).toEqual(local)
  })

  it('explains why a file is not imported and writes nothing', async () => {
    const archive = new InvoiceArchiveRobot(userEvent.setup())
    await renderAtRoute('/invoices', InvoiceArchivePage)
    await archive.expectListReady()

    await archive.importInvoices(new File(['{kein json'], 'backup.json'))
    await archive.expectMessage('Die Datei enthält kein gültiges JSON.')
    await archive.importInvoices(
      new File(
        [JSON.stringify({ format: 'regningen-full-backup', version: 1 })],
        'backup.json',
      ),
    )
    await archive.expectMessage('Die Datei ist keine Sicherung dieser Art.')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(await openTestInvoiceArchive().list('active')).toEqual([])
  })
})
