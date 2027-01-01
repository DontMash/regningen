// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import InvoiceSettingsPage from './invoice-settings-page-composition'
import { saveBusinessProfile } from '../../../tests/support/vitest/business-profile'
import {
  archivedInvoiceDocument,
  openTestInvoiceArchive,
} from '../../../tests/support/vitest/invoice-archive'
import { interceptBackupDownloads } from '../../../tests/support/vitest/backup-downloads'
import { InvoiceSettingsRobot } from '../../../tests/robots/vitest/invoice-settings'
import { createBusinessProfileScenario } from '../../../tests/scenarios/business-profile'
import { createInvoiceScenario } from '../../../tests/scenarios/invoice'
import {
  disposeTestRouters,
  renderAtRoute,
} from '../../../tests/support/vitest/render'
import {
  getInvoiceLanguage,
  resetInvoiceLanguage,
} from '@/lib/invoice-language'
import { setLocale } from '@/paraglide/runtime'
import { resetTestDatabase } from '../../../tests/support/vitest/database'

const profile = createBusinessProfileScenario()

let profileVersionId: string

async function archiveInvoices(numbers: string[], subject?: string) {
  const archive = openTestInvoiceArchive()
  for (const number of numbers)
    await archive.recordCreation(
      await archivedInvoiceDocument(
        createInvoiceScenario({ number, ...(subject ? { subject } : {}) })
          .input,
      ),
      profileVersionId,
    )
  return archive
}

beforeEach(async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  localStorage.clear()
  resetTestDatabase()
  sessionStorage.clear()
  setLocale('de', { reload: false })
  resetInvoiceLanguage()
  profileVersionId = await saveBusinessProfile(profile)
})

afterEach(() => {
  cleanup()
  disposeTestRouters()
  localStorage.clear()
  sessionStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Invoice Language', () => {
  it('retains a fixed Invoice Language across remounts and can restore automatic following', async () => {
    const settings = new InvoiceSettingsRobot(userEvent.setup())
    await renderAtRoute('/settings/invoices', InvoiceSettingsPage)
    await settings.expectInvoiceLanguage('Oberflächensprache folgen')
    await settings.chooseInvoiceLanguage('English')
    await settings.expectInvoiceLanguage('English')
    expect(getInvoiceLanguage()).toBe('en')
    expect(localStorage.getItem('regningen.invoice-language')).toBe('en')

    cleanup()
    await renderAtRoute('/settings/invoices', InvoiceSettingsPage)
    await settings.expectInvoiceLanguage('English')
    await settings.chooseInvoiceLanguage('Oberflächensprache folgen')
    await settings.expectInvoiceLanguage('Oberflächensprache folgen')
    expect(getInvoiceLanguage()).toBe('de')
  })

  it('presents the Invoice Language choice in English', async () => {
    setLocale('en', { reload: false })
    await renderAtRoute('/settings/invoices', InvoiceSettingsPage)
    expect(
      screen.getByRole('combobox', { name: 'Invoice language' }),
    ).toHaveTextContent('Follow interface language')
    expect(
      screen.getByRole('button', { name: 'Export invoices' }),
    ).toBeInTheDocument()
  })
})

describe('Invoice Archive Backup', () => {
  it('offers the invoice export only while the archive or the trash holds invoices', async () => {
    const settings = new InvoiceSettingsRobot(userEvent.setup())
    await renderAtRoute('/settings/invoices', InvoiceSettingsPage)
    await settings.expectInvoiceExportAvailable(false)

    cleanup()
    const stored = await archiveInvoices(['2026-001'])
    await stored.softDelete('2026-001')
    await renderAtRoute('/settings/invoices', InvoiceSettingsPage)
    await settings.expectInvoiceExportAvailable(true)
  })

  it('moves invoices into another browser after a reviewed import that skips existing numbers', async () => {
    const settings = new InvoiceSettingsRobot(userEvent.setup())
    const downloads = interceptBackupDownloads()
    const source = await archiveInvoices(['2026-001', '2026-002'])
    await renderAtRoute('/settings/invoices', InvoiceSettingsPage)
    await settings.expectInvoiceExportAvailable(true)
    await settings.exportInvoices()
    await settings.expectMessage('Sicherung erstellt.')
    expect(downloads.names()).toEqual([
      expect.stringMatching(/^regningen-rechnungen-\d{4}-\d{2}-\d{2}\.json$/),
    ])
    const exported = await source.get('2026-002')

    cleanup()
    localStorage.clear()
    // Another browser: an empty database with its own Business Profile.
    resetTestDatabase()
    profileVersionId = await saveBusinessProfile(profile)
    const target = await archiveInvoices(['2026-001'], 'Hier geschrieben')
    const local = await target.get('2026-001')
    await renderAtRoute('/settings/invoices', InvoiceSettingsPage)
    await settings.expectInvoiceExportAvailable(true)
    const backup = await downloads.asFile()

    await settings.importInvoices(backup)
    await settings.expectImportReview('Sicherung importieren?', [
      'Rechnungen: 1 (davon im Papierkorb: 0)',
      'Diese Rechnungsnummern existieren hier bereits und werden nicht importiert: 2026-001',
      'kann nicht rückgängig gemacht werden',
    ])
    await settings.cancelImport()
    await settings.expectMessage(
      'Import abgebrochen. Es wurde nichts importiert.',
    )
    expect(await target.get('2026-002')).toBeNull()

    await settings.importInvoices(backup)
    await settings.confirmImport()
    await settings.expectMessage(
      'Rechnungen hinzugefügt: 1. Übersprungen: 1. Versionen des Unternehmensprofils hinzugefügt: 1.',
    )
    expect(await target.get('2026-002')).toEqual(exported)
    expect(await target.get('2026-001')).toEqual(local)
  })

  it('explains why a file is not imported and writes nothing', async () => {
    const settings = new InvoiceSettingsRobot(userEvent.setup())
    await renderAtRoute('/settings/invoices', InvoiceSettingsPage)
    await settings.expectInvoiceExportAvailable(false)

    await settings.importInvoices(new File(['{kein json'], 'backup.json'))
    await settings.expectMessage('Die Datei enthält kein gültiges JSON.')
    await settings.importInvoices(
      new File(
        [JSON.stringify({ format: 'regningen-full-backup', version: 1 })],
        'backup.json',
      ),
    )
    await settings.expectMessage('Die Datei ist keine Sicherung dieser Art.')
    settings.expectNoImportReview()
    expect(await openTestInvoiceArchive().list('active')).toEqual([])
  })
})
