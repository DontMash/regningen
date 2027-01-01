// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createBusinessProfileScenario } from '../../../tests/scenarios/business-profile'
import { createInvoiceScenario } from '../../../tests/scenarios/invoice'
import {
  archivedInvoiceDocument,
  sequentialArchiveClock,
} from '../../../tests/support/vitest/invoice-archive'
import {
  breakDatabase,
  changeTestDatabase,
  failDatabase,
  holdDatabase,
  resetTestDatabase,
  setDatabaseClock,
} from '../../../tests/support/vitest/database'
import {
  createDatabaseClient,
  database,
  databaseBlock,
  DatabaseFailure,
} from './database/client'
import type { DatabaseWorker } from './database/start-worker'
import { startDatabaseWorker } from '../../../tests/support/vitest/database-worker'
import * as m from '@/paraglide/messages'
import {
  createBusinessProfileStore,
  createDatabaseReset,
  createInvoiceStore,
} from './database-stores'
import { InvoiceArchiveFailure } from './invoice-archive-contract'
import { invoiceDraftOf } from './validation-domain'
import type { InvoiceDocument } from './generation-contract'
import { isProfileStorageFailure, ProfileFailure } from './profile-contract'

beforeEach(() => {
  resetTestDatabase()
})

/** Whether `promise` settles within a short wait; blocked calls never do. */
async function settlesSoon(promise: Promise<unknown>) {
  const waiting = Symbol('waiting')
  const outcome = await Promise.race([
    promise.then(
      () => 'settled',
      () => 'settled',
    ),
    new Promise((resolve) => setTimeout(() => resolve(waiting), 100)),
  ])
  return outcome !== waiting
}

describe('Business Profile store', () => {
  it('makes a saved Business Profile the current one, keeping earlier versions', async () => {
    const store = createBusinessProfileStore(database)
    const first = await store.save(
      createBusinessProfileScenario({ businessName: 'Erste Fassung' }),
    )
    const second = await store.save(
      createBusinessProfileScenario({ businessName: 'Zweite Fassung' }),
    )

    expect((await store.loadCurrent())?.profile.businessName).toBe(
      'Zweite Fassung',
    )
    expect((await store.loadCurrent())?.id).toBe(second.id)
    expect((await store.loadVersion(first.id))?.businessName).toBe(
      'Erste Fassung',
    )
  })
})

describe('Business Profile store failures', () => {
  it('keeps the versions archived Invoices refer to when the Business Profile is deleted', async () => {
    const store = createBusinessProfileStore(database)
    const saved = await store.save(createBusinessProfileScenario())

    await store.deleteCurrent()

    expect(await store.loadCurrent()).toBeNull()
    expect(await store.loadVersion(saved.id)).toEqual(saved.profile)
  })

  it('reports a database that refuses to write as a storage failure, keeping the saved profile', async () => {
    const store = createBusinessProfileStore(database)
    await store.save(createBusinessProfileScenario({ businessName: 'Bleibt' }))
    const restore = failDatabase(['saveProfile'])

    const failure = await store
      .save(createBusinessProfileScenario({ businessName: 'Neu' }))
      .catch((error: unknown) => error)
    restore()

    expect(failure).toBeInstanceOf(ProfileFailure)
    expect(failure).toMatchObject({ reason: 'storage' })
    expect(isProfileStorageFailure(failure)).toBe(true)
    expect((await store.loadCurrent())?.profile.businessName).toBe('Bleibt')
  })
})

async function savedProfileVersion() {
  return (
    await createBusinessProfileStore(database).save(
      createBusinessProfileScenario(),
    )
  ).id
}

function invoiceDocument(number = '2026-001', subject?: string) {
  return archivedInvoiceDocument(
    createInvoiceScenario({ number, ...(subject ? { subject } : {}) }).input,
  )
}

describe('Invoice store', () => {
  it('adds no version when a reopened Invoice is saved unchanged, in either entry language', async () => {
    const store = createInvoiceStore(database)
    const profileVersionId = await savedProfileVersion()
    const created = await store.recordCreation(
      await invoiceDocument(),
      profileVersionId,
    )

    for (const language of ['de', 'en'] as const) {
      // The editor rebuilds its lines from the archived positions.
      const reopened = invoiceDraftOf(created.version.invoice, language)
      const document = await archivedInvoiceDocument(
        {
          number: reopened.number,
          date: reopened.date,
          subject: reopened.subject,
          recipient: {
            company: reopened.company,
            name: reopened.name,
            street: reopened.street,
            postalCode: reopened.postalCode,
            town: reopened.town,
          },
          vatRate: reopened.rate,
          positions: reopened.items.map(({ description, amount }) => ({
            description,
            amount,
          })),
        },
        { language },
      )
      const saved = await store.recordCreation(document, profileVersionId)

      expect(saved.status).toBe('unchanged')
    }
    expect((await store.get('2026-001'))?.versions).toHaveLength(1)
  })

  it('appends a version with the archived positions and totals when the content changed', async () => {
    const store = createInvoiceStore(database)
    const profileVersionId = await savedProfileVersion()
    await store.recordCreation(await invoiceDocument(), profileVersionId)

    const changed = await store.recordCreation(
      await invoiceDocument('2026-001', 'Nachtrag'),
      profileVersionId,
    )

    expect(changed).toMatchObject({ status: 'created', kind: 'version' })
    const record = await store.get('2026-001')
    expect(record?.versions.map((version) => version.version)).toEqual([1, 2])
    expect(record?.versions[1].invoice).toMatchObject({
      subject: 'Nachtrag',
      positions: [
        { description: 'Catering', grossAmount: 10700 },
        { description: 'Reinigung', grossAmount: 5000 },
      ],
    })
    expect(record?.versions[1].totals).toEqual({
      gross: 15700,
      net: 14673,
      tax: 1027,
    })
  })

  it('keeps the number of a trashed Invoice reserved for the next number and its own versions', async () => {
    const store = createInvoiceStore(database)
    const profileVersionId = await savedProfileVersion()
    await store.recordCreation(
      await invoiceDocument('2026-007'),
      profileVersionId,
    )
    await store.softDelete('2026-007')

    expect(await store.list('active')).toEqual([])
    expect(await store.nextNumber(20)).toBe('2026-008')
    const again = await store.recordCreation(
      await invoiceDocument('2026-007', 'Neuer Inhalt'),
      profileVersionId,
    )

    expect(again).toMatchObject({ status: 'created', kind: 'version' })
    expect(
      (await store.list('trash')).map(({ record }) => record.number),
    ).toEqual(['2026-007'])
  })

  it('deletes an Invoice permanently with all its versions, freeing its number', async () => {
    const store = createInvoiceStore(database)
    const profileVersionId = await savedProfileVersion()
    await store.recordCreation(await invoiceDocument(), profileVersionId)
    await store.recordCreation(
      await invoiceDocument('2026-001', 'Nachtrag'),
      profileVersionId,
    )

    expect(await store.deletePermanently('2026-001')).toBe(true)

    expect(await store.get('2026-001')).toBeNull()
    expect(await store.nextNumber(20)).toBeNull()
    const fresh = await store.recordCreation(
      await invoiceDocument(),
      profileVersionId,
    )
    expect(fresh).toMatchObject({ status: 'created', kind: 'new' })
    expect(fresh.version.version).toBe(1)
  })

  it('records only the first PDF of a version as issued', async () => {
    const store = createInvoiceStore(database)
    const profileVersionId = await savedProfileVersion()
    await store.recordCreation(await invoiceDocument(), profileVersionId)

    const issued = await store.markIssued('2026-001', 1)
    const later = await store.markIssued('2026-001', 1)

    expect(issued?.versions[0].issuedAt).toEqual(expect.any(String))
    expect(later?.versions[0].issuedAt).toBe(issued?.versions[0].issuedAt)
    expect(await store.markIssued('2026-001', 2)).toMatchObject({
      number: '2026-001',
    })
    expect(await store.markIssued('missing', 1)).toBeNull()
  })

  it('treats another Business Profile Version as changed content, but not another Invoice Language or the Issued marker', async () => {
    const store = createInvoiceStore(database)
    const first = await savedProfileVersion()
    const second = await savedProfileVersion()
    const scenario = createInvoiceScenario().input
    await store.recordCreation(await archivedInvoiceDocument(scenario), first)
    await store.markIssued('2026-001', 1)

    const english = await store.recordCreation(
      await archivedInvoiceDocument(scenario, { language: 'en' }),
      first,
    )
    const otherProfile = await store.recordCreation(
      await archivedInvoiceDocument(scenario),
      second,
    )

    expect(english.status).toBe('unchanged')
    expect(otherProfile).toMatchObject({ status: 'created', kind: 'version' })
  })

  it('lists active and trashed Invoices separately, most recent activity first', async () => {
    setDatabaseClock(sequentialArchiveClock())
    const store = createInvoiceStore(database)
    const profileVersionId = await savedProfileVersion()
    await store.recordCreation(await invoiceDocument('A-1'), profileVersionId)
    await store.recordCreation(await invoiceDocument('A-2'), profileVersionId)
    await store.softDelete('A-1')
    await store.recordCreation(await invoiceDocument('A-3'), profileVersionId)
    const numbers = async (filter: 'active' | 'trash') =>
      (await store.list(filter)).map(({ record }) => record.number)

    expect(await numbers('active')).toEqual(['A-3', 'A-2'])
    expect(await numbers('trash')).toEqual(['A-1'])
    expect((await store.list('trash'))[0].lastActivity).toBe(
      (await store.get('A-1'))?.deletedAt,
    )
  })

  it('restores a trashed Invoice with all its versions', async () => {
    const store = createInvoiceStore(database)
    const profileVersionId = await savedProfileVersion()
    await store.recordCreation(await invoiceDocument('A-1'), profileVersionId)
    await store.recordCreation(
      await invoiceDocument('A-1', 'v2'),
      profileVersionId,
    )

    expect((await store.softDelete('A-1'))?.deletedAt).toEqual(
      expect.any(String),
    )
    const restored = await store.restore('A-1')

    expect(restored?.deletedAt).toBeUndefined()
    expect(restored?.versions).toHaveLength(2)
    expect(await store.list('trash')).toEqual([])
  })

  it('changes nothing for unknown numbers', async () => {
    const store = createInvoiceStore(database)
    expect(await store.softDelete('missing')).toBeNull()
    expect(await store.restore('missing')).toBeNull()
    expect(await store.deletePermanently('missing')).toBe(false)
    expect(await store.get('missing')).toBeNull()
  })

  it.each([
    [
      'net and tax that do not add up to the gross',
      { gross: 15700, net: 14000, tax: 1027 },
    ],
    [
      'a gross that is not the sum of the positions',
      { gross: 20000, net: 18692, tax: 1308 },
    ],
  ])('refuses to archive %s, archiving nothing', async (_, totals) => {
    const store = createInvoiceStore(database)
    const profileVersionId = await savedProfileVersion()
    const document: InvoiceDocument = { ...(await invoiceDocument()), totals }

    const failure = await store
      .recordCreation(document, profileVersionId)
      .catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(InvoiceArchiveFailure)
    expect(failure).toMatchObject({ reason: 'storage' })
    expect(await store.get('2026-001')).toBeNull()
  })
})

describe('defects', () => {
  it('passes a bug in a database operation on as a defect, not as a storage failure to retry', async () => {
    const store = createBusinessProfileStore(database)
    const report = vi.spyOn(console, 'error').mockImplementation(() => {})
    breakDatabase(['loadCurrentProfile'])

    const failure = await store.loadCurrent().catch((error: unknown) => error)

    expect(failure).not.toBeInstanceOf(ProfileFailure)
    expect(failure).toBeInstanceOf(DatabaseFailure)
    expect(failure).toMatchObject({
      kind: 'defect',
      message: 'Injected defect in a database operation',
    })
    expect(report).toHaveBeenCalledOnce()
  })
})

describe('database worker', () => {
  /** This test's in-process worker, which can crash before it answers. */
  function crashingWorker() {
    const workers: { crash: (message: string) => void; terminated: boolean }[] =
      []
    async function start(): Promise<DatabaseWorker> {
      const worker = await startDatabaseWorker()
      const crashListeners: Array<(message: string) => void> = []
      const started = {
        crash: (message: string) =>
          crashListeners.forEach((listener) => listener(message)),
        terminated: false,
      }
      workers.push(started)
      return {
        ...worker,
        // A crashed worker answers nothing more.
        send: (request) => {
          if (!started.terminated) worker.send(request)
        },
        onCrash: (listener) => crashListeners.push(listener),
        terminate: () => (started.terminated = true),
      }
    }
    return { start, workers }
  }

  it('reports the database as unavailable when the worker cannot start, and tries again', async () => {
    let attempts = 0
    const store = createBusinessProfileStore(
      createDatabaseClient(() => {
        attempts += 1
        return attempts === 1
          ? Promise.reject(new Error('Worker script not found.'))
          : startDatabaseWorker()
      }),
    )

    await expect(store.loadCurrent()).rejects.toMatchObject({
      reason: 'storage',
      message: m.database_unavailable(),
    })
    await expect(store.loadCurrent()).resolves.toBeNull()
  })

  it('fails the waiting operations when the worker crashes, then starts a new one', async () => {
    const release = holdDatabase(['loadCurrentProfile'])
    const { start, workers } = crashingWorker()
    const store = createBusinessProfileStore(createDatabaseClient(start))

    const loading = store.loadCurrent()
    await vi.waitFor(() => expect(workers).toHaveLength(1))
    workers[0].crash('Out of memory.')
    release()

    await expect(loading).rejects.toMatchObject({
      reason: 'storage',
      message: m.database_unavailable(),
    })
    await vi.waitFor(() => expect(workers[0].terminated).toBe(true))
    await expect(store.loadCurrent()).resolves.toBeNull()
    expect(workers).toHaveLength(2)
  })
})

describe('database schema', () => {
  it('stops this tab from reading or writing once a newer app changed the schema', async () => {
    const store = createBusinessProfileStore(database)
    await store.save(createBusinessProfileScenario())
    await changeTestDatabase('pragma user_version = 99')

    // The reload prompt explains it; callers wait instead of reporting a failure.
    const loading = store.loadCurrent()
    await vi.waitFor(() => expect(databaseBlock.state.reason).toBe('outdated'))
    expect(await settlesSoon(loading)).toBe(false)
    await changeTestDatabase('pragma user_version = 1')
    expect(await settlesSoon(store.save(createBusinessProfileScenario()))).toBe(
      false,
    )
  })

  it('stops this tab when a migration cannot be applied', async () => {
    await changeTestDatabase('create table invoice (number text)')
    const store = createInvoiceStore(database)

    const numbering = store.nextNumber(20)
    await vi.waitFor(() => expect(databaseBlock.state.reason).toBe('migration'))
    expect(await settlesSoon(numbering)).toBe(false)
  })
})

describe('reset', () => {
  it('deletes every Business Profile Version and Invoice, including the Trash', async () => {
    const profiles = createBusinessProfileStore(database)
    const invoices = createInvoiceStore(database)
    const profileVersionId = await savedProfileVersion()
    await invoices.recordCreation(
      await invoiceDocument('2026-001'),
      profileVersionId,
    )
    await invoices.recordCreation(
      await invoiceDocument('2026-002'),
      profileVersionId,
    )
    await invoices.softDelete('2026-002')

    await createDatabaseReset(database)()

    expect(await profiles.loadCurrent()).toBeNull()
    expect(await profiles.loadVersion(profileVersionId)).toBeNull()
    expect(await invoices.list('active')).toEqual([])
    expect(await invoices.list('trash')).toEqual([])
    expect(await invoices.nextNumber(20)).toBeNull()
  })
})
