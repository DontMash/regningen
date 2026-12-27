// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createBackups } from './backup-domain'
import { jsonBackupFormat } from './backup-format'
import type {
  BackupPreferences,
  BackupPreferenceStore,
  Backups,
} from './backup-contract'
import { BackupPreferenceFailure } from './backup-contract'
import { database } from './database/client'
import {
  createBackupStore,
  createBusinessProfileStore,
  createInvoiceStore,
} from './database-stores'
import {
  archivedInvoiceDocument,
  sequentialArchiveClock,
} from '../../../tests/support/vitest/invoice-archive'
import {
  failDatabase,
  resetTestDatabase,
  setDatabaseClock,
} from '../../../tests/support/vitest/database'
import { createInvoiceScenario } from '../../../tests/scenarios/invoice'
import { createBusinessProfileScenario } from '../../../tests/scenarios/business-profile'

const EXPORTED_AT = '2026-12-17T09:30:00.000Z'

const defaultPreferences: BackupPreferences = {
  invoiceLanguage: 'auto',
  interfaceLanguage: 'de',
  theme: 'auto',
  pdfNotifications: false,
  acknowledgedReleaseNotes: [],
}

/**
 * This browser's data: the test's database and preferences in memory. A new
 * browser starts with an empty database, so a file moves from one to the
 * next by exporting it before `createBrowser` is called again.
 */
function createBrowser({
  preferences = defaultPreferences,
}: { preferences?: BackupPreferences } = {}) {
  resetTestDatabase()
  setDatabaseClock(sequentialArchiveClock())
  const archive = createInvoiceStore(database)
  const profiles = createBusinessProfileStore(database)
  let storedPreferences = preferences
  const preferenceStore: BackupPreferenceStore = {
    load: async () => storedPreferences,
    save: async (next) => {
      storedPreferences = next
    },
  }
  const backups: Backups = createBackups({
    store: createBackupStore(database),
    preferences: preferenceStore,
    format: jsonBackupFormat,
    now: () => EXPORTED_AT,
  })
  return {
    backups,
    archive,
    profiles,
    preferences: () => storedPreferences,
    preferenceStore,
    /** Saves a Business Profile and archives one Invoice per number with it. */
    async issue(
      numbers: string[],
      profile = createBusinessProfileScenario(),
    ): Promise<string> {
      const version = await profiles.save(profile)
      for (const number of numbers) {
        await archive.recordCreation(
          await archivedInvoiceDocument(
            createInvoiceScenario({ number }).input,
            { profile },
          ),
          version.id,
        )
      }
      return version.id
    },
  }
}

type Browser = ReturnType<typeof createBrowser>

async function plan(browser: Browser, kind: 'archive' | 'full', text: string) {
  const planning = await browser.backups.planImport(kind, text)
  if (planning.status !== 'planned')
    throw new Error(`expected a plan, got ${planning.reason}`)
  return planning.plan
}

async function exportedArchive(browser: Browser) {
  const text = await browser.backups.exportArchive()
  if (text === null) throw new Error('expected an Invoice Archive Backup')
  return text
}

type ArchiveFile = {
  version: number
  invoices: {
    number: string
    versions: {
      profileVersionId: string
      invoice: { subject: string }
      totals: { gross: number; net: number; tax: number }
    }[]
  }[]
  profileVersions: unknown[]
}

beforeEach(() => {
  resetTestDatabase()
})

describe('Invoice Archive Backup', () => {
  it('moves every Invoice with its versions, Issued state and Trash state into an empty browser', async () => {
    const source = createBrowser()
    const profileVersionId = await source.issue(['2026-001', '2026-002'])
    await source.archive.recordCreation(
      await archivedInvoiceDocument(
        createInvoiceScenario({ number: '2026-001', subject: 'Korrigiert' })
          .input,
      ),
      profileVersionId,
    )
    const issuedAt = (await source.archive.markIssued('2026-001', 1))
      ?.versions[0].issuedAt
    await source.archive.softDelete('2026-002')
    const file = await exportedArchive(source)

    const target = createBrowser()
    const importPlan = await plan(target, 'archive', file)
    expect(importPlan.summary).toMatchObject({
      addedInvoices: 2,
      addedTrashedInvoices: 1,
      addedProfileVersions: 1,
      skippedNumbers: [],
      unchanged: false,
    })
    expect(await target.backups.applyImport(importPlan)).toMatchObject({
      status: 'imported',
      addedInvoices: 2,
      addedProfileVersions: 1,
      skippedNumbers: [],
    })

    const corrected = await target.archive.get('2026-001')
    expect(corrected?.versions.map((version) => version.version)).toEqual([
      1, 2,
    ])
    expect(issuedAt).toEqual(expect.any(String))
    expect(corrected?.versions[0].issuedAt).toBe(issuedAt)
    expect(corrected?.versions[1].invoice.subject).toBe('Korrigiert')
    expect(
      (await target.archive.list('trash')).map((entry) => entry.record.number),
    ).toEqual(['2026-002'])
    expect(await target.profiles.loadVersion(profileVersionId)).toEqual(
      createBusinessProfileScenario(),
    )
  })

  it('skips Invoices whose number exists here, active or trashed, and leaves them unchanged', async () => {
    const source = createBrowser()
    await source.issue(['2026-001', '2026-002', '2026-003'])
    const sourceThird = await source.archive.get('2026-003')
    const file = await exportedArchive(source)
    const target = createBrowser()
    await target.issue(
      ['2026-001', '2026-002'],
      createBusinessProfileScenario({ businessName: 'Andere Firma' }),
    )
    await target.archive.softDelete('2026-002')
    const before = await target.archive.get('2026-001')

    const importPlan = await plan(target, 'archive', file)
    expect(importPlan.summary).toMatchObject({
      addedInvoices: 1,
      skippedNumbers: ['2026-001', '2026-002'],
    })
    expect(await target.backups.applyImport(importPlan)).toMatchObject({
      status: 'imported',
      addedInvoices: 1,
      skippedNumbers: ['2026-001', '2026-002'],
    })
    expect(await target.archive.get('2026-001')).toEqual(before)
    expect((await target.archive.get('2026-002'))?.deletedAt).toBeDefined()
    expect(await target.archive.get('2026-003')).toEqual(sourceThird)
  })

  it('skips a number archived here between planning and confirming', async () => {
    const source = createBrowser()
    await source.issue(['2026-001', '2026-002'])
    const file = await exportedArchive(source)
    const target = createBrowser()
    const importPlan = await plan(target, 'archive', file)
    await target.issue(
      ['2026-002'],
      createBusinessProfileScenario({ businessName: 'Inzwischen hier' }),
    )
    const local = await target.archive.get('2026-002')

    expect(await target.backups.applyImport(importPlan)).toMatchObject({
      status: 'imported',
      addedInvoices: 1,
      skippedNumbers: ['2026-002'],
    })
    expect(await target.archive.get('2026-002')).toEqual(local)
  })

  it('reports a file that would change nothing', async () => {
    const browser = createBrowser()
    await browser.issue(['2026-001'])
    const importPlan = await plan(
      browser,
      'archive',
      await exportedArchive(browser),
    )
    expect(importPlan.summary).toMatchObject({
      addedInvoices: 0,
      addedProfileVersions: 0,
      skippedNumbers: ['2026-001'],
      unchanged: true,
    })
  })

  it('has nothing to export while the archive, including the Trash, is empty', async () => {
    const browser = createBrowser()
    await browser.profiles.save(createBusinessProfileScenario())
    expect(await browser.backups.exportArchive()).toBeNull()
    await browser.issue(['2026-001'])
    await browser.archive.softDelete('2026-001')
    expect(await browser.backups.exportArchive()).not.toBeNull()
  })

  it('includes only the Business Profile Versions its Invoices refer to', async () => {
    const browser = createBrowser()
    await browser.profiles.save(
      createBusinessProfileScenario({ businessName: 'Alter Name' }),
    )
    const referenced = await browser.issue(['2026-001'])
    await browser.profiles.save(
      createBusinessProfileScenario({ businessName: 'Neuer Name' }),
    )
    const file = JSON.parse(await exportedArchive(browser)) as {
      profileVersions: { id: string }[]
    }
    expect(file.profileVersions.map((version) => version.id)).toEqual([
      referenced,
    ])
  })

  it('leaves the current Business Profile unchanged', async () => {
    const source = createBrowser()
    await source.issue(['2026-001'])
    const file = await exportedArchive(source)
    const target = createBrowser()
    await target.profiles.save(
      createBusinessProfileScenario({ businessName: 'Hier aktuell' }),
    )
    await target.backups.applyImport(await plan(target, 'archive', file))
    expect((await target.profiles.loadCurrent())?.profile.businessName).toBe(
      'Hier aktuell',
    )
  })
})

describe('rejected Backup files', () => {
  async function archiveFile(): Promise<ArchiveFile> {
    const source = createBrowser()
    await source.issue(['2026-001', '2026-002'])
    const file = JSON.parse(await exportedArchive(source)) as ArchiveFile
    resetTestDatabase()
    return file
  }

  async function rejection(kind: 'archive' | 'full', text: string) {
    const planning = await createBrowser().backups.planImport(kind, text)
    return planning.status === 'rejected' ? planning.reason : 'planned'
  }

  it('rejects text that is not JSON', async () => {
    expect(await rejection('archive', '{not json')).toBe('invalid-json')
  })

  it('rejects another kind of Backup', async () => {
    const file = await archiveFile()
    const full = await createBrowser().backups.exportFull()
    expect(await rejection('archive', full)).toBe('wrong-format')
    expect(await rejection('full', JSON.stringify(file))).toBe('wrong-format')
  })

  it('rejects a file from a newer format version', async () => {
    const file = await archiveFile()
    file.version = 2
    expect(await rejection('archive', JSON.stringify(file))).toBe(
      'newer-version',
    )
  })

  it('rejects a record that does not decode', async () => {
    const file = await archiveFile()
    ;(file.invoices[0] as unknown as Record<string, unknown>).versions = 'v1'
    expect(await rejection('archive', JSON.stringify(file))).toBe(
      'invalid-content',
    )
  })

  it('rejects a file from 1.x, whose versions hold the editor lines', async () => {
    const file = await archiveFile()
    const version = file.invoices[0].versions[0] as unknown as {
      invoice: Record<string, unknown>
    }
    const { positions, ...fields } = version.invoice
    version.invoice = {
      draft: { ...fields, items: [{ description: 'Catering', amount: '107' }] },
      positions,
    }
    expect(await rejection('archive', JSON.stringify(file))).toBe(
      'invalid-content',
    )
  })

  it('rejects a file holding one invoice number twice', async () => {
    const file = await archiveFile()
    file.invoices[1].number = file.invoices[0].number
    expect(await rejection('archive', JSON.stringify(file))).toBe(
      'duplicate-number',
    )
  })

  it('rejects edited Invoice content', async () => {
    const file = await archiveFile()
    file.invoices[0].versions[0].invoice.subject = 'Nachträglich'
    expect(await rejection('archive', JSON.stringify(file))).toBe(
      'content-hash-mismatch',
    )
  })

  it('rejects an Invoice Version whose Business Profile Version is missing', async () => {
    const file = await archiveFile()
    file.profileVersions = []
    expect(await rejection('archive', JSON.stringify(file))).toBe(
      'missing-profile-version',
    )
  })

  it('accepts a missing Business Profile Version this browser already has', async () => {
    const browser = createBrowser()
    await browser.issue(['2026-001'])
    const file = JSON.parse(await exportedArchive(browser)) as ArchiveFile
    await browser.archive.deletePermanently('2026-001')
    file.profileVersions = []
    expect(
      (await browser.backups.planImport('archive', JSON.stringify(file)))
        .status,
    ).toBe('planned')
  })

  it('writes nothing for a rejected file', async () => {
    const file = await archiveFile()
    file.invoices[1].versions[0].invoice.subject = 'Nachträglich'
    const target = createBrowser()
    expect(
      (await target.backups.planImport('archive', JSON.stringify(file))).status,
    ).toBe('rejected')
    expect(await target.archive.list('active')).toEqual([])
    expect(
      JSON.parse(await target.backups.exportFull()).profileVersions,
    ).toEqual([])
  })
})

describe('Full Backup', () => {
  const sourcePreferences: BackupPreferences = {
    invoiceLanguage: 'en',
    interfaceLanguage: 'en',
    theme: 'dark',
    pdfNotifications: true,
    acknowledgedReleaseNotes: ['1.1.0', '1.2.0'],
  }

  it('exports even without a Business Profile or Invoices', async () => {
    const file = await createBrowser().backups.exportFull()
    const target = createBrowser()
    const importPlan = await plan(target, 'full', file)
    expect(importPlan.summary).toMatchObject({
      addedInvoices: 0,
      addedProfileVersions: 0,
      adoptsCurrentProfile: false,
      unchanged: true,
    })
  })

  it('moves the Business Profile, all its versions, the archive and the preferences into an empty browser', async () => {
    const source = createBrowser({ preferences: sourcePreferences })
    await source.profiles.save(
      createBusinessProfileScenario({ businessName: 'Unbenutzte Fassung' }),
    )
    await source.issue(['2026-001'])
    const current = await source.profiles.loadCurrent()
    const record = await source.archive.get('2026-001')
    const file = await source.backups.exportFull()
    const target = createBrowser({
      preferences: {
        ...defaultPreferences,
        acknowledgedReleaseNotes: ['1.0.0'],
      },
    })

    const importPlan = await plan(target, 'full', file)
    expect(importPlan.summary).toMatchObject({
      addedInvoices: 1,
      addedProfileVersions: 2,
      adoptsCurrentProfile: true,
      keepsLocalProfile: false,
      changedPreferences: [
        'invoiceLanguage',
        'interfaceLanguage',
        'theme',
        'acknowledgedReleaseNotes',
      ],
      unchanged: false,
    })
    expect(await target.backups.applyImport(importPlan)).toMatchObject({
      status: 'imported',
      addedInvoices: 1,
      addedProfileVersions: 2,
      interfaceLanguage: 'en',
    })
    expect(await target.profiles.loadCurrent()).toEqual(current)
    expect(
      JSON.parse(await target.backups.exportFull()).profileVersions,
    ).toHaveLength(2)
    expect(await target.archive.get('2026-001')).toEqual(record)
    expect(target.preferences()).toEqual({
      invoiceLanguage: 'en',
      interfaceLanguage: 'en',
      theme: 'dark',
      pdfNotifications: false,
      acknowledgedReleaseNotes: ['1.0.0', '1.1.0', '1.2.0'],
    })
  })

  it('keeps a local current Business Profile', async () => {
    const source = createBrowser()
    await source.profiles.save(
      createBusinessProfileScenario({ businessName: 'Aus der Sicherung' }),
    )
    const file = await source.backups.exportFull()
    const target = createBrowser()
    await target.profiles.save(
      createBusinessProfileScenario({ businessName: 'Hier aktuell' }),
    )
    const importPlan = await plan(target, 'full', file)
    expect(importPlan.summary).toMatchObject({
      adoptsCurrentProfile: false,
      keepsLocalProfile: true,
      addedProfileVersions: 1,
    })
    await target.backups.applyImport(importPlan)
    expect((await target.profiles.loadCurrent())?.profile.businessName).toBe(
      'Hier aktuell',
    )
    expect(
      JSON.parse(await target.backups.exportFull()).profileVersions,
    ).toHaveLength(2)
  })

  it('names combined release-note acknowledgments as a change', async () => {
    const file = await createBrowser({
      preferences: {
        ...defaultPreferences,
        acknowledgedReleaseNotes: ['1.2.0'],
      },
    }).backups.exportFull()
    const importPlan = await plan(createBrowser(), 'full', file)
    expect(importPlan.summary).toMatchObject({
      changedPreferences: ['acknowledgedReleaseNotes'],
      unchanged: false,
    })
  })

  it('reports no interface language switch when the language stays the same', async () => {
    const file = await createBrowser({
      preferences: { ...defaultPreferences, theme: 'light' },
    }).backups.exportFull()
    const target = createBrowser()
    const importPlan = await plan(target, 'full', file)
    expect(importPlan.summary.changedPreferences).toEqual(['theme'])
    expect(await target.backups.applyImport(importPlan)).toEqual({
      status: 'imported',
      addedInvoices: 0,
      addedProfileVersions: 0,
      skippedNumbers: [],
    })
    expect(target.preferences().theme).toBe('light')
  })
})

describe('failures during import', () => {
  it('leaves nothing behind when the database refuses one Invoice of the file', async () => {
    const source = createBrowser()
    await source.issue(['2026-001', '2026-002'])
    const file = JSON.parse(await exportedArchive(source)) as ArchiveFile
    // Totals are not part of the content hash, so only the database notices.
    file.invoices[1].versions[0].totals = { gross: 15700, net: 15000, tax: 1 }
    const target = createBrowser()
    const importPlan = await plan(target, 'archive', JSON.stringify(file))

    expect(await target.backups.applyImport(importPlan)).toMatchObject({
      status: 'storage-failed',
      completed: [],
      failedStep: 'profile-versions',
    })
    expect(await target.archive.get('2026-001')).toBeNull()
    expect(
      JSON.parse(await target.backups.exportFull()).profileVersions,
    ).toEqual([])
  })

  it('reports a database that refuses the import as nothing imported', async () => {
    const source = createBrowser()
    await source.issue(['2026-001'])
    const file = await exportedArchive(source)
    const target = createBrowser()
    const importPlan = await plan(target, 'archive', file)
    const restore = failDatabase(['applyImport'])

    expect(await target.backups.applyImport(importPlan)).toMatchObject({
      status: 'storage-failed',
      completed: [],
      failedStep: 'profile-versions',
    })
    restore()
    expect(await target.archive.list('active')).toEqual([])
  })

  it('reports failed preferences on their own after the data is imported', async () => {
    const source = createBrowser({
      preferences: { ...defaultPreferences, theme: 'dark' },
    })
    await source.issue(['2026-001'])
    const file = await source.backups.exportFull()
    const target = createBrowser()
    const importPlan = await plan(target, 'full', file)
    target.preferenceStore.save = () =>
      Promise.reject(new BackupPreferenceFailure('denied'))

    expect(await target.backups.applyImport(importPlan)).toMatchObject({
      status: 'storage-failed',
      completed: ['profile-versions', 'archive'],
      failedStep: 'preferences',
    })
    expect(await target.archive.get('2026-001')).not.toBeNull()
  })

  it('lets programming defects propagate', async () => {
    const file = await createBrowser({
      preferences: { ...defaultPreferences, theme: 'dark' },
    }).backups.exportFull()
    const target = createBrowser()
    const importPlan = await plan(target, 'full', file)
    target.preferenceStore.save = () => Promise.reject(new TypeError('defect'))
    await expect(target.backups.applyImport(importPlan)).rejects.toThrow(
      TypeError,
    )
  })
})
