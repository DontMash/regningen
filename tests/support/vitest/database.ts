/**
 * The database seam for Vitest. The real worker code runs in the test process
 * over an in-memory SQLite database with the committed migrations; pages and
 * stores reach it through `database-worker.ts`, which replaces the module that
 * starts the browser's worker. Every request and response goes through
 * `structuredClone`, as a message would.
 */
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import type { Database, Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import { databaseBlock } from '@/features/invoicing/database/client'
import { createRequestHandler } from '@/features/invoicing/database/handler'
import { migrations } from '@/features/invoicing/database/migrations'
import { createDatabaseOperations } from '@/features/invoicing/database/operations'
import type {
  DatabaseOperation,
  DatabaseOperations,
  DatabaseRequest,
  DatabaseResponse,
  DatabaseTopic,
} from '@/features/invoicing/database/protocol'
import { createTransactions } from '@/features/invoicing/database/transaction'
import { sha256ContentHash } from '@/features/invoicing/invoice-archive-hash'

// Loaded before any test runs, so the first test does not wait for WebAssembly.
const engine: Sqlite3Static = await sqlite3InitModule()
let current: Database | undefined
let clock: () => string = () => new Date().toISOString()
let fault: {
  operations: Set<DatabaseOperation> | null
  error: () => Error
} | null = null
let hold: { operations: Set<DatabaseOperation>; until: Promise<void> } | null =
  null
const changeListeners = new Set<(topics: DatabaseTopic[]) => void>()

async function openDatabase(): Promise<Database> {
  return (current ??= new engine.oo1.DB(':memory:'))
}

const transaction = createTransactions(
  async () => ({ database: await openDatabase(), release() {} }),
  migrations,
)

function operationsFor(announce: (topics: DatabaseTopic[]) => void) {
  return createDatabaseOperations({
    transaction,
    announce,
    hash: sha256ContentHash,
    now: () => clock(),
    newId: () => crypto.randomUUID(),
  })
}

/** This tab's worker: its own changes are not announced back to it. */
const thisTab = operationsFor(() => {})

/** SQLite's own error, as its engine throws it; `code` is its result code. */
class InjectedSQLiteError extends Error {
  constructor(public readonly resultCode: number) {
    super(`Injected SQLite failure ${resultCode}`)
    this.name = 'SQLite3Error'
  }
}

const handle = createRequestHandler(
  new Proxy(thisTab, {
    get(target, operation: DatabaseOperation) {
      const run = target[operation]
      return async (input: never) => {
        if (hold?.operations.has(operation)) await hold.until
        if (fault && (!fault.operations || fault.operations.has(operation)))
          throw fault.error()
        return (run as (input: never) => Promise<unknown>)(input)
      }
    },
  }),
)

/** Runs one request as the worker would, cloning it both ways. */
export async function answer(
  request: DatabaseRequest,
): Promise<DatabaseResponse> {
  return structuredClone(await handle(structuredClone(request)))
}

export function subscribeToTestDatabaseChanges(
  listener: (topics: DatabaseTopic[]) => void,
) {
  changeListeners.add(listener)
  return () => changeListeners.delete(listener)
}

/** A fresh, empty database for the next test; call it in `beforeEach`. */
export function resetTestDatabase() {
  databaseBlock.setState(() => ({ reason: null }))
  current?.close()
  current = undefined
  fault = null
  hold = null
  clock = () => new Date().toISOString()
}

/** Times the worker records, such as one second apart per change. */
export function setDatabaseClock(now: () => string) {
  clock = now
}

/**
 * Makes the worker fail like SQLite would (by default SQLITE_FULL), for the
 * named operations or all of them, until the returned function is called.
 */
export function failDatabase(
  operations?: DatabaseOperation[],
  code = 13,
): () => void {
  return installFault(operations, () => new InjectedSQLiteError(code))
}

/** Makes the named operations hit a bug in the worker's code, until the returned function is called. */
export function breakDatabase(operations: DatabaseOperation[]): () => void {
  return installFault(
    operations,
    () => new TypeError('Injected defect in a database operation'),
  )
}

function installFault(
  operations: DatabaseOperation[] | undefined,
  error: () => Error,
): () => void {
  const installed = {
    operations: operations ? new Set(operations) : null,
    error,
  }
  fault = installed
  return () => {
    if (fault === installed) fault = null
  }
}

/**
 * Makes the named operations wait, as a slow database would, until the
 * returned function lets them run.
 */
export function holdDatabase(operations: DatabaseOperation[]): () => void {
  let release = () => {}
  const until = new Promise<void>((resolve) => (release = resolve))
  const installed = { operations: new Set(operations), until }
  hold = installed
  return () => {
    if (hold === installed) hold = null
    release()
  }
}

/**
 * Another tab's worker on the same database: what it changes is announced to
 * this tab, as the BroadcastChannel would.
 */
export const anotherTab: DatabaseOperations = operationsFor((topics) => {
  for (const listener of changeListeners) listener(topics)
})

/**
 * Whether a rendered page hears other tabs. It starts to in an effect, which
 * can run after its content is already visible.
 */
export function listensToOtherTabs() {
  return changeListeners.size > 0
}

/** Tells this tab that another tab changed these topics, without changing anything. */
export function announceFromAnotherTab(topics: DatabaseTopic[]) {
  for (const listener of changeListeners) listener(topics)
}

/**
 * Runs SQL on the database as it is, before the worker's next transaction
 * applies any missing migration: for example, to mimic a newer app's schema.
 */
export async function changeTestDatabase(sql: string) {
  ;(await openDatabase()).exec(sql)
}
