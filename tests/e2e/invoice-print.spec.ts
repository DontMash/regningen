import { devices } from '@playwright/test'
import { createBusinessProfileScenario } from '../scenarios/business-profile'
import { createInvoiceScenario } from '../scenarios/invoice'
import { expect, test } from '../support/playwright/playwright'

// A mobile device on the Chromium project; Print is offered only on mobile devices.
const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } =
  devices['Pixel 7']
test.use({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch })

test.describe('invoice Print on a mobile device', () => {
  test.beforeEach(
    async ({ shareMenu, harness, releaseNotes, businessProfile }) => {
      await shareMenu.emulate()
      await harness.open('/settings/profile')
      await releaseNotes.acknowledgeReleaseNotes()
      await businessProfile.configureBusinessProfile(
        createBusinessProfileScenario(),
      )
      await businessProfile.expectProfileSaved()
    },
  )

  test('prints a created invoice from the created dialog and can also download it', async ({
    harness,
    invoice,
    invoicePrint,
    shareMenu,
    artifacts,
  }) => {
    const downloads = artifacts.trackDownloads()
    const scenario = createInvoiceScenario({ number: '2026-001' })
    await harness.open('/invoice')
    await invoice.expectReady()
    await invoice.enterInvoice(scenario.input)

    await invoice.createPdf()
    await invoicePrint.expectCreatedDialog('2026-001')
    expect(downloads.snapshot()).toEqual([])

    await invoicePrint.printFromDialog()
    await expect.poll(async () => (await shareMenu.requests()).length).toBe(1)
    const [request] = await shareMenu.requests()
    expect(request.keys).toEqual(['files'])
    expect(request.files.map(({ name, type }) => ({ name, type }))).toEqual([
      { name: 'Rechnung_2026-001_2026-06-15.pdf', type: 'application/pdf' },
    ])
    const printed = await artifacts.readPdfBytes(request.files[0].bytes)
    expect(printed.pageCount).toBe(1)
    for (const text of scenario.expected.pdfText)
      expect(printed.text).toContain(text)

    const download = await artifacts.captureDownload(() =>
      invoicePrint.downloadFromDialog(),
    )
    expect(download.suggestedFilename()).toBe(
      'Rechnung_2026-001_2026-06-15.pdf',
    )
    await invoicePrint.expectCreatedDialog('2026-001')
    await invoicePrint.closeDialog()
    await invoice.expectInvoiceNumber('2026-002')
  })

  test('prints archived invoices from the list and the detail page', async ({
    harness,
    invoice,
    invoiceArchive,
    invoicePrint,
    shareMenu,
    artifacts,
  }) => {
    await harness.open('/invoice')
    await invoice.expectReady()
    await invoice.enterInvoice(
      createInvoiceScenario({ number: '2026-001' }).input,
    )
    await invoice.createPdf()
    await invoicePrint.expectCreatedDialog('2026-001')
    await invoicePrint.closeDialog()

    await invoiceArchive.openArchive()
    await invoicePrint.printLatest('2026-001')
    await expect.poll(async () => (await shareMenu.requests()).length).toBe(1)
    const [listed] = await shareMenu.requests()
    expect(listed.files.map(({ name }) => name)).toEqual([
      'Rechnung_2026-001_2026-06-15.pdf',
    ])
    expect(
      (await artifacts.readPdfBytes(listed.files[0].bytes)).text,
    ).toContain('Rechnungsnummer 2026-001')
    await invoiceArchive.expectIssued('2026-001', true)

    await invoiceArchive.openDetail('2026-001')
    await invoiceArchive.expectDetail('2026-001')
    // Client-side navigation can keep the list page's share request.
    const before = (await shareMenu.requests()).length
    await invoicePrint.printVersion(1)
    await expect
      .poll(async () => (await shareMenu.requests()).length)
      .toBe(before + 1)
    const detail = (await shareMenu.requests()).at(-1)
    expect(detail?.files.map(({ name }) => name)).toEqual([
      'Rechnung_2026-001_2026-06-15.pdf',
    ])
  })

  test('asks for another tap when the share menu refuses a print that waited for rendering', async ({
    harness,
    invoice,
    invoiceArchive,
    invoicePrint,
    shareMenu,
  }) => {
    await harness.open('/invoice')
    await invoice.expectReady()
    await invoice.enterInvoice(
      createInvoiceScenario({ number: '2026-001' }).input,
    )
    await invoice.createPdf()
    await invoicePrint.expectCreatedDialog('2026-001')
    await invoicePrint.closeDialog()

    await invoiceArchive.openArchive()
    await shareMenu.nextShare('reject-without-tap')
    await invoicePrint.printLatest('2026-001')
    await invoicePrint.expectPdfReadyDialog()
    await invoicePrint.printFromDialog()
    await expect.poll(async () => (await shareMenu.requests()).length).toBe(2)
    await invoicePrint.closeDialog()
    await invoiceArchive.expectIssued('2026-001', true)
  })
})
