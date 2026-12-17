import { describe, expect, it } from 'vitest'
import { createBackups } from './backup-domain'
import { jsonBackupFormat } from './backup-format'
import type {
  BackupPreferences,
  BackupPreferenceStore,
  Backups,
} from './backup-contract'
import { BackupPreferenceFailure } from './backup-contract'
import { createInvoiceArchive } from './invoice-archive-domain'
import { sha256ContentHash } from './invoice-archive-hash'
import type {
  InvoiceArchiveStorage,
  InvoiceRecord,
} from './invoice-archive-contract'
import { InvoiceArchiveFailure } from './invoice-archive-contract'
import { createBusinessProfileRepository } from './business-profile-repository'
import { ProfileFailure } from './profile-contract'
import {
  archivedInvoiceDocument,
  sequentialArchiveClock,
} from '../../../tests/support/vitest/invoice-archive'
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

function memoryStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  }
}

/** One browser's data: archive, Business Profile history and preferences, all in memory. */
function createBrowser({
  preferences = defaultPreferences,
}: { preferences?: BackupPreferences } = {}) {
  let records: InvoiceRecord[] | null = null
  const archiveStorage = {
    load: async () => records,
    save: async (next: InvoiceRecord[]) => {
      records = next
    },
  } satisfies InvoiceArchiveStorage
  const profileRepository = createBusinessProfileRepository(memoryStorage())
  let storedPreferences = preferences
  const preferenceStore: BackupPreferenceStore = {
    load: async () => storedPreferences,
    save: async (next) => {
      storedPreferences = next
    },
  }
  const faults = {
    archive: archiveStorage,
    profiles: {
      load: () => profileRepository.loadHistory(),
      add: (versions, adoptCurrentId) =>
        profileRepository.addVersions(versions, adoptCurrentId),
    } satisfies Parameters<typeof createBackups>[0]['profiles'],
    preferences: preferenceStore,
  }
  const archive = createInvoiceArchive(
    archiveStorage,
    sha256ContentHash,
    sequentialArchiveClock(),
  )
  const backups: Backups = createBackups({
    ...faults,
    format: jsonBackupFormat,
    hash: sha256ContentHash,
    now: () => EXPORTED_AT,
  })
  return {
    backups,
    archive,
    profiles: profileRepository,
    preferences: () => storedPreferences,
    collaborators: faults,
    /** Saves a Business Profile and archives one Invoice per number with it. */
    async issue(
      numbers: string[],
      profile = createBusinessProfileScenario(),
    ): Promise<string> {
      const version = await profileRepository.saveProfile(profile)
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

async function plan(
  browser: ReturnType<typeof createBrowser>,
  kind: 'archive' | 'full',
  text: string,
) {
  const planning = await browser.backups.planImport(kind, text)
  if (planning.status !== 'planned')
    throw new Error(`expected a plan, got ${planning.reason}`)
  return planning.plan
}

async function exportedArchive(browser: ReturnType<typeof createBrowser>) {
  const text = await browser.backups.exportArchive()
  if (text === null) throw new Error('expected an Invoice Archive Backup')
  return text
}

describe('Invoice Archive Backup', () => {
  it('moves every Invoice with its versions, Issued state and Trash state into an empty browser', async () => {
    const source = createBrowser()
    await source.issue(['2026-001', '2026-002'])
    await source.archive.recordCreation(
      await archivedInvoiceDocument(
        createInvoiceScenario({ number: '2026-001', subject: 'Korrigiert' })
          .input,
      ),
      (await source.profiles.loadProfile())!.id,
    )
    await source.archive.markIssued('2026-001', 1)
    await source.archive.softDelete('2026-002')

    const target = createBrowser()
    const importPlan = await plan(
      target,
      'archive',
      await exportedArchive(source),
    )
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
      skippedNumbers: [],
    })

    const corrected = await target.archive.get('2026-001')
    expect(corrected?.versions.map((version) => version.version)).toEqual([
      1, 2,
    ])
    expect(corrected?.versions[0].issuedAt).toBe(
      (await source.archive.get('2026-001'))?.versions[0].issuedAt,
    )
    expect(corrected?.versions[1].invoice.draft.subject).toBe('Korrigiert')
    expect(
      (await target.archive.list('trash')).map((entry) => entry.record.number),
    ).toEqual(['2026-002'])
    expect(
      await target.profiles.loadProfileVersion(
        corrected!.versions[0].profileVersionId,
      ),
    ).toEqual(createBusinessProfileScenario())
  })

  it('skips Invoices whose number exists here, active or trashed, and leaves them unchanged', async () => {
    const source = createBrowser()
    await source.issue(['2026-001', '2026-002', '2026-003'])
    const target = createBrowser()
    await target.issue(
      ['2026-001', '2026-002'],
      createBusinessProfileScenario({
        businessName: 'Andere Firma',
      }),
    )
    await target.archive.softDelete('2026-002')
    const before = await target.archive.get('2026-001')

    const importPlan = await plan(
      target,
      'archive',
      await exportedArchive(source),
    )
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
    expect(await target.archive.get('2026-003')).toEqual(
      await source.archive.get('2026-003'),
    )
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
    await browser.profiles.saveProfile(createBusinessProfileScenario())
    expect(await browser.backups.exportArchive()).toBeNull()
    await browser.issue(['2026-001'])
    await browser.archive.softDelete('2026-001')
    expect(await browser.backups.exportArchive()).not.toBeNull()
  })

  it('includes only the Business Profile Versions its Invoices refer to', async () => {
    const browser = createBrowser()
    await browser.profiles.saveProfile(
      createBusinessProfileScenario({ businessName: 'Alter Name' }),
    )
    const referenced = await browser.issue(['2026-001'])
    await browser.profiles.saveProfile(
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
    const target = createBrowser()
    await target.profiles.saveProfile(
      createBusinessProfileScenario({ businessName: 'Hier aktuell' }),
    )
    await target.backups.applyImport(
      await plan(target, 'archive', await exportedArchive(source)),
    )
    expect((await target.profiles.loadProfile())?.profile.businessName).toBe(
      'Hier aktuell',
    )
  })
})

describe('rejected Backup files', () => {
  async function archiveFile() {
    const source = createBrowser()
    await source.issue(['2026-001', '2026-002'])
    return JSON.parse(await exportedArchive(source)) as {
      version: number
      invoices: {
        number: string
        versions: {
          profileVersionId: string
          invoice: { draft: { subject: string } }
        }[]
      }[]
      profileVersions: unknown[]
    }
  }

  async function rejection(kind: 'archive' | 'full', text: string) {
    const planning = await createBrowser().backups.planImport(kind, text)
    return planning.status === 'rejected' ? planning.reason : 'planned'
  }

  it('rejects text that is not JSON', async () => {
    expect(await rejection('archive', '{not json')).toBe('invalid-json')
  })

  it('rejects another kind of Backup', async () => {
    const browser = createBrowser()
    expect(await rejection('archive', await browser.backups.exportFull())).toBe(
      'wrong-format',
    )
    expect(await rejection('full', JSON.stringify(await archiveFile()))).toBe(
      'wrong-format',
    )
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

  it('rejects a file holding one invoice number twice', async () => {
    const file = await archiveFile()
    file.invoices[1].number = file.invoices[0].number
    expect(await rejection('archive', JSON.stringify(file))).toBe(
      'duplicate-number',
    )
  })

  it('rejects edited Invoice content', async () => {
    const file = await archiveFile()
    file.invoices[0].versions[0].invoice.draft.subject = 'Nachträglich'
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
    const source = createBrowser()
    await source.issue(['2026-001'])
    const file = JSON.parse(await exportedArchive(source)) as {
      profileVersions: unknown[]
    }
    const history = await source.profiles.loadHistory()
    const target = createBrowser()
    await target.profiles.addVersions(history.profileVersions)
    file.profileVersions = []
    expect(
      (await target.backups.planImport('archive', JSON.stringify(file))).status,
    ).toBe('planned')
  })

  it('writes nothing for a rejected file', async () => {
    const file = await archiveFile()
    file.invoices[1].versions[0].invoice.draft.subject = 'Nachträglich'
    const target = createBrowser()
    expect(
      (await target.backups.planImport('archive', JSON.stringify(file))).status,
    ).toBe('rejected')
    expect(await target.archive.list('active')).toEqual([])
    expect((await target.profiles.loadHistory()).profileVersions).toEqual([])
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
    const browser = createBrowser()
    const target = createBrowser()
    const importPlan = await plan(
      target,
      'full',
      await browser.backups.exportFull(),
    )
    expect(importPlan.summary).toMatchObject({
      addedInvoices: 0,
      addedProfileVersions: 0,
      adoptsCurrentProfile: false,
      unchanged: true,
    })
  })

  it('moves the Business Profile, all its versions, the archive and the preferences into an empty browser', async () => {
    const source = createBrowser({ preferences: sourcePreferences })
    await source.profiles.saveProfile(
      createBusinessProfileScenario({ businessName: 'Unbenutzte Fassung' }),
    )
    await source.issue(['2026-001'])
    const target = createBrowser({
      preferences: {
        ...defaultPreferences,
        acknowledgedReleaseNotes: ['1.0.0'],
      },
    })

    const importPlan = await plan(
      target,
      'full',
      await source.backups.exportFull(),
    )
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
      interfaceLanguage: 'en',
    })
    expect(await target.profiles.loadProfile()).toEqual(
      await source.profiles.loadProfile(),
    )
    expect((await target.profiles.loadHistory()).profileVersions).toHaveLength(
      2,
    )
    expect(await target.archive.get('2026-001')).toEqual(
      await source.archive.get('2026-001'),
    )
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
    await source.profiles.saveProfile(
      createBusinessProfileScenario({ businessName: 'Aus der Sicherung' }),
    )
    const target = createBrowser()
    await target.profiles.saveProfile(
      createBusinessProfileScenario({ businessName: 'Hier aktuell' }),
    )
    const importPlan = await plan(
      target,
      'full',
      await source.backups.exportFull(),
    )
    expect(importPlan.summary).toMatchObject({
      adoptsCurrentProfile: false,
      keepsLocalProfile: true,
      addedProfileVersions: 1,
    })
    await target.backups.applyImport(importPlan)
    expect((await target.profiles.loadProfile())?.profile.businessName).toBe(
      'Hier aktuell',
    )
    expect((await target.profiles.loadHistory()).profileVersions).toHaveLength(
      2,
    )
  })

  it('names combined release-note acknowledgments as a change', async () => {
    const source = createBrowser({
      preferences: {
        ...defaultPreferences,
        acknowledgedReleaseNotes: ['1.2.0'],
      },
    })
    const target = createBrowser()
    const importPlan = await plan(
      target,
      'full',
      await source.backups.exportFull(),
    )
    expect(importPlan.summary).toMatchObject({
      changedPreferences: ['acknowledgedReleaseNotes'],
      unchanged: false,
    })
  })

  it('reports no interface language switch when the language stays the same', async () => {
    const source = createBrowser({
      preferences: { ...defaultPreferences, theme: 'light' },
    })
    const target = createBrowser()
    const importPlan = await plan(
      target,
      'full',
      await source.backups.exportFull(),
    )
    expect(importPlan.summary.changedPreferences).toEqual(['theme'])
    const outcome = await target.backups.applyImport(importPlan)
    expect(outcome).toEqual({
      status: 'imported',
      addedInvoices: 0,
      addedProfileVersions: 0,
      skippedNumbers: [],
    })
    expect(target.preferences().theme).toBe('light')
  })
})

describe('storage failures during import', () => {
  it('stops at the Business Profile Versions before anything is written', async () => {
    const source = createBrowser()
    await source.issue(['2026-001'])
    const target = createBrowser()
    const importPlan = await plan(
      target,
      'archive',
      await exportedArchive(source),
    )
    target.collaborators.profiles.add = () =>
      Promise.reject(new ProfileFailure('storage', 'Quota exceeded'))

    expect(await target.backups.applyImport(importPlan)).toMatchObject({
      status: 'storage-failed',
      completed: [],
      failedStep: 'profile-versions',
    })
    expect(await target.archive.list('active')).toEqual([])
  })

  it('stops at the archive and names the Business Profile Versions already added', async () => {
    const source = createBrowser()
    await source.issue(['2026-001'])
    const target = createBrowser()
    const importPlan = await plan(
      target,
      'archive',
      await exportedArchive(source),
    )
    target.collaborators.archive.save = () =>
      Promise.reject(new InvoiceArchiveFailure('storage', 'Quota exceeded'))

    const outcome = await target.backups.applyImport(importPlan)
    expect(outcome).toMatchObject({
      status: 'storage-failed',
      completed: ['profile-versions'],
      failedStep: 'archive',
    })
    expect((await target.profiles.loadHistory()).profileVersions).toHaveLength(
      1,
    )
  })

  it('stops at the preferences after the archive is written', async () => {
    const source = createBrowser({
      preferences: { ...defaultPreferences, theme: 'dark' },
    })
    await source.issue(['2026-001'])
    const target = createBrowser()
    const importPlan = await plan(
      target,
      'full',
      await source.backups.exportFull(),
    )
    target.collaborators.preferences.save = () =>
      Promise.reject(new BackupPreferenceFailure('denied'))

    expect(await target.backups.applyImport(importPlan)).toMatchObject({
      status: 'storage-failed',
      completed: ['profile-versions', 'archive'],
      failedStep: 'preferences',
    })
    expect(await target.archive.get('2026-001')).not.toBeNull()
  })

  it('lets programming defects propagate', async () => {
    const source = createBrowser()
    await source.issue(['2026-001'])
    const target = createBrowser()
    const importPlan = await plan(
      target,
      'archive',
      await exportedArchive(source),
    )
    target.collaborators.archive.save = () =>
      Promise.reject(new TypeError('defect'))
    await expect(target.backups.applyImport(importPlan)).rejects.toThrow(
      TypeError,
    )
  })
})
