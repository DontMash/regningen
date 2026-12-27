/**
 * The stores over this tab's database worker. Pages and app-state use them
 * through their contracts and know nothing about the worker, Drizzle or SQLite.
 */
import { DatabaseFailure } from './database/client'
import type { DatabaseClient } from './database/client'
import type {
  DatabaseInput,
  DatabaseOperation,
  DatabaseResult,
} from './database/protocol'
import { ProfileFailure } from './profile-contract'
import type { BusinessProfileStore } from './profile-contract'
import { InvoiceArchiveFailure } from './invoice-archive-contract'
import type { InvoiceStore } from './invoice-archive-contract'
import { BackupStoreFailure } from './backup-contract'
import type { BackupStore } from './backup-contract'
import * as m from '@/paraglide/messages'

/** What the user is told when the database fails; defects are not described. */
export function databaseFailureMessage(failure: DatabaseFailure): string {
  switch (failure.kind) {
    case 'unavailable':
      return m.database_unavailable()
    case 'storage':
    case 'defect':
      return m.database_storage_failed()
  }
}

/** Expected failures become the store's own failure; defects keep their identity. */
function translated(
  database: DatabaseClient,
  failure: (message: string, cause: DatabaseFailure) => Error,
) {
  return async function call<TOperation extends DatabaseOperation>(
    operation: TOperation,
    input: DatabaseInput<TOperation>,
  ): Promise<DatabaseResult<TOperation>> {
    try {
      return await database.call(operation, input)
    } catch (error) {
      if (error instanceof DatabaseFailure && error.kind !== 'defect')
        throw failure(databaseFailureMessage(error), error)
      throw error
    }
  }
}

export function createBusinessProfileStore(
  database: DatabaseClient,
): BusinessProfileStore {
  const call = translated(
    database,
    (message, cause) => new ProfileFailure('storage', message, { cause }),
  )
  return {
    loadCurrent: () => call('loadCurrentProfile', undefined),
    save: (profile) => call('saveProfile', profile),
    deleteCurrent: () => call('deleteCurrentProfile', undefined),
    loadVersion: (id) => call('loadProfileVersion', id),
  }
}

export function createInvoiceStore(database: DatabaseClient): InvoiceStore {
  const call = translated(
    database,
    (message, cause) =>
      new InvoiceArchiveFailure('storage', message, { cause }),
  )
  return {
    recordCreation: ({ invoice, totals }, profileVersionId) =>
      call('archiveInvoice', { invoice, totals, profileVersionId }),
    list: (filter) => call('listInvoices', filter),
    get: (number) => call('findInvoice', number),
    softDelete: (number) => call('trashInvoice', number),
    restore: (number) => call('restoreInvoice', number),
    deletePermanently: (number) => call('deleteInvoice', number),
    markIssued: (number, version) =>
      call('markInvoiceIssued', { number, version }),
    nextNumber: (maxLength) => call('nextInvoiceNumber', maxLength),
  }
}

export function createBackupStore(database: DatabaseClient): BackupStore {
  const call = translated(
    database,
    (message, cause) => new BackupStoreFailure(message, { cause }),
  )
  return {
    exportData: () => call('exportAllData', undefined),
    planImport: (data) => call('planImport', data),
    applyImport: (plan) => call('applyImport', plan),
  }
}

/** Deletes every Business Profile and Invoice row in one transaction. */
export function createDatabaseReset(database: DatabaseClient) {
  return () => database.call('reset', undefined)
}
