import { afterEach, describe, expect, it } from 'vitest'
import { getLocale, overwriteGetLocale } from '@/paraglide/runtime'
import {
  createBrowserInvoiceArchiveRepository,
  createInvoiceArchiveRepository,
  createRepositoryArchiveStorage,
  INVOICE_ARCHIVE_STORAGE_KEY,
} from './invoice-archive-repository'
import { InvoiceArchiveFailure } from './invoice-archive-contract'
import type { InvoiceRecord } from './invoice-archive-contract'

const originalGetLocale = getLocale
afterEach(() => overwriteGetLocale(originalGetLocale))

function createStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
    dump: () => values,
  }
}

function createRecord(number = '2026-001'): InvoiceRecord {
  return {
    number,
    versions: [
      {
        version: 1,
        createdAt: '2026-06-15T10:00:00.000Z',
        contentHash: 'abc123',
        language: 'de',
        profileVersionId: 'profile-v1',
        invoice: {
          draft: {
            number,
            date: '2026-06-15',
            subject: 'Speisen',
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
      },
    ],
  }
}

describe('local invoice archive repository', () => {
  it('round-trips records through the schemaVersion envelope with a reset stamp', async () => {
    const storage = createStorage()
    const repository = createInvoiceArchiveRepository(storage)
    expect(await repository.loadArchive()).toBeNull()
    await repository.saveArchive([createRecord()])
    const stored = JSON.parse(storage.dump().get(INVOICE_ARCHIVE_STORAGE_KEY)!)
    expect(stored.schemaVersion).toBe(1)
    expect(stored.resetGeneration).toBe('initial')
    expect(await repository.loadArchive()).toEqual([createRecord()])
  })

  it('keeps the issued marker of a version', async () => {
    const repository = createInvoiceArchiveRepository(createStorage())
    const record = createRecord()
    const issued: InvoiceRecord = {
      ...record,
      versions: record.versions.map((version) => ({
        ...version,
        issuedAt: '2026-06-16T09:00:00.000Z',
      })),
    }
    await repository.saveArchive([issued])
    expect(await repository.loadArchive()).toEqual([issued])
  })

  it('classifies browser storage denial but preserves programming defects', async () => {
    const cause = new DOMException('denied', 'SecurityError')
    const repository = createInvoiceArchiveRepository({
      ...createStorage(),
      getItem: () => {
        throw cause
      },
    })
    await expect(repository.loadArchive()).rejects.toMatchObject({
      reason: 'storage',
      cause,
    })
    const defect = new TypeError('broken adapter')
    const broken = createInvoiceArchiveRepository({
      ...createStorage(),
      setItem: () => {
        throw defect
      },
    })
    await expect(broken.saveArchive([])).rejects.toBe(defect)
  })

  it('reports write failures and rejects structurally invalid records before writing', async () => {
    const storage = createStorage()
    const repository = createInvoiceArchiveRepository(storage)
    await expect(
      repository.saveArchive([{ number: 'x' } as never]),
    ).rejects.toThrow()
    expect(storage.dump().has(INVOICE_ARCHIVE_STORAGE_KEY)).toBe(false)
    const failing = createInvoiceArchiveRepository({
      getItem: () => null,
      setItem: () => {
        throw new Error('quota exceeded')
      },
      removeItem: () => {},
    })
    await expect(failing.saveArchive([])).rejects.toThrow('quota exceeded')
  })

  it('explains malformed stored archives in the active language', async () => {
    const storage = createStorage()
    const repository = createInvoiceArchiveRepository(storage)
    storage.setItem(INVOICE_ARCHIVE_STORAGE_KEY, 'not-json')
    await expect(repository.loadArchive()).rejects.toMatchObject({
      reason: 'representation',
    })
    await expect(repository.loadArchive()).rejects.toThrow(
      'ungültig oder nicht kompatibel',
    )
    overwriteGetLocale(() => 'en')
    await expect(repository.loadArchive()).rejects.toThrow(
      'invalid or incompatible',
    )
    storage.setItem(
      INVOICE_ARCHIVE_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 2, records: [] }),
    )
    await expect(repository.loadArchive()).rejects.toThrow(
      'invalid or incompatible',
    )
  })

  it('hides records from before an application reset and fences stale writes', async () => {
    let generation = 'before-reset'
    const storage = createStorage()
    const repository = createInvoiceArchiveRepository(storage, () => generation)
    await repository.saveArchive([createRecord()], generation)
    generation = 'after-reset'
    expect(await repository.loadArchive()).toBeNull()
    await expect(
      repository.saveArchive([], 'before-reset'),
    ).rejects.toMatchObject({ reason: 'reset' })
    await expect(
      repository.deleteArchive('before-reset'),
    ).rejects.toMatchObject({ reason: 'reset' })
    await repository.saveArchive([createRecord('2026-002')], generation)
    expect((await repository.loadArchive())?.map((r) => r.number)).toEqual([
      '2026-002',
    ])
  })

  it('detects a reset during save and deletes only the archive key', async () => {
    let generation = 'current'
    const storage = createStorage()
    storage.setItem('theme', 'dark')
    const repository = createInvoiceArchiveRepository(
      {
        getItem: storage.getItem,
        setItem: (key, value) => {
          storage.setItem(key, value)
          generation = 'reset-during-save'
        },
        removeItem: storage.removeItem,
      },
      () => generation,
    )
    await expect(repository.saveArchive([])).rejects.toMatchObject({
      reason: 'reset',
    })
    const plain = createInvoiceArchiveRepository(storage)
    await plain.saveArchive([createRecord()])
    await plain.deleteArchive()
    expect(await plain.loadArchive()).toBeNull()
    expect(storage.getItem('theme')).toBe('dark')
  })

  it('is available only in a browser environment', () => {
    expect(() => createBrowserInvoiceArchiveRepository()).toThrow(
      InvoiceArchiveFailure,
    )
  })

  it('bridges the repository into the domain storage adapter', async () => {
    const repository = createInvoiceArchiveRepository(createStorage())
    const storage = createRepositoryArchiveStorage(repository)
    expect(await storage.load()).toBeNull()
    await storage.save([createRecord()])
    expect((await storage.load())?.[0].number).toBe('2026-001')
  })
})
