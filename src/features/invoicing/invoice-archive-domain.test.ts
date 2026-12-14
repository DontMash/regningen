import { describe, expect, it } from 'vitest'
import {
  archivedPdfFilename,
  computeNextNumber,
  createInvoiceArchive,
} from './invoice-archive-domain'
import { canonicalJson, sha256ContentHash } from './invoice-archive-hash'
import type {
  InvoiceArchiveStorage,
  InvoiceRecord,
} from './invoice-archive-contract'
import type { InvoiceDocument } from './generation-contract'

function createMemoryStorage(initial: InvoiceRecord[] | null = null) {
  let records = initial
  return {
    load: async () => records,
    save: async (next: InvoiceRecord[]) => {
      records = next
    },
    dump: () => records,
  } satisfies InvoiceArchiveStorage & { dump: () => InvoiceRecord[] | null }
}

function createFakeHash() {
  const seen = new Map<string, number>()
  return async (value: unknown) => {
    const key = canonicalJson(value)
    if (!seen.has(key)) seen.set(key, seen.size + 1)
    return `hash-${seen.get(key)}`
  }
}

function createDocument(
  number: string,
  overrides: Partial<InvoiceDocument['invoice']['draft']> = {},
  positions = [{ description: 'Catering', grossAmount: 10700 }],
): InvoiceDocument {
  return {
    profile: {
      businessName: 'Nordlicht Catering',
      serviceDescription: 'Party-Service',
      ownerName: 'Erika Beispiel',
      street: 'Hauptstraße 12',
      postalCode: '20095',
      town: 'Hamburg',
      phone: '040 123456',
      mobile: '',
      iban: 'DE89370400440532013000',
      vatId: 'DE123456789',
      taxNumber: '',
    },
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
        ...overrides,
      },
      positions,
    },
    totals: { gross: 10700, net: 10000, tax: 700 },
    language: 'de',
  }
}

describe('invoice archive domain', () => {
  it('creates a new record with version 1 on first creation', async () => {
    const storage = createMemoryStorage()
    const archive = createInvoiceArchive(
      storage,
      createFakeHash(),
      () => '2026-06-15T10:00:00.000Z',
    )
    const outcome = await archive.recordCreation(
      createDocument('2026-001'),
      'profile-v1',
    )
    expect(outcome.status).toBe('created')
    if (outcome.status !== 'created') throw new Error('expected created')
    expect(outcome.kind).toBe('new')
    expect(outcome.version.version).toBe(1)
    expect(outcome.version.createdAt).toBe('2026-06-15T10:00:00.000Z')
    expect(outcome.version.profileVersionId).toBe('profile-v1')
    expect(outcome.record.versions).toHaveLength(1)
    expect(await archive.get('2026-001')).toEqual(outcome.record)
  })

  it('appends a new version when the same number is created with different content', async () => {
    const storage = createMemoryStorage()
    const archive = createInvoiceArchive(storage, createFakeHash(), () => 't')
    await archive.recordCreation(createDocument('2026-001'), 'profile-v1')
    const outcome = await archive.recordCreation(
      createDocument('2026-001', { subject: 'Geänderter Betreff' }),
      'profile-v1',
    )
    expect(outcome.status).toBe('created')
    if (outcome.status !== 'created') throw new Error('expected created')
    expect(outcome.kind).toBe('version')
    expect(outcome.version.version).toBe(2)
    expect(outcome.record.versions).toHaveLength(2)
    expect(outcome.record.versions[0].invoice.draft.subject).toBe('Speisen')
  })

  it('treats identical content as an unchanged no-op', async () => {
    const storage = createMemoryStorage()
    const archive = createInvoiceArchive(storage, createFakeHash(), () => 't')
    await archive.recordCreation(createDocument('2026-001'), 'profile-v1')
    const outcome = await archive.recordCreation(
      createDocument('2026-001'),
      'profile-v1',
    )
    expect(outcome.status).toBe('unchanged')
    if (outcome.status !== 'unchanged') throw new Error('expected unchanged')
    expect(outcome.version.version).toBe(1)
    expect(storage.dump()?.[0].versions).toHaveLength(1)
  })

  it('distinguishes content by profile version id and language, not by the profile payload', async () => {
    const storage = createMemoryStorage()
    const archive = createInvoiceArchive(storage, createFakeHash(), () => 't')
    await archive.recordCreation(createDocument('2026-001'), 'profile-v1')
    const otherProfileVersion = await archive.recordCreation(
      createDocument('2026-001'),
      'profile-v2',
    )
    expect(otherProfileVersion.status).toBe('created')
    const otherLanguage = await archive.recordCreation(
      { ...createDocument('2026-001'), language: 'en' },
      'profile-v2',
    )
    expect(otherLanguage.status).toBe('created')
    expect(storage.dump()?.[0].versions).toHaveLength(3)
  })

  it('hashes canonical JSON so key order does not change the content hash', async () => {
    const a = await sha256ContentHash({ x: 1, y: { b: 2, a: 1 } })
    const b = await sha256ContentHash({ y: { a: 1, b: 2 }, x: 1 })
    expect(a).toBe(b)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(canonicalJson({ b: [1, { d: 2, c: 3 }] })).toBe(
      '{"b":[1,{"c":3,"d":2}]}',
    )
  })

  it('marks a version issued once and keeps the first issue time', async () => {
    const storage = createMemoryStorage()
    let tick = 0
    const archive = createInvoiceArchive(
      storage,
      createFakeHash(),
      () => `2026-06-15T10:00:0${tick++}.000Z`,
    )
    await archive.recordCreation(createDocument('2026-001'), 'p1')
    await archive.recordCreation(
      createDocument('2026-001', { subject: 'Neu' }),
      'p1',
    )

    const first = await archive.markIssued('2026-001', 1)
    expect(first?.versions.map((version) => version.issuedAt)).toEqual([
      '2026-06-15T10:00:02.000Z',
      undefined,
    ])
    const again = await archive.markIssued('2026-001', 1)
    expect(again?.versions[0].issuedAt).toBe('2026-06-15T10:00:02.000Z')
    expect(storage.dump()?.[0].versions[0].issuedAt).toBe(
      '2026-06-15T10:00:02.000Z',
    )
  })

  it('issues the existing version when identical content is created after saving', async () => {
    const archive = createInvoiceArchive(
      createMemoryStorage(),
      createFakeHash(),
      () => '2026-06-15T10:00:00.000Z',
    )
    await archive.recordCreation(createDocument('2026-001'), 'p1')
    const creation = await archive.recordCreation(
      createDocument('2026-001'),
      'p1',
    )
    expect(creation.status).toBe('unchanged')
    const record = await archive.markIssued(
      '2026-001',
      creation.version.version,
    )
    expect(record?.versions).toHaveLength(1)
    expect(record?.versions[0].issuedAt).toBe('2026-06-15T10:00:00.000Z')
  })

  it('does not count the issued marker as content', async () => {
    const archive = createInvoiceArchive(
      createMemoryStorage(),
      createFakeHash(),
      () => '2026-06-15T10:00:00.000Z',
    )
    await archive.recordCreation(createDocument('2026-001'), 'p1')
    await archive.markIssued('2026-001', 1)
    const creation = await archive.recordCreation(
      createDocument('2026-001'),
      'p1',
    )
    expect(creation.status).toBe('unchanged')
  })

  it('ignores marking an unknown number or version', async () => {
    const storage = createMemoryStorage()
    const archive = createInvoiceArchive(storage, createFakeHash())
    expect(await archive.markIssued('missing', 1)).toBeNull()
    await archive.recordCreation(createDocument('2026-001'), 'p1')
    const before = storage.dump()
    expect(
      (await archive.markIssued('2026-001', 7))?.versions[0].issuedAt,
    ).toBeUndefined()
    expect(storage.dump()).toBe(before)
  })

  it('lists active and trash records sorted by last activity descending', async () => {
    let tick = 0
    const storage = createMemoryStorage()
    const archive = createInvoiceArchive(
      storage,
      createFakeHash(),
      () => `2026-06-1${tick++ % 10}T00:00:00.000Z`,
    )
    await archive.recordCreation(createDocument('A-1'), 'p1')
    await archive.recordCreation(createDocument('A-2'), 'p1')
    await archive.softDelete('A-1')
    expect((await archive.list('active')).map((r) => r.number)).toEqual(['A-2'])
    expect((await archive.list('trash')).map((r) => r.number)).toEqual(['A-1'])
    await archive.recordCreation(createDocument('A-3'), 'p1')
    expect((await archive.list('active')).map((r) => r.number)).toEqual([
      'A-3',
      'A-2',
    ])
  })

  it('restores a soft-deleted record and keeps its versions', async () => {
    const storage = createMemoryStorage()
    const archive = createInvoiceArchive(storage, createFakeHash(), () => 't')
    await archive.recordCreation(createDocument('A-1'), 'p1')
    await archive.recordCreation(createDocument('A-1', { subject: 'v2' }), 'p1')
    const trashed = await archive.softDelete('A-1')
    expect(trashed?.deletedAt).toBe('t')
    expect(await archive.list('active')).toEqual([])
    const restored = await archive.restore('A-1')
    expect(restored?.deletedAt).toBeUndefined()
    expect(restored?.versions).toHaveLength(2)
    expect(await archive.list('active')).toHaveLength(1)
    expect(await archive.list('trash')).toEqual([])
  })

  it('soft-delete and restore of unknown numbers are no-ops', async () => {
    const archive = createInvoiceArchive(
      createMemoryStorage(),
      createFakeHash(),
    )
    expect(await archive.softDelete('missing')).toBeNull()
    expect(await archive.restore('missing')).toBeNull()
  })

  it('deletes permanently only existing records', async () => {
    const storage = createMemoryStorage()
    const archive = createInvoiceArchive(storage, createFakeHash(), () => 't')
    await archive.recordCreation(createDocument('A-1'), 'p1')
    await archive.softDelete('A-1')
    expect(await archive.deletePermanently('missing')).toBe(false)
    expect(await archive.deletePermanently('A-1')).toBe(true)
    expect(storage.dump()).toEqual([])
    expect(await archive.get('A-1')).toBeNull()
  })

  describe('nextNumber', () => {
    const record = (number: string): InvoiceRecord => ({
      number,
      versions: [
        {
          version: 1,
          createdAt: '2026-01-01T00:00:00.000Z',
          contentHash: 'h',
          language: 'de',
          profileVersionId: 'p',
          invoice: { draft: {} as never, positions: [] },
          totals: { gross: 0, net: 0, tax: 0 },
        },
      ],
    })

    it('returns null when no numeric number exists', async () => {
      const archive = createInvoiceArchive(
        createMemoryStorage([record('RE-abc'), record('Rechnung')]),
        createFakeHash(),
      )
      expect(await archive.nextNumber(40)).toBeNull()
      expect(
        await createInvoiceArchive(
          createMemoryStorage(),
          createFakeHash(),
        ).nextNumber(40),
      ).toBeNull()
    })

    it('increments the highest trailing digit run preserving prefix and padding', async () => {
      const archive = createInvoiceArchive(
        createMemoryStorage([record('2025-007'), record('2025-003')]),
        createFakeHash(),
      )
      expect(await archive.nextNumber(40)).toBe('2025-008')
    })

    it('grows the suffix width when the increment overflows the padding', async () => {
      expect(computeNextNumber([record('2025-099')], 40)).toBe('2025-100')
      expect(computeNextNumber([record('007')], 40)).toBe('008')
    })

    it('breaks numeric ties by the full string', async () => {
      expect(computeNextNumber([record('B-10'), record('A-10')], 40)).toBe(
        'B-11',
      )
    })

    it('ignores non-numeric numbers and includes trashed records', async () => {
      const trashed = {
        ...record('2026-041'),
        deletedAt: '2026-06-01T00:00:00.000Z',
      }
      const archive = createInvoiceArchive(
        createMemoryStorage([record('free-form'), record('2026-040'), trashed]),
        createFakeHash(),
      )
      expect(await archive.nextNumber(40)).toBe('2026-042')
    })

    it('returns null when the next number would exceed the field limit', async () => {
      const archive = createInvoiceArchive(
        createMemoryStorage([record('x'.repeat(36) + '-9999')]),
        createFakeHash(),
      )
      expect(await archive.nextNumber(40)).toBeNull()
      expect(await archive.nextNumber(42)).toBe('x'.repeat(36) + '-10000')
    })
  })
})

describe('archived PDF filename', () => {
  const name = ({ number, date }: { number: string; date: string }) =>
    `Rechnung_${number}_${date}.pdf`

  it('makes the number filename-safe and names the first version plainly', async () => {
    const archive = createInvoiceArchive(
      createMemoryStorage(),
      createFakeHash(),
    )
    const { version } = await archive.recordCreation(
      createDocument('RE/2026 001'),
      'p1',
    )
    expect(archivedPdfFilename(version, name)).toBe(
      'Rechnung_RE_2026_001_2026-06-15.pdf',
    )
  })

  it('suffixes later versions with their version number', async () => {
    const archive = createInvoiceArchive(
      createMemoryStorage(),
      createFakeHash(),
    )
    await archive.recordCreation(createDocument('2026-001'), 'p1')
    const { version } = await archive.recordCreation(
      createDocument('2026-001', { subject: 'Neu' }),
      'p1',
    )
    expect(archivedPdfFilename(version, name)).toBe(
      'Rechnung_2026-001_2026-06-15-v2.pdf',
    )
  })
})
