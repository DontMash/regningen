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
    invoiceArchive,
    artifacts,
  }) => {
    await appShell.navigateToInvoice()
    await invoice.expectReady()

    await createInvoice(invoice, { number: '2026-001' })
    await invoice.expectInvoiceNumber('2026-002')

    await invoiceArchive.openArchive()
    await invoiceArchive.expectArchiveHeading()
    await invoiceArchive.expectListed('2026-001')

    await appShell.navigateToInvoice()
    await invoice.enterInvoiceNumber('2026-001')
    await createInvoice(invoice, {
      number: '2026-001',
      subject: 'Geänderter Betreff',
    })
    await invoiceArchive.openArchive()
    await invoiceArchive.openDetail('2026-001')
    await invoiceArchive.expectDetail('2026-001')
    await invoiceArchive.expectVersions(2, 1)

    const v1 = await artifacts.captureDownload(() =>
      invoiceArchive.downloadVersion(1),
    )
    expect(v1.suggestedFilename()).toBe('Rechnung_2026-001_2026-06-15.pdf')
    const v2 = await artifacts.captureDownload(() =>
      invoiceArchive.downloadVersion(2),
    )
    expect(v2.suggestedFilename()).toBe('Rechnung_2026-001_2026-06-15-v2.pdf')
    expect((await artifacts.readPdf(v2)).text).toContain('Geänderter Betreff')
    expect((await artifacts.readPdf(v1)).text).toContain(
      'Catering für die Firmenfeier',
    )

    await appShell.navigateToInvoice()
    await createInvoice(invoice, {
      number: '2026-001',
      subject: 'Geänderter Betreff',
    })
    await invoiceArchive.expectArchivedToast('unchanged', 2)
    await invoiceArchive.openArchive()
    await invoiceArchive.openDetail('2026-001')
    await invoiceArchive.expectVersions(2, 1)
  })

  test('re-downloads an archived invoice in the current Invoice Language and keeps identical content in another language as the same version', async ({
    appShell,
    invoice,
    invoiceArchive,
    language,
    artifacts,
    settings,
  }) => {
    await appShell.navigateToInvoice()
    await createInvoice(invoice, { number: '2026-020' })

    await appShell.navigateToSettings()
    await settings.openInvoices()
    await language.chooseInvoiceLanguage('en')
    await language.expectInvoiceLanguagePreference('de', 'en')

    await invoiceArchive.openArchive()
    const download = await artifacts.captureDownload(() =>
      invoiceArchive.downloadLatest('2026-020'),
    )
    expect(download.suggestedFilename()).toBe('Invoice_2026-020_2026-06-15.pdf')
    const pdf = await artifacts.readPdf(download)
    expect(pdf.text).toContain('Invoice number 2026-020')
    expect(pdf.text).toContain('Catering für die Firmenfeier')
    expect(pdf.text).not.toContain('Rechnungsnummer')

    await appShell.navigateToInvoice()
    await invoice.enterInvoiceNumber('2026-020')
    await createInvoice(invoice, { number: '2026-020' })
    await invoiceArchive.expectArchivedToast('unchanged', 1)
    await invoiceArchive.openArchive()
    await invoiceArchive.openDetail('2026-020')
    await invoiceArchive.expectVersions(1)
    const detailDownload = await artifacts.captureDownload(() =>
      invoiceArchive.downloadVersion(1),
    )
    expect(detailDownload.suggestedFilename()).toBe(
      'Invoice_2026-020_2026-06-15.pdf',
    )
    expect((await artifacts.readPdf(detailDownload)).text).toContain(
      'Invoice number 2026-020',
    )
  })

  test('downloads the latest version from the list and soft-deletes, restores and permanently deletes via the trash', async ({
    appShell,
    invoice,
    invoiceArchive,
    artifacts,
  }) => {
    await appShell.navigateToInvoice()
    await createInvoice(invoice, { number: '2026-010' })
    await createInvoice(invoice, { number: '2026-011' })

    await invoiceArchive.openArchive()
    await invoiceArchive.expectListed('2026-010', '2026-011')
    const download = await artifacts.captureDownload(() =>
      invoiceArchive.downloadLatest('2026-010'),
    )
    expect(download.suggestedFilename()).toBe(
      'Rechnung_2026-010_2026-06-15.pdf',
    )

    await invoiceArchive.softDelete('2026-010')
    await invoiceArchive.expectNotListed('2026-010')
    await invoiceArchive.switchToTrash()
    await invoiceArchive.expectListed('2026-010')
    await invoiceArchive.expectOnlyTrashActions('2026-010')

    await invoiceArchive.restore('2026-010')
    await invoiceArchive.switchToActive()
    await invoiceArchive.expectListed('2026-010')

    await invoiceArchive.softDelete('2026-010')
    await invoiceArchive.switchToTrash()
    await invoiceArchive.deletePermanently('2026-010')
    await invoiceArchive.expectEmptyTrash()
    await appShell.navigateToInvoice()
    await invoice.expectReady()
    await invoice.expectInvoiceNumber('2026-012')
  })

  test('offers restore-and-append when creating with a trashed number', async ({
    appShell,
    invoice,
    invoiceArchive,
  }) => {
    await appShell.navigateToInvoice()
    await createInvoice(invoice, { number: '2026-020' })
    await invoiceArchive.openArchive()
    await invoiceArchive.softDelete('2026-020')

    await appShell.navigateToInvoice()
    await invoice.enterInvoice(
      createInvoiceScenario({
        number: '2026-020',
        subject: 'Korrigiert',
      }).input,
    )
    await invoice.createPdf()
    await invoiceArchive.expectTrashedNumberDialog('2026-020')
    await invoiceArchive.confirmTrashedNumberRestore()
    await invoice.expectPdfCreated()
    await invoiceArchive.expectArchivedToast('version', 2)

    await invoiceArchive.openArchive()
    await invoiceArchive.openDetail('2026-020')
    await invoiceArchive.expectVersions(2, 1)
  })

  test('loads an archived invoice into the editor and re-creates it as a new version with the current profile', async ({
    appShell,
    businessProfile,
    invoice,
    invoiceArchive,
  }) => {
    await appShell.navigateToInvoice()
    await createInvoice(invoice, { number: '2026-030' })

    await appShell.navigateToBusinessProfile()
    await businessProfile.configureBusinessProfile(
      createBusinessProfileScenario({ businessName: 'Nordlicht Catering Neu' }),
    )

    await appShell.navigateToInvoice()
    await invoice.expectReady()
    await invoice.enterSubject('Unfinished work')
    await invoiceArchive.openArchive()
    await invoiceArchive.loadIntoEditor('2026-030')
    await invoiceArchive.confirmLoadIntoEditor('2026-030')
    await invoice.expectReady()
    await invoice.expectInvoiceNumber('2026-030')
    await invoice.createPdf()
    await invoice.expectPdfCreated()
    await invoiceArchive.expectArchivedToast('version', 2)

    await invoiceArchive.openArchive()
    await invoiceArchive.openDetail('2026-030')
    await invoiceArchive.expectVersions(2, 1)
    await invoiceArchive.expectText('Profil: Nordlicht Catering Neu')
  })

  test('saves an invoice without issuing it, then issues the same version by creating it unchanged', async ({
    appShell,
    invoice,
    invoiceArchive,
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
    await invoiceArchive.expectArchivedToast('new', 1)
    expect(downloads.snapshot()).toEqual([])
    await invoice.expectInvoiceNumber('2026-050')

    await invoiceArchive.openArchive()
    await invoiceArchive.expectListed('2026-050')
    await invoiceArchive.expectIssued('2026-050', false)

    await appShell.navigateToInvoice()
    await invoice.expectInvoiceNumber('2026-050')
    await invoice.createPdf()
    await invoice.expectPdfCreated()
    await invoiceArchive.expectArchivedToast('unchanged', 1)
    expect(downloads.snapshot()).toHaveLength(1)

    await invoiceArchive.openArchive()
    await invoiceArchive.expectListed('2026-050')
    await invoiceArchive.expectIssued('2026-050', true)
    await invoiceArchive.expectViewAction('2026-050')
    await invoiceArchive.openDetail('2026-050')
    await invoiceArchive.expectDetail('2026-050')
    await invoiceArchive.expectVersions(1)
    await invoiceArchive.expectVersionIssued(true)
  })

  test('keeps the archive list, trash view and detail free of horizontal overflow at 320px', async ({
    appShell,
    invoice,
    invoiceArchive,
    harness,
    layout,
  }) => {
    await harness.setViewport(320, 720)
    await appShell.openMenu()
    await appShell.navigateToInvoice()
    await invoice.expectReady()
    await createInvoice(invoice, { number: '2026-060' })

    await invoiceArchive.openArchive()
    await invoiceArchive.expectListed('2026-060')
    expect(await layout.documentOverflows()).toBe(false)

    await invoiceArchive.openDetail('2026-060')
    await invoiceArchive.expectDetail('2026-060')
    await invoiceArchive.expectVersions(1)
    expect(await layout.documentOverflows()).toBe(false)

    await invoiceArchive.openArchive()
    await invoiceArchive.softDelete('2026-060')
    await invoiceArchive.switchToTrash()
    await invoiceArchive.expectListed('2026-060')
    expect(await layout.documentOverflows()).toBe(false)
  })

  test('shows a hint when the number already exists and archives even when PDF rendering fails', async ({
    appShell,
    invoice,
    invoiceArchive,
    artifacts,
  }) => {
    await appShell.navigateToInvoice()
    await createInvoice(invoice, { number: '2026-040' })

    await appShell.navigateToInvoice()
    await invoice.enterInvoiceNumber('2026-040')
    await invoiceArchive.expectNumberHint(1)

    const downloads = artifacts.trackDownloads()
    await invoice.enterInvoice(
      createInvoiceScenario({
        number: '2026-041',
        positions: [{ description: 'Emoji 🎉', amount: '10,00' }],
      }).input,
    )
    await invoice.createPdf()
    await invoiceArchive.expectErrorToast('PDF konnte nicht erstellt werden')
    expect(downloads.snapshot()).toEqual([])
    await invoice.expectInvoiceNumber('2026-041')

    await invoiceArchive.openArchive()
    await invoiceArchive.expectListed('2026-040', '2026-041')
  })

  test('restores the archive with its versions, Issued state and Trash from an Invoice Archive Backup after a reset', async ({
    appShell,
    invoice,
    invoiceArchive,
    artifacts,
    settings,
    releaseNotes,
  }) => {
    await appShell.navigateToInvoice()
    await createInvoice(invoice, { number: '2026-001' })
    await createInvoice(invoice, { number: '2026-002' })
    await invoiceArchive.openArchive()
    await invoiceArchive.softDelete('2026-002')

    await appShell.navigateToSettings()
    await settings.openInvoices()
    const exported = await artifacts.captureDownload(() =>
      settings.requestInvoiceExport(),
    )
    expect(exported.suggestedFilename()).toMatch(
      /^regningen-rechnungen-\d{4}-\d{2}-\d{2}\.json$/,
    )
    const contents = await artifacts.readText(exported)
    const backup = JSON.parse(contents) as {
      format: string
      invoices: { number: string; deletedAt?: string }[]
    }
    expect(backup.format).toBe('regningen-invoice-archive')
    expect(
      backup.invoices.map((record) => [
        record.number,
        record.deletedAt != null,
      ]),
    ).toEqual([
      ['2026-001', false],
      ['2026-002', true],
    ])

    await appShell.navigateToSettings()
    await settings.requestReset()
    await settings.confirmReset()
    await releaseNotes.acknowledgeReleaseNotes()
    await invoiceArchive.openArchive()
    await invoiceArchive.expectEmptyActive()

    await appShell.navigateToSettings()
    await settings.openInvoices()
    await settings.importInvoices({
      name: exported.suggestedFilename(),
      contents,
    })
    await settings.expectImportReview([
      'Rechnungen: 2 (davon im Papierkorb: 1)',
      'Versionen des Unternehmensprofils: 1',
    ])
    await settings.confirmImport()
    await settings.expectInvoicesImported(2, 0)
    await invoiceArchive.openArchive()
    await invoiceArchive.expectListed('2026-001')
    await invoiceArchive.expectIssued('2026-001', true)
    await invoiceArchive.switchToTrash()
    await invoiceArchive.expectListed('2026-002')
  })

  test('imports an Invoice Archive Backup into a separate browser and skips a number that already exists there', async ({
    appShell,
    invoice,
    artifacts,
    harness,
    robotsForPage,
    settings,
  }) => {
    await appShell.navigateToInvoice()
    await createInvoice(invoice, { number: '2026-001' })
    await createInvoice(invoice, { number: '2026-002' })
    await appShell.navigateToSettings()
    await settings.openInvoices()
    const exported = await artifacts.captureDownload(() =>
      settings.requestInvoiceExport(),
    )
    const contents = await artifacts.readText(exported)

    const other = robotsForPage(
      await harness.openSeparateBrowserPage('/settings/profile'),
    )
    await other.releaseNotes.acknowledgeReleaseNotes()
    await other.businessProfile.configureBusinessProfile(
      createBusinessProfileScenario({ businessName: 'Anderer Browser' }),
    )
    await other.appShell.navigateToInvoice()
    await createInvoice(other.invoice, {
      number: '2026-001',
      subject: 'Im anderen Browser',
    })
    await other.invoiceArchive.openArchive()
    await other.invoiceArchive.expectListed('2026-001')
    await other.appShell.navigateToSettings()
    await other.settings.openInvoices()
    await other.settings.importInvoices({
      name: exported.suggestedFilename(),
      contents,
    })
    await other.settings.expectImportReview([
      'Rechnungen: 1 (davon im Papierkorb: 0)',
      'Diese Rechnungsnummern existieren hier bereits und werden nicht importiert: 2026-001',
    ])
    await other.settings.confirmImport()
    await other.settings.expectInvoicesImported(1, 1)
    await other.invoiceArchive.openArchive()
    await other.invoiceArchive.expectListed('2026-001', '2026-002')
    await other.invoiceArchive.openDetail('2026-001')
    await other.invoiceArchive.expectVersions(1)
    await other.invoiceArchive.expectText('Im anderen Browser')
  })
})

test.describe('invoice archive before scripts run', () => {
  test.use({ javaScriptEnabled: false })

  test('shows a skeleton in place of the list and announces that it is loading', async ({
    harness,
    invoiceArchive,
  }) => {
    await harness.open('/invoices')
    await invoiceArchive.expectListLoadingSkeleton()
  })

  test('shows a detail skeleton that names no invoice and announces that it is loading', async ({
    harness,
    invoiceArchive,
  }) => {
    await harness.open('/invoices/2026-001')
    await invoiceArchive.expectDetailLoadingSkeleton()
  })
})
