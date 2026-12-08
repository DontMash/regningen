import { createBusinessProfileScenario } from '../scenarios/business-profile'
import { createInvoiceScenario } from '../scenarios/invoice'
import { expect, test } from '../support/playwright/playwright'

test.describe('invoice archive', () => {
  test.beforeEach(async ({ harness, releaseNotes, businessProfile }) => {
    await harness.open('/settings/profile')
    await releaseNotes.acknowledgeReleaseNotes()
    await businessProfile.configureBusinessProfile(
      createBusinessProfileScenario(),
    )
  })

  async function createInvoice(
    invoice: {
      enterInvoice: (
        input: ReturnType<typeof createInvoiceScenario>['input'],
      ) => Promise<void>
      createPdf: () => Promise<void>
      expectPdfCreated: () => Promise<void>
    },
    overrides: Parameters<typeof createInvoiceScenario>[0] = {},
  ) {
    const scenario = createInvoiceScenario(overrides)
    await invoice.enterInvoice(scenario.input)
    await invoice.createPdf()
    await invoice.expectPdfCreated()
    return scenario
  }

  test('archives a created invoice, appends a version on changed content and ignores identical re-creation', async ({
    appShell,
    invoice,
    archive,
    artifacts,
  }) => {
    await appShell.navigateToInvoice()
    await invoice.expectReady()

    await createInvoice(invoice, { number: '2026-001' })
    // after a successful create the editor resets and prefills the next number
    await invoice.expectInvoiceNumber('2026-002')

    await archive.openArchive()
    await archive.expectArchiveHeading()
    await archive.expectListed('2026-001')

    // re-create the same number with changed content -> version 2
    await appShell.navigateToInvoice()
    await invoice.enterInvoiceNumber('2026-001')
    await createInvoice(invoice, {
      number: '2026-001',
      subject: 'Geänderter Betreff',
    })
    await archive.openArchive()
    await archive.openDetail('2026-001')
    await archive.expectDetail('2026-001')
    await archive.expectVersions(2, 1)

    // v1 is still downloadable with the version suffix only on v2
    const v1 = await artifacts.captureDownload(() => archive.downloadVersion(1))
    expect(v1.suggestedFilename()).toBe('Rechnung_2026-001_2026-06-15.pdf')
    const v2 = await artifacts.captureDownload(() => archive.downloadVersion(2))
    expect(v2.suggestedFilename()).toBe('Rechnung_2026-001_2026-06-15-v2.pdf')
    expect((await artifacts.readPdf(v2)).text).toContain('Geänderter Betreff')
    expect((await artifacts.readPdf(v1)).text).toContain(
      'Catering für die Firmenfeier',
    )

    // identical re-creation is a no-op with a toast
    await appShell.navigateToInvoice()
    await createInvoice(invoice, {
      number: '2026-001',
      subject: 'Geänderter Betreff',
    })
    await archive.expectArchivedToast('unchanged', 2)
    await archive.openArchive()
    await archive.openDetail('2026-001')
    await archive.expectVersions(2, 1)
  })

  test('downloads the latest version from the list and soft-deletes, restores and permanently deletes via the trash', async ({
    appShell,
    invoice,
    archive,
    artifacts,
  }) => {
    await appShell.navigateToInvoice()
    await createInvoice(invoice, { number: '2026-010' })
    await createInvoice(invoice, { number: '2026-011' })

    await archive.openArchive()
    await archive.expectListed('2026-010', '2026-011')
    const download = await artifacts.captureDownload(() =>
      archive.downloadLatest('2026-010'),
    )
    expect(download.suggestedFilename()).toBe(
      'Rechnung_2026-010_2026-06-15.pdf',
    )

    await archive.softDelete('2026-010')
    await archive.expectNotListed('2026-010')
    await archive.switchToTrash()
    await archive.expectListed('2026-010')

    await archive.restore('2026-010')
    await archive.switchToActive()
    await archive.expectListed('2026-010')

    await archive.softDelete('2026-010')
    await archive.switchToTrash()
    await archive.deletePermanently('2026-010')
    await archive.expectEmptyTrash()
    // the trashed number is never re-suggested
    await appShell.navigateToInvoice()
    await invoice.expectReady()
    await invoice.expectInvoiceNumber('2026-012')
  })

  test('offers restore-and-append when creating with a trashed number', async ({
    appShell,
    invoice,
    archive,
  }) => {
    await appShell.navigateToInvoice()
    await createInvoice(invoice, { number: '2026-020' })
    await archive.openArchive()
    await archive.softDelete('2026-020')

    await appShell.navigateToInvoice()
    await invoice.enterInvoice(
      createInvoiceScenario({
        number: '2026-020',
        subject: 'Korrigiert',
      }).input,
    )
    await invoice.createPdf()
    await archive.expectTrashedNumberDialog('2026-020')
    await archive.confirmTrashedNumberRestore()
    await invoice.expectPdfCreated()
    await archive.expectArchivedToast('version', 2)

    await archive.openArchive()
    await archive.openDetail('2026-020')
    await archive.expectVersions(2, 1)
  })

  test('loads an archived invoice into the editor and re-creates it as a new version with the current profile', async ({
    appShell,
    businessProfile,
    invoice,
    archive,
  }) => {
    await appShell.navigateToInvoice()
    await createInvoice(invoice, { number: '2026-030' })

    // change the profile: the next archived version references the new profile version
    await appShell.navigateToBusinessProfile()
    await businessProfile.configureBusinessProfile(
      createBusinessProfileScenario({ businessName: 'Nordlicht Catering Neu' }),
    )

    await archive.openArchive()
    await archive.loadIntoEditor('2026-030')
    await archive.confirmLoadIntoEditor('2026-030')
    await invoice.expectReady()
    await invoice.expectInvoiceNumber('2026-030')
    await invoice.createPdf()
    await invoice.expectPdfCreated()
    await archive.expectArchivedToast('version', 2)

    await archive.openArchive()
    await archive.openDetail('2026-030')
    await archive.expectVersions(2, 1)
    await archive.expectText('Profil: Nordlicht Catering Neu')
  })

  test('saves an invoice to the archive without creating a PDF, then creates it unchanged', async ({
    appShell,
    invoice,
    archive,
    artifacts,
  }) => {
    await appShell.navigateToInvoice()
    await invoice.expectReady()
    await invoice.enterInvoice(
      createInvoiceScenario({ number: '2026-050' }).input,
    )

    const downloads = artifacts.trackDownloads()
    await invoice.saveInvoice()
    await invoice.expectInvoiceSaved()
    await archive.expectArchivedToast('new', 1)
    expect(downloads.snapshot()).toEqual([])
    // the draft is kept, so the PDF can still be created without a new version
    await invoice.expectInvoiceNumber('2026-050')

    await invoice.createPdf()
    await invoice.expectPdfCreated()
    await archive.expectArchivedToast('unchanged', 1)
    expect(downloads.snapshot()).toHaveLength(1)

    await archive.openArchive()
    await archive.expectListed('2026-050')
    await archive.expectViewAction('2026-050')
    await archive.openDetail('2026-050')
    await archive.expectDetail('2026-050')
    await archive.expectVersions(1)
  })

  test('keeps the archive list, trash view and detail free of horizontal overflow at 320px', async ({
    appShell,
    invoice,
    archive,
    harness,
    layout,
  }) => {
    await harness.setViewport(320, 720)
    await appShell.openMenu()
    await appShell.navigateToInvoice()
    await invoice.expectReady()
    await createInvoice(invoice, { number: '2026-060' })

    await archive.openArchive()
    await archive.expectListed('2026-060')
    expect(await layout.documentOverflows()).toBe(false)

    await archive.softDelete('2026-060')
    await archive.switchToTrash()
    await archive.expectListed('2026-060')
    expect(await layout.documentOverflows()).toBe(false)

    await archive.openDetail('2026-060')
    await archive.expectDetail('2026-060')
    await archive.expectVersions(1)
    expect(await layout.documentOverflows()).toBe(false)
  })

  test('shows a hint when the number already exists and archives even when PDF rendering fails', async ({
    appShell,
    invoice,
    archive,
    artifacts,
  }) => {
    await appShell.navigateToInvoice()
    await createInvoice(invoice, { number: '2026-040' })

    await appShell.navigateToInvoice()
    await invoice.enterInvoiceNumber('2026-040')
    await archive.expectNumberHint(1)

    // a character the PDF font cannot encode fails rendering but keeps the archive entry
    const downloads = artifacts.trackDownloads()
    await invoice.enterInvoice(
      createInvoiceScenario({
        number: '2026-041',
        positions: [{ description: 'Emoji 🎉', amount: '10,00' }],
      }).input,
    )
    await invoice.createPdf()
    await archive.expectErrorToast('PDF konnte nicht erstellt werden')
    expect(downloads.snapshot()).toEqual([])
    // the draft is retained
    await invoice.expectInvoiceNumber('2026-041')

    await archive.openArchive()
    await archive.expectListed('2026-040', '2026-041')
  })
})
