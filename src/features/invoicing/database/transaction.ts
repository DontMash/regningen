import type { Database, SqlValue } from '@sqlite.org/sqlite-wasm'
import { drizzle } from 'drizzle-orm/sqlite-proxy'
import type { SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy'
import { DatabaseError } from './protocol'

/** Use `transaction` below; Drizzle's own does not hold the files for its duration. */
export type Transaction = Omit<SqliteRemoteDatabase, 'transaction' | 'batch'>

/** Runs `run` in one transaction, or none of it if it throws. */
export type Transactions = <T>(
  run: (transaction: Transaction) => Promise<T>,
) => Promise<T>

/** An open database, held until `release`. */
export type Connection = { database: Database; release: () => void }

/**
 * Applies the bundled migrations the database lacks, all in one transaction.
 * `user_version` counts the ones already applied.
 */
function migrate(database: Database, migrations: readonly string[]) {
  const applied = Number(database.selectValue('pragma user_version'))
  if (applied > migrations.length)
    throw new DatabaseError(
      'outdated',
      'The database was changed by a newer version of the app.',
    )
  if (applied === migrations.length) return
  try {
    // Must be off before the transaction: with it on, rebuilding a table would
    // delete the rows that refer to it.
    database.exec('pragma foreign_keys = off')
    database.transaction(() => {
      for (const migration of migrations.slice(applied))
        database.exec(migration)
      if (database.selectArray('pragma foreign_key_check'))
        throw new Error('A migration left a reference to a missing row.')
      database.exec(`pragma user_version = ${migrations.length}`)
    })
  } catch (cause) {
    throw new DatabaseError(
      'migration',
      cause instanceof Error ? cause.message : String(cause),
      { cause },
    )
  }
}

/** Drizzle has no driver for SQLite's WebAssembly build; this is its generic one. */
function drizzleOn(database: Database): Transaction {
  return drizzle(async (sql, params, method) => {
    const rows = database.exec({
      sql,
      bind: params.length > 0 ? (params as SqlValue[]) : undefined,
      rowMode: 'array',
      returnValue: 'resultRows',
    })
    // Drizzle expects one row for `get`, and undefined when there is none.
    return { rows: method === 'get' ? (rows.at(0) ?? []) : rows }
  })
}

/**
 * Transactions over connections from `connect`, one at a time. Each opens a
 * connection, migrates it, switches foreign keys on (SQLite ignores them by
 * default, per connection) and releases it afterwards. Other tabs wait
 * meanwhile, so `run` must not wait for anything but its queries.
 */
export function createTransactions(
  connect: () => Promise<Connection>,
  migrations: readonly string[],
): Transactions {
  let previous: Promise<unknown> = Promise.resolve()

  async function runTransaction<T>(
    run: (transaction: Transaction) => Promise<T>,
  ): Promise<T> {
    const { database, release } = await connect()
    try {
      migrate(database, migrations)
      database.exec('pragma foreign_keys = on; begin immediate')
      let result: T
      try {
        result = await run(drizzleOn(database))
        database.exec('commit')
      } catch (error) {
        try {
          database.exec('rollback')
        } catch {
          // SQLite already ended the transaction; the original error counts.
        }
        throw error
      }
      return result
    } finally {
      release()
    }
  }

  return (run) => {
    const result = previous.then(() => runTransaction(run))
    previous = result.catch(() => {})
    return result
  }
}
