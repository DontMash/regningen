import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import type { SAHPoolUtil, Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import { DatabaseError } from './protocol'
import type { Connection } from './transaction'

/**
 * Every tab has its own SQLite engine on the same files. The browser lets only
 * one worker hold those files, so a tab holds them for one transaction at a
 * time, guarded by this lock. The browser releases both when a tab closes, and
 * the next tab's SQLite rolls back whatever that tab had not committed.
 */
const LOCK_NAME = 'regningen-database'
const DIRECTORY = '/regningen-database'
const DATABASE_FILE = '/regningen.sqlite3'
/** Longer than any transaction should take; afterwards the database counts as unavailable. */
const LOCK_TIMEOUT_MS = 15_000
/** A closed tab's lock can be free slightly before its files are. */
const FILES_RETRY_MS = 2_000

let sqlite3: Sqlite3Static | undefined
let pool: SAHPoolUtil | undefined

function unavailable(message: string, cause: unknown): DatabaseError {
  return new DatabaseError('unavailable', message, { cause })
}

/** Resolves with the function that releases the lock. */
function acquireLock(): Promise<() => void> {
  return new Promise((resolve, reject) => {
    navigator.locks
      .request(
        LOCK_NAME,
        { signal: AbortSignal.timeout(LOCK_TIMEOUT_MS) },
        () => new Promise<void>((release) => resolve(release)),
      )
      .catch((cause: unknown) =>
        reject(unavailable('Another tab holds the database too long.', cause)),
      )
  })
}

async function retryWhileFilesAreHeld<T>(open: () => Promise<T>): Promise<T> {
  const deadline = performance.now() + FILES_RETRY_MS
  for (;;) {
    try {
      return await open()
    } catch (error) {
      if (performance.now() > deadline) throw error
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }
}

async function acquireFiles(): Promise<SAHPoolUtil> {
  const engine = (sqlite3 ??= await sqlite3InitModule())
  const held = pool
  if (held) {
    await retryWhileFilesAreHeld(() => held.unpauseVfs())
    return held
  }
  // SQLite remembers a failed attempt unless told otherwise. Its types lack
  // the option, so it is not passed as a literal.
  const options = { directory: DIRECTORY, forceReinitIfPreviouslyFailed: true }
  pool = await retryWhileFilesAreHeld(() =>
    engine.installOpfsSAHPoolVfs(options),
  )
  return pool
}

/** Opens the database file on the browser's private file system for one transaction. */
export async function connectToBrowserDatabase(): Promise<Connection> {
  const releaseLock = await acquireLock()
  try {
    let files: SAHPoolUtil
    try {
      files = await acquireFiles()
    } catch (cause) {
      throw unavailable(
        'The browser offers no file storage for the database.',
        cause,
      )
    }
    const database = new files.OpfsSAHPoolDb(DATABASE_FILE)
    return {
      database,
      release() {
        try {
          database.close()
          if (!files.isPaused()) files.pauseVfs()
        } finally {
          releaseLock()
        }
      },
    }
  } catch (error) {
    releaseLock()
    throw error
  }
}
