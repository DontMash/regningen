// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import { act, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import InvoicePage from './invoice-page-composition'
import { invoiceArchive } from './invoice-archive-composition'
import { INVOICE_ARCHIVE_STORAGE_KEY } from './invoice-archive-repository'
import { beginApplicationReset } from '@/lib/application-reset-generation'
import {
  resetInvoiceLanguage,
  setInvoiceLanguage,
} from '@/lib/invoice-language'
import { setLocale } from '@/paraglide/runtime'
import { InvoiceRobot } from '../../../tests/robots/vitest/invoice'
import { createBusinessProfileScenario } from '../../../tests/scenarios/business-profile'
import { createInvoiceScenario } from '../../../tests/scenarios/invoice'
import {
  createEmptyInvoiceDraft,
  disposeInvoiceDraftPersistence,
  invoiceDraftStore,
  invoicePositionDraftStore,
  waitForInvoiceDraftPersistence,
  INVOICE_DRAFT_STORAGE_KEY,
} from './invoice-draft-store'
import { initializeInvoiceDraftPersistence } from './invoice-draft'
import { createBusinessProfileRepository } from './business-profile-repository'
import { businessProfileStorageStatus } from './business-profile-storage-status'
import {
  saveBusinessProfile,
  profileDraftOf,
} from '../../../tests/support/vitest/business-profile'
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

beforeEach(async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  window.localStorage.clear()
  window.sessionStorage.clear()
  resetInvoiceLanguage()
  setLocale('de', { reload: false })
  invoiceDraftStore.setState(() => createEmptyInvoiceDraft())
  invoicePositionDraftStore.setState(() => ({ description: '', amount: '' }))
  businessProfileStorageStatus.setState(() => ({ error: null }))
  await initializeInvoiceDraftPersistence()
})

afterEach(async () => {
  cleanup()
  disposeTestRouters()
  await disposeInvoiceDraftPersistence()
  window.sessionStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('invoice editor', () => {
  it('constrains Invoice details and Recipient input to the domain character ceilings', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    saveBusinessProfile(createBusinessProfileScenario())
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()

    invoice.expectCharacterLimits({
      number: 40,
      subject: 100,
      recipient: {
        company: 70,
        name: 70,
        street: 85,
        postalCode: 85,
        town: 85,
      },
    })
  })

  it('offers every supported VAT rate and retains the choice when pressed again', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    saveBusinessProfile(createBusinessProfileScenario())
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()

    invoice.expectVatChoices([7, 19])
    await invoice.chooseVatRate(19)
    expect(invoiceDraftStore.state.rate).toBe(19)
    await invoice.chooseVatRate(19)
    expect(invoiceDraftStore.state.rate).toBe(19)
    await invoice.chooseVatRate(7)
    expect(invoiceDraftStore.state.rate).toBe(7)
  })

  it('preserves subject-only work on cancellation and clears it only on confirmation', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    saveBusinessProfile(createBusinessProfileScenario())
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()
    await invoice.enterSubject('Only working subject')
    await invoice.startNewInvoice()
    await invoice.cancelNewInvoice()
    invoice.expectSubject('Only working subject')
    await invoice.startNewInvoice()
    await invoice.confirmNewInvoice()
    invoice.expectSubject('')
    await waitForInvoiceDraftPersistence()
    expect(
      JSON.parse(sessionStorage.getItem(INVOICE_DRAFT_STORAGE_KEY) ?? 'null'),
    ).toMatchObject({ invoice: { subject: '' } })
  })

  it('keeps programmatic working changes visible, validated and persisted through the next ordinary edit', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    saveBusinessProfile(createBusinessProfileScenario())
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()
    await invoice.addPosition({ description: 'Earlier charge', amount: '7' })
    await act(async () => {
      invoiceDraftStore.setState((current) => ({
        ...current,
        number: 'external-change',
        date: '2026-06-15',
        company: 'Recipient Ltd',
        street: 'Test Street 1',
        postalCode: '12345',
        town: 'Berlin',
        items: [
          { description: 'Working charge', amount: '119', amountLocale: 'en' },
        ],
        rate: 19,
      }))
      invoicePositionDraftStore.setState(() => ({
        description: 'Unfinished',
        amount: '1.',
        amountLocale: 'en',
      }))
    })
    invoice.expectInvoiceNumber('external-change')
    invoice.expectTotals({ net: '100,00 €', tax: '19,00 €', gross: '119,00 €' })
    invoice.expectPdfEnabled()
    await invoice.enterInvoiceNumber('ordinary-edit')
    invoice.expectPositionValues(1, {
      description: 'Working charge',
      amount: '119,00',
    })
    invoice.expectDateLabel('15.06.2026')
    invoice.expectPdfEnabled()
    await waitForInvoiceDraftPersistence()
    expect(
      JSON.parse(sessionStorage.getItem(INVOICE_DRAFT_STORAGE_KEY) ?? 'null'),
    ).toMatchObject({
      invoice: {
        number: 'ordinary-edit',
        date: '2026-06-15',
        rate: 19,
        items: [
          { description: 'Working charge', amount: '119', amountLocale: 'en' },
        ],
      },
      newPosition: {
        description: 'Unfinished',
        amount: '1.',
        amountLocale: 'en',
      },
    })
    const downloads: Blob[] = []
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: (blob: Blob) => {
          downloads.push(blob)
          return 'blob:invoice'
        },
        revokeObjectURL: vi.fn(),
      }),
    )
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await invoice.createPdf()
    await invoice.expectMessage('PDF wurde erstellt')
    const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () =>
        reader.result instanceof ArrayBuffer
          ? resolve(reader.result)
          : reject(new Error('Expected PDF bytes'))
      reader.onerror = () => reject(reader.error)
      reader.readAsArrayBuffer(downloads[0])
    })
    expect((await PDFDocument.load(bytes)).getTitle()).toBe(
      'Rechnung ordinary-edit',
    )
    await act(async () => {
      invoiceDraftStore.setState((current) => ({ ...current, street: '' }))
    })
    await invoice.touchRecipient('street')
    await invoice.expectMessage('Straße und Hausnummer fehlen.')
    await invoice.expectPdfDisabled()
  })

  it('saves the invoice to the archive without a PDF and keeps the draft for a later export', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    saveBusinessProfile(createBusinessProfileScenario())
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()
    await invoice.enterInvoiceNumber('2026-100')
    await invoice.enterSubject('Gespeicherte Rechnung')
    await invoice.enterRecipient({
      name: 'Max Mustermann',
      street: 'Musterstraße 1',
      postalCode: '20095',
      town: 'Hamburg',
    })
    await invoice.addPosition({ description: 'Catering', amount: '107,00' })
    await invoice.chooseVatRate(7)
    invoice.expectSaveEnabled()
    const downloads: Blob[] = []
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: (blob: Blob) => {
          downloads.push(blob)
          return 'blob:invoice'
        },
        revokeObjectURL: vi.fn(),
      }),
    )
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await invoice.saveInvoice()
    await invoice.expectMessage('Rechnung gespeichert')
    await invoice.expectMessage('Rechnung wurde als Version 1 archiviert.')
    expect(downloads).toEqual([])
    invoice.expectInvoiceNumber('2026-100')
    expect((await invoiceArchive.get('2026-100'))?.versions).toHaveLength(1)
  })

  it('suggests the number after the saved invoice for the next fresh invoice', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    saveBusinessProfile(createBusinessProfileScenario())
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()
    await invoice.enterInvoiceNumber('2026-100')
    await invoice.enterRecipient({
      name: 'Max Mustermann',
      street: 'Musterstraße 1',
      postalCode: '20095',
      town: 'Hamburg',
    })
    await invoice.addPosition({ description: 'Catering', amount: '107,00' })
    await invoice.saveInvoice()
    await invoice.expectMessage('Rechnung wurde als Version 1 archiviert.')

    await invoice.startNewInvoice()
    await invoice.confirmNewInvoice()

    invoice.expectInvoiceNumber('2026-101')
  })

  it('reports an unreadable archive instead of creating when checking the number for the trash', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    saveBusinessProfile(createBusinessProfileScenario())
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()
    await invoice.enterInvoiceNumber('2026-300')
    await invoice.enterRecipient({
      name: 'Max Mustermann',
      street: 'Musterstraße 1',
      postalCode: '20095',
      town: 'Hamburg',
    })
    await invoice.addPosition({ description: 'Catering', amount: '107,00' })
    const downloads = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(downloads)
    window.localStorage.setItem(INVOICE_ARCHIVE_STORAGE_KEY, '{not json')

    await invoice.createPdf()

    await invoice.expectMessage('Archivierung fehlgeschlagen')
    expect(downloads).not.toHaveBeenCalled()
  })

  it('restores a trashed number and then saves, not creates, when Save opened the dialog', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    saveBusinessProfile(createBusinessProfileScenario())
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()
    await invoice.enterInvoiceNumber('2026-200')
    await invoice.enterSubject('Erste Fassung')
    await invoice.enterRecipient({
      name: 'Max Mustermann',
      street: 'Musterstraße 1',
      postalCode: '20095',
      town: 'Hamburg',
    })
    await invoice.addPosition({ description: 'Catering', amount: '107,00' })
    await invoice.saveInvoice()
    await invoice.expectMessage('Rechnung wurde als Version 1 archiviert.')
    await act(() => invoiceArchive.softDelete('2026-200'))
    await invoice.enterSubject('Korrigierte Fassung')
    const downloads: Blob[] = []
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: (blob: Blob) => {
          downloads.push(blob)
          return 'blob:invoice'
        },
        revokeObjectURL: vi.fn(),
      }),
    )
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    await invoice.saveInvoice()
    await invoice.confirmTrashedNumberRestore('2026-200', 'save')

    await invoice.expectMessage('Rechnung wurde als neue Version 2 archiviert.')
    expect(downloads).toEqual([])
    invoice.expectInvoiceNumber('2026-200')
    const record = await invoiceArchive.get('2026-200')
    expect(record?.deletedAt).toBeUndefined()
    expect(record?.versions.map((version) => version.version)).toEqual([1, 2])
  })

  it('cannot resurrect pre-reset working values through a subsequent edit', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    saveBusinessProfile(createBusinessProfileScenario())
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()
    await invoice.enterInvoiceNumber('old-number')
    await invoice.addPosition({ description: 'Old charge', amount: '107' })
    await invoice.enterNewPosition({
      description: 'Old unfinished',
      amount: '0,',
    })
    await act(async () => {
      await beginApplicationReset('rendered-reset')
    })
    invoice.expectInvoiceNumber('')
    invoice.expectNewPositionValues({ description: '', amount: '' })
    await invoice.expectPdfDisabled()
    await invoice.enterInvoiceNumber('after-reset')
    await waitForInvoiceDraftPersistence()
    expect(
      JSON.parse(sessionStorage.getItem(INVOICE_DRAFT_STORAGE_KEY) ?? 'null'),
    ).toMatchObject({
      invoice: { number: 'after-reset', items: [], date: '' },
      newPosition: { description: '', amount: '' },
    })
  })

  it('renders English editor text, tax wording and day-first dates from the interface locale', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    saveBusinessProfile(createBusinessProfileScenario())
    invoiceDraftStore.setState((current) => ({
      ...current,
      date: '2026-06-15',
    }))
    setLocale('en', { reload: false })
    await renderAtRoute('/invoice', InvoicePage)

    await invoice.expectMessage('Create an invoice')
    await invoice.expectMessage('Invoice details')
    await invoice.expectMessage('Recipient')
    await invoice.expectMessage('VAT rate')
    await invoice.expectMessage('19% VAT')
    await invoice.expectMessage('15/06/2026')
    invoice.expectMessageAbsent('Rechnung schreiben')
  })

  it.each([
    { locale: 'de', counts: ['0 Positionen', '1 Position', '2 Positionen'] },
    { locale: 'en', counts: ['0 positions', '1 position', '2 positions'] },
  ] as const)(
    'announces the submitted position count as positions are added and removed in $locale',
    async ({ locale, counts }) => {
      const invoice = new InvoiceRobot(userEvent.setup())
      const position = createInvoiceScenario({
        positions: [{ description: 'Catering', amount: '10' }],
      }).input.positions[0]
      saveBusinessProfile(createBusinessProfileScenario())
      setLocale(locale, { reload: false })
      await renderAtRoute('/invoice', InvoicePage)

      await invoice.expectPositionCount(counts[0])
      await invoice.enterNewPosition(position)
      await invoice.expectPositionCount(counts[0])
      await invoice.submitNewPosition()
      await invoice.expectPositionCount(counts[1])
      await invoice.addPosition(position)
      await invoice.expectPositionCount(counts[2])
      await invoice.removePosition(1)
      await invoice.expectPositionCount(counts[1])
      await invoice.removePosition(1)
      await invoice.expectPositionCount(counts[0])
    },
  )

  it('shows profile setup before any invoice data exists', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    await renderAtRoute('/invoice', InvoicePage)

    invoice.expectProfileLoading()
    await invoice.expectProfileSetupPrompt()
  })

  it('reports a local profile read failure and preserves an existing draft when the profile is missing', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage unavailable')
    })
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectBlockingNotice('Rechnungen sind gesperrt')

    cleanup()
    vi.restoreAllMocks()
    window.localStorage.clear()
    businessProfileStorageStatus.setState(() => ({ error: null }))
    invoiceDraftStore.setState((current) => ({
      ...current,
      number: 'draft-001',
    }))
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectBlockingNotice(
      'Profil vervollständigen, um das PDF zu erstellen',
    )
    await invoice.closeBlockingNotice()

    await invoice.expectReady()
    invoice.expectInvoiceNumber('draft-001')
    await invoice.expectPdfDisabled()
  })

  it('reports a missing Recipient street when invoice fields are touched', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    const scenario = createInvoiceScenario()
    saveBusinessProfile(createBusinessProfileScenario())
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()

    await invoice.enterInvoiceNumber(scenario.input.number)
    await invoice.touchRecipient('street')
    await invoice.expectMessage('Straße und Hausnummer fehlen.')
    await invoice.enterRecipient(scenario.input.recipient)
  })

  it('rejects an incomplete Invoice Position and totals the added position at the chosen VAT rate', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    const scenario = createInvoiceScenario({
      positions: [{ description: 'Catering', amount: '107,00' }],
      expected: {
        totals: { net: '100,00 €', tax: '7,00 €', gross: '107,00 €' },
      },
    })
    saveBusinessProfile(createBusinessProfileScenario())
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()

    await invoice.submitNewPosition()
    await invoice.expectMessage('Positionsbeschreibung fehlt.')
    await invoice.expectMessage('Einen positiven Bruttopreis eingeben.')
    await invoice.chooseVatRate(7)
    await invoice.addPosition(scenario.input.positions[0])

    invoice.expectPositionValues(1, { description: 'Catering' })
    invoice.expectTotals(scenario.expected.totals)
  })

  it('recalculates totals when the VAT rate changes', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    const scenario = createInvoiceScenario({
      positions: [{ description: 'Catering', amount: '107,00' }],
      expected: {
        totals: { net: '100,00 €', tax: '7,00 €', gross: '107,00 €' },
      },
    })
    saveBusinessProfile(createBusinessProfileScenario())
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()

    await invoice.chooseVatRate(7)
    await invoice.addPosition(scenario.input.positions[0])
    invoice.expectTotals(scenario.expected.totals)
    await invoice.chooseVatRate(19)
    invoice.expectTotals({ net: '89,92 €', tax: '17,08 €' })
    await invoice.chooseVatRate(7)
    invoice.expectTotals(scenario.expected.totals)
  })

  it('rejects a non-positive position amount and reindexes positions after removal', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    const scenario = createInvoiceScenario()
    saveBusinessProfile(createBusinessProfileScenario())
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()

    await invoice.addPosition(scenario.input.positions[0])
    await invoice.addPosition(scenario.input.positions[1])
    await invoice.editPosition(2, { amount: '0' })
    await invoice.blurPositionAmount(2)
    await invoice.expectMessage('Einen positiven Bruttopreis eingeben.')
    await invoice.removePosition(1)
    invoice.expectPositionValues(1, { description: 'Reinigung', amount: '0' })
    await invoice.expectMessage('Einen positiven Bruttopreis eingeben.')
  })

  it('displays valid source-locale amounts in German without reinterpreting unfinished entry', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    saveBusinessProfile(createBusinessProfileScenario())
    invoiceDraftStore.setState((current) => ({
      ...current,
      items: [
        {
          description: 'English thousands',
          amount: '1,234',
          amountLocale: 'en',
        },
      ],
    }))
    invoicePositionDraftStore.setState(() => ({
      description: 'Unfinished English amount',
      amount: '1.',
      amountLocale: 'en',
    }))
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()

    invoice.expectPositionValues(1, { amount: '1.234,00' })
    invoice.expectTotals({ gross: '1.234,00 €' })
    invoice.expectNewPositionValues({ amount: '1.' })
    await invoice.expectMessage(
      'Diese Eingabe verwendet englische Trennzeichen (z. B. 1,234.56). Zum Wechseln in das aktuelle Zahlenformat das Feld leeren und den Betrag neu eingeben.',
    )
    expect(invoiceDraftStore.state.items[0]).toMatchObject({
      amount: '1,234',
      amountLocale: 'en',
    })

    await invoice.editPosition(1, { amount: '12,50' })
    invoice.expectTotals({ gross: '12,50 €' })
    expect(invoiceDraftStore.state.items[0]).toMatchObject({
      amount: '12,50',
      amountLocale: 'de',
    })
  })

  it('validates new positions only on their own submission and resets feedback after adding', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    const position = createInvoiceScenario().input.positions[0]
    saveBusinessProfile(createBusinessProfileScenario())
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()

    await invoice.touchNewPosition('description')
    await invoice.enterNewPosition({ amount: 'invalid' })
    await invoice.touchNewPosition('amount')
    invoice.expectMessageAbsent('Positionsbeschreibung fehlt.')
    invoice.expectMessageAbsent('Einen positiven Bruttopreis eingeben.')

    await invoice.submitNewPosition()
    await invoice.expectMessage('Positionsbeschreibung fehlt.')
    await invoice.expectMessage('Einen positiven Bruttopreis eingeben.')
    await invoice.enterNewPosition({ description: position.description })
    invoice.expectMessageAbsent('Positionsbeschreibung fehlt.')
    await invoice.enterNewPosition({ amount: position.amount })
    invoice.expectMessageAbsent('Einen positiven Bruttopreis eingeben.')
    await invoice.submitNewPositionWithEnter('amount')

    invoice.expectPositionValues(1, { description: 'Catering' })
    invoice.expectNewPositionValues({ description: '', amount: '' })
    await invoice.touchNewPosition('description')
    invoice.expectMessageAbsent('Positionsbeschreibung fehlt.')
    invoice.expectMessageAbsent('Einen positiven Bruttopreis eingeben.')
    invoice.expectMessageAbsent('PDF wurde erstellt')
  })

  it('marks recipient identity as an either/or requirement and shows feedback after touching either input', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    const { recipient } = createInvoiceScenario().input
    saveBusinessProfile(createBusinessProfileScenario())
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()
    invoice.expectRecipientIdentityOptional()
    invoice.expectRecipientIdentityFeedbackAbsent()

    await invoice.touchRecipient('name')
    invoice.expectRecipientIdentityError(
      'Unternehmen oder Name des Empfängers angeben.',
    )
    await invoice.enterRecipient({ name: recipient.name })
    invoice.expectRecipientIdentityFeedbackAbsent()
    invoice.expectRecipientValid('company')
  })

  it('marks mandatory invoice and position controls without marking optional fields required', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    const position = createInvoiceScenario().input.positions[0]
    saveBusinessProfile(createBusinessProfileScenario())
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()
    invoice.expectRequiredControlSemantics()

    await invoice.addPosition(position)
    invoice.expectPositionRequired(1)
  })

  it('retains and displays an invalid calendar day without normalizing it into a different date', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    saveBusinessProfile(createBusinessProfileScenario())
    invoiceDraftStore.setState((current) => ({
      ...current,
      date: '2026-02-29',
    }))
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()

    invoice.expectDateLabel('2026-02-29')
    expect(invoiceDraftStore.state.date).toBe('2026-02-29')
    await invoice.expectPdfDisabled()
  })

  it('selects the requested calendar date and preserves invoice data when reset is cancelled', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    const { input } = createInvoiceScenario({ number: 'keep-me' })
    saveBusinessProfile(createBusinessProfileScenario())
    invoiceDraftStore.setState((current) => ({
      ...current,
      date: '2026-06-10',
    }))
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()
    await invoice.enterInvoiceNumber(input.number)

    await invoice.openDatePicker()
    await invoice.expectDatePickerOpen()
    await invoice.chooseVisibleCalendarDate(input.date)
    invoice.expectDateLabel('15.06.2026')

    await invoice.startNewInvoice()
    await invoice.expectNewInvoiceConfirmation()
    await invoice.cancelNewInvoice()
    invoice.expectInvoiceNumber('keep-me')
    invoice.expectDateLabel('15.06.2026')
  })

  it.each([
    { locale: 'de', filename: 'Rechnung_2026_001_2026-06-15.pdf' },
    { locale: 'en', filename: 'Invoice_2026_001_2026-06-15.pdf' },
  ] as const)(
    'initiates a $locale PDF download with a sanitized filename while feedback remains German',
    async ({ locale, filename }) => {
      const invoice = new InvoiceRobot(userEvent.setup())
      const { input } = createInvoiceScenario({
        number: '2026/001',
        recipient: { company: 'Muster GmbH', name: '' },
      })
      setInvoiceLanguage(locale)
      saveBusinessProfile(createBusinessProfileScenario())
      invoiceDraftStore.setState((current) => ({
        ...current,
        date: input.date,
      }))
      const createObjectURL = vi.fn(() => 'blob:invoice')
      vi.stubGlobal(
        'URL',
        Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }),
      )
      const downloads: Array<{ filename: string; href: string }> = []
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
        function (this: HTMLAnchorElement) {
          downloads.push({ filename: this.download, href: this.href })
        },
      )
      await renderAtRoute('/invoice', InvoicePage)
      await invoice.expectReady()

      await invoice.enterInvoiceNumber(input.number)
      await invoice.enterRecipient(input.recipient)
      await invoice.addPosition(input.positions[0])
      invoice.expectPdfEnabled()

      await invoice.createPdf()
      await invoice.expectMessage('PDF wurde erstellt')
      expect(downloads).toEqual([
        {
          filename,
          href: 'blob:invoice',
        },
      ])
      expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob))
      expect(invoiceDraftStore.state.number).toBe('2026/002')
      invoice.expectMessageAbsent('PDF konnte nicht erstellt werden')
    },
  )

  it('reports unsupported PDF characters in the interface language without downloading', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    const { input } = createInvoiceScenario({
      positions: [{ description: 'Service 🧾', amount: '107,00' }],
    })
    saveBusinessProfile(createBusinessProfileScenario())
    setInvoiceLanguage('en')
    const anchorClick = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {})
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()
    await invoice.enterInvoiceNumber(input.number)
    await invoice.enterRecipient(input.recipient)
    await invoice.addPosition(input.positions[0])
    await invoice.createPdf()
    await invoice.expectMessage('PDF konnte nicht erstellt werden')
    await invoice.expectMessage(
      'Das PDF unterstützt einige eingegebene Zeichen nicht. Bitte Sonderzeichen in den Angaben prüfen.',
    )
    invoice.expectMessageAbsent('PDF wurde erstellt')
    expect(anchorClick).not.toHaveBeenCalled()
  })

  it('reports a browser download failure without claiming PDF creation succeeded', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    const { input } = createInvoiceScenario({
      recipient: { company: 'Muster GmbH', name: '' },
    })
    saveBusinessProfile(createBusinessProfileScenario())
    const createObjectURL = vi.fn(() => {
      throw new Error('Browser-Download nicht verfügbar.')
    })
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }),
    )
    const anchorClick = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {})
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()
    await invoice.enterInvoiceNumber(input.number)
    await invoice.enterRecipient(input.recipient)
    await invoice.addPosition(input.positions[0])

    await invoice.createPdf()
    await invoice.expectMessage('PDF konnte nicht erstellt werden')
    await invoice.expectMessage(
      'PDF-Erstellung oder Download ist in diesem Browser nicht verfügbar.',
    )
    invoice.expectMessageAbsent('PDF wurde erstellt')
    expect(anchorClick).not.toHaveBeenCalled()
  })

  it('resets after confirmation, leaves an empty invoice untouched, and honors storage blocking', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    const profile = createBusinessProfileScenario()
    const { input } = createInvoiceScenario({ number: 'reset-me' })
    saveBusinessProfile(profile)
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()
    await invoice.expectPdfDisabled()

    await invoice.startNewInvoice()
    invoice.expectNewInvoiceConfirmationAbsent()
    await invoice.enterInvoiceNumber(input.number)
    await invoice.startNewInvoice()
    await invoice.expectNewInvoiceConfirmation()
    await invoice.confirmNewInvoice()
    invoice.expectInvoiceNumber('')

    businessProfileStorageStatus.setState(() => ({ error: 'Speicherfehler.' }))
    await invoice.expectBlockingNotice('Profil konnte nicht gespeichert werden')
    await invoice.closeBlockingNotice()
    await invoice.expectPdfDisabled()

    const savedProfile = await createBusinessProfileRepository(
      window.localStorage,
    )
      .loadProfile()
      .then(profileDraftOf)
    expect(savedProfile).toEqual(profile)
  })
})

describe('Print on a mobile device', () => {
  afterEach(() => restoreDevice())

  /** Filenames of initiated downloads; jsdom cannot prove file contents. */
  function interceptDownloads() {
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: vi.fn(() => 'blob:invoice'),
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

  async function enterCompleteInvoice(invoice: InvoiceRobot) {
    const { input } = createInvoiceScenario()
    saveBusinessProfile(createBusinessProfileScenario())
    invoiceDraftStore.setState((current) => ({ ...current, date: input.date }))
    await renderAtRoute('/invoice', InvoicePage)
    await invoice.expectReady()
    await invoice.enterInvoiceNumber(input.number)
    await invoice.enterRecipient(input.recipient)
    await invoice.addPosition(input.positions[0])
  }

  it('opens the created dialog instead of downloading, with the Invoice archived, Issued and the draft reset', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    emulateMobileSharing()
    const downloads = interceptDownloads()
    await enterCompleteInvoice(invoice)

    await invoice.createPdf()
    await invoice.expectCreatedDialog(
      '2026-001',
      'Rechnung wurde als Version 1 archiviert.',
    )
    expect(downloads).toEqual([])
    invoice.expectMessageAbsent('PDF wurde erstellt')
    expect(
      (await invoiceArchive.get('2026-001'))?.versions[0].issuedAt,
    ).toBeTruthy()
    expect(invoiceDraftStore.state.number).toBe('2026-002')
  })

  it('prints the created PDF and also downloads it, keeping the dialog open until closed', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    const device = emulateMobileSharing()
    const downloads = interceptDownloads()
    await enterCompleteInvoice(invoice)
    await invoice.createPdf()
    await invoice.expectCreatedDialog(
      '2026-001',
      'Rechnung wurde als Version 1 archiviert.',
    )

    await invoice.printFromDialog()
    await waitFor(() => expect(device.requests).toHaveLength(1))
    const [request] = device.requests
    expect(request.keys).toEqual(['files'])
    expect(request.files.map(({ name, type }) => ({ name, type }))).toEqual([
      { name: 'Rechnung_2026-001_2026-06-15.pdf', type: 'application/pdf' },
    ])
    const pdf = await PDFDocument.load(request.files[0].bytes)
    expect(pdf.getPageCount()).toBe(1)

    await invoice.downloadFromDialog()
    expect(downloads).toEqual(['Rechnung_2026-001_2026-06-15.pdf'])
    await invoice.expectCreatedDialog(
      '2026-001',
      'Rechnung wurde als Version 1 archiviert.',
    )
    await invoice.closePdfDialog()
  })

  it('stays silent when the share menu is dismissed and explains any other share failure', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    const device = emulateMobileSharing()
    interceptDownloads()
    await enterCompleteInvoice(invoice)
    await invoice.createPdf()
    await invoice.expectCreatedDialog(
      '2026-001',
      'Rechnung wurde als Version 1 archiviert.',
    )

    device.nextShare('dismiss')
    await invoice.printFromDialog()
    await waitFor(() => expect(device.requests).toHaveLength(1))
    invoice.expectMessageAbsent('PDF konnte nicht gedruckt werden')

    device.nextShare({ reject: new DOMException('Bad data', 'DataError') })
    await invoice.printFromDialog()
    await invoice.expectMessage('PDF konnte nicht gedruckt werden')
    await invoice.expectMessage(
      'Das Teilen-Menü konnte nicht geöffnet werden. Bitte das PDF stattdessen herunterladen.',
    )
  })

  it('keeps downloading on a desktop that can share files', async () => {
    const invoice = new InvoiceRobot(userEvent.setup())
    emulateDevice({ userAgent: userAgents.macintosh })
    const downloads = interceptDownloads()
    await enterCompleteInvoice(invoice)

    await invoice.createPdf()
    await invoice.expectMessage('PDF wurde erstellt')
    expect(downloads).toEqual(['Rechnung_2026-001_2026-06-15.pdf'])
    invoice.expectNoPdfDialog()
  })
})
